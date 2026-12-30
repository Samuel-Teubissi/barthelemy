// Agrégations : temps passé, graphe annuel, bandeau horaire, liste des projets.
import { getSettings } from './settings.js';

const MINUTE = 60_000;
const HOUR = 3_600_000;

/** Fusionne des intervalles [début, fin] qui se chevauchent. */
export function merge(intervals) {
  const out = [];
  for (const [start, end] of intervals.toSorted((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

export const total = (intervals) => merge(intervals).reduce((sum, [start, end]) => sum + end - start, 0);

/** Intervalles travaillés d'un prompt, sans ses pauses, et indicateur « estimé ». */
export function workOf(prompt, capMs, now = Date.now()) {
  const start = Date.parse(prompt.submitted_at);
  const all = JSON.parse(prompt.pauses);
  // Une coupure relevée par Progress Tracker (« offline ») compte même courte ; sans fin, elle dure encore.
  const open = !prompt.ended_at;
  const offline = all.find(([, to]) => to === null);
  const limit = open ? Math.max(start, Math.min(now, start + capMs, offline?.[0] ?? now)) : Date.parse(prompt.ended_at);
  const pauses = all.filter(([from, to, cut]) => to !== null && (cut || to - from > capMs));
  const intervals = [];
  let cursor = start;
  for (const [from, to] of pauses) {
    if (from >= limit) break;
    if (from > cursor) intervals.push([cursor, from]);
    cursor = Math.max(cursor, to);
  }
  if (limit > cursor || !intervals.length) intervals.push([cursor, Math.max(cursor, limit)]);
  return { intervals, estimated: open || pauses.some(([, , cut]) => !cut) || prompt.end_reason === 'timeout' };
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (ms, boundary = 0) => {
  const d = new Date(ms - boundary * HOUR);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Bornes locales d'un jour ; passe par le calendrier pour suivre les changements d'heure. */
export function dayRange(key, boundary = 0) {
  const [y, m, d] = key.split('-').map(Number);
  return [new Date(y, m - 1, d, boundary).getTime(), new Date(y, m - 1, d + 1, boundary).getTime()];
}

/** Niveaux 1 à 4 par quartiles, pour qu'un jour très chargé ne pâlisse pas les autres. */
export function quartiles(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  const at = (q) => sorted[Math.max(0, Math.ceil(sorted.length * q) - 1)];
  const limits = [at(0.25), at(0.5), at(0.75)];
  return (value) => (value <= 0 || !sorted.length ? 0 : 1 + limits.filter((limit) => value > limit).length);
}

const isCounted = (prompt, settings) => prompt.kind === 'prompt' || Boolean(prompt.args) || settings.count_slash_commands;

function load(db, { projectId, since } = {}) {
  return db.prepare(`SELECT p.id, p.project_id, p.session_id, p.submitted_at, p.ended_at, p.end_reason, p.pauses, p.kind, p.args
    FROM prompts p JOIN projects j ON j.id = p.project_id
    WHERE ${projectId ? 'p.project_id = :projectId' : 'j.tracked = 1'} ${since ? 'AND (p.ended_at IS NULL OR p.ended_at >= :since)' : ''}
    ORDER BY p.submitted_at`).all({ ...(projectId && { projectId }), ...(since && { since }) });
}

/** Coupe un intervalle à chaque limite donnée par `next(ms)`. */
function* split([start, end], next) {
  let cursor = start;
  do {
    const stop = Math.min(end, next(cursor));
    yield [cursor, stop];
    cursor = stop;
  } while (cursor < end);
}

function bucketize(rows, settings, now, keyOf, next) {
  const buckets = new Map();
  const entry = (key, projectId) => {
    if (!buckets.has(key)) buckets.set(key, new Map());
    const projects = buckets.get(key);
    if (!projects.has(projectId)) projects.set(projectId, { prompts: 0, intervals: [], estimated: false });
    return projects.get(projectId);
  };
  for (const row of rows) {
    const { intervals, estimated } = workOf(row, settings.idle_cap_minutes * MINUTE, now);
    if (isCounted(row, settings)) entry(keyOf(Date.parse(row.submitted_at)), row.project_id).prompts++;
    for (const interval of intervals) for (const piece of split(interval, next)) {
      const target = entry(keyOf(piece[0]), row.project_id);
      target.intervals.push(piece);
      target.estimated ||= estimated;
    }
  }
  return buckets;
}

const summarize = (projects) => [...projects].map(([id, p]) => ({ id, prompts: p.prompts, ms: total(p.intervals), estimated: p.estimated }))
  .sort((a, b) => b.prompts - a.prompts || b.ms - a.ms);
const sum = (list, key) => list.reduce((n, item) => n + item[key], 0);

/** Cellules non vides entre deux jours inclus (AAAA-MM-JJ). */
export function activity(db, { from, to, projectId, now = Date.now() }) {
  const settings = getSettings(db);
  const boundary = settings.day_boundary_hour;
  const rows = load(db, { projectId, since: new Date(dayRange(from, boundary)[0]).toISOString() });
  const buckets = bucketize(rows, settings, now, (ms) => dayKey(ms, boundary), (ms) => dayRange(dayKey(ms, boundary), boundary)[1]);
  const cells = [...buckets].filter(([date]) => date >= from && date <= to).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, projects]) => {
      const list = summarize(projects);
      return { date, prompts: sum(list, 'prompts'), ms: sum(list, 'ms'), projects: list };
    });
  const level = quartiles(cells.map((c) => c.prompts));
  return cells.map((cell) => ({ ...cell, level: Math.max(1, level(cell.prompts)) }));
}

/** Les 24 heures d'un jour. Paliers fixes : un quart d'heure travaillé par palier. */
export function dayHours(db, { date, projectId, now = Date.now() }) {
  const settings = getSettings(db);
  const [start, end] = dayRange(date, settings.day_boundary_hour);
  const rows = load(db, { projectId, since: new Date(start).toISOString() }).filter((r) => Date.parse(r.submitted_at) < end);
  const buckets = bucketize(rows, settings, now, (ms) => Math.floor(ms / HOUR), (ms) => (Math.floor(ms / HOUR) + 1) * HOUR);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, prompts: 0, ms: 0, level: 0, projects: [] }));
  for (const [key, projects] of buckets) {
    if (key * HOUR < start || key * HOUR >= end) continue;
    const cell = hours[new Date(key * HOUR).getHours()];
    const worked = total([...projects.values()].flatMap((p) => p.intervals));
    cell.projects = summarize(projects);
    cell.prompts += sum(cell.projects, 'prompts');
    cell.ms += worked;
    cell.level = Math.min(4, Math.max(1, Math.ceil(cell.ms / (15 * MINUTE))));
  }
  return hours;
}

