import { define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { projectDot } from './project-dot.js';

/** projects : [{ name, hue }] ; more : nombre de projets non affichés. */
export const legend = define('b-legend', ({ scaleHue, projects = [], more = 0 }) => html`<div class="legend">
<span class="legend__scale" data-project style="--project-hue: ${hueVar(scaleHue)}"><span>${t('Moins')}</span><span class="cell"></span><span class="cell cell--1"></span><span class="cell cell--2"></span><span class="cell cell--3"></span><span class="cell cell--4"></span><span>${t('Plus')}</span></span>
<span class="legend__projects">${projects.map(({ name, hue }) => html`<span class="legend__item" data-project style="--project-hue: ${hueVar(hue)}">${projectDot({})}${name}</span>`)}${more > 0 && html`<span class="legend__item">${t('+{n} autres', { n: more })}</span>`}<span class="legend__item">${projectDot({ hue: 'multi' })}${t('Plusieurs projets')}</span></span></div>`);
