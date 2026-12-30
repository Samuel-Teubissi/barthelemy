import { define, html } from '../lib/component.js';

export const stepper = define('b-stepper', ({ steps, current = 0 }) =>
  html`<ol class="stepper">${steps.map((label, i) => html`<li class="stepper__item${i === current && ' is-current'}${i < current && ' is-done'}"${i === current && html` aria-current="step"`}><span class="stepper__num">${i < current ? '✓' : i + 1}</span><span>${label}</span></li>`)}</ol>`);