/** Détail d'un jour : bandeau, projets et prompts soumis ce jour-là. */
export function dayDetail(db, date, now = Date.now()) {
  const settings = getSettings(db);
  const [start, end] = dayRange(date, settings.day_boundary_hour);
  const [cell] = activity(db, { from: date, to: date, now });
  const prompts = db.prepare(`SELECT p.*, s.agent FROM prompts p JOIN projects j ON j.id = p.project_id JOIN sessions s ON s.id = p.session_id
    WHERE j.tracked = 1 AND p.submitted_at >= ? AND p.submitted_at < ? ORDER BY p.submitted_at`)
    .all(new Date(start).toISOString(), new Date(end).toISOString()).filter((row) => isCounted(row, settings)).map((row) => promptView(row, settings, now));
  return { date, prompts_count: cell?.prompts ?? 0, ms: cell?.ms ?? 0, projects: cell?.projects ?? [], hours: dayHours(db, { date, now }), prompts };
}

export function promptView(row, settings, now = Date.now()) {
  const { intervals, estimated } = workOf(row, settings.idle_cap_minutes * MINUTE, now);
  return { id: row.id, project_id: row.project_id, session_id: row.session_id, agent: row.agent, submitted_at: row.submitted_at, ended_at: row.ended_at,
    ms: total(intervals), estimated, open: !row.ended_at, kind: row.kind, command: row.command, args: row.args, text: row.text,
    has_attachment: Boolean(row.has_attachment) };
}

export function projectList(db, { all = false, now = Date.now() } = {}) {
  const settings = getSettings(db);
  const projects = db.prepare(`SELECT * FROM projects ${all ? '' : 'WHERE tracked = 1'}`).all();
  const agents = new Map(db.prepare(`SELECT project_id, agent FROM sessions ORDER BY started_at`).all().map((s) => [s.project_id, s.agent]));
  const totals = new Map();
  for (const { id } of projects) totals.set(id, { prompts: 0, intervals: [], estimated: false, last: null });
  const rows = all ? projects.flatMap(({ id }) => load(db, { projectId: id })) : load(db);
  for (const row of rows) {
    const target = totals.get(row.project_id);
    const { intervals, estimated } = workOf(row, settings.idle_cap_minutes * MINUTE, now);
    if (isCounted(row, settings)) target.prompts++;
    target.intervals.push(...intervals);
    target.estimated ||= estimated;
    const last = row.ended_at ?? row.submitted_at;
    if (!target.last || last > target.last) target.last = last;
  }
  return projects.map((p) => {
    const t = totals.get(p.id);
    return { id: p.id, name: p.name, path: p.path, hue: p.hue, tracked: Boolean(p.tracked), agent: agents.get(p.id) ?? 'claude',
      prompts: t.prompts, ms: total(t.intervals), estimated: t.estimated, last_at: t.last, state: null };
  });
}

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Prompts d'un projet, ou de tous les projets suivis, du plus ancien au plus récent.
 * from et to : jours inclus. `commands` ajoute les commandes sans texte, sinon non comptées.
 */
