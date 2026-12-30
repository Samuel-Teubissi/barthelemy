import { define, html } from '../lib/component.js';

const COUNT = 30;
export const progressCells = define('b-progress-cells', ({ value = 0, label }) => {
  const percent = Math.round(Math.max(0, Math.min(100, value)));
  return html`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${label}">${Array.from({ length: COUNT }, (_, i) => html`<span class="progress__cell${i < Math.round((percent * COUNT) / 100) && ' is-on'}"></span>`)}</div>`;
});
