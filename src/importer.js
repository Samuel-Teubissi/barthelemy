// Import des transcripts existants : lecture en flux, reprise au dernier prompt de chaque fichier.
import fs from 'node:fs';
import path from 'node:path';
import { parseTranscriptLine } from './adapters/claude.js';
import { transaction } from './db.js';
import { SAME_PROMPT_MS } from './ingest.js';
import { pathKey, resolveProject } from './projects.js';

const CHUNK = 4 * 1024 * 1024;
const PARALLEL = 4;
/** Écart entre deux activités à partir duquel on garde la trace d'une pause. */
const PAUSE_MS = 5 * 60_000;

export function listTranscripts(claudeDir) {
  const root = path.join(claudeDir, 'projects');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .flatMap((dir) => fs.readdirSync(path.join(root, dir.name)).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(root, dir.name, f)))
    .map((file) => ({ file, stat: fs.statSync(file) }))
    .sort((a, b) => a.stat.birthtimeMs - b.stat.birthtimeMs);
}

/** Découpe un fichier en lignes (Buffer) avec leur position, sans jamais le charger en entier. */
export async function* lines(file, from) {
  const handle = await fs.promises.open(file, 'r');
  try {
    let position = from;
    let start = from;
    let pending = [];
    for (;;) {
      const { bytesRead, buffer } = await handle.read(Buffer.allocUnsafe(CHUNK), 0, CHUNK, position);
      if (!bytesRead) break;
      position += bytesRead;
      const chunk = buffer.subarray(0, bytesRead);
      let cursor = 0;
      for (let end; (end = chunk.indexOf(10, cursor)) !== -1; cursor = end + 1) {
        pending.push(chunk.subarray(cursor, end));
        const line = pending.length === 1 ? pending[0] : Buffer.concat(pending);
        pending = [];
        yield { line, start };
        start += line.length + 1;
      }
      if (cursor < bytesRead) pending.push(chunk.subarray(cursor));
    }
    // Dernière ligne sans saut de ligne : peut-être en cours d'écriture, elle sera relue.
  } finally {
    await handle.close();
  }
}

/** Lit un transcript et renvoie ses prompts, chacun avec sa fin et ses pauses. */
export async function readTranscript(file, from = 0) {
  const prompts = [];
  let rejected = 0;
  let offset = from;
  let previous = 0;
  for await (const { line, start } of lines(file, from)) {
    const row = parseTranscriptLine(line);
    if (row === undefined) { rejected++; continue; }
    if (row === null) continue;
    if (row.type === 'prompt') {
      prompts.push({ ...row, end: row.at, pauses: [] });
      previous = row.at;
      offset = start;
      continue;
    }
    const turn = prompts.at(-1);
    if (!turn || row.at <= previous) continue;
    if (row.at - previous >= PAUSE_MS) turn.pauses.push([previous, row.at]);
    turn.end = previous = row.at;
  }
  return { prompts, rejected, offset };
}

function store(db, file, prompts, ignoredKey) {
  let added = 0;
  const sessionId = path.basename(file, '.jsonl');
  const iso = (ms) => new Date(ms).toISOString();
  const project = new Map();
  for (const p of prompts) {
    const id = p.sessionId ?? sessionId;
    let session = project.get(id) ?? db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    if (!session) {
      if (typeof p.cwd !== 'string' || pathKey(p.cwd).startsWith(ignoredKey)) continue;
      session = db.prepare(`INSERT INTO sessions (id, project_id, started_at, source, agent, transcript_path) VALUES (?, ?, ?, 'import', 'claude', ?) RETURNING *`)
        .get(id, resolveProject(db, p.cwd, iso(p.at)).id, iso(p.at), file);
    }
    project.set(id, session);
    const known = db.prepare('SELECT id, source, ended_at, end_reason FROM prompts WHERE uuid = ?').get(p.uuid)
      ?? db.prepare(`SELECT id, source, ended_at, end_reason FROM prompts WHERE session_id = ? AND source = 'hook' AND uuid IS NULL AND text = ? AND submitted_at BETWEEN ? AND ?`)
        .get(id, p.text, iso(p.at - SAME_PROMPT_MS), iso(p.at + SAME_PROMPT_MS));
    const values = [iso(p.end), p.end - p.at, JSON.stringify(p.pauses)];
    if (known) {
      // Les heures d'un hook sont mesurées : l'import ne les remplace pas.
      if (known.source === 'hook') db.prepare('UPDATE prompts SET uuid = ? WHERE id = ?').run(p.uuid, known.id);
      else if (known.end_reason !== 'tracker' && known.ended_at < values[0]) db.prepare('UPDATE prompts SET ended_at = ?, duration_ms = ?, pauses = ? WHERE id = ?').run(...values, known.id);
      continue;
    }
    added += db.prepare(`INSERT OR IGNORE INTO prompts (session_id, project_id, submitted_at, kind, command, args, text, has_attachment, prompt_id, uuid,
      source, end_reason, ended_at, duration_ms, pauses) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'import', 'transcript', ?, ?, ?)`)
      .run(id, session.project_id, iso(p.at), p.kind, p.command, p.args, p.text, Number(p.attachment), p.promptId, p.uuid, ...values).changes;
  }
  return Number(added);
}

/** Importe tout ce qui a changé. `onProgress` reçoit { files, done, prompts, rejected, unreadable }. */
export async function importHistory(db, config, onProgress = () => {}) {
  const seen = new Map(db.prepare('SELECT * FROM import_files').all().map((row) => [row.path, row]));
  const queue = listTranscripts(config.claudeDir).filter(({ file, stat }) => {
    const row = seen.get(file);
    return !row || row.size !== stat.size || row.mtime_ms !== Math.trunc(stat.mtimeMs);
  });
  const progress = { files: queue.length, done: 0, prompts: 0, rejected: 0, unreadable: 0 };
  const ignoredKey = pathKey(config.dataDir);
  onProgress({ ...progress });

  // Lecture en parallèle, écriture dans l'ordre de création des fichiers : une session
  // dérivée d'une autre recopie ses lignes, et c'est l'originale qui doit les garder.
  const results = new Map();
  let next = 0;
  let toStore = 0;
  const flush = () => {
    for (; results.has(toStore); toStore++) {
      const { file, stat, read } = results.get(toStore);
      results.delete(toStore);
      if (read) {
        transaction(db, () => {
          progress.prompts += store(db, file, read.prompts, ignoredKey);
          db.prepare(`INSERT INTO import_files (path, size, mtime_ms, offset, rejected) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(path) DO UPDATE SET size = excluded.size, mtime_ms = excluded.mtime_ms, offset = excluded.offset, rejected = excluded.rejected`)
            .run(file, stat.size, Math.trunc(stat.mtimeMs), read.offset, read.rejected);
        });
        progress.rejected += read.rejected;
      } else progress.unreadable++;
      progress.done++;
      onProgress({ ...progress });
    }
  };
  const worker = async () => {
    while (next < queue.length) {
      const index = next++;
      const { file, stat } = queue[index];
      const known = seen.get(file);
      let read = null;
      try {
        read = await readTranscript(file, known && known.size <= stat.size ? known.offset : 0);
      } catch { /* fichier verrouillé ou supprimé : compté dans unreadable */ }
      results.set(index, { file, stat, read });
      flush();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return progress;
}
