// Traduction : le français est la langue source, la clé est le texte français.
// Les prompts, fiches et noms de projet ne passent jamais par t().
import design from '../i18n/en.js';
import app from '../i18n/en-app.js';

const EN = { ...design, ...app };
const KEY = 'barthelemy.lang';
let lang = 'fr';
try { lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'fr'; } catch { /* stockage refusé */ }
document.documentElement.lang = lang;

export const getLang = () => lang;
export function setLang(next) {
  lang = next === 'en' ? 'en' : 'fr';
  document.documentElement.lang = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* stockage refusé */ }
}

/** Espaces insécables du français, pour qu'un « » » ou un « : » ne commence jamais une ligne. */
const unbreakable = (text) => text.replaceAll('« ', '«\u00a0').replace(/ (?=[»:;!?])/g, '\u00a0');

/** t('{n} projets suivis', { n: 3 }) */
export const t = (text, values = {}) =>
  (lang === 'en' ? EN[text] ?? text : unbreakable(text)).replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
