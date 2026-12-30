// Thème clair ou sombre, avec la transition en cases de la maquette.
import { api } from './api.js';

export const currentTheme = () => document.documentElement.dataset.theme ?? 'dark';

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('barthelemy.theme', theme); } catch { /* stockage refusé */ }
}

let running = false;

const SOLID_FROM = 0.35; // part de la vie d'une case où elle est pleine
const SOLID_TO = 0.65;
const SMALL = 0.2; // échelle d'une case à sa naissance et à sa disparition
const smooth = (x) => x * x * (3 - 2 * x);

/**
 * La vague, dessinée sur une seule surface : une case par élément ferait des centaines de
 * calques en grand écran, et des images perdues. `draw(ms)` dessine l'instant demandé.
 */
function createWave() {
  const css = getComputedStyle(document.documentElement);
  const token = (name) => parseFloat(css.getPropertyValue(name));
  const travel = token('--duration-wipe');
  const life = token('--duration-wipe-cell') * 2;
  const size = token('--space-9') * parseFloat(css.fontSize);
  const width = innerWidth;
  const height = innerHeight;
  const canvas = document.createElement('canvas');
  canvas.className = 'wipe is-pass';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = width;
  canvas.height = height;
  document.body.append(canvas);
  const ink = canvas.getContext('2d');
  ink.fillStyle = css.getPropertyValue('--color-accent').trim();

  const draw = (ms) => {
    ink.clearRect(0, 0, width, height);
    for (let row = 0; row * size < height; row += 1) {
      for (let col = 0; col * size < width; col += 1) {
        // La vague part de l'angle supérieur droit, là où se trouve le bouton.
        const age = (ms - (((col + row + 1) * size) / (width + height)) * travel) / life;
        if (age <= 0 || age >= 1) continue;
        const full = smooth(Math.min(1, age / SOLID_FROM, (1 - age) / (1 - SOLID_TO)));
        // Une case pleine déborde d'un pixel pour ne laisser aucun joint.
        const side = size * (SMALL + (1 - SMALL) * full) + (full === 1 ? 1 : 0);
        ink.globalAlpha = full;
        ink.fillRect(width - (col + 0.5) * size - side / 2, (row + 0.5) * size - side / 2, side, side);
      }
    }
  };

  /** Découvre le nouveau thème derrière le front, et dessine les cases sur la même horloge. */
  const run = () => {
    const reveal = document.documentElement.animate(
      { clipPath: ['polygon(100% 0, 100% 0, 100% 0)', `polygon(100% 0, ${-height}px 0, 100% ${width + height}px)`] },
      { pseudoElement: '::view-transition-new(root)', duration: travel, delay: life / 2, endDelay: life / 2, fill: 'both' },
    );
    const frame = () => {
      if (!canvas.isConnected) return;
      draw(reveal.currentTime ?? travel + life);
      requestAnimationFrame(frame);
    };
    frame();
  };
  return { run, remove: () => canvas.remove() };
}

/**
 * `wipe` : bascule demandée par l'utilisateur, donc animée et enregistrée.
 * Une seule vague traverse la page : le navigateur garde une image de l'ancien thème, et le
 * nouveau se découvre derrière les cases. Le recalcul des styles a lieu avant le premier
 * mouvement, jamais pendant. La promesse se résout dès que le nouveau thème est en place.
 */
export async function setTheme(theme, { wipe = false } = {}) {
  if (running || theme === currentTheme()) return;
  // Enregistrer prévient tous les onglets, qui se rafraîchissent : on attend la fin de la vague.
  const save = () => { if (wipe) api('settings', { method: 'PUT', body: { theme } }).catch(() => { /* le choix reste gardé dans le navigateur */ }); };
  if (!wipe || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply(theme);
    return save();
  }
  running = true;
  const root = document.documentElement;
  root.classList.add('is-wiping');
  let wave;
  const transition = document.startViewTransition(() => { apply(theme); wave = createWave(); });
  // Si le navigateur renonce à l'animation (onglet masqué), le thème est quand même appliqué.
  transition.ready.then(() => wave.run(), () => { /* rien à animer */ });
  transition.finished.finally(() => {
    wave?.remove();
    root.classList.remove('is-wiping');
    running = false;
    save();
  });
  await transition.updateCallbackDone;
}
