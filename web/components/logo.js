import { define, html, raw } from '../lib/component.js';

const MARK = `<path d="M8.5 17 V20 L21 22.5 L29 29" class="logo-ink-line"/>
  <path d="M55.5 17 V20 L43 22.5 L35 29" class="logo-ink-line"/>
  <path d="M20 32 H28" class="logo-ink-line"/>
  <path d="M44 32 H36" class="logo-ink-line"/>
  <path d="M8.5 47 V44 L21 41.5 L29 35" class="logo-ink-line"/>
  <path d="M55.5 47 V44 L43 41.5 L35 35" class="logo-ink-line"/>
  <rect x="2" y="5" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="49" y="5" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="8" y="25.5" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="43" y="25.5" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="2" y="46" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="49" y="46" width="13" height="13" rx="3" class="logo-ink"/>
  <rect x="26.5" y="26.5" width="11" height="11" rx="2.5" class="logo-core"/>`;

/** Nom dessiné en cases : une ligne de texte par rangée. */
const WORD = [
  '#.....................#........#..#...................',
  '#.................#...#.......#...#...................',
  '####...###..#.##.####.####...###..#...###..##.#..#...#',
  '#...#.....#.##....#...#...#.#...#.#..#...#.#.#.#.#...#',
  '#...#..####.#.....#...#...#.#####.#..#####.#.#.#.#...#',
  '#...#.#...#.#.....#...#...#.#.....#..#.....#.#.#.#...#',
  '####...####.#......##.#...#..###...#..###..#.#.#..####',
  '.....................................................#',
  '..................................................###.',
];
const word = WORD.flatMap((line, y) => [...line].flatMap((c, x) => (c === '#' ? [`<rect x="${x * 10}" y="${y * 10}" width="9" height="9" rx="2" class="logo-ink"/>`] : []))).join('');

export const logo = define('b-logo', ({ size = 'md' } = {}) => html`<span class="logo${size === 'lg' ? ' logo--lg' : ''}" role="img" aria-label="Barthélemy">
  <svg class="logo__mark" viewBox="0 0 64 64" aria-hidden="true">${raw(MARK)}</svg>
  <svg class="logo__word" viewBox="0 0 540 90" aria-hidden="true">${raw(word)}</svg></span>`);
