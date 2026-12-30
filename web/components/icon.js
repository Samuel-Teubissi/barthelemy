import { define, html } from '../lib/component.js';

const PATHS = {
  sun: 'M10.5 8 A2.5 2.5 0 1 1 5.5 8 A2.5 2.5 0 1 1 10.5 8 Z M8 1.5 V3 M8 13 V14.5 M1.5 8 H3 M13 8 H14.5 M3.4 3.4 L4.5 4.5 M11.5 11.5 L12.6 12.6 M3.4 12.6 L4.5 11.5 M11.5 4.5 L12.6 3.4',
  moon: 'M13.5 9.5 A6 6 0 1 1 6.5 2.5 A4.8 4.8 0 0 0 13.5 9.5 Z',
  search: 'M11.5 7 A4.5 4.5 0 1 1 2.5 7 A4.5 4.5 0 1 1 11.5 7 Z M10.5 10.5 L14 14',
  'chevron-down': 'M4 6 L8 10 L12 6',
  'chevron-up': 'M4 10 L8 6 L12 10',
  'chevron-right': 'M6 4 L10 8 L6 12',
  'chevron-left': 'M10 4 L6 8 L10 12',
  check: 'M3 8.5 L6.5 12 L13 4.5',
  x: 'M4 4 L12 12 M12 4 L4 12',
  alert: 'M8 2 L14.5 13.5 H1.5 Z M8 6.5 V9.5 M8 11.5 V12',
  clock: 'M14 8 A6 6 0 1 1 2 8 A6 6 0 1 1 14 8 Z M8 4.5 V8 L10.5 9.5',
  refresh: 'M13.5 8 A5.5 5.5 0 1 1 11.9 4.1 M12.5 1.5 V4.5 H9.5',
  copy: 'M5.5 5.5 H13.5 V13.5 H5.5 Z M3 10.5 V2.5 H10.5',
  download: 'M8 2 V10.5 M4.5 7 L8 10.5 L11.5 7 M2.5 13.5 H13.5',
  folder: 'M2 3.5 H6.5 L8 5 H14 V12.5 H2 Z',
  settings: 'M2 5 H14 M2 11 H14 M4.5 3.5 H7 V6.5 H4.5 Z M9 9.5 H11.5 V12.5 H9 Z',
  calendar: 'M2 3.5 H14 V14 H2 Z M2 7 H14 M5 1.5 V4.5 M11 1.5 V4.5',
  terminal: 'M1.5 2.5 H14.5 V13.5 H1.5 Z M4.5 6 L6.5 8 L4.5 10 M8 10.5 H11.5',
  info: 'M14 8 A6 6 0 1 1 2 8 A6 6 0 1 1 14 8 Z M8 7.5 V11.5 M8 5 V5.5',
  plus: 'M8 3 V13 M3 8 H13',
  filter: 'M2 3 H14 L9.5 8.5 V13.5 L6.5 12 V8.5 Z',
  slash: 'M10.5 2.5 L5.5 13.5',
  grid: 'M2.5 2.5 H6.5 V6.5 H2.5 Z M9.5 2.5 H13.5 V6.5 H9.5 Z M2.5 9.5 H6.5 V13.5 H2.5 Z M9.5 9.5 H13.5 V13.5 H9.5 Z',
  book: 'M8 4.5 V13.5 M2 3 H6.5 L8 4.5 L9.5 3 H14 V12 H9.5 L8 13.5 L6.5 12 H2 Z',
  shield: 'M8 1.8 L13.5 4 V8 C13.5 11 11 13.3 8 14.2 C5 13.3 2.5 11 2.5 8 V4 Z',
  more: 'M3 8 H5 M7 8 H9 M11 8 H13',
  external: 'M9 2.5 H13.5 V7 M13.5 2.5 L7.5 8.5 M11.5 9.5 V13.5 H2.5 V4.5 H6.5',
  home: 'M2 7 L8 2 L14 7 V14 H2 Z',
  'sort-asc': 'M4.5 13.5 V2.5 M2 5 L4.5 2.5 L7 5 M9.5 4 H11 M9.5 8 H12.5 M9.5 12 H14',
  'arrow-up-right': 'M4 12 L12 4 M5.5 4 H12 V10.5',
  'sort-desc': 'M4.5 2.5 V13.5 M2 11 L4.5 13.5 L7 11 M9.5 4 H14 M9.5 8 H12.5 M9.5 12 H11',
};

/** Icône 16 × 16 au trait. size : sm | md | lg. */
export const icon = define('b-icon', ({ icon: name, size = 'md' }) =>
  html`<svg class="icon${size === 'md' ? '' : ` icon--${size}`}" viewBox="0 0 16 16" aria-hidden="true"><path d="${PATHS[name] ?? PATHS.info}"></path></svg>`);
