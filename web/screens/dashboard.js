// Tableau de bord : graphe annuel, jour choisi, cartes des projets.
import { html, patch } from '../lib/component.js';
import { api } from '../lib/api.js';
import { ago, addDays, duration, fromKey, number, plural, prompts, shortDate, toKey, weekday } from '../lib/format.js';
import { getLang, t } from '../lib/i18n.js';
import { openOverlay } from '../lib/notify.js';
import { between, recap } from '../lib/recap.js';
import { button } from '../components/button.js';
import { dayBand } from '../components/day-band.js';
import { emptyState } from '../components/empty-state.js';
import { legend } from '../components/legend.js';
import { loader } from '../components/loader.js';
import { pageFoot, paged } from '../components/pagination.js';
import { projectCard } from '../components/project-card.js';
import { segmented } from '../components/segmented.js';
import { select } from '../components/select.js';
import { skeleton } from '../components/skeleton.js';
import { statTile } from '../components/stat-tile.js';
import { timePanel } from '../components/time-panel.js';
import { yearGraph } from '../components/year-graph.js';
import { SCALE_HUE, alerts, dayTitle, dayTotal, failure, graphCells, hourCells, listen, monthLabels, openDay, projectHref, reimport, retry, summary, todayOf, yearRange } from './shared.js';

const LEGEND_PROJECTS = 8;
const DAY_LOADING_MS = 900;
const SORTS = [
  { label: 'Dernière activité', by: (a, b) => (a.last_at ?? '').localeCompare(b.last_at ?? '') },
  { label: 'Prompts', by: (a, b) => a.prompts - b.prompts },
  { label: 'Temps passé', by: (a, b) => a.ms - b.ms },
  { label: 'Nom', by: (a, b) => a.name.localeCompare(b.name, getLang()), rising: true },
];

