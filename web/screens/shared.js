// Ce que plusieurs écrans partagent : graphe, détail d'un jour, export, alertes et erreurs.
import { Unreachable, api, apiFile } from '../lib/api.js';
import { html } from '../lib/component.js';
import { addDays, clock, duration, fromKey, longDate, monthName, prompts, shortDate, toKey, weekday } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { notify, openOverlay } from '../lib/notify.js';
import { alert } from '../components/alert.js';
import { dayPanel } from '../components/day-panel.js';
import { emptyState } from '../components/empty-state.js';
import { exportModal } from '../components/export-modal.js';

const WEEKS = 53;
const HOUR_MS = 3_600_000;
const PREVIEW_PROMPTS = 3;
const PREVIEW_CHARS = 1200;
export const SCALE_HUE = 245;
export const projectHref = (id) => `#/projets/${id}`;

/** Jour en cours, selon l'heure à laquelle la journée commence. */
export const todayOf = (settings) => fromKey(toKey(new Date(Date.now() - settings.day_boundary_hour * HOUR_MS)));

/** Jours affichés : les 53 dernières semaines, ou l'année passée demandée. */
export function yearRange(year, today) {
  const past = year !== today.getFullYear();
  const first = past ? new Date(year, 0, 1, 12) : addDays(today, -weekday(today) - (WEEKS - 1) * 7);
  const start = addDays(first, -weekday(first));
  const last = past ? new Date(year, 11, 31, 12) : today;
  const days = [];
  for (let day = start; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Étiquettes de mois, posées sur la semaine qui contient le 1er. */
export const monthLabels = (days) => days.flatMap((day, i) => (day.getDate() === 1 ? [{ col: Math.floor(i / 7), label: monthName(day) }] : []));

/** Teinte d'une case : celle du projet, ou le vert réservé s'il y en a plusieurs. */
const hueOf = (list, projects) => (list.length > 1 ? 'multi' : projects.get(list[0]?.id)?.hue ?? SCALE_HUE);
export const summary = (count, ms) => `${prompts(count)} · ${duration(ms)}`;
const rowsOf = (list, projects) => list.map((p) => ({ name: projects.get(p.id)?.name, hue: projects.get(p.id)?.hue, href: projectHref(p.id), prompts: prompts(p.prompts), time: duration(p.ms) }));

/** Cases du graphe. cells : Map jour → activité ; projects : Map id → projet. */
export const graphCells = (days, cells, projects) => days.map((date) => {
  const found = cells.get(toKey(date));
  const label = shortDate(date);
  if (!found) return { level: 0, hue: SCALE_HUE, label: t('{date} : aucune activité', { date: label }), tip: { date: label, total: t('Aucune activité') } };
  return { level: found.level, hue: hueOf(found.projects, projects), label: t('{date} : {total}', { date: label, total: prompts(found.prompts) }),
    tip: { date: label, total: summary(found.prompts, found.ms), rows: rowsOf(found.projects, projects) } };
});

export const dayTitle = (daily) => longDate(fromKey(daily.date));
export const dayTotal = (daily) => (daily.projects.length ? summary(daily.prompts_count, daily.ms) : t('Aucune activité'));
/** Bandeau horaire d'un jour ; `action` : ce que fait une heure à plusieurs projets. */
export const hourCells = (daily, projects, action) => daily.hours.map(({ hour, level, ms, projects: list }) => {
  if (!list.length) return { level: 0 };
  const cell = { level, hue: hueOf(list, projects) };
  if (list.length > 1) return { ...cell, label: t('Plusieurs projets à {hour} h : voir le détail du jour', { hour }), action };
  return { ...cell, href: projectHref(list[0].id), label: t('Voir {name} ({time}, {hour} h)', { name: projects.get(list[0].id)?.name, time: duration(ms), hour }) };
});

/** Prompt tel que l'affichent le détail d'un jour et la fenêtre « Prompt complet ». */
export function promptProps(p, project) {
  const at = new Date(p.submitted_at);
  return { time: clock(at), when: t('{date} à {time}', { date: shortDate(at), time: clock(at) }), project: project?.name, hue: project?.hue,
    duration: p.open ? t('en cours') : duration(p.ms), command: p.command, text: p.text };
}

export function openDay({ daily, projects, settings }) {
  const title = dayTitle(daily);
  openOverlay(dayPanel({ title, total: dayTotal(daily), hours: hourCells(daily, projects), projects: rowsOf(daily.projects, projects),
    prompts: daily.prompts.map((p) => promptProps(p, projects.get(p.project_id))) }))
    .addEventListener('b-export-day', () => openExport({ scope: title, slug: daily.date, mask: settings.mask_secrets,
      periods: [{ id: 'day', label: title, count: daily.prompts.length, from: daily.date, to: daily.date }] }));
}

/** Fenêtre d'export. periods : [{ id, label, count, from, to }] ; sans `projectId`, tous les projets. */
export function openExport({ projectId, scope, slug, mask, periods, period }) {
  const url = (choice, extra = {}) => {
    const { from, to } = periods.find((p) => p.id === choice.period);
    const query = new URLSearchParams({ format: choice.format, mask: choice.mask ? '1' : '0', ...(from && { from }), ...(to && { to }), ...extra });
    return `${projectId ? `projects/${projectId}/` : ''}export?${query}`;
  };
  const overlay = openOverlay(exportModal({ scope, slug, mask, period: period ?? periods.at(-1).id, preview: '', periods: periods.map(({ id, label, count }) => ({ id, label, count })) }));
  let turn = 0;
  const preview = async () => {
    const mine = ++turn;
    let text;
    try {
      const { blob } = await apiFile(url(overlay.choice, { limit: PREVIEW_PROMPTS }));
      text = await blob.text();
    } catch (error) {
      text = t(error.message);
    }
    if (mine !== turn || !overlay.isConnected) return;
    overlay.props = { ...overlay.props, preview: text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text };
  };
  overlay.addEventListener('b-export-change', preview);
  overlay.addEventListener('b-export', async ({ detail }) => {
    try {
      const { blob, filename } = await apiFile(url(detail));
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      overlay.close();
      notify('success', t('Export prêt'), filename);
    } catch (error) {
      failed(error);
    }
  });
  preview();
}

/** Notification d'une action refusée. */
export const failed = (error) => notify('danger', t('Une erreur est survenue'), t(error.message));

/** Bandeaux d'alerte communs au tableau de bord et à la fiche. */
export const alerts = ({ unreadable, brain_lost: lost }) => html`${unreadable > 0 && alert({ title: t('Import de l’historique incomplet'),
  text: unreadable > 1 ? t('{n} fichiers de session sont illisibles. Les autres ont été importés.', { n: unreadable }) : t('1 fichier de session est illisible. Les autres ont été importés.'), label: t('Relancer l’import'), action: 'reimport' })}${lost && alert({ variant: 'warning', title: t('Dossier brain introuvable'),
  text: t('Les fiches projet ne peuvent pas être lues. Vérifie le chemin dans les réglages.'), label: t('Ouvrir les réglages'), href: '#/reglages' })}`;

export const reimport = () => api('import', { method: 'POST' }).then(() => notify('success', t('Import relancé')), failed);

/** Écran d'erreur, avec le bouton « Réessayer » (action retry). */
export function failure(error) {
  if (error.status === 404) return emptyState({ variant: 'error', title: t(error.message), text: t('Il a peut-être été retiré.'), primary: { label: t('Retour au tableau de bord'), href: '#/' } });
  const offline = error instanceof Unreachable;
  return emptyState({ variant: 'error', title: offline ? t('Serveur injoignable') : t('Une erreur est survenue'),
    text: offline ? t('Barthélemy ne répond pas sur localhost. Vérifie qu’il est lancé, puis réessaie. Tes données restent sur ta machine.') : t(error.message),
    primary: { label: t('Réessayer'), icon: 'refresh', action: 'retry' } });
}

export const retry = (refresh, stillFailed) => refresh().then(() => { if (stillFailed()) notify('warning', t('Toujours injoignable'), t('Aucune réponse sur localhost.')); });

/** Branche les événements d'un écran ; renvoie la fonction qui les retire. */
export function listen(main, events) {
  const abort = new AbortController();
  for (const [type, run] of Object.entries(events)) main.addEventListener(type, (event) => run(event.detail, event), { signal: abort.signal });
  return () => abort.abort();
}
