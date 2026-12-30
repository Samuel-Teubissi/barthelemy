import { Overlay, define } from '../lib/component.js';
import { t } from '../lib/i18n.js';
import { modalFrame } from './modal.js';
import { projectSearch } from './project-search.js';

/** Recherche de projet dans une fenêtre, pour les écrans étroits. projects : [{ id, name, hue }]. */
class SearchModal extends Overlay {
  constructor() { super(); this.addEventListener('b-pick', () => this.close()); }
  mounted() { if (!this.props.inline) this.querySelector('input').focus({ preventScroll: true }); }
  render({ projects, inline }) {
    return modalFrame({ title: t('Rechercher un projet'), inline, body: projectSearch({ projects, panel: true }) });
  }
}
export const searchModal = define('b-search-modal', SearchModal);
