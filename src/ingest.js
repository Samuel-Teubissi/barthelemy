// Traitement des événements : ouverture et fermeture des sessions et des tours.
import fs from 'node:fs';
import { parseHookEvent, parseTranscriptLine } from './adapters/claude.js';
import { transaction } from './db.js';
import { resolveProject } from './projects.js';
import { getSettings } from './settings.js';

const PARSERS = { claude: parseHookEvent };
const MINUTE = 60_000;
/** Écart maximal entre l'heure du hook et celle du transcript pour un même prompt. */
export const SAME_PROMPT_MS = 15_000;

/** Reçoit un événement brut ; renvoie true s'il a modifié la base. */
export function ingest(db, raw) {
  const event = PARSERS[raw?.agent ?? 'claude']?.(raw);
  if (!event) return false;
  return transaction(db, () => HANDLERS[event.type](db, event));
}

function ensureSession(db, event) {
  const known = db.prepare('SELECT * FROM sessions WHERE id = ?').get(event.sessionId);
  if (known) {
    if (event.transcriptPath && !known.transcript_path) db.prepare('UPDATE sessions SET transcript_path = ? WHERE id = ?').run(event.transcriptPath, known.id);
    return known;
  }
  // Le projet est fixé à l'ouverture : un changement de dossier en cours de session n'en crée pas un autre.
  const project = resolveProject(db, event.cwd, event.at);
  return db.prepare(`INSERT INTO sessions (id, project_id, started_at, source, agent, transcript_path)
    VALUES (?, ?, ?, ?, ?, ?) RETURNING *`).get(event.sessionId, project.id, event.at, event.source ?? 'startup', event.agent, event.transcriptPath);
}

export function closeTurn(db, turn, endedAt, reason) {
  const end = Math.max(Date.parse(endedAt), Date.parse(turn.submitted_at));
  db.prepare('UPDATE prompts SET ended_at = ?, end_reason = ?, duration_ms = ? WHERE id = ?')
    .run(new Date(end).toISOString(), reason, end - Date.parse(turn.submitted_at), turn.id);
}

const openTurns = (db, sessionId) => db.prepare('SELECT * FROM prompts WHERE session_id = ? AND ended_at IS NULL ORDER BY submitted_at').all(sessionId);

