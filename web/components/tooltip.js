import { define, html } from '../lib/component.js';

export const tooltip = define('b-tooltip', ({ title, text, meta }) =>
  html`<div class="tooltip" role="tooltip"><span class="tooltip__title">${title}</span>${text && html`<span>${text}</span>`}${meta && html`<span class="tooltip__meta">${meta}</span>`}</div>`);
