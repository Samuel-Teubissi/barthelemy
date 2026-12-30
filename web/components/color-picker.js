import { Component, define, html, hueVar } from '../lib/component.js';
import { hexToHue, hueToHex, nearestFreeHue } from '../lib/color.js';
import { t } from '../lib/i18n.js';
import { keepInView } from '../lib/popup.js';
import { button } from './button.js';
import { projectDot } from './project-dot.js';

/** Choix d'une teinte. Émet b-hue { value } ou b-cancel. */
class ColorPicker extends Component {
  state = { hue: null, typed: null, blocked: false, grey: false };
  constructor() {
    super();
    this.actions = { apply: () => this.emit('b-hue', { value: this.hue }), cancel: () => this.emit('b-cancel') };
    this.addEventListener('input', (event) => (event.target.type === 'range' ? this.#set(Number(event.target.value), null) : this.#type(event.target.value)));
    this.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); this.emit('b-cancel'); } });
  }
  mounted() { keepInView(this.querySelector('.picker')); }
  get hue() { return this.state.hue ?? this.props.hue; }
  #set(hue, typed) { const free = nearestFreeHue(hue); this.setState({ hue: free, typed, blocked: free !== hue, grey: false }); }
  #type(value) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) { this.state.typed = value; return; }
    const hue = hexToHue(value);
    if (hue === null) this.setState({ typed: value, grey: true });
    else this.#set(hue, value);
  }
  /** Le curseur et le texte en cours de saisie ne doivent pas être recréés. */
  update() {
    if (!this.firstElementChild) return super.update();
    this.firstElementChild.style.setProperty('--project-hue', this.hue);
    this.querySelector('[type="range"]').value = this.hue;
    const text = this.querySelector('[type="text"]');
    if (this.state.typed === null) text.value = hueToHex(this.hue);
    this.querySelector('.picker__help').textContent = this.#help();
  }
  #help() {
    return this.state.grey ? t('Cette couleur est trop grise : choisis une teinte plus vive.')
      : this.state.blocked ? t('Le vert est réservé aux jours à plusieurs projets : teinte voisine retenue.')
        : t('Seule la teinte est gardée, pour que les quatre intensités restent lisibles.');
  }
  render({ project }) {
    return html`<div class="picker" role="dialog" aria-label="${t('Couleur personnalisée')}" data-project style="--project-hue: ${hueVar(this.hue)}">
<div class="picker__preview">${projectDot({})}<span class="picker__name">${project}</span><span class="picker__cells" aria-hidden="true">${[1, 2, 3, 4].map((l) => html`<span class="cell cell--${l}"></span>`)}</span></div>
<label class="field-label">${t('Teinte')}<input type="range" class="picker__hue" min="0" max="359" value="${this.hue}"></label>
<label class="field-wrap"><span class="field-label">${t('Code couleur')}</span><span class="field field--sm field--mono"><input type="text" maxlength="7" value="${hueToHex(this.hue)}" spellcheck="false"></span></label>
<p class="field-help picker__help" role="status">${this.#help()}</p>
<div class="picker__actions">${button({ variant: 'ghost', size: 'sm', label: t('Annuler'), action: 'cancel' })}${button({ size: 'sm', label: t('Appliquer'), action: 'apply' })}</div></div>`;
  }
}
export const colorPicker = define('b-color-picker', ColorPicker);
