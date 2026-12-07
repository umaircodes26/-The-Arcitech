import { reduced } from './dom.js';

const desktopPointer = matchMedia('(hover: hover) and (pointer: fine)');
const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
const nativeControls = 'dialog, .rts-search-popup, select, textarea, [contenteditable]';
const duration = 1000;

function wheelPulse(progress) {
  const time = progress * 4;
  if (time < 1) return time - 1 + Math.exp(-time);
  return 1 - (1 - Math.exp(-1)) * Math.exp(1 - time);
}

const pulseEnd = wheelPulse(1);

export function wheelScrolling() {
  const root = document.documentElement;
  const mac = navigator.platform.startsWith('Mac');
  const samples = [];
  const queue = [];
  let frame = 0;
  let lastWheel = 0;
  let direction = 0;

  function stopInertia() {
    cancelAnimationFrame(frame);
    frame = 0;
    queue.length = 0;
    direction = 0;
    lastWheel = 0;
  }

  function advance(now) {
    let distance = 0;
    // Each step keeps its own easing clock, even during a burst of wheel events.
    for (const step of queue) {
      const progress = Math.max(0, Math.min(1, (now - step.start) / duration));
      const offset = step.distance * wheelPulse(progress) / pulseEnd;
      const movement = Math.trunc(offset - step.applied);
      distance += movement;
      step.applied += movement;
    }
    while (queue.length && now - queue[0].start >= duration) queue.shift();
    if (distance) {
      window.scrollBy({ top: distance, behavior: 'instant' });
      window.ScrollTrigger?.update();
    }
    frame = queue.length ? requestAnimationFrame(advance) : 0;
  }

  function wheel(event) {
    if (event.defaultPrevented || event.ctrlKey || !event.cancelable
      || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    for (const element of event.composedPath()) {
      if (element === root || element === document.body) break;
      if (element.matches?.(nativeControls)) return;
      if (element instanceof HTMLElement && element.scrollHeight > element.clientHeight + 10
        && /^(auto|scroll)$/.test(getComputedStyle(element).overflowY)) return;
    }

    let delta = -event.wheelDeltaY || event.deltaY;
    if (mac && event.wheelDeltaY && delta % 120 === 0) delta = Math.sign(delta) * 120;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 40;
    if (!delta) return;

    const size = Math.abs(delta);
    if (!samples.length) samples.push(size, size);
    samples.push(size);
    if (samples.length > 3) samples.shift();
    const discrete = [120, 100, ...(size > 120 ? [size] : [])]
      .some(unit => samples.every(sample => sample % unit === 0));
    if (!discrete) {
      stopInertia();
      return;
    }

    const sign = Math.sign(delta);
    if (direction && direction !== sign) stopInertia();
    direction = sign;
    const now = performance.now();
    const elapsed = now - lastWheel;
    const acceleration = lastWheel && elapsed < 50 ? Math.min(4, (1 + 50 / elapsed) / 2) : 1;
    lastWheel = now;
    queue.push({ start: now, distance: delta * 100 / 120 * acceleration, applied: -sign * 0.99 });
    event.preventDefault();
    if (!frame) frame = requestAnimationFrame(advance);
  }

  function update() {
    const enabled = desktopPointer.matches && !reduced.matches;
    root.classList.toggle('site-wheel-scroll', enabled);
    if (enabled) window.addEventListener('wheel', wheel, { passive: false });
    else {
      window.removeEventListener('wheel', wheel);
      stopInertia();
    }
  }

  document.addEventListener('keydown', event => {
    if (scrollKeys.has(event.key)) stopInertia();
  });
  document.addEventListener('focusin', event => {
    if (event.target.closest(nativeControls)) stopInertia();
  });
  document.addEventListener('click', event => {
    if (event.target.closest('a[href], [aria-label="Back to top"]')) stopInertia();
  }, true);
  desktopPointer.addEventListener('change', update);
  reduced.addEventListener('change', update);
  update();
}
