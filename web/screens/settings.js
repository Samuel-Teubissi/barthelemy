// Réglages : projets, langue et comptage, brain et CLI, hooks.
import { api } from '../lib/api.js';
import { html, patch, settled } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { notify, openOverlay } from '../lib/notify.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { modal } from '../components/modal.js';
import { pageFoot, paged } from '../components/pagination.js';
import { projectSetting } from '../components/project-setting.js';
import { segmented } from '../components/segmented.js';
import { select } from '../components/select.js';
import { skeleton } from '../components/skeleton.js';
import { statusBadge } from '../components/status-badge.js';
import { toggle } from '../components/switch.js';
import { HOOKS, brainField, changeHooks, cliField, cliResult, installedCount, isInstalled, testCli } from './setup-parts.js';
import { failed, failure, listen, retry } from './shared.js';

const LANGS = ['fr', 'en'];
const PAUSES = [5, 10, 15, 30, 45, 60, 120];
const DAY_STARTS = [0, 1, 2, 3, 4, 5, 6];
/** Une valeur réglée hors de la liste (par l'API) reste affichée. */
const choices = (list, current, label) => [...new Set([...list, current])].sort((a, b) => a - b).map((n) => [n, label(n)]);

export function settings({ main, setLanguage, shareProjects }) {
  let data = null;
  let test = null;
  let page = 1;
  let testing = false;
  let switching = null; // valeur demandée pour le démarrage avec Windows, le temps que Windows réponde
  let broken = false;
  let alive = true;
  let turn = 0;

  async function refresh() {
    const mine = ++turn;
    if (!data && !broken) patch(main, html`${Array.from({ length: 3 }, () => html`<section class="panel">${skeleton({ kind: 'lines' })}</section>`)}`);
    try {
      const [values, projects, setup] = await Promise.all([api('settings'), api('projects?all=1'), api('setup')]);
      if (!alive || mine !== turn) return;
      data = { values, projects, setup };
      broken = false;
      shareProjects(projects.filter((p) => p.tracked));
      draw();
    } catch (error) {
      if (!alive || mine !== turn) return;
      broken = true;
      data = null;
      patch(main, failure(error));
    }
  }

  const part = (name, content) => patch(main.querySelector(`[data-part="${name}"]`), content);

  // Chaque morceau est redessiné seul : une réponse du serveur ne remplace jamais le bouton
  // sur lequel on clique, ni un autre champ en cours de saisie.
  function draw() {
    patch(main, html`<h1 class="screen__title">${t('Réglages')}</h1>
<section class="panel" aria-labelledby="r-projets"><div class="panel__head"><h2 class="panel__title" id="r-projets">${t('Projets')}</h2><span class="panel__source">${t('un projet exclu n’apparaît plus, ses prompts restent enregistrés')}</span></div><div data-part="projects"></div></section>
<div class="duo"><section class="panel" aria-labelledby="r-general"><h2 class="panel__title" id="r-general">${t('Langue, comptage et démarrage')}</h2><div class="part" data-part="general"></div></section>
<section class="panel" aria-labelledby="r-chemins"><h2 class="panel__title" id="r-chemins">${t('Brain et CLI')}</h2><div data-part="brain"></div><div data-part="cli"></div><div class="setting__row" data-part="test"></div></section></div>
<section class="panel" aria-labelledby="r-hooks" data-part="hooks"></section>`);
    part('projects', projectsPart());
    part('general', generalPart());
    part('brain', brainField({ dir: data.values.brain_dir, status: data.setup.brain, help: t('Les fiches projet sont lues dans le sous-dossier projects.') }));
    part('cli', cliField({ label: t('Chemin du CLI Claude (facultatif)'), path: data.values.cli_path, found: data.setup.cli.path, help: t('Nécessaire pour « Générer le nouvel état ».') }));
    part('test', testPart());
    part('hooks', hooksPart());
  }

  function projectsPart() {
    if (!data.projects.length) return html`<p class="prompts__empty">${t('Aucun projet suivi pour l’instant')}</p>`;
    const shown = paged(data.projects.toSorted((a, b) => b.tracked - a.tracked || a.name.localeCompare(b.name)), page);
    page = shown.page;
    return html`${shown.items.map(({ id, name, hue, path, tracked }) => projectSetting({ id, name, hue, path, tracked }))}${pageFoot(shown, t('Pages des projets'))}`;
  }

  function showPage(number) {
    page = number;
    part('projects', projectsPart());
    main.querySelector('.pager [aria-current]')?.focus({ preventScroll: true, focusVisible: false });
  }

  function generalPart() {
    const v = data.values;
    const setting = (control, help) => html`<div class="setting">${control}<span class="field-help">${help}</span></div>`;
    return html`${setting(html`<span class="field-label">${t('Langue de l’interface')}</span>${segmented({ name: 'lang', options: ['Français', 'English'], selected: LANGS.indexOf(v.lang), label: t('Langue de l’interface') })}`, t('Tes prompts et tes fiches restent dans leur langue d’origine.'))}
${setting(toggle({ name: 'count_slash_commands', label: t('Compter les commandes sans texte'), on: v.count_slash_commands }), t('Si désactivé, /brain-update seul ne compte pas. Une commande suivie d’un texte compte toujours comme un prompt.'))}
${setting(select({ name: 'idle_cap_minutes', fieldLabel: t('Pause la plus longue comptée'), value: v.idle_cap_minutes, options: choices(PAUSES, v.idle_cap_minutes, (n) => `${n} min`) }), t('Au-delà, un silence dans une session est retiré du temps passé, qui devient « estimé ».'))}
${setting(select({ name: 'day_boundary_hour', fieldLabel: t('Début de la journée'), value: v.day_boundary_hour, options: choices(DAY_STARTS, v.day_boundary_hour, (n) => `${n} h`) }), t('Le travail fait avant cette heure compte pour la veille.'))}
${setting(toggle({ name: 'mask_secrets', label: t('Masquer les secrets dans les exports'), on: v.mask_secrets }), t('Clés, jetons et mots de passe repérés sont remplacés par des points.'))}
${data.setup.autostart !== null && setting(toggle({ name: 'autostart', label: t('Démarrer avec Windows'), on: switching ?? data.setup.autostart, state: switching === null ? 'default' : 'disabled' }), t('Barthélemy démarre sans fenêtre à l’ouverture de ta session.'))}`;
  }

  const testPart = () => html`${button({ variant: 'secondary', size: 'sm', label: t('Tester la connexion'), action: 'test', state: testing ? 'loading' : 'default' })}${cliResult(test)}`;

  function hooksPart() {
    const { hooks } = data.setup;
    const count = installedCount(hooks);
    const label = count === HOOKS.length ? t('Réinstaller les hooks') : count ? t('Réparer les hooks') : t('Installer les hooks');
    return html`<div class="panel__head"><h2 class="panel__title" id="r-hooks">${t('Hooks de Claude Code')}</h2>${hooks && html`<div class="screen__tools">${count > 0 && button({ variant: 'ghost', size: 'sm', label: t('Désinstaller'), action: 'uninstall' })}${button({ variant: 'secondary', size: 'sm', icon: 'refresh', label, action: 'install' })}</div>`}</div>
${hooks ? html`<ul class="hooks">${HOOKS.map(([event, text]) => html`<li class="hook"><span class="mono hook__name">${event}</span><span class="hook__desc">${t(text)}</span>${isInstalled(hooks, event) ? statusBadge({ kind: 'ok', label: t('Installé') }) : statusBadge({ kind: 'error', label: t('Manquant') })}</li>`)}</ul>`
    : alert({ title: t('Réglages de Claude Code illisibles'), text: t('Le fichier {file} contient une erreur. Corrige-le, puis réessaie : Barthélemy n’y touche pas.', { file: data.setup.hooks_file }), label: t('Réessayer'), action: 'retry' })}
<div class="panel__foot"><span>${t('Premier lancement à refaire ?')}</span>${button({ variant: 'ghost', size: 'sm', label: t('Relancer l’assistant'), href: '#/demarrage' })}</div>`;
  }

  /** Après un refus, les composants ont déjà changé d'aspect : on redessine tout. */
  const refuse = (error) => { failed(error); patch(main, ''); if (data) draw(); };

  async function save(name, value) {
    try {
      data.values = await api('settings', { method: 'PUT', body: { [name]: value } });
      if (name === 'lang') setLanguage(value);
      notify('success', t(name === 'lang' ? 'Langue enregistrée' : 'Réglage enregistré'));
      await settled(main);
      refresh();
    } catch (error) { refuse(error); }
  }

  async function setAutostart(on) {
    if (switching !== null) return;
    switching = on;
    await settled(main);
    if (alive && data) part('general', generalPart());
    try {
      const { autostart } = await api('autostart', { method: 'POST', body: { on } });
      if (data) data.setup.autostart = autostart;
      notify('success', t('Réglage enregistré'));
    } catch (error) { failed(error); }
    switching = null;
    if (alive && data) part('general', generalPart());
  }

  async function changeProject({ id, patch: change }) {
    try {
      const { name } = await api(`projects/${id}`, { method: 'PATCH', body: change });
      const title = 'hue' in change ? 'Couleur enregistrée' : 'name' in change ? 'Nom enregistré' : change.tracked ? 'Projet suivi' : 'Projet exclu';
      notify('success', t(title), name);
      await settled(main);
      refresh();
    } catch (error) { refuse(error); }
  }

  function confirmHooks(action) {
    const file = data.setup.hooks_file;
    const install = action === 'install';
    openOverlay(modal(install
      ? { title: t('Installer les hooks'), text: t('Barthélemy va ajouter quatre hooks à {file}. Tes réglages et tes autres hooks sont conservés, et une copie du fichier est faite avant.', { file }), primary: t('Installer') }
      : { title: t('Désinstaller les hooks'), text: t('Barthélemy va retirer ses hooks de {file} et ne notera plus tes prompts. Tes autres hooks et ton historique sont conservés.', { file }), primary: t('Désinstaller'), danger: true }))
      .addEventListener('b-confirm', async () => {
        try {
          const { hooks } = await changeHooks(action);
          notify('success', install ? t('Hooks installés') : t('Hooks retirés'), t('{n} sur {total} en place.', { n: installedCount(hooks), total: HOOKS.length }));
          refresh();
        } catch (error) { failed(error); }
      });
  }

  async function runTest() {
    if (testing) return;
    testing = true;
    test = null;
    part('test', testPart());
    try { test = await testCli(); } catch (error) { failed(error); }
    testing = false;
    if (alive && data) part('test', testPart());
  }

  const stop = listen(main, {
    click: (_, event) => {
      const target = event.target.closest('[data-action]');
      const action = target?.dataset.action;
      if (action === 'page') showPage(Number(target.value));
      if (action === 'install' || action === 'uninstall') confirmHooks(action);
      if (action === 'test') runTest();
      if (action === 'retry') { broken = false; retry(refresh, () => broken); }
    },
    change: (_, event) => {
      const { name, value } = event.target;
      if (!['brain_dir', 'cli_path'].includes(name)) return;
      test = null;
      save(name, value.trim());
    },
    'b-segment': ({ value }) => save('lang', LANGS[value]),
    'b-switch': ({ name, value }) => (name === 'autostart' ? setAutostart(value) : save(name, value)),
    'b-select': ({ name, value }) => save(name, value),
    'b-project-change': changeProject,
  });

  return { refresh, destroy: () => { alive = false; stop(); } };
}
