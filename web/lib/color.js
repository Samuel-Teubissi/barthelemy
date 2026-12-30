// Conversions de teinte (OKLCH) du sélecteur de couleur, reprises de la maquette.
export const PALETTE = [[18, 'Corail'], [42, 'Orange'], [68, 'Ambre'], [200, 'Turquoise'], [222, 'Azur'], [245, 'Bleu'], [268, 'Indigo'], [292, 'Violet'],
  [318, 'Orchidée'], [342, 'Framboise']].map(([hue, name]) => ({ hue, name }));

/** Le vert (130 à 170) est réservé aux jours à plusieurs projets. */
export const nearestFreeHue = (hue) => (hue >= 130 && hue <= 170 ? (hue < 150 ? 129 : 171) : hue);

const LIGHTNESS = 0.74; // --project-l et --project-c du thème sombre
const CHROMA = 0.14;
const GREY = 0.02;

export function hueToHex(hue) {
  const a = CHROMA * Math.cos((hue * Math.PI) / 180);
  const b = CHROMA * Math.sin((hue * Math.PI) / 180);
  const l = (LIGHTNESS + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (LIGHTNESS - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (LIGHTNESS - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `#${rgb.map((x) => {
    const v = Math.max(0, Math.min(1, x));
    return Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0');
  }).join('').toUpperCase()}`;
}

/** Teinte d'un code #RRGGBB, ou null si la couleur est trop grise pour en avoir une. */
export function hexToHue(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.hypot(A, B) < GREY ? null : Math.round((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
}
