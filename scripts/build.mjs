import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { load } from 'cheerio';
import { prepareMedia } from './prepare-media.mjs';

const destination = 'dist';
const read = file => readFile(file, 'utf8');
const write = async (file, contents) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
};
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const pages = JSON.parse(await read('src/pages.json'));
const cssSources = new Map();
const cssBundles = new Map();
const [header, footer, shared, accessories] = await Promise.all(
  ['header', 'footer', 'shared', 'accessories'].map(name => read(`src/partials/${name}.html`)),
);
const endpoint = process.env.ARCITECH_FORM_ENDPOINT ?? '';
const basePath = (process.env.ARCITECH_BASE_PATH ?? '').replace(/\/+$/, '');
if (basePath && !/^(?:\/[a-z0-9._~-]+)+$/i.test(basePath)) {
  throw new Error('ARCITECH_BASE_PATH must be an absolute URL path, such as /repository-name.');
}
if (endpoint && !/^https:\/\//i.test(endpoint) && !/^\/(?!\/)/.test(endpoint)) {
  throw new Error('ARCITECH_FORM_ENDPOINT must be an HTTPS URL or a local absolute path.');
}

function sitePath(value) {
  return /^\/(?!\/)/.test(value) ? basePath + value : value;
}

function rebaseCss(css) {
  return css.replace(/(url\(\s*["']?)(\/(?!\/)[^)"'\s]+)/gi, (_, prefix, url) => prefix + sitePath(url));
}

async function buildStyles(page) {
  const files = page.style;
  for (const file of files) {
    if (!cssSources.has(file)) cssSources.set(file, read('src/styles/reference/' + file));
  }
  const separate = new Set();
  for (const file of files) {
    if (/@(?:charset|import|namespace)\b/i.test(await cssSources.get(file))) separate.add(file);
  }
  const peers = pages.filter(candidate => candidate !== page).map(candidate => candidate.style);
  const shared = new Set(peers.flat());
  const styles = [];
  for (let start = 0; start < files.length;) {
    let count = 1;
    if (!separate.has(files[start])) {
      for (const peer of peers) {
        for (let index = peer.indexOf(files[start]); index !== -1; index = peer.indexOf(files[start], index + 1)) {
          let length = 1;
          while (start + length < files.length && peer[index + length] === files[start + length]
            && !separate.has(files[start + length])) length++;
          count = Math.max(count, length);
        }
      }
      if (!shared.has(files[start])) {
        while (start + count < files.length && !shared.has(files[start + count])
          && !separate.has(files[start + count])) count++;
      }
    }
    const group = files.slice(start, start + count);
    const name = count === 1 ? group[0] : 'bundle-' + createHash('sha256').update(group.join('\n')).digest('hex').slice(0, 12) + '.css';
    if (!cssBundles.has(name)) {
      cssBundles.set(name, Promise.all(group.map(file => cssSources.get(file)))
        .then(parts => writeFile(`${destination}/assets/css/${name}`, rebaseCss(parts.join('\n')))));
    }
    styles.push(name);
    start += count;
  }
  await Promise.all(styles.map(file => cssBundles.get(file)));
  return styles;
}

function rebaseHtml($) {
  if (!basePath) return;
  $('[href], [src], [poster], [action], [srcset], [style], [data-video-src]').each((_, element) => {
    const node = $(element);
    for (const attribute of ['href', 'src', 'poster', 'action', 'data-video-src']) {
      const value = node.attr(attribute);
      if (value) node.attr(attribute, sitePath(value));
    }
    const candidates = node.attr('srcset');
    if (candidates) {
      node.attr('srcset', candidates.replace(/(^|,\s*)(\/(?!\/)[^,\s]+)/g, (_, prefix, url) => prefix + sitePath(url)));
    }
    const inlineStyle = node.attr('style');
    if (inlineStyle) node.attr('style', rebaseCss(inlineStyle));
  });
}

async function layout(page, content) {
  const styles = page.publishedStyles.map(file => `<link rel="stylesheet" href="/assets/css/${file}">`).join('\n');
  const title = page.name === 'home' ? page.title : `${page.title} – The ArciTech`;
  const $ = load(`<!doctype html>
<html lang="en-GB" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="The ArciTech provides strategy, design, and development services.">
<meta name="site-form-endpoint" content="${escape(endpoint)}">
<link rel="preload" href="/assets/fonts/hankengrotesk-ievn2yzdlwugjpnzaiwfxs9tytpd59a-011984f81d.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/rt-icons-6feaa76287.woff2" as="font" type="font/woff2" crossorigin>
<link rel="icon" type="image/png" href="/assets/images/arcitech-favicon-87.png" sizes="87x87">
<link rel="apple-touch-icon" href="/assets/images/arcitech-favicon-300.png">
<title>${escape(title)}</title>
<script>document.documentElement.setAttribute('data-site-js','')</script>
<noscript><style>#loading-screen{display:none}</style></noscript>
${styles}
<link rel="stylesheet" href="/assets/css/site.css">
<script defer src="/assets/js/gsap.min.js"></script>
<script defer src="/assets/js/ScrollTrigger.min.js"></script>
<script defer src="/assets/js/SplitText.min.js"></script>
${content.includes('swiper-wrapper') ? '<script defer src="/assets/js/swiper-bundle.min.js"></script>' : ''}
<script type="module" src="/assets/js/site.js"></script>
</head>
<body class="${escape(page.bodyClass)}" data-page="${escape(page.name)}">
${accessories}
<div id="page" class="site">
${shared}
${header}
${content}
${footer}
</div>
</body>
</html>\n`);
  await prepareMedia($, page);
  rebaseHtml($);
  return $.html();
}

await mkdir(destination, { recursive: true });
await mkdir(`${destination}/assets/css`, { recursive: true });
await mkdir(`${destination}/assets/js`, { recursive: true });
await Promise.all([
  cp('public', destination, { recursive: true }),
  read('src/styles/site.css').then(css => writeFile(`${destination}/assets/css/site.css`, rebaseCss(css))),
  cp('src/js', `${destination}/assets/js`, { recursive: true }),
  cp('node_modules/gsap/dist/gsap.min.js', `${destination}/assets/js/gsap.min.js`),
  cp('node_modules/gsap/dist/ScrollTrigger.min.js', `${destination}/assets/js/ScrollTrigger.min.js`),
  cp('node_modules/gsap/dist/SplitText.min.js', `${destination}/assets/js/SplitText.min.js`),
  cp('node_modules/swiper/swiper-bundle.min.js', `${destination}/assets/js/swiper-bundle.min.js`),
  cp('node_modules/lenis/dist/lenis.mjs', `${destination}/assets/js/lenis.js`),
]);

for (const page of pages) {
  page.publishedStyles = await buildStyles(page);
  const content = await read(`src/pages/${page.name}.html`);
  await write(`${destination}${page.path}index.html`, await layout(page, content));
}
await write(`${destination}/assets/search-index.json`, JSON.stringify(
  pages.map(({ title, path, searchText }) => ({ title, path: sitePath(path), text: searchText })),
));
await write(`${destination}/search/index.html`, await layout(
  { ...pages[0], name: 'search', title: 'Search Results', bodyClass: pages[0].bodyClass.replace(/^home /, '') },
  '<main class="site-search-results" id="content"><h1>Search Results</h1><div id="site-search-results" aria-live="polite"></div></main>',
));
console.log(`Built ${pages.length} pages and local search in ${resolve(destination)}.`);
