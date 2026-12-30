import { define, html } from '../lib/component.js';
import { icon } from './icon.js';

/** Champ de recherche ; émet l'événement natif « input ». */
export const searchField = define('b-search-field', ({ placeholder, value = '', shortcut, size = 'md', state = 'default', help, attributes }) => {
  const error = state === 'error';
  return html`<div class="field-wrap"><label class="field${size === 'sm' && ' field--sm'}${state !== 'default' && ` is-${state}`}">${icon({ icon: 'search' })}<input type="search" placeholder="${placeholder}" value="${value}" aria-label="${placeholder}" autocomplete="off" spellcheck="false"${state === 'disabled' && html` disabled`}${error && html` aria-invalid="true"`}${attributes}>${shortcut && state !== 'disabled' && html`<span class="field__kbd" aria-hidden="true">${shortcut}</span>`}</label>
${error && html`<span class="field-help is-error">${icon({ icon: 'alert', size: 'sm' })}${help}</span>`}</div>`;
});
