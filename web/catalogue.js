// Page catalogue : chaque composant dans ses états, à comparer à la maquette. Données fictives.
import { html } from './lib/component.js';
import { addDays, monthName, shortDate, weekday } from './lib/format.js';
import { notify, openOverlay } from './lib/notify.js';
import { currentTheme, setTheme } from './lib/theme.js';
import { agentBadge } from './components/agent-badge.js';
import { alert } from './components/alert.js';
import { appHeader } from './components/app-header.js';
import { breadcrumb } from './components/breadcrumb.js';
import { button } from './components/button.js';
import { cell } from './components/cell.js';
import { checkbox } from './components/checkbox.js';
import { contextBlock } from './components/context-block.js';
import { dayBand } from './components/day-band.js';
import { timePanel } from './components/time-panel.js';
import { dayPanel } from './components/day-panel.js';
import { dayTooltip } from './components/day-tooltip.js';
import { emptyState } from './components/empty-state.js';
import { exportModal } from './components/export-modal.js';
import { genIndicator } from './components/gen-indicator.js';
import { generationModal } from './components/generation-modal.js';
import { hourGrid } from './components/hour-grid.js';
import { icon } from './components/icon.js';
import { legend } from './components/legend.js';
import { loader } from './components/loader.js';
import { logo } from './components/logo.js';
import { menu } from './components/menu.js';
import { modal } from './components/modal.js';
import { nav } from './components/nav.js';
import { progressCells } from './components/progress-cells.js';
import { projectCard } from './components/project-card.js';
import { projectChip } from './components/project-chip.js';
import { projectDot } from './components/project-dot.js';
import { projectSetting } from './components/project-setting.js';
import { promptModal } from './components/prompt-modal.js';
import { pagination } from './components/pagination.js';
import { promptRow } from './components/prompt-row.js';
import { searchField } from './components/search-field.js';
import { searchModal } from './components/search-modal.js';
import { segmented } from './components/segmented.js';
import { select } from './components/select.js';
import { skeleton } from './components/skeleton.js';
import { statTile } from './components/stat-tile.js';
import { stateBlock } from './components/state-block.js';
import { statusBadge } from './components/status-badge.js';
import { stepper } from './components/stepper.js';
import { toggle } from './components/switch.js';
import { tabs } from './components/tabs.js';
import { textField } from './components/text-field.js';
import { toast } from './components/toast.js';
import { tooltip } from './components/tooltip.js';
import { yearGraph } from './components/year-graph.js';

const HUES = [245, 42, 292, 200, 18];
const NAMES = ['atelier-api', 'carnet-web', 'outil-photo', 'meteo-locale', 'site-vitrine'];
/** Suite pseudo-aléatoire fixe : la page est identique à chaque ouverture. */
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const some = () => (random() < 0.45 ? { level: 1 + Math.floor(random() * 4), hue: random() < 0.25 ? 'multi' : HUES[Math.floor(random() * HUES.length)] } : { level: 0 });

const today = new Date(2026, 11, 9, 12);
const start = addDays(today, -weekday(today) - 52 * 7);
const year = Array.from({ length: 52 * 7 + weekday(today) + 1 }, (_, i) => {
  const date = addDays(start, i);
  const drawn = some();
  return { ...drawn, label: shortDate(date), tip: { date: shortDate(date), total: drawn.level ? '12 prompts · 1 h 20' : 'Aucune activité', rows: drawn.level ? [{ name: NAMES[0], hue: HUES[0], prompts: '12 prompts', time: '1 h 20' }] : [] } };
});
const months = year.flatMap((_, i) => { const d = addDays(start, i); return d.getDate() === 1 ? [{ col: Math.floor(i / 7), label: monthName(d) }] : []; });
const band = Array.from({ length: 24 }, (_, h) => (h < 8 ? { level: 0 } : some()));

