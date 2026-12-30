import { define, html } from '../lib/component.js';
import { icon as iconOf } from './icon.js';
import { loader } from './loader.js';

/** variant : primary | secondary | ghost | danger. state : default | hover | focus | active | disabled | loading. */
export const button = define('b-button', ({ variant = 'primary', size = 'md', state = 'default', label, icon, iconOnly = false, href, action, value }) => {
  const cls = ['btn', `btn--${variant}`, size === 'sm' && 'btn--sm', iconOnly && 'btn--icon', ['hover', 'focus', 'active', 'loading'].includes(state) && `is-${state}`].filter(Boolean).join(' ');
  const loading = state === 'loading';
  const glyph = loading ? loader({ decorative: true }) : icon && iconOf({ icon });
  if (href) return html`<a href="${href}" class="${cls}">${glyph}<span>${label}</span></a>`;
  return html`<button type="button" class="${cls}"${state === 'disabled' && html` disabled`}${loading && html` aria-busy="true"`}${iconOnly && html` aria-label="${label}" title="${label}"`}${action && html` data-action="${action}"`}${value !== undefined && html` value="${value}"`}>${glyph}${!iconOnly && html`<span>${label}</span>`}</button>`;
});
