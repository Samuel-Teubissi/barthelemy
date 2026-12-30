// Fiche d'un projet : compteurs, contexte, état d'avancement, graphe et historique.
import { api } from '../lib/api.js';
import { html, hueVar, patch } from '../lib/component.js';
import { ago, clock, duration, fromKey, longDate, number, plural, prompts, shortDate, toKey } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { copyText, notify, openOverlay } from '../lib/notify.js';
import { agentBadge } from '../components/agent-badge.js';
import { breadcrumb } from '../components/breadcrumb.js';
import { button } from '../components/button.js';
import { contextBlock } from '../components/context-block.js';
import { generationModal } from '../components/generation-modal.js';
import { emptyState } from '../components/empty-state.js';
import { icon } from '../components/icon.js';
import { PAGE_SIZE, pagination } from '../components/pagination.js';
import { projectDot } from '../components/project-dot.js';
import { promptModal } from '../components/prompt-modal.js';
import { promptRow } from '../components/prompt-row.js';
import { searchField } from '../components/search-field.js';
import { select } from '../components/select.js';
import { skeleton } from '../components/skeleton.js';
import { statTile } from '../components/stat-tile.js';
import { stateBlock } from '../components/state-block.js';
import { yearGraph } from '../components/year-graph.js';
import { alerts, failed, failure, graphCells, listen, monthLabels, openDay, openExport, promptProps, reimport, retry, summary, yearRange } from './shared.js';

const SEARCH_DELAY_MS = 200;
const PERIODS = { d7: '7 derniers jours', d30: '30 derniers jours', year: 'Cette année', all: 'Tout l’historique' };
const POLL_MS = 400;
const BRAIN_COMMAND = '/brain-update';

