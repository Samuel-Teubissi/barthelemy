import { Overlay, define, html, hueVar } from '../lib/component.js';
import { copyText, openOverlay } from '../lib/notify.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { pageFoot, paged } from './pagination.js';
import { dayBand } from './day-band.js';
import { projectDot } from './project-dot.js';
import { promptModal } from './prompt-modal.js';

/** projects : [{ name, hue, href, prompts, time }] ; prompts : [{ time, when, project, hue, duration, command, text }]. */
class DayPanel extends Overlay {
  state = { page: 1 };
  constructor() {
    super();
    this.actions.page = (target) => {
      this.setState({ page: Number(target.value) });
      this.querySelector('.pager [aria-current]')?.focus({ preventScroll: true, focusVisible: false });
      this.querySelector('[data-prompts]').scrollIntoView({ block: 'nearest' });
    };
    this.actions['export-day'] = () => this.emit('b-export-day');
    this.actions.copy = (target) => { const p = this.props.prompts[Number(target.value)]; copyText(p.text, t('Prompt copié'), p.project); };
    this.actions.full = (target) => openOverlay(promptModal(this.props.prompts[Number(target.value)]));
    this.addEventListener('click', (event) => { if (event.target.closest('a[href]')) this.close(); });
  }
  render({ title, total, hours, projects, prompts, inline }) {
    const active = projects.length > 0;
    const shown = paged(prompts, this.state.page);
    return html`<div class="${inline ? '' : 'scrim scrim--side'}"><aside class="drawer" role="dialog" aria-modal="true" aria-label="${title}">
<div class="drawer__head"><div class="drawer__id"><h2 class="drawer__title">${title}</h2><span class="panel__source">${total}</span></div>${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'x', label: t('Fermer le détail'), action: 'close' })}</div>
${active ? html`<div class="drawer__body">${dayBand({ hours, label: t('{day}, heure par heure', { day: title }) })}
<h3 class="drawer__section">${t('Projets du jour')}</h3><ul class="dayproj">${projects.map((p) => html`<li class="dayproj__item" data-project style="--project-hue: ${hueVar(p.hue)}">${projectDot({})}<a class="dayproj__name" href="${p.href}">${p.name}</a><span class="dayproj__num">${p.prompts}</span><span class="dayproj__num">${p.time}</span></li>`)}</ul>
<h3 class="drawer__section" data-prompts>Prompts</h3><div>${shown.items.map((p, i) => html`<div class="dayprompt" data-project style="--project-hue: ${hueVar(p.hue)}"><div class="dayprompt__meta"><span class="dayprompt__time">${p.time}</span>${projectDot({})}<span class="dayprompt__proj">${p.project}</span><span class="dayprompt__dur">${p.duration}</span>${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'copy', label: t('Copier le prompt'), action: 'copy', value: shown.start + i })}</div>
<p class="dayprompt__text"><button type="button" class="prow__toggle" title="${t('Voir le prompt complet')}" data-action="full" value="${shown.start + i}"><span class="prow__text">${p.text}</span></button></p></div>`)}</div>${pageFoot(shown, t('Pages des prompts du jour'))}</div>
<div class="drawer__foot">${button({ variant: 'secondary', icon: 'download', label: t('Exporter cette journée'), action: 'export-day' })}</div>`
    : html`<div class="drawer__body"><p class="prompts__empty">${t('Aucune activité ce jour-là.')}</p></div>`}</aside></div>`;
  }
}
export const dayPanel = define('b-day-panel', DayPanel);