export function projectPrompts(db, { projectId, from, to, q, commands = false, now = Date.now() }) {
  const settings = getSettings(db);
  const boundary = settings.day_boundary_hour;
  const start = from ? new Date(dayRange(from, boundary)[0]).toISOString() : '';
  const end = to ? new Date(dayRange(to, boundary)[1]).toISOString() : '9';
  const words = q ? plain(q.trim()) : '';
  return db.prepare(`SELECT p.*, s.agent, j.name AS project, j.path AS project_path FROM prompts p JOIN projects j ON j.id = p.project_id JOIN sessions s ON s.id = p.session_id
    WHERE ${projectId ? 'p.project_id = :projectId' : 'j.tracked = 1'} AND p.submitted_at >= :start AND p.submitted_at < :end ORDER BY p.submitted_at, p.id`)
    .all({ start, end, ...(projectId && { projectId }) })
    .filter((row) => (commands || isCounted(row, settings)) && (!words || plain(row.text).includes(words)))
    .map((row) => ({ ...promptView(row, settings, now), project: row.project, project_path: row.project_path }));
}

/** Une page d'historique, du plus récent au plus ancien, avec le total de chaque jour affiché. */
/** Une page de prompts, du plus récent au plus ancien. Une page trop loin renvoie la dernière. */
export function promptPage(db, { projectId, from, to, q, page: asked = 1, limit = 20, now = Date.now() }) {
  const boundary = getSettings(db).day_boundary_hour;
  const found = projectPrompts(db, { projectId, from, to, q, now }).reverse();
  const pages = Math.max(1, Math.ceil(found.length / limit));
  const page = Math.min(asked, pages);
  const prompts = found.slice((page - 1) * limit, page * limit).map(({ project, project_path, ...p }) => ({ ...p, date: dayKey(Date.parse(p.submitted_at), boundary) }));
  const days = prompts.length ? activity(db, { from: prompts.at(-1).date, to: prompts[0].date, projectId, now }) : [];
  return { matching: found.length, page, pages, prompts, days: days.map(({ date, prompts: n, ms }) => ({ date, prompts: n, ms })) };
}

const PERIODS = { d7: 6, d30: 29 };
/** Premier jour des périodes proposées dans les filtres et l'export. */
export function periodStarts(today) {
  const [y, m, d] = today.split('-').map(Number);
  const back = (n) => dayKey(new Date(y, m - 1, d - n, 12).getTime());
  return { d7: back(PERIODS.d7), d30: back(PERIODS.d30), year: `${y}-01-01`, all: null };
}

/** Compteurs d'une fiche. null si le projet n'existe pas. */
export function projectDetail(db, id, now = Date.now()) {
  const project = projectList(db, { all: true, now }).find((p) => p.id === id);
  if (!project) return null;
  const settings = getSettings(db);
  const today = dayKey(now, settings.day_boundary_hour);
  const all = projectPrompts(db, { projectId: id, now });
  const first = all[0] ? dayKey(Date.parse(all[0].submitted_at), settings.day_boundary_hour) : null;
  const cells = first ? activity(db, { from: first, to: today, projectId: id, now }) : [];
  const since = (start) => cells.reduce((n, c) => (!start || c.date >= start ? n + c.prompts : n), 0);
  const starts = periodStarts(today);
  const [y, m, d] = today.split('-').map(Number);
  const monday = dayKey(new Date(y, m - 1, d - ((new Date(y, m - 1, d).getDay() + 6) % 7), 12).getTime());
  const { n: sessions } = db.prepare('SELECT count(DISTINCT session_id) AS n FROM prompts WHERE project_id = ?').get(id);
  return { ...project, today, first_day: first, last_day: cells.at(-1)?.date ?? null, active_days: cells.length, week_prompts: since(monday), sessions,
    first_prompt: all.find((p) => p.kind === 'prompt')?.text ?? all[0]?.text ?? null,
    periods: Object.entries(starts).map(([key, from]) => ({ id: key, from, count: since(from) })) };
}

/** Années où au moins un prompt a été saisi, de la plus récente à la plus ancienne. */
export function activeYears(db) {
  const row = db.prepare(`SELECT min(submitted_at) AS first FROM prompts p JOIN projects j ON j.id = p.project_id WHERE j.tracked = 1`).get();
  const current = new Date().getFullYear();
  const first = row.first ? new Date(row.first).getFullYear() : current;
  return Array.from({ length: Math.max(1, current - first + 1) }, (_, i) => current - i);
}
