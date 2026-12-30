import { Overlay, define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { genIndicator } from './gen-indicator.js';
import { icon } from './icon.js';
import { modalFrame } from './modal.js';
import { progressCells } from './progress-cells.js';

const STEPS = ['Lecture du contexte', 'Analyse des changements', 'Relecture des prompts récents', 'Rédaction du résumé'];

/** state : running | done | error | nocli ; step : étape en cours ; scope : ce qui a changé. Émet b-save-state et b-retry. */
class GenerationModal extends Overlay {
  constructor() { super(); this.actions.save = () => { this.emit('b-save-state'); this.close(); }; this.actions.again = () => this.emit('b-retry'); }
  render({ state = 'running', scope, step = 0, time, lines = [], message, inline }) {
    const cancel = button({ variant: 'secondary', label: t('Annuler'), action: 'close' });
    const body = {
      running: () => html`${genIndicator({ state: 'running', time })}${progressCells({ value: ((step + 0.5) * 100) / STEPS.length, label: t('Génération de l’état') })}
<ol class="gen-steps">${STEPS.map((label, i) => html`<li class="${i < step ? 'is-done' : i === step ? 'is-current' : ''}"><span class="gen-steps__mark" aria-hidden="true">${i < step ? '✓' : i === step ? '›' : '·'}</span>${t(label)}</li>`)}</ol>`,
      done: () => html`${genIndicator({ state: 'done', time })}<ul class="panel__list">${lines.map((l) => html`<li>${l}</li>`)}</ul><span class="field-help">${t('Rien n’est remplacé tant que tu n’as pas enregistré.')}</span>`,
      error: () => html`${genIndicator({ state: 'error' })}<p>${message}</p>`,
      nocli: () => html`<div class="panel__notice">${icon({ icon: 'terminal' })}<span>${t('Le CLI de Claude n’est pas connecté. Barthélemy en a besoin pour résumer l’avancement.')}</span></div>
<ol class="gen-howto"><li>${t('Vérifie que Claude Code est installé : lance')} <span class="code">claude --version</span> ${t('dans un terminal.')}</li><li>${t('Ouvre les Réglages et indique le chemin dans « Chemin du CLI Claude ».')}</li><li>${t('Clique sur « Tester la connexion », puis relance la génération.')}</li></ol>`,
    };
    const foot = {
      running: () => cancel,
      done: () => html`${button({ variant: 'ghost', label: t('Ignorer'), action: 'close' })}${button({ icon: 'check', label: t('Enregistrer l’état'), action: 'save' })}`,
      error: () => html`${button({ variant: 'secondary', label: t('Fermer'), action: 'close' })}${button({ icon: 'refresh', label: t('Réessayer'), action: 'again' })}`,
      nocli: () => html`${cancel}${button({ icon: 'settings', label: t('Ouvrir les réglages'), href: '#/reglages' })}`,
    };
    return modalFrame({ title: t('Générer le nouvel état'), inline, foot: foot[state](),
      body: html`<span class="panel__source">${scope}</span>${body[state]()}` });
  }
}
export const generationModal = define('b-generation-modal', GenerationModal);
