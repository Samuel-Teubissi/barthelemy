import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';

/** items : [{ label, href }]. */
export const nav = define('b-nav', ({ items, current = 0, state = 'default' }) => html`<nav class="nav" aria-label="${t('Navigation principale')}">${items.map(({ label, href }, i) =>
  html`<a href="${href}" class="nav__link${i === current && ' is-current'}${state !== 'default' && i === 1 && ` is-${state}`}"${i === current && html` aria-current="page"`}>${label}</a>`)}</nav>`);
