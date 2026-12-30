import { define, html } from '../lib/component.js';
import { button } from './button.js';
import { icon } from './icon.js';

/** variant : danger | warning. */
export const alert = define('b-alert', ({ variant = 'danger', title, text, label, action, href }) =>
  html`<div class="alert${variant === 'warning' && ' alert--warning'}" role="alert">${icon({ icon: 'alert' })}<div class="alert__body"><strong class="alert__title">${title}</strong><span class="alert__text">${text}</span></div>${label && button({ variant: 'secondary', size: 'sm', label, action, href })}</div>`);
