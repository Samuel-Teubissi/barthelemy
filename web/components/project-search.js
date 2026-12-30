import { Component, define, html, raw } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { keepInView } from '../lib/popup.js';
import { menu } from './menu.js';
import { searchField } from './search-field.js';

const MAX_RESULTS = 8;
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Recherche d'un projet au clavier ou à la souris. projects : [{ id, name, hue }].
 * `panel` : la liste reste sous le champ et montre des projets avant toute saisie. Émet b-pick.
 */
class ProjectSearch extends Component {
  state = { query: '', active: 0, open: false };

  mounted() {
    this.outside = (event) => { if (this.state.open && !this.contains(event.target)) this.#results({ open: false }); };
    document.addEventListener('pointerdown', this.outside);
    this.addEventListener('input', (event) => this.#results({ query: event.target.value, active: 0, open: true }));
    this.addEventListener('focusin', (event) => { if (event.target.matches('input') && this.state.query) this.#results({ open: true }); });
    this.addEventListener('click', (event) => { if (event.target.closest('[role="option"]')) this.#picked(); });
    this.addEventListener('keydown', (event) => {
      if (!event.target.matches('input')) return;
      const found = this.#found();
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step && found.length) { event.preventDefault(); this.#results({ active: (this.state.active + step + found.length) % found.length, open: true }); }
      if (event.key === 'Enter' && found[this.state.active]) { location.hash = `#/projets/${found[this.state.active].id}`; this.#picked(); }
      if (event.key === 'Escape' && !this.props.panel) this.#clear();
    });
  }
  disconnectedCallback() { document.removeEventListener('pointerdown', this.outside); }

  #found() {
    const query = plain(this.state.query.trim());
    return query || this.props.panel ? (this.props.projects ?? []).filter((p) => plain(p.name).includes(query)).slice(0, MAX_RESULTS) : [];
  }
  #picked() { this.#clear(); this.emit('b-pick'); }
  #clear() {
    const input = this.querySelector('input');
    input.value = '';
    input.blur();
    this.#results({ query: '', active: 0, open: false });
  }
  /** Ne redessine que la liste : le champ garde sa saisie et son curseur. */
  #results(patch) {
    Object.assign(this.state, patch);
    this.querySelector('.search-box__list').innerHTML = String(this.#list());
    keepInView(this.querySelector('.search-box__list .select__list'));
    const input = this.querySelector('input');
    input.setAttribute('aria-expanded', String(this.#visible()));
    if (this.#visible() && this.#found().length) input.setAttribute('aria-activedescendant', `${this.#id()}-${this.state.active}`);
    else input.removeAttribute('aria-activedescendant');
  }
  #id() { return this.props.panel ? 'resultats-fenetre' : 'resultats'; }
  #visible() { return Boolean(this.props.panel) || (this.state.open && this.state.query.trim() !== ''); }
  #list() {
    if (!this.#visible()) return html``;
    const items = this.#found().map((p, i) => ({ label: p.name, hue: p.hue, href: `#/projets/${p.id}`, state: i === this.state.active ? 'focus' : undefined }));
    if (!items.length) return html`<div class="menu select__list"><p class="menu__empty" role="status">${this.state.query.trim() ? t('Aucun résultat pour cette recherche') : t('Aucun projet suivi pour l’instant')}</p></div>`;
    return menu({ label: t('Projets trouvés'), title: '', items, role: 'listbox', id: this.#id(), className: 'select__list' });
  }
  render({ panel, shortcut }) {
    const attributes = raw(` role="combobox" aria-autocomplete="list" aria-expanded="${this.#visible()}" aria-controls="${this.#id()}"`);
    return html`<div class="search-box${panel && ' search-box--panel'}">${searchField({ size: panel ? 'md' : 'sm', placeholder: t('Rechercher un projet'), shortcut, value: this.state.query, attributes })}<div class="search-box__list">${this.#list()}</div></div>`;
  }
}
export const projectSearch = define('b-project-search', ProjectSearch);
