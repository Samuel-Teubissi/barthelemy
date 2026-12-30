import { define, html } from '../lib/component.js';
import { button } from './button.js';
import { loader } from './loader.js';

/** variant : empty | error. primary et secondary : { label, icon, href | action }. */
export const emptyState = define('b-empty-state', ({ variant = 'empty', title, text, primary, secondary }) =>
  html`<div class="empty${variant === 'error' && ' is-error'}"><span class="empty__mark">${loader({ size: 'lg', decorative: true })}</span>
<h3 class="empty__title">${title}</h3><p class="empty__text">${text}</p><div class="empty__actions">${secondary && button({ variant: 'secondary', ...secondary })}${primary && button({ variant: 'primary', icon: 'chevron-right', ...primary })}</div></div>`);
