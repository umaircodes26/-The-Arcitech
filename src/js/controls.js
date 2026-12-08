import { activate, all, iconButton, one, reduced } from './dom.js';

export function headerControls() {
  const bar = one('#reactheme-header .header-inner');
  const menu = one('header .header-inner .action-menu.hamburger');
  const search = one('header .sticky_search');
  const searchLayer = one('.rts-search-popup');
  const nav = document.createElement('dialog');
  nav.className = 'site-mobile-nav';
  nav.id = 'site-mobile-menu';
  nav.setAttribute('aria-label', 'Main menu');
  const close = iconButton('Close menu', 'site-mobile-close', 'rt-xmark');
  const list = document.createElement('nav');
  const links = new Map(all('header .header-inner nav a[href]').map(link => [link.getAttribute('href'), link]));
  for (const link of links.values()) {
    const copy = document.createElement('a');
    copy.href = link.href;
    copy.textContent = link.textContent.trim();
    if (link.pathname === location.pathname) {
      link.setAttribute('aria-current', 'page');
      copy.setAttribute('aria-current', 'page');
    }
    list.append(copy);
  }
  nav.append(close, list);
  document.body.append(nav);
  menu?.setAttribute('aria-controls', nav.id);
  activate(menu, event => {
    event.preventDefault();
    nav.showModal();
    menu.setAttribute('aria-expanded', 'true');
    document.body.classList.add('site-menu-open');
    close.focus();
  });
  close.addEventListener('click', () => nav.close());
  nav.addEventListener('close', () => {
    menu.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('site-menu-open');
    menu.focus();
  });
  matchMedia('(min-width: 1025px)').addEventListener('change', event => {
    if (event.matches && nav.open) nav.close();
  });

  function toggleSearch(open) {
    document.body.classList.toggle('search-active', open);
    document.body.classList.toggle('search-close', !open);
    searchLayer.inert = !open;
    search.setAttribute('aria-expanded', String(open));
    if (open) requestAnimationFrame(() => one('.search-input', searchLayer).focus());
    else search.focus();
  }
  searchLayer.inert = true;
  activate(search, () => toggleSearch(true));
  activate(one('.close-search', searchLayer), () => toggleSearch(false));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.body.classList.contains('search-active')) toggleSearch(false);
  });

  const theme = one('#headerSwitchCheckbox');
  let storedTheme = 'light';
  try { storedTheme = localStorage.getItem('theme') || storedTheme; } catch { /* in-memory fallback */ }
  document.documentElement.dataset.theme = storedTheme;
  if (theme) {
    theme.checked = storedTheme === 'dark';
    theme.addEventListener('change', () => {
      const value = theme.checked ? 'dark' : 'light';
      document.documentElement.dataset.theme = value;
      try { localStorage.setItem('theme', value); } catch { /* in-memory fallback */ }
    });
  }

  const top = one('#top-to-bottom');
  if (top) {
    top.setAttribute('role', 'button');
    top.setAttribute('tabindex', '0');
    top.setAttribute('aria-label', 'Back to top');
    activate(top, () => window.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' }));
  }
  const scroll = () => {
    bar?.classList.add('stuck');
    bar?.classList.toggle('sticky', scrollY >= bar.getBoundingClientRect().height);
    top?.classList.toggle('site-back-visible', scrollY > 150);
  };
  window.addEventListener('scroll', scroll, { passive: true });
  window.addEventListener('resize', scroll);
  scroll();
  all('a[aria-disabled="true"]').forEach(link => link.addEventListener('click', event => event.preventDefault()));
}

