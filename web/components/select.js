import { Component, define, html } from '../lib/component.js';
import { keepInView } from '../lib/popup.js';
import { icon as iconOf } from './icon.js';

/** Liste déroulante. options : [[valeur, libellé], …] ; émet b-select { value }. */
class Select extends Component {
  state = { open: false };
  actions = {
    toggle: () => this.#open(!this.state.open),
    pick: (target) => {
      const [value] = this.props.options[Number(target.value)];
      const changed = value !== this.props.value;
      this.props.value = value;
      this.#open(false);
      if (changed) this.emit('b-select', { value });
    },
  };
  mounted() {
    this.addEventListener('focusout', (event) => { if (this.state.open && event.relatedTarget && !this.contains(event.relatedTarget)) this.setState({ open: false }); });
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.state.open) { event.preventDefault(); event.stopPropagation(); return this.#open(false); }
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      if (!this.state.open) return this.#open(true);
      const items = [...this.querySelectorAll('[role="option"]')];
      items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    });
    this.outside = (event) => { if (this.state.open && !this.contains(event.target)) this.setState({ open: false }); };
    document.addEventListener('pointerdown', this.outside);
  }
  update() {
    super.update();
    keepInView(this.querySelector('.select__list'));
  }
  disconnectedCallback() { document.removeEventListener('pointerdown', this.outside); }
  #open(open) {
    this.setState({ open });
    const target = this.querySelector(open ? '[aria-selected="true"]' : '.select');
    target?.focus({ preventScroll: true });
    // Liste raccourcie : le choix courant doit y être visible.
    if (open) target?.scrollIntoView({ block: 'nearest' });
  }
  render({ options = [], value, label, fieldLabel, icon, size = 'md', state = 'default', help }) {
    const open = this.state.open || state === 'open';
    const error = state === 'error';
    return html`<div class="field-wrap select-wrap">${fieldLabel && html`<span class="field-label">${fieldLabel}</span>`}
<button type="button" class="field select${size === 'sm' && ' field--sm'}${open ? ' is-open' : state !== 'default' && ` is-${state}`}" data-action="toggle" aria-haspopup="listbox" aria-expanded="${String(open)}"${(label ?? fieldLabel) && html` aria-label="${label ?? fieldLabel} : ${options.find(([v]) => v === value)?.[1]}"`}${state === 'disabled' && html` disabled`}>${icon && iconOf({ icon })}<span class="select__value">${options.find(([v]) => v === value)?.[1]}</span>${iconOf({ icon: open ? 'chevron-up' : 'chevron-down' })}</button>
${this.state.open && html`<div class="menu select__list" role="listbox" aria-label="${label ?? fieldLabel}">${options.map(([v, text], i) => html`<button type="button" role="option" class="menu__item" aria-selected="${String(v === value)}" data-action="pick" value="${i}"><span class="menu__text">${text}</span><span class="select__check${v !== value && ' is-hidden'}">${iconOf({ icon: 'check', size: 'sm' })}</span></button>`)}</div>`}
${error && html`<span class="field-help is-error">${iconOf({ icon: 'alert', size: 'sm' })}${help}</span>`}</div>`;
  }
}
export const select = define('b-select', Select);
