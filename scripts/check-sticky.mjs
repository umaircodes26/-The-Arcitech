import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { routes } from './routes.mjs';

const root = (process.env.ARCITECH_LOCAL_URL || 'http://127.0.0.1:4173').replace(/\/+$/, '');
const output = process.env.ARCITECH_ARTIFACTS || 'artifacts/sticky-header';
const viewports = [
  { width: 1905, height: 702, header: 108, section: 772, slides: 5 },
  { width: 1440, height: 1000, header: 108, section: 772, slides: 5 },
  { width: 768, height: 1024, header: 80.7, section: 772, slides: 3 },
  { width: 390, height: 844, header: 68.8, section: 623, slides: 1 },
];
const closeTo = (actual, expected, label) => {
  assert.ok(Math.abs(actual - expected) <= 1, `${label}: got ${actual}, expected ${expected}`);
};
const scroll = (page, top) => page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), top);

async function headerState(bar) {
  return bar.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const visible = node => {
      const rect = node.getBoundingClientRect();
      const color = getComputedStyle(node);
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= bounds.bottom
        && color.visibility === 'visible' && Number(color.opacity) > 0 && node.contains(hit);
    };
    const image = element.querySelector('img');
    return {
      sticky: element.classList.contains('sticky'),
      top: bounds.top, width: bounds.width, height: bounds.height,
      position: style.position, background: style.backgroundColor, shadow: style.boxShadow,
      transition: style.transitionDuration,
      logo: visible(image) && image.naturalWidth > 0 && image.getBoundingClientRect().width > 70,
      links: [...element.querySelectorAll('nav a')].filter(visible).map(link => link.textContent.trim()),
      menu: [...element.querySelectorAll('.action-menu.hamburger')].some(visible),
      search: visible(element.querySelector('.sticky_search')),
    };
  });
}

async function checkCarousel(page, profile) {
  const carousel = page.locator('.rt_slider-20971');
  await carousel.scrollIntoViewIfNeeded();
  await page.mouse.move(4, profile.height - 10);
  const start = await carousel.evaluate(el => el.swiper.realIndex);
  await page.waitForFunction(index => document.querySelector('.rt_slider-20971').swiper.realIndex !== index, start);
  await carousel.evaluate(el => el.swiper.autoplay.stop());
  await page.waitForFunction(() => !document.querySelector('.rt_slider-20971').swiper.animating);
  const data = await carousel.evaluate(el => {
    const { slidesPerView, centeredSlides, spaceBetween, speed, autoplay } = el.swiper.params;
    const image = el.querySelector('.swiper-slide-active img').getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const section = el.closest('.e-parent').getBoundingClientRect();
    return {
      slidesPerView, centeredSlides, spaceBetween, speed, delay: autoplay.delay,
      height: box.height, section: section.height, imageWidth: image.width, imageHeight: image.height,
      offsetTop: image.top - box.top,
      centerOffset: image.left + image.width / 2 - (box.left + box.width / 2),
    };
  });
  assert.deepEqual(
    [data.slidesPerView, data.centeredSlides, data.spaceBetween, data.speed, data.delay],
    [profile.slides, true, 30, 1000, 1000],
  );
  closeTo(data.height, 150, 'carousel height');
  closeTo(data.section, profile.section, 'brand section height');
  closeTo(data.imageWidth, 134, 'logo width');
  closeTo(data.imageHeight, 54, 'logo height');
  closeTo(data.offsetTop, 0, 'logo top alignment');
  closeTo(data.centerOffset, 0, 'active logo center alignment');
  await page.screenshot({ path: join(output, `brands-${profile.width}.png`) });
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
const pending = viewports.flatMap(profile => routes.map(route => ({ profile, route })));
const failures = [];
try {
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (pending.length) {
      const { profile, route } = pending.shift();
      const page = await browser.newPage({
        viewport: { width: profile.width, height: profile.height },
        hasTouch: profile.width < 900, isMobile: profile.width < 500,
      });
      const label = `${profile.width} ${route.path}`;
      try {
        const response = await page.goto(root + route.path, { waitUntil: 'domcontentloaded' });
        assert.equal(response.status(), 200);
        const bar = page.locator('#reactheme-header .header-inner');
        await page.locator('#loading-screen').waitFor({ state: 'detached' });
        assert.equal((await headerState(bar)).sticky, false);
        for (const y of [Math.ceil(profile.header) + 2, 680, 1500]) {
          await scroll(page, y);
          await page.waitForFunction(() => {
            const header = document.querySelector('#reactheme-header .header-inner');
            return header.classList.contains('sticky') && getComputedStyle(header).backgroundColor === 'rgb(20, 20, 20)';
          });
          const state = await headerState(bar);
          closeTo(state.top, 0, 'header top');
          closeTo(state.width, profile.width, 'header width');
          closeTo(state.height, profile.header, 'header height');
          assert.equal(state.position, 'fixed');
          assert.equal(state.shadow, 'rgba(24, 16, 16, 0.05) 0px 7px 18px 0px');
          assert.equal(state.transition, '0.5s');
          assert.equal(state.logo, true, 'full logo is visible');
          assert.equal(state.search, true, 'search is visible');
          if (profile.width >= 1025) assert.equal(state.links.length, 4);
          else assert.equal(state.menu, true);
        }
        if (route.name === 'home') {
          await page.screenshot({ path: join(output, `sticky-${profile.width}.png`) });
          await checkCarousel(page, profile);
        }
        await scroll(page, 0);
        await page.waitForFunction(() => !document.querySelector('#reactheme-header .header-inner').classList.contains('sticky'));
        console.log(`PASS ${label}`);
      } catch (error) {
        failures.push(label);
        console.error(`FAIL ${label} ${error.message}`);
      } finally {
        await page.close();
      }
    }
  }));
} finally {
  await browser.close();
}
assert.deepEqual(failures, []);
