import { Component, define, html } from '../lib/component.js';

/** options : [libellé, …] ; émet b-segment { value: index }. */
class Segmented extends Component {
  actions = { pick: (target) => this.#pick(Number(target.value)) };
  mounted() {
    this.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const { options, selected = 0 } = this.props;
      this.#pick((selected + step + options.length) % options.length);
      this.querySelector('[aria-checked="true"]').focus();
    });
  }
  #pick(index) {
    if (index === (this.props.selected ?? 0)) return;
    this.props.selected = index;
    this.update();
    this.emit('b-segment', { value: index });
  }
  render({ options, selected = 0, label, state = 'default' }) {
    const other = selected === 0 ? 1 : 0;
    return html`<div class="seg${state === 'disabled' && ' is-disabled'}" role="radiogroup" aria-label="${label}">${options.map((option, i) =>
      html`<button type="button" role="radio" class="seg__item${i === selected && ' is-selected'}${state === 'hover' && i === other && ' is-hover'}${state === 'focus' && i === selected && ' is-focus'}" aria-checked="${String(i === selected)}" tabindex="${i === selected ? 0 : -1}" data-action="pick" value="${i}"${state === 'disabled' && html` disabled`}>${option}</button>`)}</div>`;
  }
}
export const segmented = define('b-segmented', Segmented);
