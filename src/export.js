// Export de l'historique en Markdown, JSON, texte ou CSV.
import { getSettings } from './settings.js';
import { maskSecrets } from './secrets.js';
import { dayKey, projectPrompts } from './stats.js';

export const FORMATS = { md: 'text/markdown', json: 'application/json', txt: 'text/plain', csv: 'text/csv' };
const TEXT = {
  fr: { history: 'Historique des prompts', prompts: 'prompts', exported: 'exporté le', session: 'Session de', estimated: 'estimé', masked: 'secrets masqués' },
  en: { history: 'Prompt history', prompts: 'prompts', exported: 'exported on', session: 'Session at', estimated: 'estimated', masked: 'secrets masked' },
};
const pad = (n) => String(n).padStart(2, '0');
const time = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function preciseDuration(ms) {
  const seconds = Math.round(ms / 1000);
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return h ? `${h} h ${pad(m)}` : m ? `${m} min ${pad(s)} s` : `${s} s`;
}

/** Un tableur exécute une cellule qui commence par = + - @ : l'apostrophe l'en empêche. */
const cell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

const WRITERS = {
  md({ title, rows, count, words, boundary, single, mask, at }) {
    const out = [`# ${title}`, '', `${count} ${words.prompts} · ${words.exported} ${at.slice(0, 10)}${mask ? ` · ${words.masked}` : ''}`];
    let day;
    let session;
    for (const p of rows) {
      const key = dayKey(Date.parse(p.submitted_at), boundary);
      if (key !== day) { out.push('', `## ${key}`); day = key; session = undefined; }
      if (p.session_id !== session) {
        out.push('', `### ${words.session} ${time(p.submitted_at)}${single ? '' : ` · ${p.project}`}`, '');
        session = p.session_id;
      }
      out.push(`- **${time(p.submitted_at)}** (${preciseDuration(p.ms)}${p.estimated ? `, ${words.estimated}` : ''}) ${p.text.trim().replace(/\r?\n/g, '\n  ')}`);
    }
    return out.join('\n') + '\n';
  },
  json: ({ rows, project, filters, at }) => JSON.stringify({ app: 'barthelemy', version: 1, exported_at: at, project, filters,
    prompts: rows.map(({ project: name, project_path, session_id, agent, submitted_at, ended_at, ms, estimated, kind, command, text }) =>
      ({ project: name, project_path, session_id, agent, submitted_at, ended_at, duration_ms: ms, estimated, kind, command, text })) }, null, 2) + '\n',
  txt: ({ rows, single }) => rows.map((p) => {
    const d = new Date(p.submitted_at);
    return `[${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time(p.submitted_at)}]${single ? '' : ` ${p.project} ·`} ${p.text.trim()}\n`;
  }).join('\n'),
  // La marque d'ordre des octets fait lire les accents correctement par Excel.
  csv: ({ rows }) => '\uFEFF' + [['project', 'session_id', 'agent', 'submitted_at', 'ended_at', 'duration_ms', 'estimated', 'kind', 'command', 'text'],
    ...rows.map((p) => [p.project, p.session_id, p.agent, p.submitted_at, p.ended_at, p.ms, p.estimated ? 1 : 0, p.kind, p.command, p.text])].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n',
};

export const slug = (name) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projet';

/**
 * Renvoie { content, type, filename, count }. Sans `project`, tous les projets suivis.
 * `limit` ne garde que les premiers prompts (aperçu).
 */
export function exportHistory(db, { project, format, from, to, mask, commands = false, limit, now = Date.now() }) {
  const settings = getSettings(db);
  const masked = mask ?? settings.mask_secrets;
  const all = projectPrompts(db, { projectId: project?.id, from, to, commands, now });
  const rows = (limit ? all.slice(0, limit) : all).map((p) => (masked ? { ...p, text: maskSecrets(p.text) } : p));
  const words = TEXT[settings.lang];
  const single = Boolean(project);
  const content = WRITERS[format]({ rows, count: all.length, words, single, mask: masked, boundary: settings.day_boundary_hour, at: new Date(now).toISOString(),
    title: project?.name ?? words.history, project: project ? { name: project.name, path: project.path } : null,
    filters: { from: from ?? null, to: to ?? null, commands, masked } });
  const range = from && from === to ? `-${from}` : '';
  return { content, type: `${FORMATS[format]}; charset=utf-8`, filename: `barthelemy${single ? `-${slug(project.name)}` : ''}${range}.${format}`, count: all.length };
}
