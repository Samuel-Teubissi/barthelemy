import { Overlay, define, html, settled } from '../lib/component.js';
import { prompts as promptCount } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { button } from './button.js';
import { modalFrame } from './modal.js';
import { segmented } from './segmented.js';
import { select } from './select.js';
import { toggle } from './switch.js';

const FORMATS = ['md', 'json', 'txt', 'csv'];

/** periods : [{ id, label, count }]. Émet b-export-change (aperçu à recharger) et b-export { format, period, mask }. */
class ExportModal extends Overlay {
  state = { format: 0, period: null, mask: null };
  constructor() {
    super();
    const change = async (patch) => { Object.assign(this.state, patch); await settled(this); this.update(); this.emit('b-export-change', this.choice); };
    this.addEventListener('b-segment', (e) => { e.stopPropagation(); change({ format: e.detail.value }); });
    this.addEventListener('b-select', (e) => { e.stopPropagation(); change({ period: e.detail.value }); });
    this.addEventListener('b-switch', (e) => { e.stopPropagation(); change({ mask: e.detail.value }); });
    this.actions.export = () => this.emit('b-export', this.choice);
  }
  get choice() {
    const { periods, period, mask = true } = this.props;
    return { format: FORMATS[this.state.format], period: this.state.period ?? period ?? periods.at(-1).id, mask: this.state.mask ?? mask };
  }
  render({ scope, periods, slug, preview, inline }) {
    const { format, period, mask } = this.choice;
    return modalFrame({ title: t('Exporter l’historique'), source: scope, inline,
      body: html`<div class="field-wrap"><span class="field-label">${t('Format')}</span>${segmented({ options: ['Markdown', 'JSON', 'TXT', 'CSV'], selected: this.state.format, label: t('Format d’export') })}</div>
${select({ fieldLabel: t('Période'), icon: 'calendar', value: period, options: periods.map((p) => [p.id, p.label]) })}
<div class="export__mask">${toggle({ label: t('Masquer les secrets'), on: mask })}<span class="field-help">${mask ? t('Les clés, jetons et mots de passe repérés sont remplacés par des points.') : t('Attention : le fichier contiendra les secrets en clair.')}</span></div>
<div class="field-wrap"><span class="field-label">${t('Aperçu · {file}', { file: `barthelemy-${slug}.${format}` })}</span><pre class="export__preview" tabindex="0">${preview}</pre></div>`,
      foot: html`${button({ variant: 'secondary', label: t('Annuler'), action: 'close' })}${button({ icon: 'download', label: t('Exporter {prompts}', { prompts: promptCount(periods.find((p) => p.id === period).count) }), action: 'export' })}` });
  }
}
export const exportModal = define('b-export-modal', ExportModal);
