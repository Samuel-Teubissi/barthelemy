import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { icon } from './icon.js';
import { loader } from './loader.js';

const TEXT = { running: 'Génération de l’état…', done: 'Nouvel état généré', error: 'La génération a échoué' };
/** state : running | done | error. */
export const genIndicator = define('b-gen-indicator', ({ state = 'running', time }) =>
  html`<span class="gen${state !== 'running' && ` gen--${state}`}" role="status">${state === 'running' ? loader({ decorative: true }) : icon({ icon: state === 'done' ? 'check' : 'alert' })}<span>${t(TEXT[state])}</span>${time && state !== 'error' && html`<span class="gen__time">${time}</span>`}</span>`);
