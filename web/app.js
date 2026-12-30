// Coque de l'application : en-tête permanent, écrans selon l'adresse, mises à jour en direct.
import { html } from './lib/component.js';
import { api } from './lib/api.js';
import { getLang, setLang } from './lib/i18n.js';
import { currentTheme, setTheme } from './lib/theme.js';
import { appHeader } from './components/app-header.js';
import { dashboard } from './screens/dashboard.js';
import { project } from './screens/project.js';
import { settings as settingsScreen } from './screens/settings.js';
import { wizard } from './screens/wizard.js';

const REFRESH_MS = 60_000; // les durées relatives (« il y a 2 h ») vieillissent
const LIVE_DELAY_MS = 150; // regroupe les événements rapprochés

const app = document.querySelector('#app');
app.innerHTML = String(html`${appHeader({ current: 0, projects: [] })}<main class="screen__main"></main>`);
const header = app.firstElementChild;
const main = app.querySelector('main');

/** [adresse, écran, onglet courant de la navigation]. Une adresse inconnue mène au tableau de bord. */
const ROUTES = [
  [/^#?\/?$/, dashboard, 0],
  [/^#\/reglages$/, settingsScreen, 1],
  [/^#\/projets\/(\d+)$/, project, -1],
  [/^#\/demarrage$/, wizard, -1],
  [/./, dashboard, 0],
];

let screen;
let shell = '';

function updateHeader(current, projects) {
  const next = JSON.stringify([current, projects, getLang()]);
  if (next === shell) return;
  shell = next;
  header.props = { current, projects };
}

let current = 0;
let known = [];
const context = {
  main,
  /** Change la langue sans recharger la page. */
  setLanguage(lang) {
    setLang(lang);
    updateHeader(current, known);
    screen.refresh();
  },
  /** Un écran qui vient de lire les projets les partage avec la recherche de l'en-tête. */
  shareProjects(projects) {
    // Les plus récents d'abord : ce sont les premiers proposés.
    known = projects.toSorted((a, b) => (b.last_at ?? '').localeCompare(a.last_at ?? '')).map(({ id, name, hue }) => ({ id, name, hue }));
    updateHeader(current, known);
  },
};

function route() {
  const [pattern, create, tab] = ROUTES.find(([address]) => address.test(location.hash));
  screen?.destroy?.();
  for (const overlay of [...document.querySelector('#overlays').children].reverse()) overlay.close();
  // L'assistant occupe toute la page, sans en-tête.
  app.classList.toggle('wizard', create === wizard);
  main.className = create === wizard ? 'wizard__main' : 'screen__main';
  current = tab;
  updateHeader(current, known);
  screen = create(context, ...location.hash.match(pattern).slice(1));
  screen.refresh();
  scrollTo(0, 0);
}

let pending;
// Sans repousser l'échéance : pendant un import, les événements arrivent en continu.
const refreshSoon = () => { pending ??= setTimeout(() => { pending = undefined; screen?.refresh(); }, LIVE_DELAY_MS); };

addEventListener('hashchange', route);
// Le focus peut être hors de la fenêtre ouverte (clic sur un texte) : Échap la ferme quand même.
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.defaultPrevented) document.querySelector('#overlays').lastElementChild?.close(); });
setInterval(refreshSoon, REFRESH_MS);

const live = new EventSource('/api/stream');
live.addEventListener('change', refreshSoon);
live.addEventListener('import', refreshSoon);
live.addEventListener('open', refreshSoon);
live.addEventListener('error', refreshSoon);

// Les réglages enregistrés l'emportent sur ce que ce navigateur a gardé.
const settings = await api('settings').catch(() => null);
if (settings) {
  if (settings.lang !== getLang()) setLang(settings.lang);
  if (settings.theme !== currentTheme()) { await setTheme(settings.theme); shell = ''; }
}
route();
if (!known.length) api('projects').then(context.shareProjects, () => { /* l'écran affiche déjà l'erreur */ });
