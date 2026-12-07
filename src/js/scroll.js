import { reduced } from './dom.js';

const desktopPointer = matchMedia('(hover: hover) and (pointer: fine)');
const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

function wheelPulse(progress) {
  const time = progress * 4;
  if (time < 1) return time - 1 + Math.exp(-time);
  return 1 - (1 - Math.exp(-1)) * Math.exp(1 - time);
}

const pulseEnd = wheelPulse(1);

export function wheelScrolling() {
  let lenis;
  let loading = false;
  let previousDirection = 0;
  let previousWheelAt = 0;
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
        duration: 1,
        easing: progress => wheelPulse(progress) / pulseEnd,
        stopInertiaOnNavigate: true,
        prevent: element => element.matches?.('dialog, .rts-search-popup, select, textarea, [contenteditable]'),
        virtualScroll(input) {
          const wheel = input.event;
          if (!(wheel instanceof WheelEvent) || wheel.ctrlKey || Math.abs(input.deltaY) <= Math.abs(input.deltaX)) return;
          const direction = Math.sign(input.deltaY);
          if (previousDirection && direction !== previousDirection) lenis.reset();
          const discrete = Math.abs(input.deltaY) >= 90 || wheel.deltaMode !== WheelEvent.DOM_DELTA_PIXEL;
          const now = performance.now();
          const elapsed = Math.max(1, now - previousWheelAt);
          if (discrete) {
            const legacyDelta = Math.abs(wheel.wheelDeltaY || 0);
            const step = legacyDelta >= 120 ? legacyDelta / 120 * 100 : Math.min(260, Math.abs(input.deltaY) * 100 / 120);
            const acceleration = direction === previousDirection && elapsed < 50 ? Math.min(4, (1 + 50 / elapsed) / 2) : 1;
            input.deltaY = direction * step * acceleration;
          }
          previousWheelAt = now;
          previousDirection = direction;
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
    previousDirection = 0;
    previousWheelAt = 0;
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
