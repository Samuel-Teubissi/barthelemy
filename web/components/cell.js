import { define, html, hueVar } from '../lib/component.js';

/** Case de contribution. level : 0 à 4 ; hue : teinte ou 'multi'. */
export const cell = define('b-cell', ({ level = 0, hue, state = 'default', today = false, size = 'md', label, index }) => {
  const cls = ['cell', level && `cell--${level}`, level && hue === 'multi' && 'cell--multi', size === 'lg' && 'cell--lg', today && 'cell--today', state !== 'default' && `is-${state}`].filter(Boolean).join(' ');
  return html`<button type="button" class="${cls}" data-project style="--project-hue: ${hueVar(hue)}" aria-label="${label}"${index !== undefined && html` data-index="${index}"`}></button>`;
});