const item = (label, content, fill = true) => html`<div class="cat__item${fill && ' cat__item--fill'}"><span class="cat__label">${label}</span>${content}</div>`;
const grid = (cols, ...items) => html`<div class="cat__grid cat__grid--${cols}">${items}</div>`;
const wrap = (...items) => html`<div class="cat__wrap">${items}</div>`;
const section = (title, content) => html`<section class="cat__section"><h2 class="cat__h2">${title}</h2>${content}</section>`;
const each = (values, render) => values.map((v) => item(v, render(v), false));

const TEXT = 'Ajoute une page de réglages avec le choix du thème, puis écris les tests de la bascule.';
const card = { name: NAMES[0], hue: HUES[0], path: '~/projets/atelier-api', agent: 'claude', prompts: '412', time: '31 h 20', last: 'il y a 2 h', status: { kind: 'stale', commits: 4 }, href: '#' };
const project = { project: NAMES[0], hue: HUES[0] };
const day = { title: 'Mercredi 9 décembre 2026', total: '12 prompts · 1 h 20', hours: band, projects: [{ name: NAMES[0], hue: HUES[0], href: '#', prompts: '12 prompts', time: '1 h 20' }],
  prompts: [{ ...project, time: '09:42', when: '9 déc. 2026 à 09:42', duration: '6 min', text: TEXT }] };
const BUTTON_STATES = ['default', 'hover', 'focus', 'active', 'disabled', 'loading'];
const ICONS = ['alert', 'arrow-up-right', 'book', 'calendar', 'check', 'chevron-down', 'chevron-right', 'chevron-up', 'clock', 'copy', 'download', 'external', 'folder', 'grid', 'info', 'moon', 'refresh', 'search', 'settings', 'sort-asc', 'sort-desc', 'sun', 'terminal', 'x'];

