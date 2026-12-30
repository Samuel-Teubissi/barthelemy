import { Component, define, html, hueVar, settled } from '../lib/component.js';
import { PALETTE } from '../lib/color.js';
import { t } from '../lib/i18n.js';
import { colorPicker } from './color-picker.js';
import { projectDot } from './project-dot.js';
import { toggle } from './switch.js';

/** Ligne d'un projet dans les Réglages. Émet b-project-change { id, patch }. */
class ProjectSetting extends Component {
  state = { picking: false };
  constructor() {
    super();
    const change = async (patch) => { Object.assign(this.props, patch); this.state.picking = false; await settled(this); this.update(); this.emit('b-project-change', { id: this.props.id, patch }); };
    this.actions = { hue: (target) => change({ hue: Number(target.value) }), picker: () => this.setState({ picking: !this.state.picking }) };
    this.addEventListener('b-hue', (e) => { e.stopPropagation(); change({ hue: e.detail.value }); });
    this.addEventListener('b-cancel', (e) => { e.stopPropagation(); this.setState({ picking: false }); });
    this.addEventListener('b-switch', (e) => { e.stopPropagation(); change({ tracked: e.detail.value }); });
    this.addEventListener('change', (e) => { if (e.target.name === 'name' && e.target.value.trim()) change({ name: e.target.value.trim() }); });
  }
  render({ name, hue, path, tracked = true }) {
    const custom = !PALETTE.some((c) => c.hue === hue);
    const swatch = (cls, label, on, value, attributes) => html`<button type="button" role="radio" class="pset__hue${cls}${on && ' is-selected'}" aria-checked="${String(on)}" aria-label="${label}" title="${label}" data-project style="--project-hue: ${hueVar(value)}" ${attributes}></button>`;
    return html`<div class="pset${!tracked && ' is-excluded'}" data-project style="--project-hue: ${hueVar(hue)}">${projectDot({})}
<div class="pset__id"><label class="field field--sm"><input type="text" name="name" value="${name}" maxlength="120" aria-label="${t('Nom du projet')}"></label><span class="panel__source">${path}</span></div>
<div class="pset__colors"><div class="pset__hues" role="radiogroup" aria-label="${t('Couleur du projet')}">${PALETTE.map((c) => swatch('', t(c.name), c.hue === hue, c.hue, html`data-action="hue" value="${c.hue}"`))}${swatch(' pset__hue--custom', t('Couleur personnalisée'), custom, hue, html`data-action="picker" aria-haspopup="dialog"`)}</div>${this.state.picking && colorPicker({ project: name, hue })}</div>
${toggle({ label: t('Suivi'), on: tracked })}</div>`;
  }
}
export const projectSetting = define('b-project-setting', ProjectSetting);
