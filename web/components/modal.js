import { Overlay, define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';

/** Contenu d'une fenêtre, partagé par toutes les modales. body et foot sont des gabarits. */
export const modalFrame = ({ title, source, body, foot, inline = false }) => html`<div class="${inline ? '' : 'scrim scrim--center'}"><div class="modal" role="dialog" aria-modal="true" aria-label="${title}">
<div class="modal__head">${source ? html`<div class="drawer__id"><h2 class="modal__title">${title}</h2><span class="panel__source">${source}</span></div>` : html`<h2 class="modal__title">${title}</h2>`}${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'x', label: t('Fermer'), action: 'close' })}</div>
<div class="modal__body">${body}</div>${foot && html`<div class="modal__foot">${foot}</div>`}</div></div>`;

/** Demande de confirmation ; émet b-confirm. */
class Modal extends Overlay {
  constructor() { super(); this.actions.confirm = () => { this.emit('b-confirm'); this.close(); }; }
  render({ title, text, primary, secondary = t('Annuler'), danger = false, inline }) {
    return modalFrame({ title, inline, body: html`<p>${text}</p>`,
      foot: html`${button({ variant: 'secondary', label: secondary, action: 'close' })}${button({ variant: danger ? 'danger' : 'primary', label: primary, action: 'confirm' })}` });
  }
}
export const modal = define('b-modal', Modal);
