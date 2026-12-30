import { define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
/** days : 7 listes de 24 cases { level, hue }. */
export const hourGrid = define('b-hour-grid', ({ days }) => html`<div class="hours" role="img" aria-label="${t('Activité par jour de la semaine et par heure')}"><span></span>${[0, 6, 12, 18].map((h) => html`<span class="hours__h">${h} h</span>`)}
${days.map((hours, i) => html`<span>${t(DAYS[i])}</span>${hours.map(({ level, hue }) => html`<span class="cell${level && ` cell--${level}`}${level > 0 && hue === 'multi' && ' cell--multi'}" data-project style="--project-hue: ${hueVar(hue)}"></span>`)}`)}</div>`);
