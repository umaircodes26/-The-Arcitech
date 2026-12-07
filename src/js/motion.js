import { all, one, reduced } from './dom.js';

const { gsap, ScrollTrigger, SplitText, Swiper } = window;
if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
if (gsap && SplitText) gsap.registerPlugin(SplitText);

const visibleMotion = new Map();
const motionObserver = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    const activity = visibleMotion.get(target);
    activity.near = isIntersecting;
    activity.update();
  }
}, { rootMargin: '100px 0px' });

function whileVisible(element, change) {
  const activity = { near: false, update: () => change(activity.near && !document.hidden && !reduced.matches) };
  visibleMotion.set(element, activity);
  motionObserver.observe(element);
  activity.update();
}

function updateMotionVisibility() {
  visibleMotion.forEach(activity => activity.update());
}

document.addEventListener('visibilitychange', updateMotionVisibility);
reduced.addEventListener('change', updateMotionVisibility);

export function entrance() {
  const loader = one('#loading-screen');
  function intro() {
    const heading = one('.rts_hero__title');
    const subtitle = one('.hero__sub-title');
    if (reduced.matches || !gsap || !SplitText || !heading) return;
    const boxes = [heading, subtitle].filter(Boolean).map(element => ({
      element, previous: element.style.height, height: element.getBoundingClientRect().height,
    }));
    boxes.forEach(({ element, height }) => { element.style.height = height + 'px'; });
    const chars = new SplitText(heading, { type: 'chars', aria: 'auto', smartWrap: true });
    const words = subtitle ? new SplitText(subtitle, { type: 'words' }) : null;
    const timeline = gsap.timeline({ onComplete: () => {
      chars.revert();
      words?.revert();
      boxes.forEach(({ element, previous }) => { element.style.height = previous; });
    } });
    timeline.from(chars.chars, { duration: 1, x: 70, autoAlpha: 0, stagger: 0.03 });
    if (words) timeline.from(words.words, { duration: 1, x: 50, autoAlpha: 0, stagger: 0.01 }, '<');
  }
  if (!loader || reduced.matches || document.body.dataset.page === 'search') {
    loader?.remove();
    intro();
    return;
  }
  const count = one('.loading-counter', loader);
  const progress = one('.progress-line', loader);
  const bars = all('.bar', loader);
  const started = performance.now();
  let displayed = -1;
  let fontReady = false;
  document.fonts.ready.then(() => { fontReady = true; });
  function frame(now) {
    const percent = Math.min(100, Math.floor((now - started) / 10));
    if (percent !== displayed) {
      displayed = percent;
      count.textContent = percent + '%';
      progress.style.transform = `scaleX(${percent / 100})`;
      for (const bar of bars) bar.style.transform = `scaleY(${1 - percent / 100})`;
    }
    if (percent !== 100 || (!fontReady && now - started < 1300)) return requestAnimationFrame(frame);
    intro();
    loader.classList.add('site-loader-finished');
    setTimeout(() => loader.remove(), 500);
  }
  requestAnimationFrame(frame);
}

export function sliders() {
  if (!Swiper) return;
  all('.swiper').forEach(element => {
    const wrapper = one(':scope > .swiper-wrapper', element);
    if (!wrapper || wrapper.children.length < 2 || !element.getClientRects().length) return;
    const size = wrapper.children.length;
    const logos = wrapper.classList.contains('logo-showcase');
    const homeBrands = logos && document.body.dataset.page === 'home';
    if (homeBrands) {
      // Swiper's centered loop needs more than six slides at the widest breakpoints.
      for (const logo of [...wrapper.children]) wrapper.append(logo.cloneNode(true));
    }
    const host = element.parentElement;
    const nextSelector = '.swiper-button-next, .layout-swiper-button-next';
    const previousSelector = '.swiper-button-prev, .layout-swiper-button-prev';
    const next = one(nextSelector, element) || one(nextSelector, host);
    const prev = one(previousSelector, element) || one(previousSelector, host);
    const view = columns => Math.min(columns, Math.max(1, size - 1));
    const slider = new Swiper(element, {
      speed: homeBrands ? 1000 : 500,
      watchOverflow: true,
      loop: true,
      observer: true,
      observeParents: true,
      ...(next && prev ? { navigation: { nextEl: next, prevEl: prev, addIcons: false } } : {}),
      autoplay: {
        delay: homeBrands ? 1000 : logos ? 2400 : 5000,
        pauseOnMouseEnter: true,
        disableOnInteraction: false,
      },
      slidesPerView: logos && !homeBrands ? view(2) : 1,
      centeredSlides: homeBrands,
      spaceBetween: homeBrands ? 30 : 0,
      breakpoints: homeBrands ? {
        575: { slidesPerView: 2 },
        767: { slidesPerView: 3 },
        991: { slidesPerView: 6 },
        1399: { slidesPerView: 5 },
      } : logos ? {
        768: { slidesPerView: view(4) },
        1025: { slidesPerView: view(5) },
      } : {},
      a11y: { enabled: true },
    });
    whileVisible(element, active => {
      if (active && !slider.autoplay.running) slider.autoplay.start();
      if (!active && slider.autoplay.running) slider.autoplay.stop();
    });
  });
}

