import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { routes } from './routes.mjs';

const root = (process.env.ARCITECH_LOCAL_URL || 'http://127.0.0.1:4173').replace(/\/+$/, '');
const basePath = new URL(root).pathname.replace(/\/+$/, '');
const reference = process.env.ARCITECH_AUDIT_DIR;
const refreshedReference = process.env.ARCITECH_REFRESHED_AUDIT_DIR;
const artifacts = process.env.ARCITECH_ARTIFACTS || 'artifacts';
const filter = process.env.ARCITECH_TEST_PAGE;
const profiles = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
];
const testedRoutes = new Set(routes.map(route => route.path).concat('/search/'));
const label = (route, profile) => route.name === 'home'
  ? profile.name : profile.name === 'desktop' ? route.name : `${route.name}-${profile.name}`;
const shortNames = {
  'services--branding-design': 'branding-design',
  'services--seo-smm': 'seo-smm',
  'services--apps-development': 'apps-development',
  'services--web-design-and-development': 'web-design-and-development',
};

await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
const verification = [];
const failures = [];
const queue = profiles.flatMap(profile => routes.map(route => ({ route, profile })))
  .filter(({ route, profile }) => !filter || label(route, profile) === filter);

function compare(original, current, viewport) {
  const a = PNG.sync.read(original);
  const b = PNG.sync.read(current);
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const sample = (y, rows) => {
    const aChunk = new PNG({ width, height: rows });
    const bChunk = new PNG({ width, height: rows });
    PNG.bitblt(a, aChunk, 0, y, width, rows, 0, 0);
    PNG.bitblt(b, bChunk, 0, y, width, rows, 0, 0);
    return Number((100 * pixelmatch(aChunk.data, bChunk.data, null, width, rows, { threshold: 0.12 })
      / (width * rows)).toFixed(2));
  };
  const bands = [];
  for (let y = 0; y < height; y += viewport.height) {
    bands.push({ offset: y, differentPixelsPercent: sample(y, Math.min(viewport.height, height - y)) });
  }
  return { referenceSize: [a.width, a.height], localSize: [b.width, b.height], bands };
}

function pageOptions(profile) {
  return {
    ...(profile.name === 'mobile' ? devices['Pixel 7'] : {}),
    viewport: { width: profile.width, height: profile.height },
    deviceScaleFactor: 1,
    hasTouch: profile.name !== 'desktop',
    isMobile: profile.name === 'mobile',
  };
}

async function settle(page) {
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.locator('#loading-screen').waitFor({ state: 'detached', timeout: 8000 });
  const h1 = page.locator('h1').first();
  await h1.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(650);
}

