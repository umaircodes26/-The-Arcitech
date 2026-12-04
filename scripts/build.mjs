import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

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
if (endpoint && !/^https:\/\//i.test(endpoint) && !/^\/(?!\/)/.test(endpoint)) {
  throw new Error('ARCITECH_FORM_ENDPOINT must be an HTTPS URL or a local absolute path.');
}

function layout(page, content) {
  const styles = page.style.map(file => `<link rel="stylesheet" href="/assets/css/${file}">`).join('\n');
  const title = page.name === 'home' ? page.title : `${page.title} – The ArciTech`;
  return `<!doctype html>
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
</html>\n`;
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

for (const page of pages) {
  const content = await read(`src/pages/${page.name}.html`);
  await write(`${destination}${page.path}index.html`, layout(page, content));
}
await write(`${destination}/assets/search-index.json`, JSON.stringify(
  pages.map(({ title, path, searchText }) => ({ title, path, text: searchText })),
));
await write(`${destination}/search/index.html`, layout(
  { ...pages[0], name: 'search', title: 'Search Results', bodyClass: pages[0].bodyClass.replace(/^home /, '') },
  '<main class="site-search-results" id="content"><h1>Search Results</h1><div id="site-search-results" aria-live="polite"></div></main>',
));
console.log(`Built ${pages.length} pages and local search in ${resolve(destination)}.`);
