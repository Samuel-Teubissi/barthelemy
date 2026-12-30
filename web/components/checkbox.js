import { Component, define, html } from '../lib/component.js';
import { icon } from './icon.js';

class Checkbox extends Component {
  mounted() { this.addEventListener('change', (e) => { this.props.checked = e.target.checked; this.update(); this.emit('b-check', { value: this.props.checked }); }); }
  render({ label, checked = false, state = 'default' }) {
    return html`<label class="check${checked && ' is-checked'}${state !== 'default' && ` is-${state}`}"><input type="checkbox" class="visually-hidden"${checked && html` checked`}${state === 'disabled' && html` disabled`}>
<span class="check__box" aria-hidden="true">${checked && icon({ icon: 'check', size: 'sm' })}</span><span>${label}</span></label>`;
  }
}
export const checkbox = define('b-checkbox', Checkbox);
