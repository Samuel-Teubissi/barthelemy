import { define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { statusBadge } from './status-badge.js';

/** state : default | loading | empty. hue : teinte du projet dont parle la tuile. */
export const statTile = define('b-stat-tile', ({ label, value, meta, hue, estimate = false, state = 'default' }) => {
  const loading = state === 'loading';
  const empty = state === 'empty';
  return html`<div class="stat${empty && ' is-empty'}"${loading && html` aria-busy="true"`}${hue !== undefined && html` data-project style="--project-hue: ${hueVar(hue)}"`}><span class="stat__label"><span>${label}</span>${estimate && !loading && statusBadge({ kind: 'estimate' })}</span>
${loading ? html`<span class="skeleton skeleton--value skeleton--md"></span><span class="skeleton skeleton--line skeleton--sm"></span>`
    : html`<span class="stat__value"${hue !== undefined && html` title="${value}"`}>${empty ? '—' : value}</span><span class="stat__meta">${empty ? meta ?? t('Aucune donnée pour l’instant') : meta}</span>`}</div>`;
});
