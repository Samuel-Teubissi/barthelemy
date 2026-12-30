// Base des composants : gabarits HTML échappés et Web Components en light DOM.
class Html {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const render = (v) => (v === null || v === undefined || v === false || v === true ? ''
  : v instanceof Html ? v.value : Array.isArray(v) ? v.map(render).join('') : String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]));

/** Gabarit HTML : toute valeur insérée est échappée, sauf un autre gabarit. */
export const html = (strings, ...values) => new Html(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
/** HTML de confiance, écrit dans le code. Jamais pour une donnée. */
export const raw = (value) => new Html(value);
/** Valeur CSS de la teinte d'un projet, ou du vert « plusieurs projets ». */
export const hueVar = (hue) => (hue === 'multi' ? 'var(--hue-multi)' : Number.isInteger(hue) ? String(hue) : 'var(--hue-project-7)');

const FOCUSABLE = 'a[href], button, input, [tabindex]';

/** Remplace le contenu d'un élément en gardant le focus sur l'élément de même rang. */
function fill(element, content) {
  const active = element.contains(document.activeElement) ? document.activeElement : null;
  const index = active ? [...element.querySelectorAll(FOCUSABLE)].indexOf(active) : -1;
  element.innerHTML = render(content);
  if (index >= 0) element.querySelectorAll(FOCUSABLE)[index]?.focus({ preventScroll: true });
}

/** Attend la fin des transitions en cours, avant un redessin qui les couperait. */
export const settled = (element) => Promise.allSettled(element.getAnimations({ subtree: true })
  .filter((animation) => animation instanceof CSSTransition).map((animation) => animation.finished));

const drawn = new WeakMap();
/** Comme fill(), mais sans rien toucher si le contenu demandé est identique au précédent. */
export function patch(element, content) {
  const text = render(content);
  if (drawn.get(element) === text) return;
  drawn.set(element, text);
  fill(element, content);
}

/**
 * Composant avec état. Les données arrivent par l'attribut `props` (JSON), les actions des
 * boutons par `data-action`, et les événements remontent avec emit().
 */
export class Component extends HTMLElement {
  static observedAttributes = ['props'];
  #props;
  /** Actions traitées ici : { nom: (élément, événement) => … }. */
  actions = {};
  state = {};

  constructor() {
    super();
    this.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      const action = target && this.contains(target) && this.actions[target.dataset.action];
      if (!action) return;
      event.stopPropagation();
      action(target, event);
    });
  }

  get props() { return (this.#props ??= JSON.parse(this.getAttribute('props') ?? '{}')); }
  set props(value) { this.#props = value; if (this.isConnected) this.update(); }

  attributeChangedCallback() { this.#props = undefined; if (this.isConnected) this.update(); }
  connectedCallback() { this.update(); this.mounted(); }

  mounted() {}
  render() { return ''; }

  setState(patch) { Object.assign(this.state, patch); this.update(); }

  update() { fill(this, this.render(this.props)); }

  /** Remonte un événement ; `name` (prop) permet à l'écran de reconnaître l'émetteur. */
  emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { name: this.props.name, ...detail } })); }
}

/** Enregistre un composant et renvoie la fonction qui l'insère dans un gabarit. */
export function define(tag, source) {
  if (source.prototype instanceof Component) {
    customElements.define(tag, source);
    return (props = {}) => html`${raw(`<${tag} props="`)}${JSON.stringify(props)}${raw(`"></${tag}>`)}`;
  }
  // Sans état : le gabarit est inséré directement, la balise sert à l'employer seul.
  customElements.define(tag, class extends Component { render(props) { return source(props); } });
  return source;
}

/** Fenêtre posée sur l'écran : Échap, clic à l'extérieur, focus rendu à la fermeture. */
export class Overlay extends Component {
  #opener = document.activeElement;
  constructor() {
    super();
    this.actions.close = () => this.close();
    this.addEventListener('click', (event) => { if (event.target.classList.contains('scrim')) this.close(); });
    this.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      this.close();
    });
  }
  mounted() { if (!this.props.inline) this.querySelector('[role="dialog"] button')?.focus({ preventScroll: true, focusVisible: false }); }
  close() {
    this.emit('overlay-close');
    this.remove();
    this.dispatchEvent(new CustomEvent('closed'));
    if (this.#opener?.isConnected) this.#opener.focus({ preventScroll: true, focusVisible: false });
  }
}