export function project({ main, shareProjects }, id) {
  const state = { year: null, q: '', period: 'all', page: 1 };
  let data = null;
  let history = null;
  let broken = false;
  let alive = true;
  let turn = 0;
  let searching;

  const lines = html`<section class="panel">${skeleton({ kind: 'lines' })}</section>`;
  const loading = html`${lines}<div class="cards">${lines}${lines}${lines}</div><section class="panel">${skeleton({ kind: 'graph' })}</section><section class="panel">${Array.from({ length: 4 }, () => skeleton({ kind: 'row' }))}</section>`;

  function loadHistory(detail) {
    const from = detail.periods.find((p) => p.id === state.period).from;
    return api(`projects/${id}/prompts?${new URLSearchParams({ q: state.q, page: state.page, limit: PAGE_SIZE, ...(from && { from }) })}`);
  }

  async function refresh() {
    const mine = ++turn;
    if (!data && !broken) patch(main, loading);
    try {
      const [detail, list, problems, settings] = await Promise.all([api(`projects/${id}`), api('projects?all=1'), api('alerts'), api('settings')]);
      const today = fromKey(detail.today);
      const year = state.year ?? today.getFullYear();
      const days = yearRange(year, today);
      const [activity, page] = await Promise.all([api(`activity?project=${id}&from=${toKey(days[0])}&to=${toKey(days.at(-1))}`), loadHistory(detail)]);
      if (!alive || mine !== turn) return;
      data = { detail, problems, settings, today, year, days, projects: new Map(list.map((p) => [p.id, p])), cells: new Map(activity.cells.map((c) => [c.date, c])) };
      history = page;
      state.page = page.page;
      broken = false;
      shareProjects(list.filter((p) => p.tracked));
      draw();
    } catch (error) {
      if (!alive || mine !== turn) return;
      broken = true;
      data = null;
      patch(main, failure(error));
    }
  }

  const part = (name, content) => patch(main.querySelector(`[data-part="${name}"]`), content);

  function draw() {
    const { detail, problems } = data;
    const crumbs = breadcrumb({ name: detail.name, hue: detail.hue });
    if (!detail.prompts) {
      return patch(main, html`${crumbs}${emptyState({ title: t('Aucun prompt pour ce projet'), text: t('Le projet est suivi, mais aucune session n’a encore été enregistrée. Lance Claude Code dans son dossier.'),
        primary: { label: t('Retour au tableau de bord'), href: '#/' } })}`);
    }
    patch(main, html`<div class="part" data-part="top"></div><section class="panel" aria-labelledby="titre-activite" data-part="graph"></section>
<section class="panel" aria-labelledby="titre-prompts"><div class="panel__head" data-part="tools"></div><div data-part="history"></div></section>`);
    part('top', html`${crumbs}${alerts(problems)}${headPart(detail)}${tilesPart(detail)}<div class="duo">${contextPart(detail.context)}${statePart(detail)}</div>`);
    part('graph', graphPart());
    part('tools', toolsPart());
    part('history', historyPart());
  }

  const headPart = ({ name, hue, path, last_at: last, agent }) => html`<header class="pfiche__head" data-project style="--project-hue: ${hueVar(hue)}">
<div class="pfiche__id"><h1 class="pfiche__name">${projectDot({})}${name}</h1>
<p class="pfiche__meta"><span class="pfiche__item">${icon({ icon: 'folder' })}<span class="mono">${path}</span></span><span class="pfiche__item">${icon({ icon: 'clock' })}${t('Dernière activité {when}', { when: ago(last) })}</span></p></div>${agentBadge({ agent })}</header>`;

  const tilesPart = (d) => html`<div class="tiles">${statTile({ label: t('Prompts'), value: number(d.prompts), meta: t('+{n} cette semaine', { n: number(d.week_prompts) }) })}
${statTile({ label: t('Temps passé'), value: duration(d.ms), meta: t('depuis le {date}', { date: shortDate(fromKey(d.first_day)) }), estimate: d.estimated })}
${statTile({ label: t('Jours actifs'), value: number(d.active_days), meta: d.last_day === d.today ? t('dernier : aujourd’hui') : t('dernier : {date}', { date: shortDate(fromKey(d.last_day)) }) })}
${statTile({ label: t('Prompts par jour actif'), value: number(Math.round(d.prompts / d.active_days)), meta: t('en moyenne') })}</div>`;

  function contextPart(context) {
    const { kind, source, body, points, updated, first_prompt: first, openable } = context;
    if (kind === 'missing') {
      return emptyState({ title: t('Pas encore de fiche dans le brain'), text: t('Lance /brain-update dans ce projet avec Claude Code : le contexte s’affichera ici.'),
        primary: { label: t('Copier /brain-update'), icon: 'copy', action: 'copy-brain-command' } });
    }
    if (kind === 'lost') {
      return emptyState({ variant: 'error', title: t('Dossier brain introuvable'), text: t('Le dossier indiqué n’existe plus ou a été déplacé. Corrige son chemin dans les réglages.'),
        primary: { label: t('Ouvrir les réglages'), icon: 'settings', href: '#/reglages' } });
    }
    if (kind === 'brain') return contextBlock({ source, body, points, updated: shortDate(fromKey(updated)), openable });
    // Sans brain : le README présente le projet, le premier prompt dit ce qui a été demandé.
    const opening = t('Premier prompt : {text}', { text: first });
    return contextBlock({ source: source ? t('README et premier prompt') : t('premier prompt'), body: body || opening, points: body ? [opening] : [], openable,
      note: t('Aucun brain lié : le contexte vient du projet.') });
  }

  /** Un état déjà enregistré reste affiché même si le CLI a disparu depuis. */
  function statePart({ state: saved, cli }) {
    if (!saved) return stateBlock({ state: cli ? 'none' : 'nocli' });
    const at = new Date(saved.created_at);
    return stateBlock({ state: saved.kind, commits: saved.commits, files: saved.files, prompts: saved.prompts, points: saved.points,
      generated: t('Généré le {date} à {time}', { date: shortDate(at), time: clock(at) }) });
  }

  /** Ce qui a changé depuis le dernier état, pour la fenêtre de génération. */
  function scopeOf({ commits, files, first, step }) {
    const { name } = data.detail;
    // Rien n'est compté avant la fin de l'analyse des changements.
    if (!(step > 1)) return name;
    if (first) return t('{name} · premier état', { name });
    if (commits) return plural(commits, '{name} · {n} commit depuis le dernier état', '{name} · {n} commits depuis le dernier état', { name });
    if (!files) return t('{name} · aucun changement depuis le dernier état', { name });
    return plural(files, '{name} · {n} fichier modifié depuis le dernier état', '{name} · {n} fichiers modifiés depuis le dernier état', { name });
  }

  function openGeneration() {
    const send = (action) => api(`projects/${id}/state`, { method: 'POST', body: { action } });
    const props = (job) => ({ state: job.state === 'error' && ['missing', 'logged_out'].includes(job.code) ? 'nocli' : job.state, step: job.step, scope: scopeOf(job),
      time: `${Math.round((job.ms ?? 0) / 1000)} s`, lines: job.points, message: job.error && t(job.error) });
    const overlay = openOverlay(generationModal(props({ state: 'running', step: 0 })));
    let kept = false;
    const follow = async (ask) => {
      try {
        const job = await ask;
        if (!overlay.isConnected) return;
        // « idle » : le serveur a redémarré et la génération est perdue.
        overlay.props = props(job.state === 'idle' ? { state: 'error', error: 'La génération a été interrompue.' } : job);
        if (job.state === 'running') setTimeout(() => { if (overlay.isConnected) follow(api(`projects/${id}/state`)); }, POLL_MS);
      } catch (error) {
        if (overlay.isConnected) overlay.props = props({ state: 'error', error: error.message });
      }
    };
    overlay.addEventListener('b-retry', () => { overlay.props = props({ state: 'running', step: 0 }); follow(send('generate')); });
    overlay.addEventListener('b-save-state', async () => {
      kept = true;
      try {
        await send('save');
        notify('success', t('État enregistré'), data?.detail.name);
        if (alive) refresh();
      } catch (error) { failed(error); }
    });
    // « Annuler », « Ignorer » ou Échap : l'état précédent reste en place.
    overlay.addEventListener('closed', () => { if (!kept) send('cancel').catch(() => { /* serveur éteint : rien à annuler */ }); });
    follow(send('generate'));
  }

  function graphPart() {
    const { detail, days, cells, year, today, projects } = data;
    const total = [...cells.values()].reduce((n, c) => (c.date.startsWith(String(year)) ? n + c.prompts : n), 0);
    const firstYear = fromKey(detail.first_day).getFullYear();
    const years = Array.from({ length: today.getFullYear() - firstYear + 1 }, (_, i) => today.getFullYear() - i);
    return html`<div class="panel__head"><h2 class="panel__title" id="titre-activite">${plural(total, '{n} prompt sur ce projet en {year}', '{n} prompts sur ce projet en {year}', { year })}</h2>
<div class="screen__tools"><span class="panel__source">${t('survole une case pour le détail')}</span>${years.length > 1 && select({ name: 'year', size: 'sm', label: t('Année du graphe'), value: year, options: years.map((y) => [y, String(y)]) })}</div></div>
<div class="mini-graph">${yearGraph({ name: 'graph', cells: graphCells(days, cells, projects), months: monthLabels(days), today: days.findIndex((d) => toKey(d) === detail.today) })}</div>`;
  }

  const toolsPart = () => html`<h2 class="panel__title" id="titre-prompts">${t('Historique des prompts')}</h2><div class="screen__tools prompts__tools">${searchField({ size: 'sm', placeholder: t('Rechercher dans les prompts'), value: state.q })}
${select({ name: 'period', size: 'sm', icon: 'calendar', label: t('Période'), value: state.period, options: ['all', 'd7', 'd30', 'year'].map((key) => [key, t(PERIODS[key])]) })}${button({ variant: 'secondary', size: 'sm', icon: 'download', label: t('Exporter'), action: 'export' })}</div>`;

  function historyPart() {
    if (!history.prompts.length) return html`<p class="prompts__empty">${t('Aucun prompt ne correspond à cette recherche sur cette période.')}</p>`;
    const totals = new Map(history.days.map((d) => [d.date, d]));
    const first = (history.page - 1) * PAGE_SIZE + 1;
    const groups = Map.groupBy(history.prompts, (p) => p.date);
    return html`${[...groups].map(([date, rows]) => html`<div class="prompts__group"><h3 class="prompts__day"><span>${longDate(fromKey(date))}</span><span class="panel__source">${summary(totals.get(date)?.prompts ?? rows.length, totals.get(date)?.ms ?? 0)}</span></h3>
${rows.map((p) => promptRow({ id: p.id, time: clock(new Date(p.submitted_at)), duration: p.open ? t('en cours') : duration(p.ms), command: p.args ? p.command : null, text: p.args || p.text }))}</div>`)}
<div class="panel__foot"><span role="status">${t('{first} à {last} sur {total}', { first: number(first), last: number(first + history.prompts.length - 1), total: prompts(history.matching) })}</span>${history.pages > 1 && pagination({ page: history.page, pages: history.pages, label: t('Pages de l’historique') })}</div>`;
  }

  /** Recharge seulement l'historique : la recherche garde le champ et le curseur. */
  async function reload() {
    const wanted = () => JSON.stringify([state.q, state.period, state.page]);
    const asked = wanted();
    try {
      const page = await loadHistory(data.detail);
      if (!alive || !data || asked !== wanted()) return;
      history = page;
      state.page = page.page;
      part('history', historyPart());
    } catch (error) {
      failed(error);
    }
  }

  async function showPage(page) {
    state.page = page;
    await reload();
    if (!alive || !data) return;
    // Le nouveau début de liste doit être visible, et le clavier rester sur la page affichée.
    main.querySelector('.pager [aria-current]')?.focus({ preventScroll: true, focusVisible: false });
    const panel = main.querySelector('[data-part="history"]').closest('.panel');
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView();
  }

  const promptOf = (target) => history.prompts.find((p) => p.id === Number(target.value));
  const actions = {
    'prompt-copy': (target) => copyText(promptOf(target).text, t('Prompt copié'), data.detail.name),
    'prompt-full': (target) => openOverlay(promptModal(promptProps(promptOf(target), data.detail))),
    'copy-brain-command': () => copyText(BRAIN_COMMAND, t('Commande copiée'), BRAIN_COMMAND),
    'open-sheet': () => api(`projects/${id}/open-sheet`, { method: 'POST' }).then(() => notify('success', t('Fiche ouverte'), t('Dans l’application associée aux fichiers Markdown.')), failed),
    export: () => openExport({ projectId: id, scope: data.detail.name, slug: data.detail.slug, mask: data.settings.mask_secrets, period: state.period,
      periods: data.detail.periods.map((p) => ({ ...p, label: t(PERIODS[p.id]) })) }),
    page: (target) => showPage(Number(target.value)),
    generate: openGeneration,
    reimport,
    retry: () => { broken = false; retry(refresh, () => broken); },
  };

  const stop = listen(main, {
    click: (_, event) => { const target = event.target.closest('[data-action]'); actions[target?.dataset.action]?.(target); },
    input: (_, event) => {
      if (event.target.type !== 'search') return;
      clearTimeout(searching);
      state.q = event.target.value;
      searching = setTimeout(() => { state.page = 1; reload(); }, SEARCH_DELAY_MS);
    },
    'b-select': ({ name, value }) => { if (name === 'year') { state.year = value; refresh(); } else { state.period = value; state.page = 1; reload(); } },
    'b-day': async ({ value }) => {
      try {
        openDay({ daily: await api(`days/${toKey(data.days[value])}`), projects: data.projects, settings: data.settings });
      } catch (error) { failed(error); }
    },
  });

  return { refresh, destroy: () => { alive = false; clearTimeout(searching); stop(); } };
}