async function checkServicesCallout(page, profile) {
  const panel = page.locator('.layout-element-e3ff868');
  await panel.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const panel = document.querySelector('.layout-element-e3ff868');
    const lines = [...panel.querySelectorAll('.split-line')];
    return getComputedStyle(panel).backgroundImage.includes('/01-6-')
      && lines.every(line => new DOMMatrixReadOnly(getComputedStyle(line).transform).m42 === 0);
  });
  const measured = await panel.evaluate(element => {
    const heading = element.querySelector('h2');
    const button = element.querySelector('a');
    return {
      width: Math.round(element.getBoundingClientRect().width),
      height: Math.round(element.getBoundingClientRect().height),
      heading: heading.textContent.trim().replace(/\s+/g, ' '),
      italic: getComputedStyle(heading).fontStyle,
      button: button.textContent.trim(),
      href: new URL(button.href).pathname,
    };
  });
  const dimensions = { desktop: [1290, 291], tablet: [728, 321], mobile: [350, 232] };
  assert.deepEqual([measured.width, measured.height], dimensions[profile.name], 'Services callout size');
  assert.equal(measured.heading, 'GOT A PROJECT IN MIND?');
  assert.equal(measured.italic, 'italic');
  assert.match(measured.button, /^LET['’]S TALK$/i);
  assert.equal(measured.href, basePath + '/contact/');
  await panel.screenshot({ path: join(artifacts, 'services-callout-' + profile.name + '.png') });
  if (profile.name === 'desktop') {
    const button = panel.getByRole('link', { name: /^LET['’]S TALK$/i });
    await button.hover();
    await page.waitForFunction(() => {
      const button = document.querySelector('.layout-element-e3ff868 a');
      const { color, backgroundColor } = getComputedStyle(button);
      return color === 'rgb(20, 20, 20)' && backgroundColor === 'rgb(255, 255, 255)';
    });
    await page.mouse.move(0, 0);
  }
  return measured;
}

async function checkAboutCounters(page) {
  const cards = page.locator('.single-progress-circle');
  assert.equal(await cards.count(), 4);
  const first = cards.first();
  assert.equal(await first.evaluate(card => new DOMMatrixReadOnly(getComputedStyle(card).transform).m42), -100);
  await first.evaluate(card => scrollTo({
    top: scrollY + card.parentElement.getBoundingClientRect().top - innerHeight * 0.38,
    behavior: 'instant',
  }));
  const counting = () => {
    const card = document.querySelector('.single-progress-circle');
    const number = card.querySelector('.countervalue').textContent;
    return /^\d+%$/.test(number) && parseInt(number, 10) > 0 && parseInt(number, 10) < 75;
  };
  await page.waitForFunction(counting);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(counting);
  await settle(page);
  await page.waitForFunction(() => {
    const card = document.querySelector('.single-progress-circle');
    const ring = card.querySelector('.bar--animated');
    const offset = 2 * Math.PI * Number(ring.getAttribute('r')) * 0.25;
    return card.querySelector('.countervalue').textContent === '75%'
      && Math.abs(parseFloat(getComputedStyle(ring).strokeDashoffset) - offset) < 0.3
      && Number(getComputedStyle(card).opacity) > 0.99;
  });
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
}

async function checkResponsiveHeading(page, selector, expectedTop, expectedHeight) {
  const measured = await page.locator(selector).evaluate(heading => {
    const box = heading.getBoundingClientRect();
    const section = heading.closest('.e-parent').getBoundingClientRect();
    return { top: box.top - section.top, height: box.height };
  });
  assert.ok(Math.abs(measured.top - expectedTop) < 1, `Heading top was ${measured.top}`);
  assert.ok(Math.abs(measured.height - expectedHeight) < 1, `Heading height was ${measured.height}`);
}

async function checkHomeScrollEffects(page) {
  const effects = await page.evaluate(() => {
    const badge = document.querySelector('.scroll-down-circle-3');
    const button = document.querySelector('.scroll-down-circle-4');
    const link = button.querySelector('a');
    const shape = document.querySelector('.shape-image');
    const triggers = window.ScrollTrigger.getAll();
    const linkLeft = link.getBoundingClientRect().left - Number(window.gsap.getProperty(button, 'x'));
    const range = target => {
      const trigger = triggers.find(entry => entry.vars.scrub === true && entry.animation.targets?.().includes(target));
      return { start: trigger.start, end: trigger.end };
    };
    return {
      badge: range(badge), button: range(button), shapeY: shape.getBoundingClientRect().top,
      buttonInset: link.getBoundingClientRect().left - button.getBoundingClientRect().left,
      buttonDistance: innerWidth <= 575 ? Math.min(300, Math.max(0, linkLeft - 10)) : 300,
    };
  });
  assert.ok(Math.abs(effects.buttonInset - (page.viewportSize().width < 576 ? 45 : 5)) < 0.5);
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.scroll-down-circle-4')).opacity) > 0.99);
  const positions = [210, Math.round((effects.badge.start + effects.badge.end) / 2), 820, 0];
  for (const top of positions) {
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), top);
    await page.waitForFunction(({ effects, top }) => {
      const read = selector => {
        const style = getComputedStyle(document.querySelector(selector));
        return { matrix: new DOMMatrixReadOnly(style.transform), opacity: Number(style.opacity) };
      };
      const progress = ({ start, end }) => Math.max(0, Math.min(1, (top - start) / (end - start)));
      const badge = read('.scroll-down-circle-3');
      const button = read('.scroll-down-circle-4');
      const link = document.querySelector('.scroll-down-circle-4 a').getBoundingClientRect();
      const shape = document.querySelector('.shape-image').getBoundingClientRect();
      return Math.abs(badge.matrix.m42 + 300 * progress(effects.badge)) < 0.5
        && Math.abs(badge.opacity - (1 - progress(effects.badge))) < 0.01
        && Math.abs(button.matrix.m41 + effects.buttonDistance * progress(effects.button)) < 0.5
        && Math.abs(button.opacity - (1 - progress(effects.button))) < 0.01
        && Math.abs(shape.top + top - effects.shapeY) < 0.5
        && (innerWidth > 575 || link.left >= 9.5 && link.right <= innerWidth);
    }, { effects, top });
  }
  const backgroundImages = await page.evaluate(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    const sections = [...document.querySelectorAll('#content .layout-39 > .e-parent')];
    const result = ['light', 'dark'].map(theme => {
      root.dataset.theme = theme;
      return sections.map(section => getComputedStyle(section).backgroundImage);
    });
    root.dataset.theme = previous;
    return result;
  });
  for (const theme of backgroundImages) {
    assert.ok(theme[0].startsWith('linear-gradient('), 'Hero retains its horizontal texture');
    assert.ok(theme.every(image => !/line-1-4|bg-shape-4/.test(image)), 'Homepage vertical backgrounds');
  }
  return effects;
}

async function capture(route, profile) {
  const name = label(route, profile);
  const page = await browser.newPage(pageOptions(profile));
  const pageErrors = [];
  const broken = [];
  const origin = new URL(root).origin;
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('response', response => {
    if (new URL(response.url()).origin === origin && response.status() >= 400) broken.push(response.url());
  });
  try {
    const response = await page.goto(root + route.path, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200, route.path);
    await settle(page);
    const homeEffects = route.name === 'home' ? await checkHomeScrollEffects(page) : undefined;
    if (route.name === 'home' && profile.name === 'tablet') {
      await checkResponsiveHeading(page, '.layout-element-10ea850 h2', 208, 96);
      const edges = await page.locator('.layout-element-62d40f2').evaluate(panel =>
        [panel, panel.querySelector('.layout-element-e238be4 img')].map(element => {
          const box = element.getBoundingClientRect();
          return [box.left, box.right];
        }));
      assert.ok(edges.every(([left, right]) => left >= 0 && right <= profile.width));
    }
    if (route.name === 'home' && profile.name === 'mobile') {
      const card = page.locator('.layout-element-0d1b8dc .single-item-service-one a').last();
      await card.scrollIntoViewIfNeeded();
      await card.hover();
      await card.evaluate(async link => {
        const title = link.querySelector('.list-title');
        await Promise.allSettled(title.getAnimations().map(animation => animation.finished));
      });
      await page.waitForFunction(() => {
        const link = [...document.querySelectorAll('.layout-element-0d1b8dc .single-item-service-one a')].at(-1);
        if (!link.matches(':hover')) return false;
        const bounds = link.getBoundingClientRect();
        return [...link.querySelectorAll('h3, p')].every(element => {
          const text = document.createRange();
          text.selectNodeContents(element);
          const box = text.getBoundingClientRect();
          return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
        });
      });
      await page.mouse.move(0, 0);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }
    if (route.name === 'about-us') {
      if (profile.name === 'desktop') await checkResponsiveHeading(page, '.layout-element-d48ce33 h2', 277.187, 190.781);
      if (profile.name === 'tablet') await checkResponsiveHeading(page, '.layout-element-d48ce33 h2', 764.328, 144);
      await checkAboutCounters(page);
    }
    const footerThemes = await page.evaluate(() => {
      const root = document.documentElement;
      const previous = root.dataset.theme;
      const panels = [...document.querySelectorAll('#colophon .line_shape_hide')];
      const divider = document.querySelector('#colophon .layout-element-2200450 .layout-widget-container');
      const result = ['light', 'dark'].map(theme => {
        root.dataset.theme = theme;
        const style = getComputedStyle(divider);
        return { backgrounds: panels.map(panel => getComputedStyle(panel).backgroundImage), divider: style.borderTopWidth };
      });
      root.dataset.theme = previous;
      return result;
    });
    for (const footer of footerThemes) {
      assert.deepEqual(footer.backgrounds, ['none', 'none']);
      assert.equal(footer.divider, '1px');
    }
    if (route.name.startsWith('services--')) {
      const lowerImages = await page.locator('#content img').evaluateAll(images => images.slice(1).map(image => image.loading));
      assert.ok(lowerImages.length > 0 && lowerImages.every(loading => loading === 'lazy'));
    }
    const upcomingHeading = page.locator('#content :is(h2, h3, h4, h5, h6)[style*="opacity: 0"]').first();
    if (await upcomingHeading.count()) {
      const heading = await upcomingHeading.elementHandle();
      await heading.scrollIntoViewIfNeeded();
      await page.waitForFunction(element => Number(getComputedStyle(element).opacity) > 0.95, heading);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }
    if (route.name === 'home' && reference) {
      await page.waitForFunction(() => !document.querySelector('.rts_hero__title [style*="inline-block"]'), null, {
        timeout: 6500,
      });
    }
    const initial = route.name === 'home' && reference
      ? await page.screenshot({ animations: 'allow' })
      : null;
    const callout = route.name === 'services' ? await checkServicesCallout(page, profile) : undefined;
    if (callout) await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    for (let step = 1; step <= 35; step++) {
      const done = await page.evaluate(step => {
        scrollTo({ top: step * innerHeight * 0.78, behavior: 'instant' });
        return scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      }, step);
      await page.waitForTimeout(55);
      if (done) break;
    }
    await page.evaluate(async () => {
      const media = [...document.images].filter(image => image.getBoundingClientRect().width && image.currentSrc);
      await Promise.race([
        Promise.allSettled(media.map(image => image.decode())),
        new Promise(resolve => setTimeout(resolve, 2500)),
      ]);
    });
    await page.waitForTimeout(850);
    const measurements = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      headings: [...document.querySelectorAll('h1')].map(item => item.textContent.trim()),
      sections: [...document.querySelectorAll('#content .layout > .e-con, .reactheme-breadcrumbs, #colophon')]
        .filter(item => item.getBoundingClientRect().width)
        .map(item => ({ id: item.dataset.id || item.id || item.className, height: Math.round(item.getBoundingClientRect().height) })),
      failedImages: [...document.images].filter(image => image.complete && !image.naturalWidth
        && image.getBoundingClientRect().width && image.currentSrc).map(image => image.currentSrc),
      routes: [...new Set([...document.links].filter(link => link.origin === location.origin
        && link.pathname.endsWith('/')).map(link => link.pathname))],
    }));
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(500);
    const clip = await page.context().newCDPSession(page);
    const { data } = await clip.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      fromSurface: true,
      clip: { x: 0, y: 0, width: profile.width, height: measurements.height, scale: 1 },
    });
    const png = Buffer.from(data, 'base64');
    await writeFile(join(artifacts, name + '.png'), png);
    const entry = { name, url: route.path, viewport: profile, measurements, callout, homeEffects, footerThemes, pageErrors, broken };
    if (reference) {
      const referenceName = label({ ...route, name: shortNames[route.name] || route.name }, profile);
      const filename = referenceName + '-reference.png';
      const refreshed = refreshedReference ? await readFile(join(refreshedReference, filename)).catch(() => null) : null;
      const image = refreshed || await readFile(join(reference, filename)).catch(() => null);
      if (image) entry.comparison = compare(image, png, profile);
      if (initial) {
        const originalViewport = await readFile(join(reference, referenceName + '-viewport.png')).catch(() => null);
        if (originalViewport) entry.initialViewport = compare(originalViewport, initial, profile);
      }
    }
    verification.push(entry);
    assert.equal(measurements.width, profile.width, name + ' overflows');
    assert.ok(measurements.headings.length, name + ' has no primary heading');
    assert.deepEqual(pageErrors, [], name + ' has runtime errors');
    assert.deepEqual(broken, [], name + ' has failed local responses');
    assert.deepEqual(measurements.failedImages, [], name + ' has missing visible images');
    assert.ok(measurements.routes.every(link => link.startsWith(basePath + '/')
      && testedRoutes.has(link.slice(basePath.length))), name + ' has an unmapped internal route');
    console.log(name, measurements.height, entry.comparison?.referenceSize[1] ?? '', entry.comparison?.bands[0].differentPixelsPercent ?? '');
  } catch (error) {
    failures.push({ name, error: error.message });
    console.error(name, error.message);
  } finally {
    await page.close();
  }
}

