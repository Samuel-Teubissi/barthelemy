import { Overlay, define, html, hueVar } from '../lib/component.js';
import { copyText } from '../lib/notify.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { modalFrame } from './modal.js';
import { projectDot } from './project-dot.js';

class PromptModal extends Overlay {
  constructor() { super(); this.actions.copy = () => copyText(this.props.text, t('Prompt copié'), this.props.project); }
  render({ project, hue, when, duration, command, text, inline }) {
    return modalFrame({ title: t('Prompt complet'), inline,
      body: html`<div class="prompt-meta" data-project style="--project-hue: ${hueVar(hue)}">${projectDot({})}<span class="prompt-meta__proj">${project}</span><span>${when}</span><span>${duration}</span></div>
${command && html`<span class="prow__cmd">${command}</span>`}<div class="prompt-full" tabindex="0" role="region" aria-label="${t('Texte du prompt')}">${text}</div>`,
      foot: html`${button({ variant: 'secondary', label: t('Fermer'), action: 'close' })}${button({ icon: 'copy', label: t('Copier le prompt'), action: 'copy' })}` });
  }
}
export const promptModal = define('b-prompt-modal', PromptModal);
