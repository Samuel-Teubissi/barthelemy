// Premier lancement : hooks, historique, brain, CLI. Chaque étape peut être passée.
import { api } from '../lib/api.js';
import { html, patch } from '../lib/component.js';
import { number, plural, prompts } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { notify } from '../lib/notify.js';
import { button } from '../components/button.js';
import { logo } from '../components/logo.js';
import { progressCells } from '../components/progress-cells.js';
import { stepper } from '../components/stepper.js';
import { HOOKS, brainField, changeHooks, cliField, cliResult, installedCount, isInstalled, testCli } from './setup-parts.js';
import { failed, failure, listen, retry } from './shared.js';

const STEPS = ['Hooks', 'Historique', 'Brain', 'CLI'];

export function wizard({ main }) {
  let step = 0;
  let data = null;
  let test = null;
  let busy = false;
  let broken = false;
  let alive = true;
  let turn = 0;

  async function refresh() {
    const mine = ++turn;
    try {
      const [values, setup, history] = await Promise.all([api('settings'), api('setup'), api('import')]);
      if (!alive || mine !== turn) return;
      data = { values, setup, history };
      broken = false;
      draw();
    } catch (error) {
      if (!alive || mine !== turn) return;
      broken = true;
      data = null;
      patch(main, failure(error));
    }
  }

  function draw() {
    patch(main, html`${logo({})}<div data-part="steps"></div><section class="panel wizard__panel"><div class="part" data-part="step"></div><div class="wizard__foot" data-part="foot"></div></section>`);
    const part = (name, content) => patch(main.querySelector(`[data-part="${name}"]`), content);
    part('steps', stepper({ steps: STEPS.map((s) => t(s)), current: step }));
    part('step', [hooksStep, historyStep, brainStep, cliStep][step]());
    part('foot', html`<div>${step > 0 && button({ variant: 'ghost', icon: 'chevron-left', label: t('Retour'), action: 'back' })}</div><div class="setting__row">${step < STEPS.length - 1
      ? html`${button({ variant: 'ghost', label: t('Passer'), action: 'next' })}${button({ label: t('Continuer'), action: 'next' })}` : button({ icon: 'check', label: t('Terminer'), href: '#/' })}</div>`);
  }

  function hooksStep() {
    const { hooks, hooks_file: file } = data.setup;
    const all = installedCount(hooks) === HOOKS.length;
    return html`<h1 class="screen__title">${t('Installer les hooks')}</h1><p class="wizard__text">${t('Barthélemy ajoute quatre hooks à Claude Code pour noter tes sessions. Tes réglages existants sont conservés et une copie est faite avant.')}</p>
<ul class="hooks">${HOOKS.map(([event, , text]) => html`<li class="hook"><span class="mono hook__name">${event}</span><span class="hook__desc">${t(text)}</span><span class="panel__source">${isInstalled(hooks, event) ? t('✓ installé') : t('à installer')}</span></li>`)}</ul>
<span class="field-help">${hooks ? t('Fichier modifié : {file}', { file }) : t('Le fichier {file} contient une erreur. Corrige-le, puis réessaie : Barthélemy n’y touche pas.', { file })}</span>
<div class="setting__row">${button({ variant: 'secondary', icon: all ? 'check' : 'plus', label: all ? t('Hooks installés') : t('Installer les hooks'), action: 'install', state: busy ? 'loading' : all || !hooks ? 'disabled' : 'default' })}</div>`;
  }

  function historyStep() {
    const { transcripts } = data.setup;
    const { running, last, error } = data.history;
    const finished = Boolean(last) && !running && !error;
    const value = finished ? 100 : last?.files ? (last.done * 100) / last.files : 0;
    const status = error ? t('L’import s’est arrêté : {message}', { message: error })
      : last ? t('Sessions lues : {done} sur {files} · {prompts} de plus', { done: number(last.done), files: number(last.files), prompts: prompts(last.prompts) }) : t('Rien n’a encore été importé pendant cette session.');
    return html`<h1 class="screen__title">${t('Importer ton historique')}</h1><p class="wizard__text">${transcripts
      ? html`${plural(transcripts, '{n} session de Claude Code trouvée.', '{n} sessions de Claude Code trouvées.')} ${t('L’import se fait sur ta machine, rien n’est envoyé.')}`
      : t('Aucune session de Claude Code sur cette machine pour l’instant : il n’y a rien à importer.')}</p>
${transcripts > 0 && html`${progressCells({ value, label: t('Import de l’historique') })}<span class="panel__source" role="status">${status}</span>
<div class="setting__row">${button({ variant: 'secondary', icon: finished ? 'check' : 'download', label: running ? t('Import en cours…') : finished ? t('Import terminé') : t('Lancer l’import'), action: 'import', state: running ? 'loading' : 'default' })}</div>`}`;
  }

  const brainStep = () => html`<h1 class="screen__title">${t('Lier le brain')}</h1><p class="wizard__text">${t('Indique le dossier de tes fiches projet en Markdown : elles alimentent le bloc « Contexte ».')} ${t('Sans brain, le contexte vient du README et du premier prompt.')}</p>
${brainField({ dir: data.values.brain_dir, status: data.setup.brain, help: t('Facultatif.') })}`;

  const cliStep = () => html`<h1 class="screen__title">${t('Connecter le CLI (facultatif)')}</h1><p class="wizard__text">${t('Le CLI Claude sert à générer l’état d’avancement d’un projet. Tu peux le faire plus tard dans les Réglages.')}</p>
${cliField({ label: t('Chemin du CLI Claude'), path: data.values.cli_path, found: data.setup.cli.path, help: t('Aucun CLI trouvé : indique son chemin.') })}
<div class="setting__row">${button({ variant: 'secondary', label: t('Tester la connexion'), action: 'test', state: busy ? 'loading' : 'default' })}${cliResult(test)}</div>`;

  /** Lance une action en montrant le bouton occupé. */
  async function during(run) {
    if (busy) return;
    busy = true;
    draw();
    try { await run(); } catch (error) { failed(error); }
    busy = false;
    if (alive) await refresh();
  }

  const actions = {
    back: () => { step -= 1; draw(); },
    next: () => { step += 1; draw(); },
    install: () => during(() => changeHooks('install')),
    import: () => api('import', { method: 'POST' }).then(refresh, failed),
    test: () => during(async () => { test = null; test = await testCli(); }),
    retry: () => { broken = false; retry(refresh, () => broken); },
  };

  const stop = listen(main, {
    click: (_, event) => actions[event.target.closest('[data-action]')?.dataset.action]?.(),
    change: async (_, event) => {
      const { name, value } = event.target;
      try {
        await api('settings', { method: 'PUT', body: { [name]: value.trim() } });
        test = null;
        notify('success', t('Réglage enregistré'));
        await refresh();
      } catch (error) { failed(error); }
    },
  });

  return { refresh, destroy: () => { alive = false; stop(); } };
}