function scrollEffects() {
  if (!gsap || !ScrollTrigger || reduced.matches) return;
  all('.scrolltext-wrapper').forEach(section => {
    const line = one('.scrollingText, .scrollingText-two, .scrollingText-four', section);
    if (!line) return;
    const right = line.classList.contains('scrollingText-two');
    const fourth = line.classList.contains('scrollingText-four');
    const marquee = gsap.to(line, {
      x: right ? 1000 : -1000,
      duration: Number(section.dataset.animationDuration) || 50,
      repeat: fourth ? 1 : -1,
      ease: 'none',
      paused: true,
    });
    whileVisible(section, active => marquee.paused(!active));
    gsap.to(line, {
      xPercent: fourth ? -5 : 5,
      ease: 'none',
      scrollTrigger: { trigger: section, scrub: 1 },
    });
  });
  all('.rts-reveal-one, .rts-reveal-two, .rts-reveal-three').forEach(container => {
    const image = one('img', container);
    if (!image) return;
    const first = container.classList.contains('rts-reveal-one');
    const direction = container.classList.contains('rts-reveal-three') ? -1 : 1;
    const leadImage = container.closest('.layout-element-0773f90');
    const mobileLead = leadImage && matchMedia('(max-width: 767px)').matches;
    const reveal = gsap.timeline({
      scrollTrigger: {
        trigger: container,
        toggleActions: mobileLead ? 'play none none none' : 'restart none none reset',
        fastScrollEnd: true,
        ...(first ? {
          start: mobileLead ? 'top 79%' : 'top 90%',
          end: 'top top',
        } : {}),
      },
    });
    reveal.set(container, { autoAlpha: 1 });
    reveal.from(container, { xPercent: 100 * direction, duration: 1.5, ease: 'power2.out' });
    reveal.from(image, { xPercent: -100 * direction, scale: 1.3, duration: 1.5, ease: 'power2.out' }, '<');
  });
  all('.rts-slide-up-gsap, #content .rts-text-anim, .counter__anim').forEach(element => {
    if (!element.getClientRects().length) return;
    gsap.from(element, {
      y: element.classList.contains('counter__anim') ? -55 : 22,
      opacity: 0,
      duration: 0.7,
      clearProps: 'transform,opacity',
      scrollTrigger: { trigger: element, start: 'top 92%', once: true, fastScrollEnd: true },
    });
  });
  all('.large-video-playing.grow').forEach(video => {
    gsap.fromTo(video, { scale: 0.8 }, {
      scale: 1, ease: 'power1.out',
      scrollTrigger: { trigger: video, start: 'top center', end: '+=1000', scrub: 1 },
    });
  });
}

function counters() {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const animated = one('.bar--animated', target);
      if (animated) {
        const circumference = 2 * Math.PI * Number(animated.getAttribute('r'));
        animated.style.strokeDasharray = String(circumference);
        animated.style.strokeDashoffset = String(circumference * (1 - Number(target.dataset.countervalue) / 100));
      } else if (target.classList.contains('skillbar')) {
        const value = target.dataset.percent;
        one('.skillbar-bar', target).style.width = value + '%';
        one('.skill-bar-percent', target).textContent = value + '%';
      } else if (gsap && !reduced.matches) {
        const value = Number(target.textContent.trim());
        if (!Number.isFinite(value)) continue;
        const counter = { value: 0 };
        gsap.to(counter, { value, duration: 1.15, onUpdate: () => {
          const number = String(Math.round(counter.value));
          if (target.textContent !== number) target.textContent = number;
        } });
      }
    }
  }, { threshold: 0.2 });
  all('.rs-counter, .skillbar, .radial-progress').forEach(element => observer.observe(element));
}

function pointerEffects() {
  if (reduced.matches || !matchMedia('(pointer: fine)').matches) return;
  const cursors = all('.rts-cursor');
  let pointer;
  let cursorFrame = 0;
  document.addEventListener('pointermove', event => {
    pointer = event;
    if (cursorFrame) return;
    cursorFrame = requestAnimationFrame(() => {
      cursorFrame = 0;
      cursors.forEach(cursor => {
        cursor.style.visibility = 'visible';
        cursor.style.transform = `translate3d(${pointer.clientX}px, ${pointer.clientY}px, 0)`;
      });
    });
  }, { passive: true });
  all('.rts-btn-mouse-move').forEach(control => {
    const fill = one(':scope > span', control);
    let sample;
    let buttonFrame = 0;
    control.addEventListener('pointermove', event => {
      sample = event;
      if (buttonFrame) return;
      buttonFrame = requestAnimationFrame(() => {
        buttonFrame = 0;
        const bounds = control.getBoundingClientRect();
        const x = sample.clientX - bounds.left;
        const y = sample.clientY - bounds.top;
        control.style.transform = `translate(${(x - bounds.width / 2) * 0.18}px,${(y - bounds.height / 2) * 0.18}px)`;
        if (fill) {
          fill.style.left = x + 'px';
          fill.style.top = y + 'px';
        }
      });
    });
    control.addEventListener('pointerleave', () => {
      cancelAnimationFrame(buttonFrame);
      buttonFrame = 0;
      control.style.transform = '';
    });
  });
}

export function motion() {
  counters();
  pointerEffects();
  all('.uni-animation-spin').forEach(element => {
    whileVisible(element, active => element.classList.toggle('site-motion-visible', active));
  });
  document.fonts.ready.then(() => {
    scrollEffects();
    ScrollTrigger?.refresh();
  });
}
