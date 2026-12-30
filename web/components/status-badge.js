import { define, html } from '../lib/component.js';
import { plural } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { icon } from './icon.js';

const KINDS = { ok: ['badge--ok', 'check', 'À jour'], stale: ['badge--stale', 'alert', 'Obsolète'], estimate: ['badge--estimate', 'clock', 'Estimé'],
  error: ['badge--danger', 'x', 'Échec'], none: ['badge--estimate', 'clock', 'Jamais généré'] };
/** kind : ok | stale | estimate | error | none (aucun état généré). */
export const statusBadge = define('b-status-badge', ({ kind = 'ok', commits = 0, files = 0, prompts = 0, label }) => {
  const [cls, name, text] = KINDS[kind];
  // Le signe le plus parlant : des commits, sinon des fichiers, sinon de nouveaux prompts.
  const count = commits ? plural(commits, '+{n} commit', '+{n} commits') : files ? plural(files, '+{n} fichier', '+{n} fichiers') : prompts ? plural(prompts, '+{n} prompt', '+{n} prompts') : '';
  return html`<span class="badge ${cls}">${icon({ icon: name, size: 'sm' })}<span>${label ?? t(text)}</span>${kind === 'stale' && count && html`<span class="badge__count">${count}</span>`}</span>`;
});
