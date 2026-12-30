import { define, html, hueVar } from '../lib/component.js';
import { projectDot } from './project-dot.js';

/** rows : [{ name, hue, prompts, time }], textes déjà formatés. */
export const dayTooltip = define('b-day-tooltip', ({ date, total, rows = [] }) => html`<div class="tooltip daytip" role="tooltip"><span class="tooltip__title">${date}</span><span class="tooltip__meta">${total}</span>
${rows.length > 0 && html`<div class="daytip__list">${rows.map((r) => html`<div class="daytip__row" data-project style="--project-hue: ${hueVar(r.hue)}">${projectDot({})}<span class="daytip__name">${r.name}</span><span class="daytip__num">${r.prompts}</span><span class="daytip__num">${r.time}</span></div>`)}</div>`}</div>`);
