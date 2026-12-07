import { reduced } from './dom.js';

const desktopPointer = matchMedia('(hover: hover) and (pointer: fine)');
const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export function wheelScrolling() {
  let lenis;
  let loading = false;
  const enabled = () => desktopPointer.matches && !reduced.matches;

  async function update() {
    if (!enabled()) {
      lenis?.destroy();
      lenis = null;
      return;
    }
    if (lenis || loading) return;
    loading = true;
    try {
      const { default: Lenis } = await import('./lenis.js');
      if (!enabled()) return;
      lenis = new Lenis({
        autoRaf: true,
        smoothWheel: true,
        syncTouch: false,
        allowNestedScroll: true,
        lerp: 0.105,
        stopInertiaOnNavigate: true,
        prevent: element => element.matches?.('dialog, .rts-search-popup, select, textarea, [contenteditable]'),
        virtualScroll(event) {
          const magnitude = Math.abs(event.deltaY);
          if (magnitude > 100 && Math.abs(event.deltaX) < magnitude) {
            event.deltaY = Math.sign(event.deltaY) * Math.min(260, 100 + (magnitude - 100) * 0.17);
          }
        },
      });
      lenis.on('scroll', () => window.ScrollTrigger?.update());
    } catch {
      // The document keeps its native scrolling when the optional module is unavailable.
    } finally {
      loading = false;
    }
  }

  const stopInertia = () => {
    if (lenis?.isScrolling === 'smooth') lenis.reset();
  };
  document.addEventListener('keydown', event => {
    if (scrollKeys.has(event.key) && !event.target.closest('input, textarea, select, [contenteditable]')) stopInertia();
  });
  document.addEventListener('focusin', event => {
    if (event.target.closest('dialog, .rts-search-popup')) stopInertia();
  });
  desktopPointer.addEventListener('change', update);
  reduced.addEventListener('change', update);
  update();
}
