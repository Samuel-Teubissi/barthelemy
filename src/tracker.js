// Reprise des mesures d'AI Progress Tracker, quand il est installé : heures de début et de fin
// relevées dans l'application Claude et coupures de connexion déduites. Elles priment sur les nôtres.
import fs from 'node:fs';
import path from 'node:path';
import { SAME_PROMPT_MS } from './ingest.js';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

/** Dossier des tâches suivies, annoncé par le tracker ; null s'il n'est pas installé. */
export function trackerDir(config) {
  try {
    return readJson(config.trackerFile).stateDir ?? null;
  } catch {
    return null;
  }
}

/** Applique une réponse suivie au prompt correspondant ; renvoie true s'il a changé. */
function apply(db, task) {
  const start = Date.parse(task.started);
  if (!task.cliSessionId || !start) return false;
  const iso = (ms) => new Date(ms).toISOString();
  const prompt = db.prepare(`SELECT * FROM prompts WHERE session_id = ? AND submitted_at BETWEEN ? AND ?
    ORDER BY abs(julianday(submitted_at) - julianday(?)) LIMIT 1`)
    .get(task.cliSessionId, iso(start - SAME_PROMPT_MS), iso(start + SAME_PROMPT_MS), iso(start));
  if (!prompt) return false;

  // Le troisième élément marque une coupure : déduite quelle que soit sa durée.
  const pauses = (task.pauses ?? []).map(([from, to]) => [from, to, 'offline']);
  let { ended_at: endedAt, end_reason: reason, duration_ms: duration } = prompt;
  let end = Date.parse(task.ended ?? '');
  if (task.status === 'running') {
    // Tour encore ouvert : seule la coupure en cours arrête le compteur.
    if (task.offlineSince) pauses.push([Date.parse(task.offlineSince), null, 'offline']);
  } else if (end) {
    // Une fin constatée après coup (tracker ou Claude fermés) ne doit pas allonger le tour.
    const next = db.prepare('SELECT min(submitted_at) AS at FROM prompts WHERE session_id = ? AND submitted_at > ?')
      .get(prompt.session_id, prompt.submitted_at).at;
    if (next) end = Math.min(end, Date.parse(next));
    if (task.status === 'interrupted' && endedAt) end = Math.min(end, Date.parse(endedAt));
    end = Math.max(end, Date.parse(prompt.submitted_at));
    endedAt = iso(end);
    duration = end - Date.parse(prompt.submitted_at);
    reason = 'tracker';
  }

  const json = JSON.stringify(pauses);
  // Sans coupure, un tour ouvert garde ce qu'il a.
  if (task.status === 'running' && !pauses.length) return false;
  if (json === prompt.pauses && endedAt === prompt.ended_at && reason === prompt.end_reason) return false;
  db.prepare('UPDATE prompts SET ended_at = ?, end_reason = ?, duration_ms = ?, pauses = ? WHERE id = ?')
    .run(endedAt, reason, duration, json, prompt.id);
  return true;
}

/** Relit les réponses suivies ; renvoie le nombre de prompts corrigés. */
export function syncTracker(db, config) {
  const dir = trackerDir(config);
  if (!dir) return 0;
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => f.startsWith('claude-') && f.endsWith('.json'));
  } catch {
    return 0;
  }
  let changed = 0;
  for (const file of files) {
    try {
      if (apply(db, readJson(path.join(dir, file)))) changed++;
    } catch { /* fichier en cours de remplacement : relu au prochain passage */ }
  }
  return changed;
}
