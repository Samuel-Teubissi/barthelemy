// Ce que les Réglages et l'assistant de premier lancement ont en commun.
import { api } from '../lib/api.js';
import { html } from '../lib/component.js';
import { plural } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { statusBadge } from '../components/status-badge.js';
import { textField } from '../components/text-field.js';

/** Les quatre hooks, avec leur description longue (Réglages) et courte (assistant). */
export const HOOKS = [
  ['SessionStart', 'Ouvre la session du projet', 'Début de session'],
  ['UserPromptSubmit', 'Enregistre chaque prompt', 'Chaque prompt'],
  ['Stop', 'Note la fin de chaque réponse', 'Fin de réponse'],
  ['SessionEnd', 'Ferme la session', 'Fin de session'],
];
export const isInstalled = (hooks, event) => Boolean(hooks?.find((h) => h.event === event)?.installed);
export const installedCount = (hooks) => HOOKS.filter(([event]) => isInstalled(hooks, event)).length;
export const changeHooks = (action) => api('hooks', { method: 'POST', body: { action } });

export function brainField({ dir, status, help }) {
  const lost = status.state === 'lost';
  return textField({ name: 'brain_dir', label: t('Dossier du brain'), value: dir, error: lost,
    help: lost ? t('Dossier introuvable. Vérifie son chemin.') : status.state === 'ok' ? plural(status.sheets, '{n} fiche projet trouvée.', '{n} fiches projet trouvées.') : help });
}

/** Sans chemin saisi, le champ montre celui que Barthélemy a trouvé. */
export function cliField({ label, path, found, help }) {
  const lost = Boolean(path) && !found;
  return textField({ name: 'cli_path', label, icon: 'terminal', value: path, placeholder: found ?? '', error: lost,
    help: lost ? t('Fichier introuvable. Vérifie son chemin, ou vide le champ pour une recherche automatique.') : found && !path ? t('Trouvé automatiquement.') : help });
}

const CLI = {
  ok: ['ok', 'CLI connecté'],
  missing: ['error', 'CLI introuvable'],
  logged_out: ['stale', 'CLI non connecté'],
  error: ['error', 'Le CLI ne répond pas'],
};
export function cliResult(test) {
  if (!test) return '';
  const [kind, label] = CLI[test.state];
  return html`${statusBadge({ kind, label: t(label) })}${test.version && html`<span class="panel__source">${t('version {version}', { version: test.version })}</span>`}${test.state === 'logged_out' && html`<span class="field-help">${t('Lance claude dans un terminal, puis /login.')}</span>`}`;
}
export const testCli = () => api('cli/test', { method: 'POST' });
