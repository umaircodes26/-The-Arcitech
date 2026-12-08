import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import { load } from 'cheerio';
import postcss from 'postcss';
import { routes } from './routes.mjs';

// One-time migration of the client-authorized public reference captures.
// The deployed site uses only the resulting HTML, CSS and local assets.
const origin = 'https://thearcitech.com';
const captures = '.migration';
const assets = new Map();
const pages = new Map();
const stylesheetFiles = new Set();
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 10);
const localRoutes = new Set(routes.map(route => route.path));
const mediaExtension = /\.(?:avif|cur|gif|ico|jpe?g|mp4|png|svg|webm|webp|woff2?|ttf|eot|otf)$/i;
const urlPattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
const write = async (file, data) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
};

for (const size of [87, 300]) {
  const source = `${origin}/wp-content/uploads/2024/12/The-ArciTech-07-${size}x${size}.png`;
  assets.set(source, { source, local: `/assets/icons/arcitech-favicon-${size}.png`, required: true });
}

function assetFolder(extension) {
  if (/^\.(?:woff2?|ttf|eot|otf)$/i.test(extension)) return 'fonts';
  if (/^\.(?:mp4|webm)$/i.test(extension)) return 'videos';
  if (/^\.cur$/i.test(extension)) return 'icons/cursors';
  if (/^\.ico$/i.test(extension)) return 'icons';
  return 'images';
}

