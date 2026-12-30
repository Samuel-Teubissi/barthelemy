import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { icon } from './icon.js';
import { loader } from './loader.js';

const ICONS = { success: 'check', warning: 'alert', danger: 'alert', info: 'info' };
/** variant : success | warning | danger | info | loading. */
export const toast = define('b-toast', ({ variant = 'success', title, text }) =>
  html`<div class="toast toast--${variant === 'loading' ? 'info' : variant}" role="status"><span class="toast__icon">${variant === 'loading' ? loader({ decorative: true }) : icon({ icon: ICONS[variant] })}</span>
<span class="toast__body"><span class="toast__title">${title}</span>${text && html`<span class="toast__text">${text}</span>`}</span>${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'x', label: t('Fermer la notification'), action: 'dismiss' })}</div>`);
