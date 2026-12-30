// Notifications temporaires, fenêtres et presse-papiers.
import { toast } from '../components/toast.js';
import { t } from './i18n.js';

const TOAST_MS = 4000;
let timer;

export function notify(variant, title, text) {
  const host = document.querySelector('.toast-host');
  clearTimeout(timer);
  host.innerHTML = String(toast({ variant, title, text }));
  host.querySelector('[data-action="dismiss"]').addEventListener('click', () => { host.innerHTML = ''; });
  timer = setTimeout(() => { host.innerHTML = ''; }, TOAST_MS);
}

/** Ouvre une fenêtre au-dessus de l'écran, rendu inerte jusqu'à la fermeture. Renvoie l'élément. */
export function openOverlay(template) {
  const host = document.querySelector('#overlays');
  // La page derrière ne défile plus ; la place de sa barre de défilement est gardée pour éviter un décalage.
  if (!host.childElementCount) document.documentElement.style.setProperty('--scrollbar', `${innerWidth - document.documentElement.clientWidth}px`);
  const below = host.lastElementChild ?? document.querySelector('#app');
  host.insertAdjacentHTML('beforeend', String(template));
  const overlay = host.lastElementChild;
  // `inert` n'agit pas sur une balise en display: contents, d'où son premier enfant.
  const blocked = below.id === 'app' ? below : below.firstElementChild;
  blocked.inert = true;
  overlay.addEventListener('overlay-close', (event) => { if (event.target === overlay) blocked.inert = false; });
  return overlay;
}

export async function copyText(text, title, detail) {
  try {
    await navigator.clipboard.writeText(text);
    notify('success', title, detail);
  } catch {
    notify('warning', t('Copie impossible'), t('Le navigateur a refusé l’accès au presse-papiers.'));
  }
}
