import { define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { agentBadge } from './agent-badge.js';
import { icon } from './icon.js';
import { projectDot } from './project-dot.js';
import { cardSkeleton } from './skeleton.js';
import { statusBadge } from './status-badge.js';

/** Les textes (prompts, time, last) arrivent déjà formatés. status : { kind, commits }. */
export const projectCard = define('b-project-card', ({ name, hue, path, agent, prompts, time, last, status = { kind: 'none' }, estimate = false, href, state = 'default' }) => {
  if (state === 'loading') return html`<div class="pcard" aria-busy="true">${cardSkeleton}</div>`;
  const stat = (label, value) => html`<span><span class="pcard__k">${label}</span><span class="pcard__v">${value}</span></span>`;
  return html`<a href="${href}" class="pcard${state !== 'default' && ` is-${state}`}" data-project style="--project-hue: ${hueVar(hue)}">
<div class="pcard__head">${projectDot({})}<span class="pcard__name" title="${name}">${name}</span><span class="pcard__open">${icon({ icon: 'arrow-up-right' })}</span></div>
<span class="pcard__path" title="${path}">${path}</span>
<div class="pcard__stats">${stat('Prompts', prompts)}${stat(estimate ? t('Temps passé (estimé)') : t('Temps passé'), time)}${stat(t('Dernière activité'), last)}</div>
<div class="pcard__foot">${statusBadge(status)}${agentBadge({ agent })}</div></a>`;
});
