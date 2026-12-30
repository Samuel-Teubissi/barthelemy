import { define, html } from '../lib/component.js';
import { icon as iconOf } from './icon.js';

/** Champ de texte ; l'écran écoute l'événement natif « change » et lit l'attribut name. */
export const textField = define('b-text-field', ({ name, label, value = '', placeholder = '', help, icon = 'folder', error = false }) => html`<div class="field-wrap"><span class="field-label">${label}</span>
<label class="field field--mono${error && ' is-error'}">${icon && iconOf({ icon })}<input type="text" name="${name}" value="${value}" placeholder="${placeholder}" aria-label="${label}" spellcheck="false"${error && html` aria-invalid="true"`}></label>
${help && html`<span class="field-help${error && ' is-error'}">${error && iconOf({ icon: 'alert', size: 'sm' })}${help}</span>`}</div>`);
