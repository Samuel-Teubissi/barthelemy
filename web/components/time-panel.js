import { Overlay, define, html, hueVar } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { projectDot } from './project-dot.js';

/** Projets classés par temps passé. projects : [{ name, hue, href, time, prompts, share }] ; share en % du total. */
class TimePanel extends Overlay {
  constructor() {
    super();
    this.addEventListener('click', (event) => { if (event.target.closest('a[href]')) this.close(); });
  }
  render({ title, total, projects, inline }) {
    return html`<div class="${inline ? '' : 'scrim scrim--side'}"><aside class="drawer" role="dialog" aria-modal="true" aria-label="${title}">
<div class="drawer__head"><div class="drawer__id"><h2 class="drawer__title">${title}</h2><span class="panel__source">${total}</span></div>${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'x', label: t('Fermer'), action: 'close' })}</div>
<div class="drawer__body"><ol class="ranking">${projects.map((p) => html`<li class="ranking__item" data-project style="--project-hue: ${hueVar(p.hue)}"><div class="ranking__row">${projectDot({})}<a class="ranking__name" href="${p.href}">${p.name}</a><span class="ranking__time">${p.time}</span></div>
<div class="ranking__bar" aria-hidden="true"><span style="width: ${p.share}%"></span></div>
<div class="ranking__row ranking__meta"><span>${p.prompts}</span><span>${t('{share} % du temps', { share: p.share })}</span></div></li>`)}</ol></div></aside></div>`;
  }
}
export const timePanel = define('b-time-panel', TimePanel);
