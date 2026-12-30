import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { statusBadge } from './status-badge.js';

/** state : default | loading | empty. */
export const statTile = define('b-stat-tile', ({ label, value, meta, estimate = false, state = 'default' }) => {
  const loading = state === 'loading';
  const empty = state === 'empty';
  return html`<div class="stat${empty && ' is-empty'}"${loading && html` aria-busy="true"`}><span class="stat__label"><span>${label}</span>${estimate && !loading && statusBadge({ kind: 'estimate' })}</span>
${loading ? html`<span class="skeleton skeleton--value skeleton--md"></span><span class="skeleton skeleton--line skeleton--sm"></span>`
    : html`<span class="stat__value">${empty ? '—' : value}</span><span class="stat__meta">${empty ? t('Aucune donnée pour l’instant') : meta}</span>`}</div>`;
});