export function galleryControls() {
  const links = all('.pa-gallery-magnific-image');
  if (!links.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'site-lightbox';
  dialog.setAttribute('aria-label', 'Project image preview');
  const close = iconButton('Close preview', 'site-lightbox-close', 'rt-xmark');
  const previous = iconButton('Previous image', 'site-lightbox-previous', 'rt-angle-left');
  const next = iconButton('Next image', 'site-lightbox-next', 'rt-angle-right');
  const picture = document.createElement('img');
  const count = document.createElement('span');
  count.className = 'site-lightbox-count';
  dialog.append(picture, count, previous, next, close);
  document.body.append(dialog);
  let index = 0;
  let trigger;
  function show(offset) {
    index = (index + offset + links.length) % links.length;
    const tile = links[index].closest('.pa-gallery-img');
    picture.src = links[index].href;
    picture.alt = one('img', tile)?.alt || `Project preview ${index + 1}`;
    count.textContent = `${index + 1} / ${links.length}`;
  }
  links.forEach((link, position) => {
    link.setAttribute('aria-label', `Open project preview ${position + 1}`);
    const tile = link.closest('.pa-gallery-img');
    const visit = one('.pa-gallery-whole-link', tile);
    if (visit && matchMedia('(hover: none)').matches) {
      visit.addEventListener('click', event => {
        if (tile.classList.contains('site-gallery-controls-open')) return;
        event.preventDefault();
        all('.site-gallery-controls-open').forEach(item => item.classList.remove('site-gallery-controls-open'));
        tile.classList.add('site-gallery-controls-open');
      });
    }
    link.addEventListener('click', event => {
      event.preventDefault();
      trigger = link;
      index = position;
      show(0);
      dialog.showModal();
      close.focus();
    });
  });
  close.addEventListener('click', () => dialog.close());
  previous.addEventListener('click', () => show(-1));
  next.addEventListener('click', () => show(1));
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => trigger?.focus());
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(-1);
    if (event.key === 'ArrowRight') show(1);
  });
}

export function accordionControls() {
  all('.accordion, .rts-accordion').forEach(accordion => {
    const controls = all('.accordion-button[aria-controls]', accordion);
    function set(control, expanded) {
      const content = document.getElementById(control.getAttribute('aria-controls'));
      control.setAttribute('aria-expanded', String(expanded));
      control.classList.toggle('collapsed', !expanded);
      content?.classList.toggle('show', expanded);
    }
    controls.forEach(control => {
      set(control, control.getAttribute('aria-expanded') === 'true');
      control.addEventListener('click', () => {
        const opening = control.getAttribute('aria-expanded') !== 'true';
        controls.forEach(value => set(value, value === control && opening));
      });
    });
  });
}

export function siteForms() {
  all('form[data-site-form]').forEach(form => {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const status = one('.site-form-status', form);
      const endpoint = one('meta[name="site-form-endpoint"]')?.content;
      status.hidden = false;
      if (!endpoint) {
        status.textContent = 'Online submission is unavailable. Please contact Info@thearcitech.com.';
        return;
      }
      const submit = one('[type="submit"]', form);
      submit.disabled = true;
      status.textContent = 'Sending…';
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ form: form.dataset.siteForm, fields: Object.fromEntries(new FormData(form)) }),
        });
        if (!response.ok) throw new Error('Submission failed');
        status.textContent = 'Thank you.';
        form.reset();
      } catch {
        status.textContent = 'Your submission could not be sent. Please try again.';
      } finally {
        submit.disabled = false;
      }
    });
  });
}

export async function siteSearch() {
  const list = one('#site-search-results');
  if (!list) return;
  const query = new URLSearchParams(location.search).get('s')?.trim() || '';
  one('main h1').textContent = query ? `Search Results for: ${query}` : 'Search Results';
  if (!query) {
    list.textContent = 'Enter a search term.';
    return;
  }
  try {
    const response = await fetch(new URL('../data/search-index.json', import.meta.url));
    if (!response.ok) throw new Error('Search index unavailable');
    const index = await response.json();
    const needle = query.toLocaleLowerCase();
    const matches = index.filter(entry => (entry.title + ' ' + entry.text).toLocaleLowerCase().includes(needle));
    matches.sort((left, right) => Number(right.title.toLocaleLowerCase().includes(needle))
      - Number(left.title.toLocaleLowerCase().includes(needle)));
    for (const result of matches) {
      const entry = document.createElement('article');
      const title = document.createElement('h2');
      const link = document.createElement('a');
      link.href = result.path;
      link.textContent = result.title;
      title.append(link);
      const snippet = document.createElement('p');
      const edge = Math.max(0, result.text.toLocaleLowerCase().indexOf(needle) - 45);
      snippet.textContent = (edge ? '…' : '') + result.text.slice(edge, edge + 200) + '…';
      entry.append(title, snippet);
      list.append(entry);
    }
    if (!matches.length) list.textContent = 'No results found.';
  } catch {
    list.textContent = 'Search is temporarily unavailable.';
  }
}