const HANDLERS = {
  session_start(db, event) {
    ensureSession(db, event);
    db.prepare('UPDATE sessions SET ended_at = NULL WHERE id = ?').run(event.sessionId);
    return true;
  },

  prompt(db, event) {
    const session = ensureSession(db, event);
    const at = Date.parse(event.at);
    const twin = db.prepare('SELECT submitted_at FROM prompts WHERE session_id = ? AND text = ? AND submitted_at BETWEEN ? AND ?')
      .get(session.id, event.text, new Date(at - SAME_PROMPT_MS).toISOString(), new Date(at + SAME_PROMPT_MS).toISOString());
    // Même identifiant ou import passé avant le hook rejoué : déjà enregistré.
    if (twin && (twin.submitted_at === event.at || isKnown(db, session.id, event))) return false;
    for (const turn of openTurns(db, session.id)) closeTurn(db, turn, event.at, 'next_prompt');
    // Dans un dossier à plusieurs projets, la demande suit la précédente jusqu'à la fin du tour.
    const last = db.prepare('SELECT project_id FROM prompts WHERE session_id = ? ORDER BY submitted_at DESC LIMIT 1').get(session.id);
    const added = db.prepare(`INSERT OR IGNORE INTO prompts (session_id, project_id, submitted_at, kind, command, args, text, prompt_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(session.id, last?.project_id ?? session.project_id, event.at, event.kind, event.command, event.args, event.text, event.promptId);
    db.prepare('UPDATE sessions SET ended_at = NULL WHERE id = ?').run(session.id);
    return added.changes > 0;
  },

  turn_end(db, event) {
    const open = openTurns(db, event.sessionId).at(-1);
    if (open) { closeTurn(db, open, event.at, 'stop'); return true; }
    // Tour clos d'office par le balayage alors que la réponse continuait : la vraie fin fait foi.
    const last = db.prepare('SELECT * FROM prompts WHERE session_id = ? ORDER BY submitted_at DESC LIMIT 1').get(event.sessionId);
    if (last?.source !== 'hook' || !['timeout', 'transcript'].includes(last.end_reason) || last.ended_at > event.at) return false;
    closeTurn(db, last, event.at, 'stop');
    return true;
  },

  session_end(db, event) {
    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(event.sessionId);
    if (!session) return false;
    for (const turn of openTurns(db, session.id)) {
      const last = lastActivity(session.transcript_path ?? event.transcriptPath);
      if (last && last >= Date.parse(turn.submitted_at)) closeTurn(db, turn, new Date(last).toISOString(), 'transcript');
      else closeTurn(db, turn, event.at, 'session_end');
    }
    db.prepare('UPDATE sessions SET ended_at = ? WHERE id = ?').run(event.at, session.id);
    return true;
  },
};

function isKnown(db, sessionId, event) {
  const row = db.prepare('SELECT source, prompt_id FROM prompts WHERE session_id = ? AND text = ? ORDER BY submitted_at DESC LIMIT 1').get(sessionId, event.text);
  return Boolean(row) && (row.source === 'import' || (event.promptId !== null && row.prompt_id === event.promptId));
}

/** Heure (ms) de la dernière activité de l'agent, lue dans la fin du transcript. */
export function lastActivity(file, tailBytes = 512 * 1024) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const buffer = Buffer.alloc(Math.min(size, tailBytes));
    fs.readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    let end = buffer.length;
    while (end > 0) {
      const start = buffer.lastIndexOf(10, end - 1) + 1;
      const row = parseTranscriptLine(buffer.subarray(start, end));
      if (row?.type === 'activity') return row.at;
      end = start - 1;
    }
  } catch { /* transcript absent ou illisible */ } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  return null;
}

/** Clôt les tours restés ouverts sans signe de vie depuis plus de `idle_cap_minutes`. */
export function sweep(db, now = Date.now()) {
  const cap = getSettings(db).idle_cap_minutes * MINUTE;
  const stale = db.prepare(`SELECT p.*, s.transcript_path FROM prompts p JOIN sessions s ON s.id = p.session_id
    WHERE p.ended_at IS NULL AND p.submitted_at < ?`).all(new Date(now - cap).toISOString());
  let closed = 0;
  for (const turn of stale) {
    const written = turn.transcript_path ? fs.statSync(turn.transcript_path, { throwIfNoEntry: false })?.mtimeMs : undefined;
    if (written && now - written < cap) continue;
    const last = lastActivity(turn.transcript_path);
    if (last && last > Date.parse(turn.submitted_at)) closeTurn(db, turn, new Date(last).toISOString(), 'transcript');
    else closeTurn(db, turn, new Date(Date.parse(turn.submitted_at) + cap).toISOString(), 'timeout');
    closed++;
  }
  return closed;
}

/** Rejoue les événements mis en attente par le hook, dans l'ordre. Renvoie { replayed, rejected }. */
export function replaySpool(db, spoolFile) {
  const result = { replayed: 0, rejected: 0 };
  const batch = `${spoolFile}.replaying`;
  // Renommer d'abord : un hook qui écrit pendant la relecture ouvre un nouveau fichier.
  // Un lot interrompu par un arrêt est repris ; les doublons sont écartés à l'ingestion.
  if (!fs.existsSync(batch)) {
    if (!fs.existsSync(spoolFile)) return result;
    fs.renameSync(spoolFile, batch);
  }
  for (const line of fs.readFileSync(batch, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      ingest(db, JSON.parse(line));
      result.replayed++;
    } catch {
      result.rejected++;
    }
  }
  fs.rmSync(batch);
  return result;
}
