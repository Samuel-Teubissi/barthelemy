import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { genIndicator } from './gen-indicator.js';
import { icon } from './icon.js';
import { skeleton } from './skeleton.js';
import { statusBadge } from './status-badge.js';

/** state : ok | stale | none | running | nocli. Action : generate. */
export const stateBlock = define('b-state-block', ({ state = 'ok', commits, files, prompts, points = [], generated, time }) => {
  const summary = state === 'ok' || state === 'stale';
  return html`<section class="panel${state === 'nocli' && ' is-error'}"${state === 'running' && html` aria-busy="true"`}>
<div class="panel__head"><h3 class="panel__title">${icon({ icon: 'grid' })}${t('État d’avancement')}${(summary || state === 'none') && statusBadge({ kind: state, commits, files, prompts })}</h3>${button({ icon: 'refresh', label: t('Générer le nouvel état'), action: 'generate', state: { running: 'loading', nocli: 'disabled' }[state] })}</div>
${summary && html`<ul class="panel__list">${points.map((p) => html`<li>${p}</li>`)}</ul><div class="panel__foot"><span class="mono">${generated}</span></div>`}
${state === 'none' && html`<div class="panel__foot"><span>${t('Dernier état : jamais généré')}</span></div>`}
${state === 'running' && html`${genIndicator({ state: 'running', time })}${skeleton({ kind: 'lines' })}`}
${state === 'nocli' && html`<div class="panel__notice">${icon({ icon: 'terminal' })}<span>${t('Le CLI de Claude n’est pas connecté : Barthélemy en a besoin pour résumer l’avancement. Indique son chemin dans les réglages, puis relance la génération.')}</span></div>
<div class="panel__foot"><span>${t('Dernier état : jamais généré')}</span>${button({ variant: 'secondary', size: 'sm', icon: 'settings', label: t('Connecter le CLI'), href: '#/reglages' })}</div>`}</section>`;
});
