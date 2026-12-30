import { define, html } from '../lib/component.js';
import { number } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';

/** Nombre d'éléments par page, pour toutes les listes. */
export const PAGE_SIZE = 10;
/** Découpe une liste déjà chargée ; le numéro demandé est ramené dans les bornes. */
export function paged(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(Math.max(page, 1), pages);
  const start = (current - 1) * PAGE_SIZE;
  return { items: list.slice(start, start + PAGE_SIZE), page: current, pages, start, total: list.length };
}

/** Pied d'une liste découpée par paged() ; rien tant qu'une page suffit. */
export const pageFoot = ({ items, page, pages, start, total }, label) => pages > 1
  && html`<div class="panel__foot"><span role="status">${t('{first} à {last} sur {total}', { first: number(start + 1), last: number(start + items.length), total: number(total) })}</span>${pagination({ page, pages, label })}</div>`;

const GAP = null;
/** Première et dernière page, page courante et ses voisines ; un trou d'une seule page est rempli. */
export function pageList(page, pages) {
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return near.flatMap((n, i) => {
    const missing = i ? n - near[i - 1] - 1 : 0;
    return missing === 0 ? [n] : missing === 1 ? [n - 1, n] : [GAP, n];
  });
}

/** Pages d'une liste. Émet l'action `page`, avec le numéro demandé en valeur. */
export const pagination = define('b-pagination', ({ page, pages, label }) => {
  const step = (icon, text, target) => button({ variant: 'ghost', size: 'sm', iconOnly: true, icon, label: text, action: 'page', value: target, state: target < 1 || target > pages ? 'disabled' : 'default' });
  return html`<nav class="pager" aria-label="${label}">${step('chevron-left', t('Page précédente'), page - 1)}
${pageList(page, pages).map((n) => (n === GAP ? html`<span class="pager__gap" aria-hidden="true">…</span>`
    : html`<button type="button" class="pager__page${n === page && ' is-current'}" aria-label="${t('Page {n}', { n })}"${n === page && html` aria-current="page"`} data-action="page" value="${n}">${n}</button>`))}
${step('chevron-right', t('Page suivante'), page + 1)}</nav>`;
});
