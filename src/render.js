// Turns content/content.json into HTML.
// The build (build.mjs) and the editor's live preview (admin/admin.js) both use this
// file, so what the owner sees while editing is exactly what gets published.

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
import { curriculumHtml, studioDate } from './curriculum.js';
import { isColor, onColor, themeHead } from './themes.js';

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => escapes[c]);

/** Only link types a visitor should ever follow. Anything else becomes "#". */
export function safeHref(href) {
  const h = String(href ?? '').trim();
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(h)) return h;
  if (/^\/(?![/\\])/.test(h)) return h;
  return '#';
}

export const slugify = (text) =>
  String(text ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const pagePath = (slug) => (slug ? `/${slug}` : '/');

/**
 * ctx.base      path prefix, e.g. "/chromepoleandaerial" on github.io, "" on the real domain
 * ctx.theme     optional theme id to show instead of today's (the editor's preview)
 * ctx.preview   true inside the editor: embeds become placeholders
 * ctx.asset     optional (path) => url, lets the editor show photos that aren't live yet
 * ctx.version   optional, added to the stylesheet and script addresses so browsers never pair new pages with old ones
 * ctx.hasSmall  optional (path) => bool, true when a "-800" version exists
 */
function helpers(ctx) {
  const base = ctx.base ?? '';
  const url = (href) => {
    const h = safeHref(href);
    if (ctx.rawLinks || !h.startsWith('/')) return h;
    const [path, hash] = h.split('#');
    const isFile = /\.[a-z0-9]+$/i.test(path);
    const clean = path === '/' || isFile ? path : `${path.replace(/\/$/, '')}/`;
    return base + clean + (hash ? `#${hash}` : '');
  };
  const asset = (path) => (ctx.asset ? ctx.asset(path) : url(path));
  const inline = (text) =>
    esc(text)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
        const raw = href.replace(/&amp;/g, '&');
        return `<a href="${esc(url(raw))}"${external(raw)}>${label}</a>`;
      })
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  const rich = (text) =>
    String(text ?? '')
      .replace(/\r/g, '')
      .split(/\n{2,}/)
      .map((block) => {
        const lines = block.split('\n').filter((l) => l.trim());
        if (!lines.length) return '';
        let out = '';
        let items = [];
        let para = [];
        const flush = () => {
          if (items.length) out += `<ul>${items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
          if (para.length) out += `<p>${para.map(inline).join('<br>')}</p>`;
          items = [];
          para = [];
        };
        for (const line of lines) {
          if (/^## /.test(line)) { flush(); out += `<h3>${inline(line.slice(3))}</h3>`; }
          else if (/^- /.test(line)) { if (para.length) flush(); items.push(line.slice(2)); }
          else { if (items.length) flush(); para.push(line); }
        }
        flush();
        return out;
      })
      .join('');
  const img = (path, alt, { sizes = '100vw', eager = false, focus = '', cls = '' } = {}) => {
    if (!path) return '';
    const small = path.replace(/(\.[a-z]+)$/i, '-800$1');
    const srcset = ctx.hasSmall?.(path) ? ` srcset="${esc(asset(small))} 800w, ${esc(asset(path))} 1600w" sizes="${sizes}"` : '';
    const style = /^\d{1,3}% \d{1,3}%$/.test(focus) ? ` style="object-position:${focus}"` : '';
    return `<img src="${esc(asset(path))}"${srcset} alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''}${style}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
  };
  const buttons = (list = []) => {
    const shown = list.filter((b) => b.label);
    if (!shown.length) return '';
    return `<div class="buttons">${shown
      .map((b) => `<a class="button${b.style === 'secondary' ? ' button-quiet' : ''}" href="${esc(url(b.href))}"${external(b.href)}>${esc(b.label)}</a>`)
      .join('')}</div>`;
  };
  return { url, asset, inline, rich, img, buttons };
}

/** Formatted text for the editor's text boxes, with links left exactly as saved. */
export const richHtml = (text) => helpers({ rawLinks: true }).rich(text);

const external = (href) => (/^https?:/i.test(String(href)) ? ' target="_blank" rel="noopener"' : '');
const heading = (text, level = 2) => (text ? `<h${level}>${esc(text)}</h${level}>` : '');
const embedNote = (text) => `<div class="embed-note">${esc(text)}</div>`;

