import { Component, define, html } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { openOverlay } from '../lib/notify.js';
import { currentTheme, setTheme } from '../lib/theme.js';
import { button } from './button.js';
import { logo } from './logo.js';
import { nav } from './nav.js';
import { projectSearch } from './project-search.js';
import { searchModal } from './search-modal.js';

/**
 * En-tête : navigation, recherche de projet (Ctrl K) et thème. projects : [{ id, name, hue }].
 * Sur un écran étroit, le nom disparaît du logo et la recherche devient un bouton qui ouvre une fenêtre.
 */
class AppHeader extends Component {
  actions = {
    'toggle-theme': () => { setTheme(currentTheme() === 'dark' ? 'light' : 'dark', { wipe: true }).then(() => this.update()); },
    search: () => openOverlay(searchModal({ projects: this.props.projects })),
  };

  mounted() {
    this.shortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || document.querySelector('#overlays [role="dialog"]')) return;
      event.preventDefault();
      const input = this.querySelector('input');
      if (!input.checkVisibility()) return this.actions.search();
      input.select();
      input.focus();
    };
    document.addEventListener('keydown', this.shortcut);
  }
  disconnectedCallback() { document.removeEventListener('keydown', this.shortcut); }

  render({ current = 0, projects = [] }) {
    const light = currentTheme() === 'light';
    return html`<header class="appbar"><a href="#/" class="brand" aria-label="${t('Barthélemy, tableau de bord')}">${logo()}</a>
${nav({ current, items: [{ label: t('Tableau de bord'), href: '#/' }, { label: t('Réglages'), href: '#/reglages' }] })}
<div class="appbar__end"><div class="appbar__search">${projectSearch({ projects, shortcut: 'Ctrl K' })}</div>
<div class="appbar__search-open">${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: 'search', label: t('Rechercher un projet'), action: 'search' })}</div>
${button({ variant: 'ghost', size: 'sm', iconOnly: true, icon: light ? 'moon' : 'sun', label: light ? t('Passer au thème sombre') : t('Passer au thème clair'), action: 'toggle-theme' })}</div></header>`;
  }
}
export const appHeader = define('b-app-header', AppHeader);
