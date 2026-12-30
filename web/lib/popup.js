// Les éléments flottants (listes, palette, info-bulle) restent dans la partie visible de la fenêtre.
const MARGIN = 8;

/**
 * À appeler une fois l'élément affiché. Une liste sous son champ passe au-dessus s'il y a plus de
 * place, puis défile si elle est encore trop haute. `flip: false` : simple décalage (info-bulle).
 */
export function keepInView(popup, { flip = true } = {}) {
  if (!popup || getComputedStyle(popup).position !== 'absolute') return;
  Object.assign(popup.style, { top: '', bottom: '', marginTop: '', maxHeight: '', overflowY: '', translate: '' });
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const top = Math.max(0, document.querySelector('.appbar')?.getBoundingClientRect().bottom ?? 0) + MARGIN;
  let box = popup.getBoundingClientRect();
  if (flip && box.bottom > height - MARGIN) {
    const below = height - MARGIN - box.top;
    const above = popup.offsetParent.getBoundingClientRect().top - MARGIN - top;
    if (above > below) Object.assign(popup.style, { top: 'auto', bottom: `calc(100% + ${MARGIN}px)`, marginTop: '0' });
    const space = Math.max(above, below);
    if (box.height > space) Object.assign(popup.style, { maxHeight: `${space}px`, overflowY: 'auto' });
    box = popup.getBoundingClientRect();
  }
  const shift = (start, end, min, max) => (start < min ? min - start : Math.max(Math.min(max - end, 0), min - start));
  const x = shift(box.left, box.right, MARGIN, width - MARGIN);
  const y = flip ? 0 : shift(box.top, box.bottom, top, height - MARGIN);
  if (x || y) popup.style.translate = `${x}px ${y}px`;
}
