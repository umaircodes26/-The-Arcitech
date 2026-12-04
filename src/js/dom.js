export const one = (selector, root = document) => root.querySelector(selector);
export const all = (selector, root = document) => [...root.querySelectorAll(selector)];
export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function activate(element, handler) {
  if (!element) return;
  element.addEventListener('click', handler);
  if (/^(BUTTON|A|INPUT)$/.test(element.tagName)) return;
  element.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    handler(event);
  });
}

export function iconButton(label, className, icon) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  const glyph = document.createElement('i');
  glyph.className = icon;
  glyph.setAttribute('aria-hidden', 'true');
  button.append(glyph);
  return button;
}
