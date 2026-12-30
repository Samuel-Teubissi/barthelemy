import { define, html, hueVar } from '../lib/component.js';

/** Pastille de couleur. Décorative si `label` est absent. */
export const projectDot = define('b-project-dot', ({ hue, label }) =>
  html`<span class="dot${hue === 'multi' && ' dot--multi'}"${hue !== undefined && html` data-project style="--project-hue: ${hueVar(hue)}"`}${label ? html` role="img" aria-label="${label}"` : html` aria-hidden="true"`}></span>`);