function asset(input, base = origin, required = false) {
  if (!input || /^(?:data:|#|blob:)/i.test(input)) return input;
  let url;
  try {
    url = new URL(input, base);
  } catch {
    return input;
  }
  if (!/^https?:$/.test(url.protocol) || !mediaExtension.test(url.pathname)) return input;
  const extension = extname(url.pathname);
  if (!required && /^(?:\.eot|\.otf|\.ttf|\.woff)$/i.test(extension)) return input;
  url.hash = '';
  url.search = '';
  const key = url.href;
  if (!assets.has(key)) {
    const stem = decodeURIComponent(url.pathname.split('/').pop()).slice(0, -extension.length)
      .toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 100);
    const folder = assetFolder(extension);
    assets.set(key, { source: key, local: `/assets/${folder}/${stem}-${hash(key)}${extension}`, required });
  } else if (required) {
    assets.get(key).required = true;
  }
  return assets.get(key).local;
}

function cssUrls(css, base, required = false) {
  return css.replace(urlPattern, (match, double, single, unquoted) => {
    const value = double ?? single ?? unquoted;
    const original = /^data:image\/svg\+xml,.*?#\}(https?:\/\/.+)$/i.exec(value)?.[1] || value;
    const local = asset(original, base, required);
    return local === value ? match : `url("${local}")`;
  });
}

function link(href, base, text) {
  if (href === 'thearcitech.com') return '/';
  if (href?.startsWith('tel:') && href.includes('<br>')) return href.split('<br>')[0];
  if (href === '#' && /^case study$/i.test(text)) return '/portfolio/';
  if (href === '#' && /^update blog$/i.test(text)) return origin + '/blog/';
  if (href === '#' && /@/.test(text)) return 'mailto:' + text;
  if (!href || /^(?:#|tel:|mailto:)/i.test(href)) return href;
  const url = new URL(href, base);
  if (mediaExtension.test(url.pathname)) return asset(href, base, true);
  if (url.origin !== origin) return href;
  return localRoutes.has(url.pathname) ? url.pathname + url.search + url.hash : url.href;
}

function clean($, route, root) {
  const base = origin + route.path;
  root.find('script, link, style, noscript, .gsap-marker-start, .gsap-marker-end, .swiper-notification').remove();
  root.find('.elementor-hidden-desktop.elementor-hidden-tablet.elementor-hidden-mobile').remove();
  root.find('.elementor-invisible').removeClass('elementor-invisible');
  root.find('.e-parent').addClass('e-lazyloaded');
  root.find('.premium-img-gallery').removeClass('zoomin');
  root.find('img, source, video, iframe').each((_, element) => {
    const node = $(element);
    const source = node.attr('data-src') || node.attr('src');
    const set = node.attr('data-srcset') || node.attr('srcset');
    if (source) node.attr('src', element.name === 'iframe' ? source : asset(source, base, true));
    if (set) node.attr('srcset', set.split(/,\s+(?=https?:|\/)/).map(entry => {
      const [value, descriptor] = entry.trim().split(/\s+/);
      return [asset(value, base, true), descriptor].filter(Boolean).join(' ');
    }).join(', '));
    if (node.attr('data-sizes')) node.attr('sizes', node.attr('data-sizes'));
    if (node.attr('poster')) node.attr('poster', asset(node.attr('poster'), base, true));
    node.removeAttr('data-src data-srcset data-sizes data-ll-status').removeClass('lazy');
    if (element.name === 'iframe') node.attr('loading', 'lazy');
  });
  root.find('a[href]').each((_, element) => {
    const node = $(element);
    const value = link(node.attr('href'), base, node.text().trim());
    node.attr('href', value);
    if (value === '#' && /^\s*(Facebook-f|Twitter|Whatsapp|Skype)\s*$/i.test(node.text())) {
      node.attr('aria-disabled', 'true');
    }
    if (node.attr('target') === '_blank') node.attr('rel', 'noopener noreferrer');
  });
  root.find('[style]').each((_, element) => {
    const node = $(element);
    node.attr('style', cssUrls(node.attr('style'), base, true));
  });
  root.find('form').each((_, element) => {
    const form = $(element);
    if (form.hasClass('search-form')) {
      form.attr('action', '/search/');
      return;
    }
    form.removeAttr('action');
    if (form.find('input,textarea,select').length) {
      form.find('input[type="hidden"]').remove();
      form.attr('data-site-form', form.hasClass('metform-form-content') ? 'newsletter' : 'contact');
      form.append('<p class="site-form-status" role="status" hidden></p>');
    }
  });
  root.find('*').each((_, element) => {
    for (const attribute of Object.keys(element.attribs)) {
      if (/^on/i.test(attribute) || ['data-elementor-open-lightbox', 'data-elementor-lightbox-slideshow'].includes(attribute)) {
        $(element).removeAttr(attribute);
      }
    }
  });
}

function rename(markup) {
  return markup.replace(/\b(class|id|data-elementor-[\w-]+)="([^"]*)"/g, (_, attribute, value) =>
    `${attribute.replace('data-elementor-', 'data-layout-')}="${value.replace(/elementor/g, 'layout')}"`);
}

for (const route of routes) {
  const raw = await readFile(`${captures}/${route.name}.raw.html`, 'utf8');
  const capture = JSON.parse(await readFile(`${captures}/${route.name}.json`, 'utf8'));
  const $ = load(raw);
  if (!$('#page > header').length || !$('#content').length) throw new Error(`Missing content for ${route.path}`);
  pages.set(route.name, { $, capture });
}

const shell = pages.get('home').$;
const contact = pages.get('contact');
const renderedContact = load(contact.capture.bodyHTML);
const renderedNewsletter = renderedContact('footer .metform-form-content').first();
if (renderedNewsletter.length) {
  shell('footer [data-widget_type="metform.default"] .elementor-widget-container').first()
    .html(renderedContact.html(renderedNewsletter));
}
const header = shell('#page > header');
const footer = shell('#page > footer');
const shared = shell('#page > .sticky_form, #page > .rts-light-mood');
const accessories = shell('#loading-screen, #top-to-bottom, body > .rts-cursor');
for (const part of [header, footer, shared, accessories]) clean(shell, routes[0], part);

header.find('[class*="current-menu"], [class*="current_page"]').each((_, element) => {
  const node = shell(element);
  node.attr('class', node.attr('class').split(/\s+/).filter(value => !/^current[-_]/.test(value)).join(' '));
});
header.find('[aria-current]').removeAttr('aria-current');
header.find('.sticky_search').attr({ role: 'button', tabindex: '0', 'aria-label': 'Search', 'aria-expanded': 'false' });
header.find('.action-menu.hamburger').attr({ role: 'button', tabindex: '0', 'aria-label': 'Open menu', 'aria-expanded': 'false' });
shared.find('.close-search').attr({ role: 'button', tabindex: '0', 'aria-label': 'Close search' });
shared.find('.search-input').attr('aria-label', 'Search');
shared.find('.search-form button').attr('aria-label', 'Submit search');
shared.find('#headerSwitchCheckbox').attr('aria-label', 'Dark mode');

await write('src/components/header.html', rename(shell.html(header)));
await write('src/components/footer.html', rename(shell.html(footer)));
await write('src/components/shared.html', rename(shared.toArray().map(element => shell.html(element)).join('\n')));
await write('src/components/accessories.html', rename(accessories.toArray().map(element => shell.html(element)).join('\n')));

const usedLayoutIds = new Set();
for (const route of routes) {
  const { $, capture } = pages.get(route.name);
  const parts = $('#page > .reactheme-breadcrumbs, #page > .main-contain');
  clean($, route, parts);
  const content = parts.toArray().map(element => $.html(element)).join('\n');
  for (const value of content.matchAll(/\belementor-element-([a-f0-9]{6,})\b/g)) usedLayoutIds.add(value[1]);
  await write(`src/pages/${route.name}.html`, rename(content));
  pages.get(route.name).metadata = {
    ...route,
    bodyClass: capture.bodyClass.replace(/elementor/g, 'layout').replace(/e--ua-isTouchDevice/g, '').trim(),
    searchText: parts.text().replace(/\s+/g, ' ').trim().slice(0, 12000),
    style: [],
  };
}
for (const value of [shell.html(header), shell.html(footer), shell.html(shared)].join('').matchAll(/\belementor-element-([a-f0-9]{6,})\b/g)) {
  usedLayoutIds.add(value[1]);
}

for (const route of routes) {
  const { capture, metadata } = pages.get(route.name);
  for (const sheet of capture.sheets) {
    if (!sheet.css?.trim() || /\/google-fonts\/css\/(?:roboto|raleway)|fonts\.googleapis\.com|theia-sticky/.test(sheet.url + sheet.owner)) continue;
    const base = sheet.url.startsWith('blob:') ? origin : sheet.url;
    const source = postcss.parse(sheet.css, { from: undefined });
    source.walkRules(rule => {
      const selectors = rule.selectors.filter(selector => {
        return [...selector.matchAll(/\.elementor-element-([a-f0-9]{6,})\b/g)].every(id => usedLayoutIds.has(id[1]));
      });
      if (selectors.length) rule.selectors = selectors;
      else rule.remove();
    });
    source.walkAtRules('import', rule => rule.remove());
    source.walkAtRules('font-face', rule => {
      const family = rule.nodes.find(node => node.prop === 'font-family')?.value || '';
      if (!/Hanken Grotesk|Poppins|rt-icons|Font Awesome|swiper-icons|eicons/i.test(family)) rule.remove();
      rule.walkDecls('src', declaration => {
        const modern = declaration.value.match(/url\([^)]*\.woff2[^)]*\)(?:\s+format\([^)]*\))?/i);
        if (modern) declaration.value = modern[0];
      });
    });
    source.walkRules(rule => { rule.selector = rule.selector.replace(/elementor/g, 'layout'); });
    source.walkDecls(declaration => {
      declaration.prop = declaration.prop.replace(/elementor/g, 'layout');
      declaration.value = cssUrls(declaration.value, base)
        .replace(/var\(--elementor/g, 'var(--layout');
    });
    let css = source.toString();
    if (sheet.media && sheet.media !== 'all') css = `@media ${sheet.media}{\n${css}\n}`;
    if (!css.trim()) continue;
    const file = `layout-${hash(css)}.css`;
    if (!stylesheetFiles.has(file)) {
      await write(`src/css/reference/${file}`, css);
      stylesheetFiles.add(file);
    }
    metadata.style.push(file);
  }
}

const queue = [...assets.values()];
const failed = [];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (;;) {
    const item = queue.shift();
    if (!item) return;
    const file = 'public' + item.local;
    if ((await stat(file).catch(() => null))?.size) continue;
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(item.source, { signal: AbortSignal.timeout(22000) });
        if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
          throw new Error(`HTTP ${response.status}`);
        }
        const content = Buffer.from(await response.arrayBuffer());
        if (!content.length) throw new Error('Empty response');
        await write(file, content);
        error = null;
        break;
      } catch (cause) {
        error = cause.message;
      }
    }
    if (error) failed.push({ ...item, error });
  }
}));

await write('src/data/pages.json', JSON.stringify([...pages.values()].map(page => page.metadata), null, 2));
await write('src/data/assets.json', JSON.stringify([...assets.values()], null, 2));
await write('src/data/unavailable-assets.json', JSON.stringify(failed, null, 2));
console.log(`Imported ${pages.size} pages, ${stylesheetFiles.size} stylesheets, and ${assets.size - failed.length}/${assets.size} assets.`);
if (failed.length) console.log(`See src/data/unavailable-assets.json for ${failed.length} unavailable assets.`);
