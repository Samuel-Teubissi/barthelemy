import { define, html, hueVar } from '../lib/component.js';
import { icon } from './icon.js';
import { projectDot } from './project-dot.js';

/** items : [{ label, hint, icon | hue, href | action, state }]. `role` : menu | listbox. */
export const menu = define('b-menu', ({ label, title = label, items = [], role = 'menu', id, className = '' }) =>
  html`<div class="menu ${className}" role="${role}" aria-label="${label}"${id && html` id="${id}"`}>${title && html`<span class="menu__label">${title}</span>`}${items.map((item, i) => {
    const content = html`${item.hue !== undefined ? projectDot({ hue: item.hue }) : item.icon && icon({ icon: item.icon })}<span class="menu__text">${item.label}</span>${item.hint && html`<span class="menu__hint">${item.hint}</span>`}`;
    const shared = html`class="menu__item${item.state && ` is-${item.state}`}" role="${role === 'menu' ? 'menuitem' : 'option'}"${id && html` id="${id}-${i}"`}${role === 'listbox' && html` aria-selected="${String(item.state === 'focus')}" tabindex="-1"`}`;
    return item.href ? html`<a href="${item.href}" ${shared}>${content}</a>` : html`<button type="button" ${shared}${item.action && html` data-action="${item.action}"`}${item.state === 'disabled' && html` disabled`}>${content}</button>`;
  })}</div>`);
