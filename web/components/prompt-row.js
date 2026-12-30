import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';

/** Toute la ligne ouvre le prompt. Actions : prompt-full, prompt-copy, avec l'identifiant du prompt en valeur. */
export const promptRow = define('b-prompt-row', ({ id, time, duration, command, text, state = 'default' }) =>
  html`<div class="prow prow--link${state === 'hover' && ' is-hover'}"><span class="prow__time">${time}</span><span class="prow__dur">${duration}</span>
<div class="prow__main">${command && html`<span class="prow__cmd">${command}</span>`}<button type="button" class="prow__toggle${state === 'focus' && ' is-focus'}" aria-haspopup="dialog" title="${t('Voir le prompt complet')}" data-action="prompt-full" value="${id}"><span class="prow__text">${text}</span></button></div>
<div class="prow__actions">${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'copy', label: t('Copier le prompt'), action: 'prompt-copy', value: id })}</div></div>`);
