import { define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { icon } from './icon.js';
import { projectDot } from './project-dot.js';

export const breadcrumb = define('b-breadcrumb', ({ name, hue, href = '#/', state = 'default' }) => html`<nav class="crumbs" aria-label="${t('Fil d’Ariane')}">
<a href="${href}"${state !== 'default' && html` class="is-${state}"`}>${t('Tableau de bord')}</a>${icon({ icon: 'chevron-right', size: 'sm' })}
<span class="crumbs__current" data-project style="--project-hue: ${hueVar(hue)}" aria-current="page">${projectDot({})}${name}</span></nav>`);
