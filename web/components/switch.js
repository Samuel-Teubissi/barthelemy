import { Component, define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';

class Switch extends Component {
  mounted() { this.addEventListener('change', (e) => this.#flip(e.target)); }
  // Mis à jour sur place : redessiner le composant couperait la glissière.
  #flip({ checked }) {
    this.props.on = checked;
    this.querySelector('.switch').classList.toggle('is-on', checked);
    this.querySelector('input').toggleAttribute('checked', checked);
    this.querySelector('.switch__state').textContent = checked ? t('Activé') : t('Désactivé');
    this.emit('b-switch', { value: checked });
  }
  render({ label, on = false, state = 'default' }) {
    return html`<label class="switch${on && ' is-on'}${state !== 'default' && ` is-${state}`}"><input type="checkbox" role="switch" class="visually-hidden"${on && html` checked`}${state === 'disabled' && html` disabled`}>
<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span><span>${label}</span><span class="switch__state" aria-hidden="true">${on ? t('Activé') : t('Désactivé')}</span></label>`;
  }
}
export const toggle = define('b-switch', Switch);