// Each word sits in its own box so the poster headline can rise into place.
const words = (text) => String(text ?? '').split(/\s+/).filter(Boolean)
  .map((w, i) => `<span class="word"><span style="--i:${i}">${esc(w)}</span></span>`).join(' ');

function addToTab(tabs, name, id, html) {
  const tab = tabs.find((t) => t.name === name);
  if (tab) tab.html += html;
  else tabs.push({ name, id, html });
}

// site.js switches the tabs. Without it, and in the editor, everything shows.
const tabset = (tabs, ctx) => (tabs.length < 2 ? tabs.map((t) => t.html).join('') : `
<div class="tabset">
  <nav class="tabs" aria-label="On this page">${tabs.map((t, n) => `<a href="#${esc(t.id)}"${n || ctx.preview ? '' : ' class="current"'}>${esc(t.name)}</a>`).join('')}</nav>
  ${tabs.map((t, n) => `<div class="tab-panel"${n && !ctx.preview ? ' hidden' : ''}>${t.html}</div>`).join('')}
  ${ctx.preview ? '' : '<noscript><style>.tab-panel[hidden] { display: block; }</style></noscript>'}
</div>`);

const sections = {
  poster: (s, { h, level }) => `
    <div class="poster">
      <div class="poster-art">${h.img(s.image, s.imageAlt, { eager: true, sizes: '(min-width: 1100px) 45vw, 90vw' })}</div>
      <div class="poster-copy">${s.heading ? `<h${level}>${words(s.heading)}</h${level}>` : ''}<div class="poster-more"><div class="lead">${h.rich(s.text)}</div>${h.buttons(s.buttons)}</div></div>
    </div>`,

  hero: (s, { h, level }) => `
    <div class="wrap hero-grid">
      <div class="hero-copy">${heading(s.heading, level)}<div class="lead">${h.rich(s.text)}</div>${h.buttons(s.buttons)}</div>
      <div class="hero-photo slant">${h.img(s.image, s.imageAlt, { eager: true, focus: s.imageFocus, sizes: '(min-width: 860px) 50vw, 100vw' })}</div>
    </div>`,

  intro: (s, { h, level }) => `
    <div class="wrap intro">${heading(s.heading, level)}<div class="lead">${h.rich(s.text)}</div>${h.buttons(s.buttons)}</div>`,

  text: (s, { h, level }) => `
    <div class="wrap prose">${heading(s.heading, level)}${h.rich(s.text)}</div>`,

  callout: (s, { h, level }) => `
    <div class="wrap callout-inner"><div>${heading(s.heading, level)}${h.rich(s.text)}</div>${h.buttons(s.buttons)}</div>`,

  start: (s, { h, level }) => `
    <div class="wrap">
      <div class="start-top"><div>${heading(s.heading, level)}${h.rich(s.text)}</div>${h.buttons(s.buttons)}</div>
      <ol class="start-steps">${(s.items ?? []).map((i) => `<li><h3>${i.href ? `<a href="${esc(h.url(i.href))}"${external(i.href)}>${esc(i.title)}</a>` : esc(i.title)}</h3>${h.rich(i.text)}</li>`).join('')}</ol>
    </div>`,

  split: (s, { h, level }) => `
    <div class="wrap split-grid${s.imageSide === 'left' ? ' image-left' : ''}">
      <div class="split-copy">${heading(s.heading, level)}${h.rich(s.text)}${h.buttons(s.buttons)}</div>
      <div class="split-photo ${s.wholeImage ? 'whole' : 'slant'}">${h.img(s.image, s.imageAlt, { focus: s.imageFocus, sizes: '(min-width: 860px) 50vw, 100vw' })}</div>
    </div>`,

  cards: (s, { h, level }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <div class="cards">${(s.cards ?? []).map((c) => `
        <a class="card" href="${esc(h.url(c.href))}"${external(c.href)}>
          <div class="card-photo">${h.img(c.image, c.imageAlt, { sizes: '(min-width: 860px) 33vw, 100vw' })}</div>
          <h3>${esc(c.title)}</h3><p>${h.inline(c.text)}</p>
        </a>`).join('')}
      </div>
    </div>`,

  height: (s, { h, level }) => {
    const feet = Math.min(40, Math.max(1, Number(s.poleFeet) || 1));
    const marker = Number(s.markerFeet) || 0;
    const ticks = Array.from({ length: Math.floor(feet) + 1 }, (_, i) =>
      `<span class="tick${i % 5 === 0 ? ' tick-major' : ''}" style="bottom:${((i / feet) * 100).toFixed(2)}%">${i % 5 === 0 && i > 0 ? `<b>${i}</b>` : ''}</span>`).join('');
    return `
    <div class="wrap height-grid">
        <div class="height-copy">${heading(s.heading, level)}${h.rich(s.text)}
          ${s.specs?.length ? `<dl class="specs">${s.specs.map((x) => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join('')}</dl>` : ''}
          ${h.buttons(s.buttons)}</div>
        <div class="climb" data-feet="${esc(feet)}"><div class="ruler" role="img" aria-label="Height comparison: the pole is ${esc(feet)} feet tall${marker ? `, next to ${esc(s.markerLabel)} at ${esc(marker)} feet` : ''}">
          <div class="ruler-top"><span class="climb-feet">${esc(feet)}</span> ft</div>
          <div class="ruler-ticks">${ticks}</div>
          ${marker ? `<div class="ruler-marker" style="height:${Math.min(100, (marker / feet) * 100).toFixed(2)}%"><span>${esc(s.markerLabel)}, ${esc(marker)} ft</span></div>` : ''}
          <div class="ruler-pole"></div>
          <div class="ruler-dancer"></div>
        </div></div>
      </div>`;
  },

  features: (s, { h, level }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <div class="features">${(s.items ?? []).map((i) => `<div><h3>${esc(i.title)}</h3>${h.rich(i.text)}</div>`).join('')}</div>
    </div>`,

  steps: (s, { h, level }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <ol class="steps">${(s.steps ?? []).map((x) => `<li><div class="step-photo">${h.img(x.image, x.imageAlt, { sizes: '(min-width: 860px) 20vw, 50vw' })}</div>${x.text ? h.rich(x.text) : ''}</li>`).join('')}</ol>
    </div>`,

  photo: (s, { h }) => `
    <figure class="wrap photo"><div class="slant">${h.img(s.image, s.imageAlt)}</div>${s.caption ? `<figcaption>${h.inline(s.caption)}</figcaption>` : ''}</figure>`,

  // One review, or several that site.js slides through. Longer reviews get smaller type.
  // Older versions of the content kept a single quote directly on the section.
  quote: (s) => {
    const quotes = (s.quotes ?? [{ text: s.text, name: s.name }]).filter((q) => q.text?.trim());
    const words = (q) => q.text.trim().split(/\s+/).length;
    const slide = (q) => `<figure class="quote${words(q) > 50 ? ' long' : words(q) > 22 ? ' medium' : ''}" data-words="${words(q)}"><blockquote>“${esc(q.text.trim())}”</blockquote>${q.name ? `<figcaption>${esc(q.name)}</figcaption>` : ''}</figure>`;
    return `
    <div class="quotes"${quotes.length > 1 ? ' data-slides role="group" aria-label="Student reviews"' : ''}>
      <div class="quote-track"${quotes.length > 1 ? ' tabindex="0"' : ''}>${quotes.map(slide).join('')}</div>
      ${quotes.length > 1 ? `<div class="wrap quote-controls" hidden>
        <button type="button" data-step="-1" aria-label="Previous review">←</button>
        <button type="button" data-step="1" aria-label="Next review">→</button>
        <span class="quote-count">1 of ${quotes.length}</span>
        <button type="button" class="quote-pause">Pause</button>
      </div>` : ''}
    </div>`;
  },

  week: (s, { h, level, content, ctx }) => {
    const calendar = content.site.curriculum ?? {};
    const now = curriculumHtml(calendar, studioDate(), { open: ctx.preview });
    return `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <div class="week" data-edit="settings:curriculum" data-calendar="${esc(JSON.stringify(calendar))}">${now || (ctx.preview ? embedNote('The calendar has no dates for this week, so this section is hidden on the website.') : '')}</div>
      ${ctx.preview ? '' : '<noscript><style>.week { display: none !important; }</style></noscript>'}
    </div>`;
  },

  prices: (s, { h, level }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <div class="prices">${(s.groups ?? []).map((g) => `
        <div class="price-group"><h3>${esc(g.name)}</h3>
          <dl>${(g.rows ?? []).map((r) => `<div><dt>${esc(r.name)}</dt><dd>${esc(r.price)}</dd></div>`).join('')}</dl>
          ${g.note ? `<p class="note">${h.inline(g.note)}</p>` : ''}</div>`).join('')}
      </div>
    </div>`,

  faqs: (s, { h, level }) => `
    <div class="wrap faqs"><div class="faqs-title">${heading(s.heading, level)}</div>
      <div>${(s.items ?? []).map((i) => `<details><summary>${esc(i.q)}</summary><div class="answer">${h.rich(i.a)}</div></details>`).join('')}</div>
    </div>`,

  schedule: (s, { h, level, content, ctx }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      ${ctx.preview ? embedNote('Your live Momence schedule appears here.') : `
      <div id="ribbon-schedule"></div>
      <script async type="module" host_id="${esc(content.site.momenceId)}" teacher_ids="[]" location_ids="[]" tag_ids="[]" show_additional_teachers="true" show_substituted_teachers="true" default_filter="show-all" locale="en" lock_timezone="America/Chicago" src="https://momence.com/plugin/host-schedule/host-schedule.js"></script>`}
    </div>`,

  appointments: (s, { h, level, content, ctx }) => {
    const board = /^\d+$/.test(String(s.boardId ?? '')) ? `?boardId=${s.boardId}` : '';
    return `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      ${ctx.preview ? embedNote('Your live Momence appointment calendar appears here.') : `<iframe class="momence-frame" title="${esc(s.heading || 'Book an appointment')}" src="https://momence.com/appointments/${esc(content.site.momenceId)}${board}" loading="lazy" allowfullscreen></iframe>`}
    </div>`;
  },

  contact: (s, { h, level, content: { site } }) => `
    <div class="wrap">${heading(s.heading, level)}${h.rich(s.text)}
      <div class="contact">
        <address>${site.address.map(esc).join('<br>')}<br><a href="${esc(h.url(site.mapLink))}" target="_blank" rel="noopener">Open in Maps</a></address>
        <p><a href="mailto:${esc(site.email)}">${esc(site.email)}</a><br><a href="tel:${esc(site.phone.replace(/[^\d+]/g, ''))}">${esc(site.phone)}</a></p>
        <p>${site.social.map((l) => `<a href="${esc(h.url(l.href))}"${external(l.href)}>${esc(l.label)}</a>`).join('<br>')}</p>
      </div>
    </div>`,

  // Class types that share a tab name share a tab.
  classList: (s, { h, content, ctx }) => {
    const tabs = [];
    content.classGroups.forEach((g, i) => addToTab(tabs, g.tab?.trim() || g.name, g.id, `
      <section class="class-group${g.image ? '' : ' no-photo'}" id="${esc(g.id)}" data-edit="class:${i}">
        <div class="class-side"><h2>${esc(g.name)}</h2>${h.rich(g.intro)}
          ${g.image ? `<div class="class-photo slant">${h.img(g.image, g.imageAlt, { sizes: '(min-width: 860px) 33vw, 100vw' })}</div>` : ''}</div>
        <div class="class-items">${(g.classes ?? []).map((c) => `<article><h3>${esc(c.name)}</h3>${c.level ? `<p class="level">${esc(c.level)}</p>` : ''}${h.rich(c.text)}</article>`).join('')}</div>
      </section>`));
    return tabset(tabs.map((t) => ({ ...t, html: `<div class="wrap">${t.html}</div>` })), ctx);
  },

  instructorList: (s, { h, content }) => {
    const people = content.instructors.map((p, i) => ({ ...p, i })).filter((p) => !p.hidden);
    const groups = [...new Set(people.flatMap((p) => p.groups ?? []))];
    return `
    <div class="wrap">
      ${groups.length > 1 ? `<div class="filters" role="group" aria-label="Show instructors who teach" hidden>${['Everyone', ...groups].map((g, i) => `<button type="button" aria-pressed="${i === 0}" data-filter="${i ? esc(g) : ''}">${esc(g)}</button>`).join('')}</div>` : ''}
      <div class="people">${people.map((p) => `
        <article class="person" id="${esc(p.id)}" data-groups="${esc((p.groups ?? []).join('|'))}" data-edit="instructor:${p.i}">
          <div class="person-photo${p.photo ? '' : ' person-initial'}">${p.photo ? h.img(p.photo, p.photoAlt || p.name, { focus: p.photoFocus, sizes: '(min-width: 860px) 33vw, 100vw' }) : `<span aria-hidden="true">${esc(p.name.trim().charAt(0))}</span>`}</div>
          <h2>${esc(p.name)}${p.role ? ` <span class="role">${esc(p.role)}</span>` : ''}</h2>
          <p class="teaches">${esc(p.classes)}</p>
          ${p.bio || p.credentials ? `<details><summary>Read bio</summary><div class="answer">${h.rich(p.bio)}${h.rich(p.credentials)}</div></details>` : ''}
        </article>`).join('')}
      </div>
    </div>`;
  },
};

const ring = '<circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';
const heart = 'M20 30.5C13 25.5 9.5 21.5 9.5 17A5.5 5.5 0 0 1 20 14.7 5.5 5.5 0 0 1 30.5 17c0 4.5-3.5 8.5-10.5 13.5z';
const badgeIcons = {
  woman: `${ring}<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="20" cy="15.5" r="6"/><path d="M20 21.5v10M15.5 27h9"/></g>`,
  rainbow: `<clipPath id="heart"><path d="${heart}"/></clipPath>${ring}<g clip-path="url(#heart)">${['#e0605b', '#ea9a52', '#efd05c', '#62ad72', '#5a8ccb', '#9a6cbe'].map((c, i) => `<path fill="${c}" d="M8 ${(11 + i * 3.3).toFixed(1)}h24v3.4H8z"/>`).join('')}</g>`,
};
function badges(list, h) {
  const shown = (list ?? []).filter((b) => b.label);
  if (!shown.length) return '';
  const icon = (b) => (b.icon === 'image' && b.image ? `<img src="${esc(h.asset(b.image))}" alt="" width="36" height="36" loading="lazy">` : badgeIcons[b.icon] ? `<svg viewBox="0 0 40 40" aria-hidden="true">${badgeIcons[b.icon]}</svg>` : '');
  return `  <ul class="wrap badges" data-edit="settings:badges">${shown.map((b) => `<li>${icon(b)}${esc(b.label)}</li>`).join('')}</ul>\n`;
}

export const tones = ['blush', 'peach', 'red', 'black'];
const oneOf = (value, options, name) => (options.includes(value) ? ` ${name}-${value}` : '');
const sizes = ['small', 'large'];
const sizing = (s) => oneOf(s.textSize, sizes, 'text') + oneOf(s.space, sizes, 'space') + oneOf(s.photoSize, sizes, 'photo');

function announcement(a, h) {
  const own = a.tone === 'custom' ? onColor(isColor(a.color) ? a.color : '#f3c5bb') : null;
  return `<div class="bar${own ? ' tone-custom' : oneOf(a.tone, tones, 'tone')}${oneOf(a.size, ['small', 'large', 'xl'], 'size')}"${own ? ` style="--fill:${own.fill};color:${own.text}"` : ''} data-until="${esc(a.until)}" data-edit="settings:announcement"><p>${h.inline(a.text)}${a.label ? ` <a href="${esc(h.url(a.href))}"${external(a.href)}>${esc(a.label)}</a>` : ''}</p></div>`;
}

export const sectionTypes = Object.keys(sections);

export function renderBody(content, page, ctx = {}) {
  const h = helpers(ctx);
  const { site } = content;
  const a = site.announcement ?? {};
  // Only the original logo picture can be recolored; an uploaded one keeps its own colors.
  const tinted = site.theme?.tintLogo !== false && site.logo === '/images/logo.webp';
  const showBar = a.show && a.text && !(a.until && a.until < studioDate());
  const here = pagePath(page.slug);
  const link = (l) =>
    `<a href="${esc(h.url(l.href))}"${external(l.href)}${l.href === here ? ' aria-current="page"' : ''}>${esc(l.label)}</a>`;
  const visible = (page.sections ?? []).map((s, i) => ({ s, i })).filter(({ s }) => !s.hidden && sections[s.type]);
  const ids = new Set();
  // Neighboring sections that have a tab name become one set of tabs.
  let main = '';
  let tabs = [];
  const closeTabs = () => { main += tabset(tabs, ctx); tabs = []; };
  visible.forEach(({ s, i }, n) => {
    // Menus link to this one, so its address stays put when the heading changes.
    let id = s.type === 'start' ? 'new-here' : slugify(s.heading);
    if (!id || ids.has(id)) id = `section-${i + 1}`;
    ids.add(id);
    const level = n === 0 ? 1 : 2;
    const html = `<section id="${id}" class="section s-${s.type}${tones.includes(s.tone) ? ` toned tone-${s.tone}` : ''}${sizing(s)}"${s.type === 'week' && !ctx.preview && !curriculumHtml(content.site.curriculum) ? ' hidden' : ''} data-edit="section:${i}">${sections[s.type](s, { h, level, content, ctx })}</section>\n`;
    if (s.tab?.trim()) return addToTab(tabs, s.tab.trim(), id, html);
    closeTabs();
    main += html;
  });
  closeTabs();
  return `
<a class="skip" href="#main">Skip to content</a>
<header class="top" data-edit="settings:menu">
  <a class="logo${tinted ? ' logo-tinted' : ''}${oneOf(site.logoSize, sizes, 'logo')}"${tinted ? ` style="--logo:url(${esc(h.asset(site.logo))})"` : ''} href="${esc(h.url('/'))}"><img src="${esc(h.asset(site.logo))}" alt="${esc(site.name)}, home" width="640" height="362"></a>
  <nav class="menu" aria-label="Main">${site.menu.map(link).join('')}</nav>
  <a class="button top-button" href="${esc(h.url(site.menuButton.href))}"${external(site.menuButton.href)}>${esc(site.menuButton.label)}</a>
  <p class="top-social">${site.social.map(link).join('')}</p>
  <details class="mobile-menu">
    <summary aria-label="Menu"><span class="lines"></span></summary>
    <nav class="drawer" aria-label="Main">
      <div class="drawer-main">${site.menu.map(link).join('')}</div>
      <a class="button" href="${esc(h.url(site.menuButton.href))}"${external(site.menuButton.href)}>${esc(site.menuButton.label)}</a>
      <div class="drawer-more">${site.footerLinks.map(link).join('')}</div>
      <div class="drawer-social">${site.social.map(link).join('')}</div>
    </nav>
  </details>
</header>
${showBar ? announcement(a, h) : ''}
<main id="main">${main}</main>
<footer class="foot" data-edit="settings:contact">
  <div class="wrap foot-grid">
    <address>${site.address.map(esc).join('<br>')}</address>
    <p><a href="mailto:${esc(site.email)}">${esc(site.email)}</a><br><a href="tel:${esc(site.phone.replace(/[^\d+]/g, ''))}">${esc(site.phone)}</a><br>${site.social.map(link).join('<br>')}</p>
    <nav aria-label="More">${site.footerLinks.map(link).join('')}</nav>
  </div>
${badges(site.badges, h)}  <p class="wrap legal">© ${studioDate().slice(0, 4)} ${esc(site.name)}</p>
</footer>`;
}

export function renderPage(content, page, ctx = {}) {
  const h = helpers(ctx);
  const { site } = content;
  const origin = ctx.origin ?? 'https://chromepoleandaerial.com';
  const canonical = origin + (page.slug ? `/${page.slug}/` : '/');
  const title = !page.slug || page.title.includes('CHROME') ? page.title : `${page.title} | ${site.name}`;
  const ver = ctx.version ? `?v=${esc(ctx.version)}` : '';
  const share = origin + (site.shareImage || '');
  const business = {
    '@context': 'https://schema.org', '@type': 'SportsActivityLocation', name: site.name, url: origin, image: share,
    telephone: site.phone, email: site.email, address: site.address.join(', '), sameAs: site.social.map((s) => s.href),
  };
  const theme = themeHead(site.theme, { only: ctx.theme });
  return `<!doctype html>
<html lang="en" data-theme="${esc(theme.id)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${esc(canonical)}">
${ctx.noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:image" content="${esc(share)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${esc(h.url('/favicon.svg'))}" type="image/svg+xml">
<link rel="preload" href="${esc(h.url('/fonts/archivo.woff2'))}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${esc(h.url('/site.css'))}${ver}">
<style id="theme">${theme.style}</style>${theme.script && !ctx.preview ? `<script>${theme.script}</script>` : ''}
${page.slug ? '' : `<script type="application/ld+json">${JSON.stringify(business).replace(/</g, '\\u003c')}</script>`}
</head>
<body${ctx.preview ? ' class="preview"' : ''}>${renderBody(content, page, ctx)}
${ctx.preview ? '' : `<script src="${esc(h.url('/site.js'))}${ver}" defer></script>${page.sections.some((s) => s.type === 'week' && !s.hidden) ? `<script type="module" src="${esc(h.url('/curriculum.js'))}${ver}"></script>` : ''}`}
</body>
</html>
`;
}
