import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { load } from 'cheerio';

const destination = 'dist';
const read = file => readFile(file, 'utf8');
const write = async (file, contents) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
};
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const pages = JSON.parse(await read('src/pages.json'));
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

function rebaseHtml(html) {
  if (!basePath) return html;
  const $ = load(html);
  $('[href], [src], [poster], [action], [srcset], [style]').each((_, element) => {
    const node = $(element);
    for (const attribute of ['href', 'src', 'poster', 'action']) {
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
  return $.html();
}

function layout(page, content) {
  const styles = page.style.map(file => `<link rel="stylesheet" href="/assets/css/${file}">`).join('\n');
  const title = page.name === 'home' ? page.title : `${page.title} – The ArciTech`;
  return rebaseHtml(`<!doctype html>
<html lang="en-GB" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="The ArciTech provides strategy, design, and development services.">
<meta name="site-form-endpoint" content="${escape(endpoint)}">
<link rel="icon" type="image/png" href="/assets/images/arcitech-favicon-87.png" sizes="87x87">
<link rel="apple-touch-icon" href="/assets/images/arcitech-favicon-300.png">
<title>${escape(title)}</title>
${styles}
<link rel="stylesheet" href="/assets/css/site.css">
<script defer src="/assets/js/gsap.min.js"></script>
<script defer src="/assets/js/ScrollTrigger.min.js"></script>
<script defer src="/assets/js/SplitText.min.js"></script>
<script defer src="/assets/js/swiper-bundle.min.js"></script>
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
}

await mkdir(destination, { recursive: true });
await mkdir(`${destination}/assets/css`, { recursive: true });
await mkdir(`${destination}/assets/js`, { recursive: true });
await Promise.all([
  cp('public', destination, { recursive: true }),
  cp('src/styles/reference', `${destination}/assets/css`, { recursive: true }),
  cp('src/styles/site.css', `${destination}/assets/css/site.css`),
  cp('src/js', `${destination}/assets/js`, { recursive: true }),
  cp('node_modules/gsap/dist/gsap.min.js', `${destination}/assets/js/gsap.min.js`),
  cp('node_modules/gsap/dist/ScrollTrigger.min.js', `${destination}/assets/js/ScrollTrigger.min.js`),
  cp('node_modules/gsap/dist/SplitText.min.js', `${destination}/assets/js/SplitText.min.js`),
  cp('node_modules/swiper/swiper-bundle.min.js', `${destination}/assets/js/swiper-bundle.min.js`),
]);

if (basePath) {
  const cssDirectory = `${destination}/assets/css`;
  const styles = new Set(pages.flatMap(page => page.style).concat('site.css'));
  await Promise.all((await readdir(cssDirectory)).filter(file => styles.has(file)).map(async file => {
    const path = `${cssDirectory}/${file}`;
    await writeFile(path, rebaseCss(await read(path)));
  }));
}

for (const page of pages) {
  const content = await read(`src/pages/${page.name}.html`);
  await write(`${destination}${page.path}index.html`, layout(page, content));
}
await write(`${destination}/assets/search-index.json`, JSON.stringify(
  pages.map(({ title, path, searchText }) => ({ title, path: sitePath(path), text: searchText })),
));
await write(`${destination}/search/index.html`, layout(
  { ...pages[0], name: 'search', title: 'Search Results', bodyClass: pages[0].bodyClass.replace(/^home /, '') },
  '<main class="site-search-results" id="content"><h1>Search Results</h1><div id="site-search-results" aria-live="polite"></div></main>',
));
console.log(`Built ${pages.length} pages and local search in ${resolve(destination)}.`);