const page = () => html`${appHeader({ current: 0, projects: NAMES.map((name, i) => ({ id: i, name, hue: HUES[i] })) })}<div class="cat">
<header class="cat__head"><p class="cat__eyebrow">Barthélemy</p><h1 class="cat__title">Catalogue des composants</h1><p class="cat__lead">Un composant par fichier de web/components. Toutes les données de cette page sont fictives.</p></header>
${section('Logo, icônes, chargement', html`${wrap(logo(), logo({ size: 'lg' }), loader({}), loader({ size: 'lg' }))}${wrap(...ICONS.map((name) => icon({ icon: name })))}`)}
${section('Boutons', ['primary', 'secondary', 'ghost', 'danger'].map((variant) => grid(6, each(BUTTON_STATES, (state) => button({ variant, state, label: 'Exporter', icon: 'download' })))))}
${section('Pastilles et badges', html`${wrap(...HUES.map((hue, i) => projectChip({ name: NAMES[i], hue })), projectDot({ hue: 'multi' }), agentBadge({}))}${wrap(...['ok', 'stale', 'estimate', 'error', 'none'].map((kind) => statusBadge({ kind, commits: 4 })))}${wrap(...['running', 'done', 'error'].map((state) => genIndicator({ state, time: '12 s' })))}`)}
${section('Cases', html`${wrap(...[0, 1, 2, 3, 4].map((level) => cell({ level, hue: 245, size: 'lg', label: `Niveau ${level}` })), ...[1, 2, 3, 4].map((level) => cell({ level, hue: 'multi', size: 'lg', label: `Plusieurs projets, niveau ${level}` })), ...['hover', 'focus', 'selected'].map((state) => cell({ level: 2, hue: 42, size: 'lg', state, label: state })), cell({ level: 2, hue: 42, size: 'lg', today: true, label: 'Aujourd’hui' }))}`)}
${section('Champs', html`${grid(4, item('Recherche', searchField({ placeholder: 'Rechercher un projet', shortcut: 'Ctrl K' })), item('Recherche, erreur', searchField({ placeholder: 'Rechercher', state: 'error', help: 'Recherche impossible' })), item('Texte', textField({ name: 'a', label: 'Dossier', value: '~/projets', help: 'Dossier de tes projets' })), item('Texte, erreur', textField({ name: 'b', label: 'Dossier', value: '~/absent', help: 'Dossier introuvable', error: true })))}
${grid(4, item('Liste', select({ fieldLabel: 'Période', icon: 'calendar', value: 'a', options: [['a', 'Tout l’historique'], ['b', '30 derniers jours']] })), item('Liste, erreur', select({ value: 'a', state: 'error', help: 'Choix invalide', options: [['a', 'Aucun']] })), item('Case à cocher', html`${checkbox({ label: 'Cochée', checked: true })}${checkbox({ label: 'Non cochée' })}`), item('Interrupteur', html`${toggle({ label: 'Suivi', on: true })}${toggle({ label: 'Suivi' })}`))}
${grid(2, item('Choix segmenté', segmented({ options: ['Dernière activité', 'Prompts', 'Nom'], label: 'Tri' }), false), item('Onglets', tabs({ options: [{ label: 'Prompts', count: 412 }, { label: 'Sessions', count: 38 }] })))}`)}
${section('Navigation', html`${nav({ items: [{ label: 'Tableau de bord', href: '#' }, { label: 'Réglages', href: '#' }] })}${breadcrumb({ name: NAMES[0], hue: HUES[0] })}${stepper({ steps: ['Hooks', 'Brain', 'Import'], current: 1 })}`)}
${section('Graphe annuel', html`<div class="graph-body">${yearGraph({ cells: year, months, selected: year.length - 5, today: year.length - 1 })}</div>${legend({ scaleHue: 245, projects: NAMES.map((name, i) => ({ name, hue: HUES[i] })), more: 3 })}`)}
${section('Heures', html`${dayBand({ hours: band, label: 'Journée' })}${hourGrid({ days: Array.from({ length: 7 }, () => Array.from({ length: 24 }, some)) })}`)}
${section('Info-bulles et menu', wrap(tooltip({ title: 'Temps estimé', text: 'Une pause a été retirée.', meta: '6 min' }), dayTooltip({ date: '9 déc. 2026', total: '12 prompts · 1 h 20', rows: [{ name: NAMES[0], hue: HUES[0], prompts: '12 prompts', time: '1 h 20' }] }), menu({ label: 'Actions', items: [{ label: 'Copier', icon: 'copy', hint: 'Ctrl C' }, { label: 'Exporter', icon: 'download', state: 'hover' }, { label: 'Indisponible', icon: 'x', state: 'disabled' }] })))}
${section('Tuiles', grid(4, statTile({ label: 'Prompts', value: '412', meta: '18 cette semaine' }), statTile({ label: 'Temps passé', value: '31 h 20', meta: 'depuis mars', estimate: true }), statTile({ label: 'Prompts', state: 'loading' }), statTile({ label: 'Prompts', state: 'empty' })))}
${section('Cartes de projet', grid(3, projectCard(card), projectCard({ ...card, state: 'hover', name: NAMES[1], hue: HUES[1], status: { kind: 'ok' }, estimate: true }), projectCard({ ...card, name: NAMES[2], hue: HUES[2], status: { kind: 'none' } }), projectCard({ ...card, state: 'focus' }), projectCard({ state: 'loading' })))}
${section('Lignes de prompt', html`<div>${['default', 'hover', 'focus'].map((state) => promptRow({ id: 1, time: '09:42', duration: '6 min', text: TEXT, state }))}</div>`)}
${section('Pagination', html`<div>${[[1, 3], [5, 9], [9, 9]].map(([page, pages]) => pagination({ page, pages, label: 'Pages' }))}</div>`)}
${section('Contexte et état', html`${grid(2, contextBlock({ source: 'brain · atelier-api.md', body: 'API interne de l’atelier.', points: ['Authentification en place'], updated: '9 déc. 2026' }), contextBlock({ state: 'missing' }), contextBlock({ state: 'error', path: '~/brain' }), contextBlock({ state: 'loading' }))}
${grid(2, stateBlock({ state: 'ok', points: ['Bascule de thème terminée'], generated: 'Généré le 9 déc. 2026' }), stateBlock({ state: 'stale', commits: 4, points: ['Bascule de thème terminée'], generated: 'Généré le 2 déc. 2026' }), stateBlock({ state: 'none' }), stateBlock({ state: 'running', time: '12 s' }), stateBlock({ state: 'nocli' }))}`)}
${section('Alertes, notifications, états vides', html`${alert({ title: 'Import interrompu', text: 'Deux fichiers sont illisibles.', label: 'Relancer', action: 'x' })}${alert({ variant: 'warning', title: 'Dossier brain introuvable', text: 'Vérifie son chemin dans les réglages.', label: 'Ouvrir les réglages', href: '#' })}
${grid(3, ...['success', 'warning', 'danger', 'info', 'loading'].map((variant) => toast({ variant, title: 'Prompt copié', text: NAMES[0] })))}${progressCells({ value: 62, label: 'Import' })}
${grid(2, emptyState({ title: 'Aucun projet suivi pour l’instant', text: 'Installe les hooks et importe ton historique.', primary: { label: 'Commencer', href: '#' } }), emptyState({ variant: 'error', title: 'Serveur injoignable', text: 'Barthélemy ne répond pas.', primary: { label: 'Réessayer', icon: 'refresh' } }))}
${grid(3, skeleton({ kind: 'lines' }), skeleton({ kind: 'card' }), skeleton({ kind: 'row' }))}`)}
${section('Réglage d’un projet', html`<div>${projectSetting({ id: 1, name: NAMES[0], hue: HUES[0], path: '~/projets/atelier-api' })}${projectSetting({ id: 2, name: NAMES[1], hue: 100, path: '~/projets/carnet-web', tracked: false })}</div><p class="cat__note">Le bouton multicolore ouvre le sélecteur de couleur.</p>`)}
${section('Fenêtres', html`${wrap(button({ variant: 'secondary', label: 'Ouvrir le détail d’un jour', action: 'demo-day' }), button({ variant: 'secondary', label: 'Ouvrir le temps par projet', action: 'demo-times' }), button({ variant: 'secondary', label: 'Ouvrir une confirmation', action: 'demo-modal' }), button({ variant: 'secondary', label: 'Afficher une notification', action: 'demo-toast' }))}
${grid(2, modal({ inline: true, title: 'Supprimer l’historique', text: 'Cette action est définitive.', primary: 'Supprimer', danger: true }), searchModal({ inline: true, projects: NAMES.map((name, i) => ({ id: i, name, hue: HUES[i] })) }), promptModal({ inline: true, ...project, when: '9 déc. 2026 à 09:42', duration: '6 min', text: TEXT }),
    exportModal({ inline: true, scope: NAMES[0], slug: NAMES[0], periods: [{ id: 'all', label: 'Tout l’historique', count: 412 }], preview: '# atelier-api' }),
    ...['running', 'done', 'error', 'nocli'].map((state) => generationModal({ inline: true, state, scope: `${NAMES[0]} · 4 commits depuis le dernier état`, step: 1, time: '12 s', lines: ['Bascule de thème terminée'], message: 'Le CLI n’a pas répondu.' })))}`)}
</div>`;

const app = document.querySelector('#app');
app.innerHTML = String(page());
const demos = {
  'demo-times': () => openOverlay(timePanel({ title: 'Temps par projet en 2026', total: '412 prompts · 31 h 20', projects: NAMES.map((name, i) => ({ name, hue: HUES[i], href: '#', time: `${9 - i} h 00`, prompts: `${90 - i * 9} prompts`, share: 28 - i * 3 })) })),
  'demo-day': () => openOverlay(dayPanel(day)),
  'demo-modal': () => openOverlay(modal({ title: 'Supprimer l’historique', text: 'Cette action est définitive.', primary: 'Supprimer', danger: true })),
  'demo-toast': () => notify('success', 'Prompt copié', NAMES[0]),
};
app.addEventListener('click', (event) => demos[event.target.closest('[data-action]')?.dataset.action]?.());
// ?theme=light ouvre directement le thème demandé.
const theme = new URLSearchParams(location.search).get('theme');
if (theme && theme !== currentTheme()) setTheme(theme);
