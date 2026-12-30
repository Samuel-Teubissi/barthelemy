import { define, html, hueVar } from '../lib/component.js';

/** hours : 24 cases { level, hue, label, href | action }. */
export const dayBand = define('b-day-band', ({ hours, label }) => html`<div class="band" role="group" aria-label="${label}"><div class="band__track">${hours.map((h) => {
  const shared = html`class="band__hour${h.level > 0 && ` cell--${h.level}`}${h.level > 0 && h.hue === 'multi' && ' cell--multi'}" data-project style="--project-hue: ${hueVar(h.hue)}"`;
  const named = html`aria-label="${h.label}" title="${h.label}"`;
  if (h.href) return html`<a href="${h.href}" ${shared} ${named}></a>`;
  if (h.action) return html`<button type="button" ${shared} ${named} data-action="${h.action}"></button>`;
  return html`<span ${shared}${h.label && html` role="img" ${named}`}></span>`;
})}</div><div class="band__axis" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div></div>`);
