// Nombres, durées et dates dans la langue de l'interface.
import { getLang, t } from './i18n.js';

const locale = () => (getLang() === 'en' ? 'en-GB' : 'fr-FR');
const MINUTE = 60_000;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n) => String(n).padStart(2, '0');

export const number = (n) => n.toLocaleString(locale());
export const plural = (n, one, many, values = {}) => t(n < 2 ? one : many, { n: number(n), ...values });
export const prompts = (n) => plural(n, '{n} prompt', '{n} prompts');

export function duration(ms) {
  if (ms > 0 && ms < MINUTE) return '< 1 min';
  const minutes = Math.round(ms / MINUTE);
  return minutes < 60 ? `${minutes} min` : `${number(Math.floor(minutes / 60))} h ${pad(minutes % 60)}`;
}

/** Date locale depuis une clé AAAA-MM-JJ, à midi pour éviter les changements d'heure. */
export const fromKey = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const toKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
/** Lundi = 0. */
export const weekday = (date) => (date.getDay() + 6) % 7;

export const longDate = (date) => capital(new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date).replace(',', ''));
export const shortDate = (date) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
export const monthName = (date) => new Intl.DateTimeFormat(locale(), { month: 'short' }).format(date);
export const clock = (date) => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(date);

export function ago(iso, now = Date.now()) {
  if (!iso) return '—';
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE);
  if (minutes < 1) return t('à l’instant');
  if (minutes < 60) return t('il y a {time}', { time: `${minutes} min` });
  if (minutes < 24 * 60) return t('il y a {time}', { time: `${Math.floor(minutes / 60)} h` });
  if (minutes < 30 * 24 * 60) return t('il y a {time}', { time: t('{n} j', { n: Math.floor(minutes / 1440) }) });
  return shortDate(new Date(iso));
}

export const AGENTS = { claude: 'Claude Code', cursor: 'Cursor', codex: 'Codex', gemini: 'Gemini CLI' };
export const agentName = (id) => AGENTS[id] ?? id;
