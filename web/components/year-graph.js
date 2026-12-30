import { Component, define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { keepInView } from '../lib/popup.js';
import { cell } from './cell.js';
import { dayTooltip } from './day-tooltip.js';

const DAYS = ['Lun', '', 'Mer', '', 'Ven', '', ''];
/** Au-delà de cette semaine, l'info-bulle s'ouvre vers la gauche. */
const FLIP = 30;

/**
 * Graphe annuel. cells : [{ level, hue, label, tip }] du lundi au dimanche ; months : [{ col, label }].
 * Émet b-day { value: index } au clic. L'info-bulle est posée sans redessiner la grille.
 */
class YearGraph extends Component {
  mounted() {
    const over = (event) => this.#tip(event.target.closest('[data-index]'));
    this.addEventListener('mouseover', over);
    this.addEventListener('mouseleave', () => this.#tip(null));
    this.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) over(event); });
    this.addEventListener('focusout', () => this.#tip(null));
    this.addEventListener('click', (event) => {
      const target = event.target.closest('[data-index]');
      if (target) this.emit('b-day', { value: Number(target.dataset.index) });
    });
    // Une seule case dans l'ordre de tabulation ; les flèches parcourent les jours et les semaines.
    this.addEventListener('keydown', (event) => {
      const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
      const from = event.target.closest('[data-index]');
      if (!step || !from) return;
      event.preventDefault();
      const next = this.querySelector(`[data-index="${Number(from.dataset.index) + step}"]`);
      if (!next) return;
      from.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }
  update() {
    super.update();
    const buttons = this.querySelectorAll('[data-index]');
    for (const button of buttons) button.tabIndex = -1;
    if (buttons.length) (this.querySelector('.is-selected') ?? buttons[buttons.length - 1]).tabIndex = 0;
  }
  #tip(target) {
    const index = target ? Number(target.dataset.index) : -1;
    if (index === this.tipIndex) return;
    this.tipIndex = index;
    this.querySelector('.yg__tip')?.remove();
    const tip = this.props.cells[index]?.tip;
    if (!tip) return;
    const col = Math.floor(index / 7);
    this.firstElementChild.insertAdjacentHTML('beforeend', String(html`<div class="yg__tip${col > FLIP && ' yg__tip--left'}" style="--tip-col: ${col}; --tip-row: ${index % 7}">${dayTooltip(tip)}</div>`));
    keepInView(this.querySelector('.yg__tip'), { flip: false });
  }
  render({ cells, months, selected = -1, today = -1 }) {
    this.tipIndex = -1;
    return html`<div class="yg"><div class="yg__months" aria-hidden="true">${months.map((m) => html`<span class="yg__month" style="--col: ${m.col + 1}">${m.label}</span>`)}</div>
<div class="yg__days" aria-hidden="true">${DAYS.map((d) => html`<span>${d && t(d)}</span>`)}</div>
<div class="yg__grid" role="group" aria-label="${t('Prompts par jour sur un an')}">${cells.map((c, index) => cell({ ...c, index, today: index === today, state: index === selected ? 'selected' : 'default' }))}</div></div>`;
  }
}
export const yearGraph = define('b-year-graph', YearGraph);
