import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';

const bar = (...names) => html`<span class="skeleton ${names.map((n) => `skeleton--${n}`).join(' ')}"></span>`;
/** Contenu d'une carte en chargement, partagé avec project-card. */
export const cardSkeleton = html`<div class="pcard__head">${bar('dot')}${bar('title', 'md')}</div>${bar('line', 'lg')}${bar('block')}${bar('line', 'xs')}`;
const KINDS = {
  lines: html`${bar('title', 'sm')}${bar('line')}${bar('line', 'lg')}${bar('line', 'md')}`,
  card: html`<div class="pcard">${cardSkeleton}</div>`,
  graph: html`${bar('line', 'xs')}${bar('graph')}`,
  row: html`<div class="skeleton-row">${bar('line')}<span class="skeleton-stack">${bar('line')}${bar('line', 'lg')}</span></div>`,
};
/** kind : lines | card | graph | row. */
export const skeleton = define('b-skeleton', ({ kind = 'lines' }) => html`<div class="skeleton-stack" aria-busy="true" aria-label="${t('Chargement')}">${KINDS[kind]}</div>`);
