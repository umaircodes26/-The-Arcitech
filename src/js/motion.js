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
    const logos = wrapper.classList.contains('logo-showcase');
    const reverseBrands = element.classList.contains('rt_slider-27817');
    const themeTestimonial = element.classList.contains('mySwiper-testimonials-mighty');
    const manualTestimonial = element.classList.contains('mySwiper-testimonails-about-s');
    if (logos) {
      // Swiper's centered loop needs more than six slides at the widest breakpoints.
      for (const logo of [...wrapper.children]) wrapper.append(logo.cloneNode(true));
    }
    const host = element.parentElement;
    const nextSelector = '.swiper-button-next, .layout-swiper-button-next';
    const previousSelector = '.swiper-button-prev, .layout-swiper-button-prev';
    const next = one(nextSelector, element) || one(nextSelector, host);
    const prev = one(previousSelector, element) || one(previousSelector, host);
    const slider = new Swiper(element, {
      speed: logos ? 1000 : (themeTestimonial || manualTestimonial) ? 300 : 500,
      watchOverflow: true,
      loop: true,
      observer: true,
      observeParents: true,
      ...(next && prev ? { navigation: { nextEl: next, prevEl: prev, addIcons: false } } : {}),
      autoplay: manualTestimonial ? false : {
        delay: logos ? 1000 : themeTestimonial ? 3000 : 5000,
        reverseDirection: reverseBrands,
        pauseOnMouseEnter: true,
        disableOnInteraction: false,
      },
      slidesPerView: 1,
      centeredSlides: logos && !reverseBrands,
      spaceBetween: logos || manualTestimonial ? 30 : 0,
      breakpoints: logos ? {
        575: { slidesPerView: reverseBrands ? 1 : 2 },
        767: { slidesPerView: reverseBrands ? 2 : 3 },
        991: { slidesPerView: reverseBrands ? 5 : 6 },
        1399: { slidesPerView: 5 },
      } : {},
      a11y: { enabled: true },
    });
    if (!manualTestimonial) whileVisible(element, active => {
      if (active && !slider.autoplay.running) slider.autoplay.start();
      if (!active && slider.autoplay.running) slider.autoplay.stop();
    });
  });
}

function lineReveals() {
  if (!SplitText) return;
  gsap.matchMedia().add('(min-width: 551px) and (prefers-reduced-motion: no-preference)', () => {
    const titles = all('#content .quote, #content .quote-2, #colophon .quote')
      .filter(element => !element.querySelector('h1, h2, h3, h4, h5, h6'));
    const splits = titles.map(heading => {
      const alternate = heading.classList.contains('quote-2');
      const initiallyVisible = heading.getBoundingClientRect().top < innerHeight;
      return SplitText.create(heading, {
        type: alternate ? 'lines' : 'lines,words,chars',
        linesClass: 'split-line',
        mask: 'lines',
        autoSplit: true,
        onSplit(split) {
            if (initiallyVisible) return;
          return gsap.from(split.lines, {
            yPercent: 100,
            ...(alternate ? { autoAlpha: 0 } : {}),
            duration: 0.6,
            ease: 'circ.out',
            stagger: 0.2,
            scrollTrigger: {
              trigger: heading,
              toggleActions: 'restart pause resume reverse',
              start: alternate ? '50% 60%' : 'bottom 100%',
              fastScrollEnd: true,
            },
          });
        },
      });
    });
    return () => splits.forEach(split => split.revert());
  });
}

function headingReveals() {
  gsap.matchMedia().add({
    desktop: '(min-width: 551px)',
    mobile: '(max-width: 550px)',
    motion: '(prefers-reduced-motion: no-preference)',
  }, ({ conditions }) => {
    if (!conditions.motion) return;
    all(':is(#content, .reactheme-breadcrumbs, #colophon) :is(h1, h2, h3, h4, h5, h6)').forEach(heading => {
      if (heading.closest('.rts_hero__title, .rts-slide-up-gsap')
        || (conditions.desktop && SplitText && heading.matches('.quote, .quote-2'))
        || !heading.getClientRects().length || heading.getBoundingClientRect().top < innerHeight) return;

      gsap.from(heading, {
        y: 18,
        opacity: 0,
        duration: 0.6,
        ease: 'circ.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: heading, start: 'top 105%', once: true, fastScrollEnd: true },
      });
    });
  });
}

function paragraphReveals() {
  if (!SplitText) return;
  const paragraphs = new Set(all('#content .rts-text-anim').flatMap(element => {
    const children = all('p', element);
    return children.length ? children : element.textContent.trim() ? [element] : [];
  }));
  paragraphs.forEach(paragraph => {
    SplitText.create(paragraph, {
      type: 'lines',
      autoSplit: true,
      onSplit(split) {
        return gsap.from(split.lines, {
          opacity: 0,
          duration: 1,
          stagger: 0.1,
          scrollTrigger: {
            trigger: paragraph,
            start: 'top 90%',
            end: 'bottom top',
            toggleActions: 'restart pause resume reverse',
            fastScrollEnd: true,
          },
        });
      },
    });
  });
}

