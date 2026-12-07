import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = (process.env.ARCITECH_LOCAL_URL || 'http://127.0.0.1:4173').replace(/\/+$/, '');
const output = process.env.ARCITECH_ARTIFACTS || 'artifacts/performance-check';
const profiles = [
  { name: 'desktop', width: 1440, height: 1000, touch: false },
  { name: 'tablet', width: 768, height: 1024, touch: true },
  { name: 'mobile', width: 390, height: 844, touch: true },
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
const results = [];

async function swipe(page, profile) {
  const session = await page.context().newCDPSession(page);
  const x = Math.round(profile.width / 2);
  const start = Math.round(profile.height * 0.78);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
  for (let step = 1; step <= 7; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x, y: start - step * 53 }],
    });
    await page.waitForTimeout(24);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

async function check(profile, reducedMotion = 'no-preference') {
  const viewport = { width: profile.width, height: profile.height };
  const page = await browser.newPage({
    viewport, hasTouch: profile.touch, isMobile: profile.width < 500, reducedMotion,
  });
  const sequence = [];
  const failures = [];
  const requests = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }));
  page.on('response', response => {
    if (new URL(response.url()).origin === new URL(root).origin && response.status() >= 400) {
      failures.push(response.url() + ' ' + response.status());
    }
  });
  await page.addInitScript(() => {
    window.arcitechMetrics = { shiftWindows: [], lcp: 0, longTasks: [] };
    let first = 0;
    let prior = 0;
    let total = 0;
    const metrics = window.arcitechMetrics;
    for (const type of ['layout-shift', 'largest-contentful-paint', 'longtask']) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (type === 'layout-shift' && !entry.hadRecentInput) {
            if (entry.startTime - prior > 1000 || entry.startTime - first > 5000 || !prior) {
              if (prior) metrics.shiftWindows.push(total);
              first = entry.startTime;
              total = 0;
            }
            total += entry.value;
            prior = entry.startTime;
            metrics.cls = Math.max(metrics.cls || 0, total);
          }
          if (type === 'largest-contentful-paint') metrics.lcp = Math.round(entry.startTime);
          if (type === 'longtask') metrics.longTasks.push(Math.round(entry.duration));
        }
      }).observe({ type, buffered: true });
    }
  });

  try {
    await page.goto(root + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('#loading-screen').waitFor({ state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('.rts_hero__title [style*="inline-block"]'));
    await page.evaluate(() => document.fonts.ready);
    const initial = await page.evaluate(() => ({
      metrics: window.arcitechMetrics,
      source: document.querySelector('video source').getAttribute('src'),
      videoHeight: document.querySelector('video').getBoundingClientRect().height,
      loadedImages: [...document.images].filter(image => image.naturalWidth).length,
      lazyImages: document.querySelectorAll('img[loading="lazy"]').length,
      eagerLogo: document.querySelector('header .header-inner img').loading,
    }));
    const initialRequests = requests.slice();
    assert.equal(initial.source, null, 'Video should not have a source before approaching its section');
    assert.ok(initial.videoHeight > 0, 'Video space must be reserved before loading');
    assert.equal(initialRequests.filter(request => request.url.includes('.mp4')).length, 0);
    assert.equal(initial.eagerLogo, 'eager');
    assert.ok(initial.lazyImages > 15);

    if (profile.touch) {
      await swipe(page, profile);
      await page.waitForFunction(() => scrollY > 150);
      assert.equal(await page.locator('html.lenis').count(), 0);
      sequence.push('native touch swipe');
    } else if (reducedMotion === 'reduce') {
      assert.equal(await page.locator('html.lenis').count(), 0);
      assert.equal(initialRequests.some(request => request.url.endsWith('/lenis.js')), false);
      sequence.push('native reduced-motion scrolling');
    } else {
      await page.locator('html.lenis').waitFor();
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.evaluate(() => {
        window.wheelTrace = [];
        const start = performance.now();
        const sample = time => {
          wheelTrace.push([Math.round(time - start), scrollY]);
          if (time - start < 1200) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(1240);
      const samples = await page.evaluate(() => wheelTrace);
      assert.ok(new Set(samples.map(([, y]) => y)).size >= 5, 'Wheel motion should span multiple frames');
      const distance = samples.at(-1)[1];
      const timeTo95 = samples.find(([, y]) => y >= distance * 0.95)[0];
      assert.ok(distance >= 95 && distance <= 109, `Single wheel distance was ${distance}px`);
      assert.ok(timeTo95 >= 650 && timeTo95 <= 1000, `Wheel took ${timeTo95}ms to reach 95%`);
      for (let turn = 0; turn < 4; turn++) await page.mouse.wheel(0, 410);
      await page.waitForFunction(() => scrollY > 420);
      const beforeReverse = await page.evaluate(() => scrollY);
      for (let turn = 0; turn < 4; turn++) await page.mouse.wheel(0, -410);
      await page.waitForFunction(position => scrollY < position - 120, beforeReverse);
      await page.keyboard.press('End');
      await page.waitForFunction(() => document.documentElement.scrollHeight - innerHeight - scrollY < 30);
      await page.waitForTimeout(200);
      await page.keyboard.press('Home');
      await page.waitForFunction(() => scrollY < 2);
      sequence.push('paced wheel', 'fast wheel', 'reverse wheel', 'keyboard End and Home');
      initial.wheelTrace = samples;
      initial.wheelDistance = distance;
      initial.wheelTimeTo95 = timeTo95;
    }

    const reveal = page.locator('.layout-element-401e8fe .rts-text-anim').first();
    await reveal.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const element = document.querySelector('.layout-element-401e8fe .rts-text-anim');
      return element && [element, ...element.querySelectorAll('p > [style]')]
        .every(line => Number(getComputedStyle(line).opacity) > 0.99);
    });
    sequence.push('reveal after a quick jump');
    await page.locator('.large-video-playing video').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    const videoHeight = await page.locator('video').evaluate(video => video.getBoundingClientRect().height);
    assert.ok(videoHeight > 0);
    if (reducedMotion === 'reduce') {
      assert.equal(await page.locator('video').evaluate(video => video.paused), true);
    } else {
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0 && !document.querySelector('video').paused);
    }
    await page.getByRole('button', { name: 'Back to top' }).click();
    await page.waitForFunction(() => scrollY < 2);
    await page.waitForFunction(() => document.querySelector('video').paused);
    sequence.push('deferred video', 'playback visibility', 'Back to top');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#loading-screen').waitFor({ state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('.rts_hero__title [style*="inline-block"]'));
    assert.equal(await page.locator('video source').getAttribute('src'), null);
    await page.screenshot({ path: join(output, profile.name + '-' + reducedMotion + '.png') });
    assert.deepEqual(failures, []);
    results.push({ profile: profile.name, reducedMotion, initial, initialRequests, sequence, failures });
    console.log(`PASS ${profile.name} ${reducedMotion} CLS ${(initial.metrics.cls || 0).toFixed(3)} LCP ${initial.metrics.lcp}ms ${initialRequests.length} requests`);
  } finally {
    await page.close();
  }
}

try {
  // Measure profiles sequentially so conditions on one page do not distort another's timing.
  for (const profile of profiles) await check(profile);
  await check(profiles[0], 'reduce');
} finally {
  await writeFile(join(output, 'performance.json'), JSON.stringify(results, null, 2));
  await browser.close();
}
