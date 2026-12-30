import { define, html, hueVar } from '../lib/component.js';
import { projectDot } from './project-dot.js';

export const projectChip = define('b-project-chip', ({ name, hue, state = 'default' }) =>
  html`<span class="chip${state === 'hover' && ' is-hover'}" data-project style="--project-hue: ${hueVar(hue)}">${projectDot({})}${name}</span>`);
