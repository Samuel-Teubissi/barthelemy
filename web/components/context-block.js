import { define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { icon } from './icon.js';
import { skeleton } from './skeleton.js';

/** state : default | missing | error | loading. */
export const contextBlock = define('b-context-block', ({ state = 'default', source, body, points = [], updated, note, path, openable = true }) => {
  const notice = (name, text) => html`<div class="panel__notice">${icon({ icon: name })}<span>${text}</span></div>`;
  const content = {
    default: () => html`<p class="panel__body">${body}</p>${points.length > 0 && html`<ul class="panel__list">${points.map((p) => html`<li>${p}</li>`)}</ul>`}
<div class="panel__foot"><span>${note ?? (updated && t('Fiche mise à jour le {date}', { date: updated }))}</span>${openable && button({ variant: 'ghost', size: 'sm', icon: 'external', label: t('Ouvrir la fiche'), action: 'open-sheet' })}</div>`,
    missing: () => html`${notice('info', html`${t('Ce projet n’a pas encore de fiche dans le brain. Lance')} <span class="code">/brain-update</span> ${t('dans Claude Code depuis le dossier du projet.')}`)}
<div class="panel__foot"><span>${t('Aucune fiche liée')}</span>${button({ variant: 'secondary', size: 'sm', icon: 'copy', label: t('Copier la commande'), action: 'copy-brain-command' })}</div>`,
    error: () => html`${notice('alert', t('Brain introuvable : le dossier configuré n’existe plus. Vérifie son chemin dans les réglages.'))}
<div class="panel__foot"><span class="mono">${path}</span>${button({ variant: 'secondary', size: 'sm', icon: 'settings', label: t('Ouvrir les réglages'), href: '#/reglages' })}</div>`,
    loading: () => skeleton({ kind: 'lines' }),
  };
  return html`<section class="panel${state === 'error' && ' is-error'}"${state === 'loading' && html` aria-busy="true"`}><div class="panel__head"><h3 class="panel__title">${icon({ icon: 'book' })}${t('Contexte')}</h3><span class="panel__source">${{ missing: t('brain · aucune fiche'), error: t('brain · introuvable') }[state] ?? source}</span></div>${content[state]()}</section>`;
});
