import { Component, define, html } from '../lib/component.js';

/** options : [{ label, count }] ; émet b-tab { value: index }. */
class Tabs extends Component {
  actions = { pick: (target) => { this.props.selected = Number(target.value); this.update(); this.emit('b-tab', { value: this.props.selected }); } };
  render({ options, selected = 0, state = 'default' }) {
    return html`<div class="tabs" role="tablist">${options.map(({ label, count }, i) => html`<button type="button" role="tab" class="tab${i === selected && ' is-selected'}${['hover', 'focus'].includes(state) && i === 1 && ` is-${state}`}${state === 'disabled' && i === options.length - 1 && ' is-disabled'}" aria-selected="${String(i === selected)}" data-action="pick" value="${i}">${label}${count !== undefined && html`<span class="tab__count">${count}</span>`}</button>`)}</div>`;
  }
}
export const tabs = define('b-tabs', Tabs);