async function interactions() {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const phone = await browser.newPage(pageOptions(profiles[2]));
  try {
    await desktop.goto(root);
    await settle(desktop);
    const search = desktop.locator('header .sticky_search');
    await search.click();
    await desktop.locator('.search-input').fill('branding');
    await desktop.locator('.search-input').press('Enter');
    await desktop.waitForURL('**/search/?s=branding');
    await desktop.locator(`#site-search-results a[href="${basePath}/services/branding-design/"]`).waitFor();

    await desktop.goto(root + '/portfolio/');
    await settle(desktop);
    const question = desktop.locator('.accordion-button').first();
    await question.click();
    assert.equal(await question.getAttribute('aria-expanded'), 'true');
    await question.click();
    assert.equal(await question.getAttribute('aria-expanded'), 'false');

    const tile = desktop.locator('.pa-gallery-img').first();
    await tile.scrollIntoViewIfNeeded();
    await tile.hover();
    await tile.locator('.pa-gallery-magnific-image').click();
    await desktop.locator('.site-lightbox[open] img').waitFor();
    await desktop.keyboard.press('ArrowRight');
    assert.equal(await desktop.locator('.site-lightbox-count').textContent(), '2 / 10');
    await desktop.keyboard.press('Escape');
    await desktop.locator('.site-lightbox[open]').waitFor({ state: 'detached' });

    await desktop.goto(root);
    await settle(desktop);
    const mode = desktop.locator('#headerSwitchCheckbox');
    await mode.evaluate(element => { element.click(); });
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), 'dark');
    await desktop.reload();
    await settle(desktop);
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), 'dark');
    await mode.evaluate(element => { element.click(); });
    const carousel = desktop.locator('.mySwiper-testimonials-mighty');
    await carousel.scrollIntoViewIfNeeded();
    await desktop.waitForFunction(() => document.querySelector('.mySwiper-testimonials-mighty')?.swiper?.initialized);
    const index = await carousel.evaluate(element => element.swiper.realIndex);
    await carousel.locator('.swiper-button-next').click();
    await desktop.waitForFunction(index => document.querySelector('.mySwiper-testimonials-mighty').swiper.realIndex !== index, index);
    const video = desktop.locator('video').first();
    await video.scrollIntoViewIfNeeded();
    await desktop.waitForFunction(() => document.querySelector('video').currentTime > 0 && !document.querySelector('video').paused);

    await phone.goto(root);
    await settle(phone);
    await phone.getByRole('button', { name: 'Open menu' }).tap();
    await phone.locator('#site-mobile-menu[open]').waitFor();
    const mobileLinks = phone.locator('#site-mobile-menu nav a');
    assert.equal(await mobileLinks.count(), 4);
    await phone.locator('#site-mobile-menu').getByRole('link', { name: 'Services', exact: true }).tap();
    await phone.waitForURL('**/services/');
    await phone.goto(root + '/portfolio/');
    await settle(phone);
    const mobileTile = phone.locator('.pa-gallery-img').first();
    await mobileTile.scrollIntoViewIfNeeded();
    const mobilePreview = mobileTile.locator('.pa-gallery-magnific-image');
    await mobileTile.locator('.pa-gallery-whole-link').tap({ position: { x: 10, y: 150 } });
    await mobilePreview.tap();
    await phone.locator('.site-lightbox[open] img').waitFor();
    await phone.getByRole('button', { name: 'Close preview' }).tap();

    await desktop.goto(root + '/contact/');
    await settle(desktop);
    const form = desktop.locator('form[data-site-form="contact"]');
    await form.locator('input[type="email"]').fill('local-test@example.com');
    await form.locator('button[type="submit"]').click();
    await form.getByRole('status').filter({ hasText: 'Online submission is unavailable' }).waitFor();
    console.log('Interactions passed: search, FAQ, lightbox, theme persistence, testimonial slider, video, mobile navigation, and form status.');
  } finally {
    await Promise.all([desktop.close(), phone.close()]);
  }
}

try {
  const captureJobs = Array.from({ length: process.env.ARCITECH_INTERACTIONS_ONLY ? 0 : 3 }, async () => {
    while (queue.length) {
      const { route, profile } = queue.shift();
      await capture(route, profile);
    }
  });
  await Promise.all(captureJobs);
  try {
    await interactions();
  } catch (error) {
    failures.push({ name: 'interactions', error: error.message });
    console.error(error);
  }
} finally {
  const report = process.env.ARCITECH_INTERACTIONS_ONLY ? 'interaction-verification.json'
    : filter ? 'targeted-verification.json' : 'verification.json';
  await writeFile(join(artifacts, report), JSON.stringify({ verification, failures }, null, 2));
  await browser.close();
}
if (failures.length) process.exitCode = 1;