function homeBannerScroll() {
  const banner = one('body[data-page="home"] .banner__jump');
  if (!banner) return;

  const badge = one('.scroll-down-circle-3', banner);
  const button = one('.scroll-down-circle-4', banner);
  gsap.to(badge, {
    y: -300,
    autoAlpha: 0,
    ease: 'none',
    scrollTrigger: { trigger: badge.parentElement, start: 'top 25%', end: '30% top', scrub: true },
  });
  gsap.to(button, {
    x: () => {
      if (innerWidth > 575) return -300;
      const link = one('a', button);
      const left = link.getBoundingClientRect().left - Number(gsap.getProperty(button, 'x'));
      return -Math.max(0, Math.min(300, left - 10));
    },
    autoAlpha: 0,
    ease: 'none',
    scrollTrigger: {
      trigger: button.parentElement, start: 'top 80%', end: '30% top', scrub: true, invalidateOnRefresh: true,
    },
  });

  gsap.matchMedia().add({
    wide: '(min-width: 1023px)',
    compact: '(max-width: 1022px)',
  }, ({ conditions }) => {
    gsap.set(button, { y: -100, opacity: 0 });
    gsap.to(button, {
      y: 0,
      opacity: 1,
      duration: 1.5,
      ease: 'bounce.out',
      scrollTrigger: conditions.wide
        ? { trigger: button.parentElement, start: 'top center+=300' }
        : { trigger: button, start: 'top center+=200' },
    });
  });
}

function scrollEffects() {
  if (!gsap || !ScrollTrigger || reduced.matches) return;
  homeBannerScroll();
  lineReveals();
  headingReveals();
  paragraphReveals();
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
  all('.rts-slide-up-gsap').forEach(element => {
    if (!element.getClientRects().length) return;
    gsap.from(element, {
      y: 22,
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

function radialCounters() {
  const cards = all('.rts_jump_counter__animation .counter__anim');
  if (!cards.length) return;

  if (gsap && ScrollTrigger) {
    gsap.matchMedia().add({
      desktop: '(min-width: 1023px)',
      compact: '(max-width: 1022px)',
      motion: '(prefers-reduced-motion: no-preference)',
    }, ({ conditions }) => {
      if (!conditions.motion) return;
      gsap.set(cards, { y: -100, opacity: 0 });
      const reveal = {
        y: 0,
        opacity: 1,
        duration: 1.5,
        ease: 'bounce.out',
      };
      if (conditions.desktop) {
        gsap.to(cards, {
          ...reveal,
          stagger: 0.3,
          scrollTrigger: { trigger: cards[0].parentElement, start: 'top center+=300', once: true },
        });
      } else {
        cards.forEach(card => gsap.to(card, {
          ...reveal,
          scrollTrigger: { trigger: card, start: 'top center+=200', once: true },
        }));
      }
    });
  }

  const swing = time => (1 - Math.cos(Math.PI * time)) / 2;
  const rings = cards.map(card => {
    const svg = one('.radial-progress', card);
    const circle = one('.bar--animated', svg);
    const value = Number(svg.dataset.countervalue);
    const circumference = 2 * Math.PI * Number(circle.getAttribute('r'));
    return { svg, circle, end: circumference * (1 - value / 100), pending: 0 };
  });

  function animateRing(ring) {
    const offset = { value: parseFloat(getComputedStyle(ring.circle).strokeDashoffset) };
    gsap.to(offset, {
      value: ring.end,
      duration: 2.8,
      ease: swing,
      onUpdate: () => { ring.circle.style.strokeDashoffset = offset.value + 'px'; },
      onComplete: () => {
        if (--ring.pending) animateRing(ring);
      },
    });
  }

  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      animateValue(target);
      for (const ring of rings) {
        const bounds = ring.svg.getBoundingClientRect();
        if (bounds.bottom <= 0 || bounds.top >= innerHeight) continue;
        if (!gsap || reduced.matches) ring.circle.style.strokeDashoffset = ring.end + 'px';
        else if (++ring.pending === 1) animateRing(ring);
      }
    }
  });

  function animateValue(label) {
    const value = Number(label.closest('.radial-progress').dataset.countervalue);
    const update = progress => {
      const number = Math.ceil(value * progress) + '%';
      if (label.textContent !== number) label.textContent = number;
    };
    if (!gsap || reduced.matches) {
      update(1);
      return;
    }
    const count = { progress: 0 };
    update(0);
    gsap.to(count, {
      progress: 1,
      duration: 2.8,
      ease: swing,
      onUpdate: () => update(count.progress),
    });
  }

  cards.forEach(card => {
    const label = one('.countervalue', card);
    if (reduced.matches) animateValue(label);
    else observer.observe(label);
  });
  if (reduced.matches) rings.forEach(ring => { ring.circle.style.strokeDashoffset = ring.end + 'px'; });
}

function counters() {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (target.classList.contains('skillbar')) {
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
  all('.rs-counter, .skillbar').forEach(element => observer.observe(element));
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
    radialCounters();
    ScrollTrigger?.refresh();
  });
}