export function dashboard({ main, shareProjects }) {
  const state = { year: null, day: null, sort: 0, rising: false, page: 1 };
  let data = null;
  let daily = null;
  let failed = false;
  let alive = true;
  let turn = 0;

  const loading = html`<section class="panel">${skeleton({ kind: 'graph' })}</section><section class="panel">${skeleton({ kind: 'lines' })}</section><div class="cards">${Array.from({ length: 6 }, () => skeleton({ kind: 'card' }))}</div>`;

  async function refresh() {
    const mine = ++turn;
    if (!data && !failed) patch(main, loading);
    try {
      const settings = await api('settings');
      const today = todayOf(settings);
      const year = state.year ?? today.getFullYear();
      const days = yearRange(year, today);
      const [list, activity, problems] = await Promise.all([api('projects'), api(`activity?from=${toKey(days[0])}&to=${toKey(days.at(-1))}`), api('alerts')]);
      const cells = new Map(activity.cells.map((c) => [c.date, c]));
      // Au départ : aujourd'hui s'il est actif, sinon le dernier jour actif, sinon le dernier jour affiché.
      const day = state.day ?? (cells.has(toKey(today)) ? toKey(today) : activity.cells.at(-1)?.date ?? toKey(days.at(-1)));
      const detail = await api(`days/${day}`);
      if (!alive || mine !== turn) return;
      data = { settings, problems, today, year, days, list, projects: new Map(list.map((p) => [p.id, p])), cells, years: [...new Set([today.getFullYear(), ...activity.years])].sort((a, b) => b - a) };
      daily = detail;
      state.day = day;
      failed = false;
      shareProjects(list);
      draw();
    } catch (error) {
      if (!alive || mine !== turn) return;
      failed = true;
      data = null;
      patch(main, failure(error));
    }
  }

  function draw() {
    if (!data.list.length) {
      return patch(main, emptyState({ title: t('Aucun projet suivi pour l’instant'), text: t('Installe les hooks et importe ton historique : Barthélemy retrouvera tes projets et tes prompts.'),
        primary: { label: t('Lancer le premier lancement'), href: '#/demarrage' } }));
    }
    patch(main, html`<div class="part" data-part="alerts"></div><section class="panel recap" aria-labelledby="titre-recap" data-part="recap"></section><section class="panel" aria-labelledby="titre-graphe" data-part="graph"></section><section class="panel" aria-labelledby="titre-jour" data-part="day"></section>
<div class="panel__head" data-part="tools"></div><div class="cards" data-part="cards"></div><div class="part" data-part="pages"></div>`);
    const part = (name, content) => patch(main.querySelector(`[data-part="${name}"]`), content);
    part('alerts', alerts(data.problems));
    part('graph', graphPart());
    part('recap', recapPart());
    part('day', dayPart());
    part('tools', toolsPart());
    drawCards();
  }

  function drawCards() {
    const sorted = [...data.list].sort(SORTS[state.sort].by);
    if (!state.rising) sorted.reverse();
    const shown = paged(sorted, state.page);
    state.page = shown.page;
    patch(main.querySelector('[data-part="cards"]'), cardsPart(shown.items));
    patch(main.querySelector('[data-part="pages"]'), pageFoot(shown, t('Pages des projets')));
  }

  function showPage(page) {
    state.page = page;
    drawCards();
    main.querySelector('.pager [aria-current]')?.focus({ preventScroll: true, focusVisible: false });
    const tools = main.querySelector('[data-part="tools"]');
    if (tools.getBoundingClientRect().top < 0) tools.scrollIntoView();
  }

  function graphPart() {
    const { days, cells, year, years, today, projects } = data;
    const shown = graphCells(days, cells, projects);
    const ofYear = [...cells.values()].filter((c) => c.date.startsWith(String(year)));
    const weight = new Map();
    for (const c of cells.values()) for (const p of c.projects) weight.set(p.id, (weight.get(p.id) ?? 0) + p.prompts);
    const active = [...weight].sort((a, b) => b[1] - a[1]).map(([id]) => projects.get(id)).filter(Boolean);
    return html`<div class="panel__head"><h2 class="screen__title" id="titre-graphe">${t('{prompts} en {year}', { prompts: prompts(ofYear.reduce((n, c) => n + c.prompts, 0)), year })}</h2>${select({ name: 'year', size: 'sm', label: t('Année du graphe'), value: year, options: years.map((y) => [y, String(y)]) })}</div>
<div class="graph-body">${yearGraph({ name: 'graph', cells: shown, months: monthLabels(days), selected: days.findIndex((d) => toKey(d) === state.day), today: days.findIndex((d) => toKey(d) === toKey(today)) })}</div>
<div class="panel__foot">${legend({ scaleHue: SCALE_HUE, projects: active.slice(0, LEGEND_PROJECTS).map(({ name, hue }) => ({ name, hue })), more: Math.max(0, active.length - LEGEND_PROJECTS) })}</div>`;
  }

  function recapPart() {
    const { cells, year, today, projects, list } = data;
    const current = year === today.getFullYear();
    const days = [...cells.values()];
    const r = recap({ cells: days, projects: list, year });
    const head = (tool) => html`<div class="panel__head"><h1 class="panel__title" id="titre-recap">${t('L’essentiel de {year}', { year })}</h1>${tool}</div>`;
    if (!r.activeDays) {
      const meta = t('Aucune activité en {year}', { year });
      return html`${head()}<div class="tiles">${['Prompts', 'Temps passé', 'Jours actifs', 'Projet principal'].map((label) => statTile({ label: t(label), meta, state: 'empty' }))}</div>`;
    }
    // La semaine dernière, du lundi au dimanche, n'a de sens que pour l'année en cours.
    const monday = addDays(today, -weekday(today) - 7);
    const lastWeek = between(days, toKey(monday), toKey(addDays(monday, 6)));
    const meta = (week, all) => (current ? t('{n} la semaine dernière', { n: week }) : t('{n} depuis le début', { n: all }));
    const [top] = r.ranking;
    const leader = projects.get(top.id);
    const marks = [
      r.record && [t('Jour record'), `${shortDate(fromKey(r.record.date))} · ${prompts(r.record.prompts)}`],
      [t('Plus longue série'), plural(r.streak, '{n} jour', '{n} jours')],
      current && [t('7 derniers jours'), duration(between(days, toKey(addDays(today, -6))).ms)],
      [t('Projets actifs'), number(r.activeProjects)],
    ].filter(Boolean);
    return html`${head(button({ variant: 'secondary', size: 'sm', icon: 'clock', label: t('Temps par projet'), action: 'open-times' }))}
<div class="tiles">${statTile({ label: t('Prompts'), value: number(r.prompts), meta: meta(number(lastWeek.prompts), number(r.allPrompts)) })}
${statTile({ label: t('Temps passé'), value: duration(r.ms), meta: meta(duration(lastWeek.ms), duration(r.allMs)), estimate: r.estimated })}
${statTile({ label: t('Jours actifs'), value: number(r.activeDays), meta: t('{time} par jour actif', { time: duration(r.ms / r.activeDays) }) })}
${statTile({ label: t('Projet principal'), value: leader.name, hue: leader.hue, meta: t('{time}, {share} % du temps', { time: duration(top.ms), share: top.share }) })}</div>
<dl class="marks">${marks.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
  }

  /** Tous les projets suivis, du plus long au plus court sur l'année affichée. */
  function openTimes() {
    const { cells, year, projects, list } = data;
    const r = recap({ cells: [...cells.values()], projects: list, year });
    openOverlay(timePanel({ title: t('Temps par projet en {year}', { year }), total: summary(r.prompts, r.ms), projects: r.ranking.map((p) => {
      const { name, hue } = projects.get(p.id);
      return { name, hue, href: projectHref(p.id), time: duration(p.ms), prompts: prompts(p.prompts), share: p.share };
    }) }));
  }

  function dayPart() {
    return html`<div class="panel__head"><h2 class="panel__title" id="titre-jour">${dayTitle(daily)}</h2><div class="screen__tools"><span class="panel__source">${dayTotal(daily)}</span>${button({ variant: 'secondary', size: 'sm', label: t('Détail du jour'), action: 'open-day', state: daily.projects.length ? 'default' : 'disabled' })}</div></div>
${dayBand({ hours: hourCells(daily, data.projects, 'open-day'), label: t('{day}, heure par heure', { day: dayTitle(daily) }) })}`;
  }

  function toolsPart() {
    const count = data.list.length;
    return html`<h2 class="screen__title">${t('Projets')}</h2><div class="screen__tools"><span class="panel__source">${plural(count, '{n} projet suivi · trier par', '{n} projets suivis · trier par')}</span>${segmented({ name: 'sort', options: SORTS.map((s) => t(s.label)), selected: state.sort, label: t('Trier les projets') })}${button({ variant: 'secondary', iconOnly: true, icon: state.rising ? 'sort-asc' : 'sort-desc',
      label: state.rising ? t('Ordre ascendant, passer en descendant') : t('Ordre descendant, passer en ascendant'), action: 'toggle-direction' })}</div>`;
  }

  function cardsPart(list) {
    return list.map((p) => projectCard({ name: p.name, hue: p.hue, path: p.path, agent: p.agent ?? 'claude', prompts: number(p.prompts), time: duration(p.ms), estimate: p.estimated,
      last: ago(p.last_at), status: p.state ?? { kind: 'none' }, href: projectHref(p.id) }));
  }

  /** Le logo s'anime sur la section du jour, comme au test de connexion, puis le panneau s'ouvre. */
  function showDay() {
    const section = main.querySelector('[data-part="day"]');
    if (section.querySelector('.day-loading')) return;
    section.insertAdjacentHTML('beforeend', String(html`<div class="day-loading">${loader({ size: 'lg' })}</div>`));
    setTimeout(() => {
      section.querySelector('.day-loading')?.remove();
      // Rien si l'on a quitté l'écran entre-temps.
      if (alive && section.isConnected) openDay({ daily, projects: data.projects, settings: data.settings });
    }, DAY_LOADING_MS);
  }

  const events = {
    'b-day': ({ value }) => { state.day = toKey(data.days[value]); refresh(); },
    'b-select': ({ value }) => { state.year = value; state.day = null; refresh(); },
    'b-segment': ({ value }) => { state.sort = value; state.page = 1; state.rising = Boolean(SORTS[value].rising); draw(); },
    click: (_, event) => {
      const target = event.target.closest('[data-action]');
      const action = target?.dataset.action;
      if (action === 'page') showPage(Number(target.value));
      if (action === 'open-day') showDay();
      if (action === 'open-times') openTimes();
      if (action === 'toggle-direction') { state.rising = !state.rising; state.page = 1; draw(); }
      if (action === 'reimport') reimport();
      if (action === 'retry') { failed = false; retry(refresh, () => failed); }
    },
  };
  const stop = listen(main, events);

  return { refresh, destroy: () => { alive = false; stop(); } };
}
