import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';

const cells = html`<span></span><span></span><span></span><span></span><span></span><span></span><span></span>`;
/** Les sept cases du logo. `decorative` quand un texte voisin dit déjà ce qui charge. */
export const loader = define('b-loader', ({ size = 'md', decorative = false } = {}) => {
  const cls = `loader${size === 'lg' ? ' loader--lg' : ''}`;
  return decorative ? html`<span class="${cls}" aria-hidden="true">${cells}</span>` : html`<span class="${cls}" role="status" aria-label="${t('Chargement')}">${cells}</span>`;
});
