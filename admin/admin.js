import { config } from './config.js';
import { renderPage, richHtml, slugify } from './render.js';
import { findProblem } from './validate.js';
import { classGroup, instructor, pageFields, season, sectionKinds, settings, sizeFields } from './schema.js';
import { studioDate } from './curriculum.js';
import { builtIn, customThemes, findTheme, fromTwoColors, isColor, keepThemes, themeOn } from './themes.js';

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const api = local ? '/api' : config.api.replace(/\/$/, '');
const base = location.pathname.replace(/\/admin(\/.*)?$/, '');
const app = document.getElementById('app');
const toastBox = document.getElementById('toast');

let token = sessionStorage.getItem('chrome-editor') ?? '';
let content = null; // what's being edited
let saved = ''; // what's published, as text
let baseVersion = ''; // which published version the edits started from
let view = { kind: 'page', index: 0 };
let phone = matchMedia('(max-width: 620px)').matches; // preview size
let showPreview = false; // phones only: form or preview
let publishing = false;
let ui = {};
const open = new WeakSet(); // list items that are expanded
const photos = new Map(); // new photos: path -> { url, files: [{ path, blob, sha }] }

/* ---------- Small helpers ---------- */

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

let toastTimer;
function toast(message, { action, run, error, stay } = {}) {
  clearTimeout(toastTimer);
  toastBox.replaceChildren(h('div', { class: error ? 'toast error' : 'toast' }, h('span', {}, message),
    action && h('button', { type: 'button', onclick: () => { toastBox.replaceChildren(); run(); } }, action),
    h('button', { type: 'button', class: 'close', 'aria-label': 'Dismiss', onclick: () => toastBox.replaceChildren() }, '×')));
  if (!stay && !error) toastTimer = setTimeout(() => toastBox.replaceChildren(), 9000);
}

function dialog(title, body, actions) {
  return new Promise((resolve) => {
    const box = h('dialog', { 'aria-label': title }, h('h2', {}, title), body,
      h('div', { class: 'row end' }, actions.map(([label, value, style]) => h('button', { type: 'button', class: style ?? 'quiet', onclick: () => box.close(value) }, label))));
    box.addEventListener('close', () => { box.remove(); resolve(box.returnValue); });
    document.body.append(box);
    box.showModal();
  });
}

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function call(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(api + path, { method, body, headers: token ? { authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, 'Couldn’t connect. Check your internet, then try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again.');
  return data;
}

const dirty = () => content !== null && JSON.stringify(content) !== saved;

/* ---------- Signing in ---------- */

function setToken(value) {
  token = value;
  if (value) sessionStorage.setItem('chrome-editor', value);
  else sessionStorage.removeItem('chrome-editor');
}

/** Shows the sign-in card. Over the editor when a session runs out, so edits survive. */
function signIn(message = '') {
  return new Promise((resolve) => {
    const button = h('div', { class: 'google' });
    const note = h('p', { class: 'error-text', role: 'alert' }, message);
    const card = h('dialog', { class: 'signin', 'aria-label': 'Sign in', oncancel: (e) => e.preventDefault() },
      h('img', { src: '../images/logo.webp', alt: 'CHROME Pole & Aerial', width: 160 }),
      h('h1', {}, 'Edit your website'), h('p', {}, content ? 'Sign in again to keep going. Your changes are still here.' : 'Sign in with the Google account Mickey added for you.'), button, note);
    document.body.append(card);
    card.showModal();
    const finish = async (credential) => {
      try {
        setToken((await call('/session', { method: 'POST', body: JSON.stringify({ credential }) })).token);
        card.close(); card.remove(); resolve();
      } catch (error) { note.textContent = error.message; }
    };
    if (local) {
      button.append(h('button', { type: 'button', class: 'primary', onclick: () => finish('local') }, 'Open the local editor'));
      return;
    }
    if (!api || !config.googleClientId) {
      note.textContent = 'The editor isn’t connected yet. Follow “Set up the editor” in README.md.';
      return;
    }
    const script = h('script', { src: 'https://accounts.google.com/gsi/client', onload: () => {
      google.accounts.id.initialize({ client_id: config.googleClientId, callback: (r) => finish(r.credential) });
      google.accounts.id.renderButton(button, { theme: 'filled_black', size: 'large', text: 'signin_with', width: 280 });
    }, onerror: () => { note.textContent = 'Google sign-in couldn’t load. Check your internet or ad blocker, then refresh.'; } });
    document.head.append(script);
  });
}

/** Runs a request, asking the person to sign in again if their session ended. */
async function signedIn(work) {
  if (!token) await signIn();
  try { return await work(); } catch (error) {
    if (error.status !== 401) throw error;
    setToken('');
    await signIn();
    return work();
  }
}

/* ---------- Editing ---------- */

let previewTimer;
function changed() {
  ui.publish.disabled = !dirty() || publishing;
  ui.state.textContent = publishing ? '' : dirty() ? 'Not published yet' : 'Everything is published';
  // Keeps up while you type or drag through colors, instead of waiting for a pause.
  previewTimer ??= setTimeout(() => { previewTimer = undefined; drawPreview(); }, 50);
}

/** For adding, removing and moving things: redraws the form and offers undo on removal. */
function restructure(work, undoMessage) {
  const before = undoMessage && structuredClone(content);
  const viewBefore = { ...view };
  work();
  draw();
  if (undoMessage) toast(undoMessage, { action: 'Undo', run: () => { content = before; view = viewBefore; draw(); } });
}

const pageChoices = () => [
  ...content.pages.map((p) => [p.slug ? `/${p.slug}` : '/', p.slug ? p.title : 'Home']),
  ...content.pages.filter((p) => p.sections.some((s) => s.type === 'start')).map((p) => [`/${p.slug}#new-here`, `${p.slug ? p.title : 'Home'}: New here?`]),
  ...content.classGroups.map((g) => [`/classes#${g.id}`, `Classes: ${g.name}`]),
];

let fieldCount = 0;
const inputs = {
  text(obj, f, id) { return h('input', { id, type: 'text', value: String(obj[f.key] ?? ''), oninput: (e) => { obj[f.key] = e.target.value; changed(); } }); },
  number(obj, f, id) { return h('input', { id, type: 'number', step: '0.1', min: '0', value: String(obj[f.key] ?? ''), oninput: (e) => { obj[f.key] = Number(e.target.value); changed(); } }); },
  date(obj, f, id) { return h('input', { id, type: 'date', value: obj[f.key] ?? '', oninput: (e) => { obj[f.key] = e.target.value; changed(); } }); },
  plain(obj, f, id) { return h('textarea', { id, rows: 2, oninput: (e) => { obj[f.key] = e.target.value; changed(); } }, obj[f.key] ?? ''); },
  lines(obj, f, id) { return h('textarea', { id, rows: 3, oninput: (e) => { obj[f.key] = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean); changed(); } }, (obj[f.key] ?? []).join('\n')); },
  choice(obj, f, id) { return h('select', { id, onchange: (e) => { obj[f.key] = e.target.value; changed(); } }, f.options.map(([v, l]) => h('option', { value: v, selected: (obj[f.key] ?? '') === v }, l))); },
  theme(obj, f, id) { return h('select', { id, onchange: (e) => { obj[f.key] = e.target.value; showTheme(obj[f.key]); } }, themeChoices().map((t) => h('option', { value: t.id, selected: obj[f.key] === t.id }, t.name))); },
  monthday: monthDayInput,
  color: colorInput,
  link: linkInput,
  rich: richInput,
};

/** A day that repeats every year, stored as MM-DD. */
function monthDayInput(obj, f, id) {
  const [month, day] = (obj[f.key] || '01-01').split('-').map(Number);
  const two = (n) => String(n).padStart(2, '0');
  const lengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const months = h('select', { id }, lengths.map((_, i) => h('option', { value: i + 1, selected: i + 1 === month }, new Date(2000, i, 1).toLocaleString('en-US', { month: 'long' }))));
  const days = h('select', { 'aria-label': `${f.label}, day` });
  const fill = (chosen) => { const max = lengths[months.value - 1]; days.replaceChildren(...Array.from({ length: max }, (_, i) => h('option', { value: i + 1, selected: i + 1 === Math.min(chosen, max) }, String(i + 1)))); };
  const keep = () => { obj[f.key] = `${two(months.value)}-${two(days.value)}`; changed(); };
  fill(day);
  months.addEventListener('change', () => { fill(Number(days.value)); keep(); });
  days.addEventListener('change', keep);
  return h('div', { class: 'month-day' }, months, days);
}

/** A color picker with a box for typing or pasting a code. */
function colorInput(obj, f, id) {
  const start = obj[f.key] ?? f.start;
  const set = (value) => { obj[f.key] = value.toLowerCase(); changed(); };
  const picker = h('input', { type: 'color', 'aria-label': `${f.label}, picker`, value: start, oninput: (e) => { code.value = e.target.value; set(e.target.value); } });
  const code = h('input', { id, type: 'text', spellcheck: 'false', maxlength: '7', value: start,
    oninput: (e) => { const v = `#${e.target.value.trim().replace(/^#/, '')}`; if (isColor(v)) { picker.value = v; set(v); } },
    onblur: (e) => { e.target.value = obj[f.key] ?? f.start; } });
  return h('div', { class: 'color' }, picker, code);
}

function linkInput(obj, f, id) {
  const choices = pageChoices();
  const known = choices.some(([v]) => v === obj[f.key]);
  const custom = h('input', { type: 'text', 'aria-label': 'Web address', placeholder: 'https://', value: known ? '' : obj[f.key] ?? '', hidden: known,
    oninput: (e) => { obj[f.key] = e.target.value.trim(); changed(); },
    onblur: (e) => { const v = e.target.value.trim(); if (/^[\w-]+(\.[\w-]+)+/.test(v)) { obj[f.key] = e.target.value = `https://${v}`; changed(); } } });
  return h('div', { class: 'stack' },
    h('select', { id, onchange: (e) => {
      custom.hidden = e.target.value !== '';
      obj[f.key] = e.target.value || custom.value;
      if (!custom.hidden) custom.focus();
      changed();
    } }, choices.map(([v, l]) => h('option', { value: v, selected: v === obj[f.key] }, l)), h('option', { value: '', selected: !known }, 'Another web address…')), custom);
}

/** A small formatted-text box. Shows bold, lists and links as they'll look on the site. */
function richInput(obj, f, id) {
  const area = h('div', { id, class: 'rich-area', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': `${id}-label` });
  area.innerHTML = richHtml(obj[f.key]) || '<p><br></p>'; // richHtml escapes everything typed
  const keep = () => { obj[f.key] = toText(area); changed(); };
  const run = (command, value) => { area.focus(); document.execCommand(command, false, value); keep(); };
  area.addEventListener('input', keep);
  area.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  area.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  // Pasting from Word, Google Docs or a website brings the words, not the styling.
  area.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  area.addEventListener('drop', (e) => e.preventDefault());

  const addLink = async () => {
    const selection = getSelection();
    let range = selection.rangeCount && area.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    const inside = range && (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).closest('a');
    if (inside && area.contains(inside)) { range = document.createRange(); range.selectNode(inside); }
    if (!range) { range = document.createRange(); range.selectNodeContents(area.lastElementChild ?? area); range.collapse(false); }
    const target = { href: inside?.getAttribute('href') ?? '/book-a-class', label: range.toString() };
    const done = await dialog(inside ? 'Change the link' : 'Add a link', h('div', { class: 'stack' }, field(target, { key: 'label', label: 'Words to show', type: 'text' }), field(target, { key: 'href', label: 'Goes to', type: 'link' })),
      [['Cancel', ''], inside && ['Remove link', 'remove'], [inside ? 'Save link' : 'Add link', 'ok', 'primary']].filter(Boolean));
    if (!['ok', 'remove'].includes(done)) return;
    const words = target.label.trim() || target.href;
    range.deleteContents();
    const before = range.cloneRange();
    before.setStart(area, 0);
    if (!inside && /\S$/.test(before.toString())) { range.insertNode(document.createTextNode(' ')); range.collapse(false); }
    range.insertNode(done === 'remove' ? document.createTextNode(words) : h('a', { href: target.href }, words));
    keep();
  };
  const tool = (label, action) => h('button', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: action }, label);
  return h('div', { class: 'rich' }, h('div', { class: 'tools', role: 'group', 'aria-label': 'Formatting' },
    tool(h('b', {}, 'Bold'), () => run('bold')), tool('List', () => run('insertUnorderedList')), tool('Link', addLink)), area);
}

/** Turns the text box back into the simple text format stored in content.json. */
export function toText(root) {
  const wrap = (mark, inner) => { const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner; };
  const inline = (node) => {
    if (node.nodeType === 3) return node.data.replace(/\u00a0/g, ' ').replace(/\n/g, ' ');
    if (node.nodeType !== 1) return '';
    const inner = [...node.childNodes].map(inline).join('');
    if (node.tagName === 'BR') return '\n';
    if (['B', 'STRONG'].includes(node.tagName)) return wrap('**', inner);
    if (['I', 'EM'].includes(node.tagName)) return wrap('*', inner);
    if (node.tagName === 'A' && inner.trim()) return `[${inner.trim()}](${(node.getAttribute('href') ?? '').replace(/\s/g, '%20').replace(/\)/g, '%29')})`;
    return inner;
  };
  const blocks = [];
  let loose = '';
  const flush = () => { if (loose.trim()) blocks.push(loose.trim()); loose = ''; };
  const walk = (parent) => {
    for (const node of parent.childNodes) {
      if (['UL', 'OL'].includes(node.tagName)) { flush(); blocks.push([...node.children].map((li) => `- ${inline(li).replace(/\n+/g, ' ').trim()}`).filter((l) => l !== '- ').join('\n')); }
      else if (/^H[1-6]$/.test(node.tagName)) { flush(); blocks.push(`## ${inline(node).trim()}`); }
      else if (['P', 'DIV'].includes(node.tagName)) {
        flush();
        if (node.querySelector('p, div, ul, ol, h3')) { walk(node); flush(); } else blocks.push(inline(node).split('\n').map((l) => l.trim()).join('\n').trim());
      } else loose += inline(node);
    }
  };
  walk(root);
  flush();
  return blocks.filter(Boolean).join('\n\n');
}

let conditions = []; // fields that only show for certain choices
const checkConditions = () => { for (const { el, obj, when } of conditions) el.hidden = !when(obj); };

function field(obj, f) {
  const el = makeField(obj, f);
  if (f.when) { conditions.push({ el, obj, when: f.when }); el.hidden = !f.when(obj); }
  return el;
}

function makeField(obj, f) {
  if (f.type === 'list') return listField(obj, f);
  if (f.type === 'image') return imageField(obj, f);
  if (f.type === 'group') return h('fieldset', {}, h('legend', {}, f.label), f.fields.map((x) => field(obj[f.key], x)));
  if (f.type === 'toggle') {
    return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(obj[f.key]), onchange: (e) => { obj[f.key] = e.target.checked; changed(); drawNav(); } }), f.label);
  }
  if (f.type === 'checks') {
    return h('fieldset', {}, h('legend', {}, f.label), h('div', { class: 'row' }, f.options.map((o) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: (obj[f.key] ?? []).includes(o), onchange: (e) => { obj[f.key] = f.options.filter((x) => (x === o ? e.target.checked : (obj[f.key] ?? []).includes(x))); changed(); } }), o))));
  }
  const id = `f${(fieldCount += 1)}`;
  return h('div', { class: 'field' }, h('label', { for: id, id: `${id}-label` }, f.label), inputs[f.type](obj, f, id));
}

/** Move up / move down / remove, used by every list in the editor. */
function itemTools(list, i, name, removed) {
  const move = (by) => restructure(() => { list.splice(i + by, 0, list.splice(i, 1)[0]); });
  return h('div', { class: 'item-tools' },
    h('button', { type: 'button', disabled: i === 0, 'aria-label': `Move ${name} up`, onclick: () => move(-1) }, '↑ Up'),
    h('button', { type: 'button', disabled: i === list.length - 1, 'aria-label': `Move ${name} down`, onclick: () => move(1) }, '↓ Down'),
    h('button', { type: 'button', class: 'danger', 'aria-label': `Remove ${name}`, onclick: () => restructure(() => list.splice(i, 1), removed) }, 'Remove'));
}

function expander(item, title, children, props = {}) {
  const label = h('span', {}, title());
  const el = h('details', { class: 'item', open: open.has(item), ontoggle: () => (el.open ? open.add(item) : open.delete(item)), oninput: () => { label.textContent = title(); }, onchange: () => { label.textContent = title(); }, ...props },
    h('summary', {}, label), h('div', { class: 'item-body' }, children));
  return el;
}

function listField(obj, f) {
  const list = (obj[f.key] ??= []);
  return h('fieldset', { class: 'list' }, h('legend', {}, f.label),
    list.map((item, i) => {
      const title = () => f.describe?.(item) ?? (String(item[f.title] || '').slice(0, 70) || `${f.item[0].toUpperCase()}${f.item.slice(1)} ${i + 1}`);
      return expander(item, title, [f.fields.map((x) => field(item, x)), itemTools(list, i, f.item, `Removed the ${f.item}.`)]);
    }),
    h('button', { type: 'button', class: 'add', onclick: () => restructure(() => { const item = structuredClone(f.blank); list.push(item); open.add(item); }) }, `Add a ${f.item}`));
}

/* ---------- Photos ---------- */

const assetUrl = (path) => photos.get(path)?.url ?? (path.startsWith('/') ? base + path : path);

function usedPhotos() {
  const found = new Set();
  JSON.stringify(content, (_, v) => { if (typeof v === 'string' && /^\/images\/[\w/-]+\.(webp|jpg|png)$/.test(v)) found.add(v); return v; });
  return [...found];
}

async function addPhoto(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    throw new Error('That photo couldn’t be opened. Save it as a JPG or PNG and try again. (iPhone HEIC photos work in Safari.)');
  }
  const draw = (max) => {
    const scale = Math.min(1, max / bitmap.width, 2400 / bitmap.height);
    const canvas = h('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const probe = draw(200);
  const seeThrough = file.type !== 'image/jpeg' && probe.getContext('2d').getImageData(0, 0, probe.width, probe.height).data.some((v, i) => i % 4 === 3 && v < 250);
  const [type, ext] = seeThrough ? ['image/png', 'png'] : ['image/jpeg', 'jpg'];
  const blob = (max) => new Promise((resolve) => draw(max).toBlob(resolve, type, 0.82));
  const name = `${slugify(file.name.replace(/\.[^.]+$/, '')).slice(0, 50) || 'photo'}-${Date.now().toString(36)}`;
  const path = `/images/uploads/${name}.${ext}`;
  const full = await blob(1600);
  photos.set(path, { url: URL.createObjectURL(full), files: [
    { path: path.slice(1), blob: full },
    { path: `images/uploads/${name}-800.${ext}`, blob: await blob(800) }] });
  return path;
}

function imageField(obj, f) {
  const box = h('div', { class: 'photo-field' });
  const set = (path) => { obj[f.key] = path; paint(); changed(); };
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!pick.files[0]) return;
    try { set(await addPhoto(pick.files[0])); } catch (error) { toast(error.message, { error: true }); }
  } });
  const reuse = async () => {
    let choice = '';
    const grid = h('div', { class: 'photo-grid' }, usedPhotos().map((p) => h('button', { type: 'button', 'aria-label': `Use ${p.split('/').pop()}`, onclick: (e) => { choice = p; e.target.closest('dialog').close('ok'); } }, h('img', { src: assetUrl(p), alt: '', loading: 'lazy' }))));
    if (await dialog('Photos on your site', grid, [['Cancel', '']]) === 'ok') set(choice);
  };
  const paint = () => {
    const path = obj[f.key];
    let thumb = null;
    if (path) {
      const img = h('img', { src: assetUrl(path), alt: '' });
      if (f.focus) {
        const [x, y] = (obj[f.focus] || '50% 50%').split(' ').map((v) => parseInt(v, 10));
        const dot = h('span', { class: 'dot', style: `left:${x}%;top:${y}%` });
        const place = (nx, ny) => { const c = (v) => Math.round(Math.min(100, Math.max(0, v))); obj[f.focus] = `${c(nx)}% ${c(ny)}%`; paint(); box.querySelector('.focus')?.focus(); changed(); };
        thumb = h('button', { type: 'button', class: 'focus', 'aria-label': 'Set the most important spot in the photo. Click it, or use the arrow keys.',
          onclick: (e) => { if (!e.detail) return; const r = img.getBoundingClientRect(); place(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100); },
          onkeydown: (e) => { const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key]; if (d) { e.preventDefault(); place(x + d[0], y + d[1]); } } }, img, dot);
      } else thumb = h('div', { class: 'thumb' }, img);
    }
    box.replaceChildren(...[
      thumb, path && f.focus && h('p', { class: 'hint' }, 'Click the most important spot. It stays in view when the photo is cropped.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'quiet', onclick: () => pick.click() }, path ? 'Replace photo' : 'Upload a photo'),
        h('button', { type: 'button', class: 'quiet', onclick: reuse }, 'Choose from site'),
        path && f.key !== 'logo' && h('button', { type: 'button', class: 'quiet', onclick: () => set('') }, 'Remove photo')),
      pick,
      path && f.alt && field(obj, { key: f.alt, label: 'Describe the photo for people who can’t see it', type: 'text' }),
    ].filter(Boolean));
  };
  paint();
  return h('fieldset', {}, h('legend', {}, f.label), box);
}

/* ---------- Screens ---------- */

function go(next) {
  view = next;
  showPreview = false;
  draw();
  ui.form.scrollTop = 0;
}

const uniqueId = (name, taken) => {
  const start = slugify(name) || 'item';
  let id = start;
  for (let n = 2; taken.includes(id); n += 1) id = `${start}-${n}`;
  return id;
};

function drawNav() {
  const item = (label, target, note) => {
    const on = target.kind === view.kind && target.index === view.index;
    return h('button', { type: 'button', class: on ? 'on' : '', 'aria-current': on ? 'page' : null, onclick: () => go(target) }, h('span', {}, label), note && h('small', {}, note));
  };
  ui.nav.replaceChildren(
    h('h2', {}, 'Pages'), ...content.pages.map((p, i) => item(p.slug ? p.title : 'Home', { kind: 'page', index: i }, p.hidden ? 'Hidden' : '')),
    h('button', { type: 'button', class: 'add', onclick: addPage }, 'Add a page'),
    h('h2', {}, 'Classes'), ...content.classGroups.map((g, i) => item(g.name, { kind: 'class', index: i })),
    h('button', { type: 'button', class: 'add', onclick: () => { content.classGroups.push({ ...structuredClone(classGroup.blank), id: uniqueId('new-class-type', content.classGroups.map((g) => g.id)) }); go({ kind: 'class', index: content.classGroups.length - 1 }); } }, 'Add a class type'),
    h('h2', {}, 'Instructors'), ...content.instructors.map((p, i) => item(p.name, { kind: 'instructor', index: i }, p.hidden ? 'Hidden' : '')),
    h('button', { type: 'button', class: 'add', onclick: () => { content.instructors.push({ ...structuredClone(instructor.blank), id: uniqueId('new-instructor', content.instructors.map((p) => p.id)) }); go({ kind: 'instructor', index: content.instructors.length - 1 }); } }, 'Add an instructor'),
    h('h2', {}, 'Settings'), ...settings.map((s, i) => item(s.name, { kind: 'settings', index: i }, s.id === 'curriculum' && needsDates() ? 'Add dates' : '')));
}

async function addPage() {
  const page = { title: '' };
  if (await dialog('Add a page', field(page, { key: 'title', label: 'Page name', type: 'text' }), [['Cancel', ''], ['Add page', 'ok', 'primary']]) !== 'ok' || !page.title.trim()) return;
  const title = page.title.trim();
  const slug = uniqueId(title, [...content.pages.map((p) => p.slug), 'admin', 'images', 'fonts', 'home', 'login']);
  content.pages.push({ slug, title, description: '', hidden: false, sections: [{ type: 'intro', hidden: false, heading: title, text: '', buttons: [] }] });
  go({ kind: 'page', index: content.pages.length - 1 });
}

function pageForm(page, index) {
  const home = page.slug === '';
  const href = home ? '/' : `/${page.slug}`;
  const linked = [...content.site.menu, ...content.site.footerLinks].some((l) => l.href === href);
  const addSection = async () => {
    let kind = '';
    const list = h('div', { class: 'kinds' }, Object.entries(sectionKinds).map(([k, s]) => h('button', { type: 'button', onclick: (e) => { kind = k; e.target.closest('dialog').close('ok'); } }, s.name)));
    if (await dialog('What do you want to add?', list, [['Cancel', '']]) !== 'ok') return;
    restructure(() => { const s = { type: kind, hidden: false, ...structuredClone(sectionKinds[kind].blank) }; page.sections.push(s); open.add(s); view.section = page.sections.length - 1; });
  };
  return [
    h('h1', {}, home ? 'Home' : page.title),
    h('p', { class: 'hint' }, `chromepoleandaerial.com${href}`),
    !home && !linked && h('div', { class: 'tip' }, 'This page isn’t in the menu yet. ', h('button', { type: 'button', class: 'quiet', onclick: () => restructure(() => content.site.menu.push({ label: page.title, href })) }, 'Add to the menu')),
    page.sections.map((s, i) => {
      const kind = sectionKinds[s.type];
      if (!kind) return null;
      const title = () => `${s.heading || kind.name}${s.hidden ? ' (hidden)' : ''}`;
      return expander(s, title, [
        h('p', { class: 'hint' }, kind.note ?? kind.name), kind.fields.map((f) => field(s, f)),
        h('details', { class: 'sizes' }, h('summary', {}, 'Size and spacing'), h('div', { class: 'size-grid' }, sizeFields(s.type).map((f) => field(s, f)))),
        field(s, { key: 'tab', label: 'Tab name (optional). Neighboring sections with tab names become tabs', type: 'text' }),
        field(s, { key: 'hidden', label: 'Hide this section', type: 'toggle' }),
        itemTools(page.sections, i, 'section', 'Removed the section.')], { class: 'item section-item', id: `section-${i}`, onfocusin: () => focusSection(i) });
    }),
    h('button', { type: 'button', class: 'add', onclick: addSection }, 'Add a section'),
    h('h2', {}, 'Page details'),
    pageFields.map((f) => field(page, f)),
    !home && field(page, { key: 'hidden', label: 'Hide this page from the website', type: 'toggle' }),
    !home && h('button', { type: 'button', class: 'quiet danger', onclick: () => restructure(() => {
      content.pages.splice(index, 1);
      for (const key of ['menu', 'footerLinks']) content.site[key] = content.site[key].filter((l) => l.href !== href);
      view = { kind: 'page', index: 0 };
    }, `Removed the page “${page.title}”.`) }, 'Delete this page'),
  ];
}

function collectionForm(list, index, spec, name) {
  const item = list[index];
  const title = h('h1', {}, item.name);
  return [title, h('div', { oninput: () => { title.textContent = item.name; } }, spec.fields.map((f) => field(item, f))), h('h2', {}, 'Order'),
    h('div', { class: 'item-tools' },
      h('button', { type: 'button', disabled: index === 0, onclick: () => restructure(() => { list.splice(index - 1, 0, list.splice(index, 1)[0]); view.index -= 1; }) }, '↑ Up'),
      h('button', { type: 'button', disabled: index === list.length - 1, onclick: () => restructure(() => { list.splice(index + 1, 0, list.splice(index, 1)[0]); view.index += 1; }) }, '↓ Down'),
      h('button', { type: 'button', class: 'danger', onclick: () => restructure(() => { list.splice(index, 1); view = { kind: 'page', index: 0 }; }, `Removed ${item.name}.`) }, `Delete this ${name}`))];
}

/* ---------- Themes ---------- */

const themeSettings = () => (content.site.theme ??= { everyday: 'chrome', tintLogo: true, custom: [], seasons: [] });
const themeChoices = () => [...builtIn, ...customThemes(themeSettings())];
const swatch = (t) => h('span', { class: 'swatch', 'aria-hidden': 'true' }, [t.big, t.blush, t.tint, t.accent, t.night].map((c) => h('i', { style: `background:${c}` })));

/** Shows a theme in the preview without choosing it for the website. */
function showTheme(id) { view.theme = id; changed(); }

function themeForm() {
  const settings = themeSettings();
  const name = (id) => themeChoices().find((t) => t.id === id)?.name ?? '';
  const rows = new Map(); // so a custom theme's row follows its name and colors
  const pick = (t) => {
    const row = h('span', { class: 'row' }, swatch(findTheme(settings, t.id)), t.name);
    rows.set(t.id, row);
    return h('label', { class: 'theme-choice' },
    h('input', { type: 'radio', name: 'everyday', checked: settings.everyday === t.id, onchange: () => { settings.everyday = t.id; view.theme = t.id; draw(); } }), row);
  };

  const addCustom = (from) => restructure(() => {
    const n = settings.custom.length + 1;
    // The id never changes and is never reused, so two people can't overwrite each other's themes.
    const theme = { id: `custom-${Date.now().toString(36)}`, name: from ? `${from.name} copy` : `Custom theme ${n}`, main: from?.main ?? '#a3474c', soft: from?.soft ?? '#fff1ea' };
    settings.custom.push(theme);
    open.add(theme);
    view.theme = theme.id;
  });
  const remove = async (t) => {
    if (settings.everyday === t.id || settings.seasons.some((s) => s.theme === t.id)) return toast(`“${t.name}” is in use. Choose another theme ${settings.everyday === t.id ? 'for every day' : 'for its season'} first.`, { error: true });
    if (await dialog(`Delete “${t.name}”?`, h('p', {}, 'After you publish, you can only get it back by opening an earlier version of the site.'), [['Keep it', ''], ['Delete theme', 'ok', 'primary']]) !== 'ok') return;
    restructure(() => { settings.custom.splice(settings.custom.indexOf(t), 1); if (view.theme === t.id) delete view.theme; }, `Deleted “${t.name}”.`);
  };
  const customItem = (t) => {
    const colors = h('div', { class: 'row' });
    const note = h('p', { class: 'hint' });
    const paint = () => {
      const made = fromTwoColors(t);
      rows.get(t.id)?.replaceChildren(swatch(made), t.name);
      colors.replaceChildren(swatch(made));
      const moved = [made.accent !== t.main && 'main', made.big !== t.soft && 'soft'].filter(Boolean);
      note.textContent = moved.length ? `The website uses a darker or lighter shade of your ${moved.join(' and ')} color${moved.length > 1 ? 's' : ''} so everything stays easy to read.` : 'The website uses both colors exactly as you picked them.';
    };
    paint();
    const label = () => `${t.name || 'Custom theme'}${settings.everyday === t.id ? ' (everyday theme)' : ''}`;
    const el = expander(t, label, [
      field(t, { key: 'name', label: 'Name', type: 'text' }),
      field(t, { key: 'main', label: 'Main color, for links and highlights', type: 'color' }),
      field(t, { key: 'soft', label: 'Soft color, for big backgrounds', type: 'color' }), colors, note,
      h('div', { class: 'item-tools' },
        h('button', { type: 'button', disabled: settings.everyday === t.id, onclick: () => { settings.everyday = t.id; view.theme = t.id; draw(); } }, 'Use every day'),
        h('button', { type: 'button', onclick: () => addCustom(t) }, 'Make a copy'),
        h('button', { type: 'button', class: 'danger', onclick: () => remove(t) }, 'Delete')),
    ]);
    el.addEventListener('input', paint);
    el.addEventListener('toggle', () => { if (el.open && view.theme !== t.id) showTheme(t.id); });
    return el;
  };
  const now = h('p', { class: 'hint' });
  const sayToday = () => { now.textContent = `On the website today with these settings: ${name(themeOn(settings, studioDate()).id)}.`; };
  sayToday();
  const seasonList = h('div', { class: 'seasons', onchange: sayToday }, field(settings, season));
  // Opening a season shows what it looks like.
  seasonList.querySelectorAll('details').forEach((el, i) => el.addEventListener('toggle', () => { if (el.open && view.theme !== settings.seasons[i]?.theme) showTheme(settings.seasons[i].theme); }));
  return [
    h('h1', {}, 'Theme'), now,
    h('fieldset', {}, h('legend', {}, 'Everyday theme'), [...builtIn.filter((t) => !t.season), ...customThemes(settings)].map(pick)),
    field(settings, { key: 'tintLogo', label: 'Match the logo to the theme', type: 'toggle' }),
    h('h2', {}, 'Your custom themes'),
    h('p', { class: 'hint' }, 'Pick two colors and the website works out the rest. Custom themes stay here until you delete them.'),
    settings.custom.map(customItem),
    h('button', { type: 'button', class: 'add', onclick: () => addCustom() }, 'Make a custom theme'),
    h('h2', {}, 'Holidays and seasons'),
    h('p', { class: 'hint' }, 'These take over from the everyday theme on their dates, then switch back. If two overlap, the higher one wins.'),
    seasonList,
  ];
}

/** True from six weeks before the curriculum calendar runs out. */
const needsDates = () => (content.site.curriculum?.through || '') < studioDate(new Date(Date.now() + 42 * 86_400_000));

function draw() {
  drawNav();
  conditions = [];
  const { kind, index } = view;
  let form;
  if (kind === 'page') form = pageForm(content.pages[index], index);
  else if (kind === 'class') form = collectionForm(content.classGroups, index, classGroup, 'class type');
  else if (kind === 'instructor') form = collectionForm(content.instructors, index, instructor, 'instructor');
  else if (settings[index].id === 'theme') form = themeForm();
  else { const s = settings[index]; form = [h('h1', {}, s.name), s.note && h('p', { class: 'hint' }, s.note), s.fields.map((f) => field(s.at ? (content.site[s.at] ??= {}) : content.site, f))]; }
  const top = ui.form.scrollTop;
  ui.form.replaceChildren(h('button', { type: 'button', class: 'back', onclick: () => ui.shell.classList.add('nav-open') }, '← All pages'), ...form.flat(9).filter(Boolean));
  ui.form.scrollTop = top;
  ui.shell.classList.remove('nav-open');
  ui.shell.classList.toggle('show-preview', showPreview);
  ui.toggle.textContent = showPreview ? 'Back to editing' : 'See preview';
  changed();
}

/* ---------- Preview ---------- */

// The build stamps this on the page so the preview never uses an old saved copy of the styles.
const version = document.documentElement.dataset.version;

const announcementOff = () => {
  const a = content.site.announcement ?? {};
  return view.kind === 'settings' && settings[view.index].id === 'announcement' && (!a.show || !a.text || (a.until && a.until < studioDate()));
};

function previewPage() {
  const withSection = (type) => content.pages.find((p) => p.sections.some((s) => s.type === type));
  if (view.kind === 'page') return content.pages[view.index];
  if (view.kind === 'class') return withSection('classList') ?? content.pages[0];
  if (view.kind === 'instructor') return withSection('instructorList') ?? content.pages[0];
  if (settings[view.index].id === 'curriculum') return withSection('week') ?? content.pages[0];
  return content.pages.find((p) => p.slug === '');
}

const editTarget = () => {
  if (view.kind === 'page') return view.section === undefined ? null : `section:${view.section}`;
  if (view.kind === 'settings') return `settings:${settings[view.index].id}`;
  return `${view.kind}:${view.index}`;
};

/** Swaps in only the parts that changed, so photos don't flicker while you edit. */
function patch(old, next) {
  const now = [...old.childNodes];
  const then = [...next.childNodes];
  if (now.length !== then.length) return old.replaceChildren(...then);
  now.forEach((node, i) => {
    if (node.isEqualNode(then[i])) return;
    if (node.id === 'main' && then[i].id === 'main') patch(node, then[i]);
    else node.replaceWith(then[i]);
  });
}

let shownTarget = '';
function drawPreview() {
  const doc = ui.frame.contentDocument;
  const page = previewPage();
  const onThemes = view.kind === 'settings' && settings[view.index].id === 'theme';
  const theme = (onThemes && findTheme(themeSettings(), view.theme ?? themeSettings().everyday)) || themeOn(themeSettings(), studioDate());
  ui.showing.textContent = onThemes ? `Showing ${themeChoices().find((t) => t.id === theme.id)?.name ?? 'Chrome'}` : announcementOff() ? 'The announcement is off or past its last day' : 'Click anything to edit it';
  const next = new DOMParser().parseFromString(renderPage(content, page, { base, version, preview: true, asset: assetUrl, theme: theme.id }), 'text/html');
  if (!doc.getElementById('main')) {
    doc.open(); doc.write(`<!doctype html>${next.documentElement.outerHTML}`); doc.close();
    doc.head.append(Object.assign(doc.createElement('style'), { textContent: '[data-edit]{cursor:pointer}[data-edit]:hover{outline:2px dashed #b61919;outline-offset:-2px}.editing{outline:3px solid #b61919!important;outline-offset:-3px}html{scroll-behavior:auto!important}' }));
    doc.addEventListener('click', clickPreview);
  } else {
    const y = doc.documentElement.scrollTop;
    doc.documentElement.dataset.theme = theme.id;
    doc.getElementById('theme').textContent = next.getElementById('theme').textContent;
    doc.querySelector('.editing')?.classList.remove('editing');
    patch(doc.body, next.body);
    doc.documentElement.scrollTop = y;
  }
  const target = editTarget();
  const el = target && doc.querySelector(`[data-edit="${target}"]`);
  el?.classList.add('editing');
  const key = `${page.slug}|${target}`;
  if (key !== shownTarget) {
    shownTarget = key;
    if (el) doc.documentElement.scrollTop += el.getBoundingClientRect().top - 90;
    else doc.documentElement.scrollTop = 0;
  }
  sizePreview();
}

/** Clicking something in the preview opens it in the form. */
function clickPreview(e) {
  if (e.target.closest('a')) e.preventDefault();
  if (e.target.closest('summary')) return;
  const [kind, id] = e.target.closest('[data-edit]')?.dataset.edit.split(':') ?? [];
  if (!kind) return;
  if (kind === 'settings') return go({ kind, index: settings.findIndex((s) => s.id === id) });
  if (kind !== 'section') return go({ kind, index: Number(id) });
  const index = content.pages.indexOf(previewPage());
  open.add(content.pages[index].sections[id]);
  shownTarget = `${content.pages[index].slug}|section:${id}`;
  go({ kind: 'page', index, section: Number(id) });
  document.getElementById(`section-${id}`)?.scrollIntoView({ block: 'start' });
}

function focusSection(i) {
  if (view.section === i) return;
  view.section = i;
  drawPreview();
}

function sizePreview() {
  const box = ui.stage.getBoundingClientRect();
  if (!box.width) return;
  const width = phone ? 390 : Math.max(1200, box.width);
  const scale = Math.min(1, box.width / width);
  Object.assign(ui.frame.style, { width: `${width}px`, height: `${box.height / scale}px`, transform: `scale(${scale})`, left: `${Math.max(0, (box.width - width * scale) / 2)}px` });
}

/* ---------- Publishing ---------- */

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

function whatChanged(before, after) {
  const names = [];
  const compare = (list, old, label) => { for (const x of list) if (JSON.stringify(x) !== JSON.stringify(old.find((o) => (o.id ?? o.slug) === (x.id ?? x.slug)))) names.push(label(x)); };
  compare(after.pages, before.pages, (p) => (p.slug ? p.title : 'Home'));
  compare(after.classGroups, before.classGroups, (g) => g.name);
  compare(after.instructors, before.instructors, (p) => p.name);
  if (JSON.stringify(after.site) !== JSON.stringify(before.site)) names.push('Settings');
  return names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ') || 'Order of items';
}

const liveVersion = async () => (await fetch(`${base}/version.json?t=${Date.now()}`, { cache: 'no-store' })).json().then((v) => v.sha).catch(() => null);

async function publish() {
  const problem = findProblem(content);
  if (problem) return toast(problem, { error: true });
  publishing = true;
  changed();
  ui.publish.textContent = 'Publishing…';
  // Custom themes someone deleted on purpose. The save service puts back any others that go missing.
  const removedThemes = customThemes(JSON.parse(saved).site.theme).map((t) => t.id).filter((id) => !customThemes(themeSettings()).some((t) => t.id === id));
  let snapshot = structuredClone(content);
  let text = JSON.stringify(snapshot);
  try {
    const before = await liveVersion().catch(() => null);
    const images = [];
    for (const [path, photo] of photos) {
      if (!text.includes(`"${path}"`) || photo.published) continue;
      for (const f of photo.files) {
        f.sha ??= (await signedIn(async () => call('/image', { method: 'POST', body: await toBase64(f.blob) }))).sha;
        images.push({ path: f.path, sha: f.sha });
      }
    }
    const send = () => signedIn(() => call('/save', { method: 'POST', body: JSON.stringify({ base: baseVersion, content: snapshot, images, removedThemes, summary: whatChanged(JSON.parse(saved), snapshot) }) }));
    let result;
    try { result = await send(); } catch (error) {
      if (error.status !== 409) throw error;
      const latest = await signedIn(() => call('/content'));
      const choice = await dialog('Someone else published a change', h('p', {}, 'The website changed while you were editing. Which version do you want?'), [['Cancel', ''], ['Use theirs, drop mine', 'theirs'], ['Publish mine over it', 'mine', 'primary']]);
      if (choice === 'theirs') { const mine = content; const known = customThemes(JSON.parse(saved).site.theme).map((t) => t.id); load(latest); keepThemes(content, mine, known); // themes I just made stay, unpublished
        view = { kind: 'page', index: 0 }; publishing = false; draw(); return toast('Now showing the latest published version.'); }
      if (choice !== 'mine') return;
      keepThemes(content, latest.content, removedThemes);
      snapshot = structuredClone(content);
      text = JSON.stringify(snapshot);
      baseVersion = latest.base;
      saved = JSON.stringify(latest.content);
      result = await send();
    }
    baseVersion = result.base;
    saved = text;
    for (const [path, photo] of photos) if (text.includes(`"${path}"`)) photo.published = true;
    toast('Saved. Your website will update in a minute or two.', { stay: true });
    watchUntilLive(result.commit, before);
  } catch (error) {
    toast(error.message, { error: true });
  } finally {
    publishing = false;
    ui.publish.textContent = 'Publish';
    changed();
  }
}

let watching = 0;
async function watchUntilLive(commit, before) {
  const mine = (watching += 1);
  for (let tries = 0; tries < 60; tries += 1) {
    await new Promise((r) => { setTimeout(r, local ? 300 : 5000); });
    if (mine !== watching) return;
    const now = await liveVersion().catch(() => null);
    if (now && (now === commit || now !== before)) {
      return toast('Your changes are live.', { action: 'View site', run: () => window.open(`${base}/`, '_blank', 'noopener') });
    }
  }
  toast('Your changes are saved, but the website is taking longer than usual to update. Check back soon, or ask Mickey to look at the Actions tab on GitHub.', { error: true });
}

async function showHistory() {
  try {
    const list = await signedIn(() => call('/history'));
    let ref = '';
    const body = list.length ? h('ul', { class: 'history' }, list.map((v, i) => h('li', {}, h('div', {}, h('b', {}, new Date(v.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })), h('br'), v.summary.replace(/^Update website: /, '')),
      i === 0 ? h('small', {}, 'Published now') : h('button', { type: 'button', class: 'quiet', onclick: (e) => { ref = v.ref; e.target.closest('dialog').close('ok'); } }, 'Open')))) : h('p', {}, 'Earlier versions show up here after you publish.');
    if (await dialog('Earlier versions', body, [['Close', '']]) !== 'ok') return;
    const old = await signedIn(() => call(`/content?ref=${ref}`));
    // Versions from before reviews took turns kept one review directly on the section.
    for (const s of old.content.pages.flatMap((p) => p.sections)) {
      if (s.type === 'quote' && !s.quotes) { s.quotes = [{ text: s.text ?? '', name: s.name ?? '' }]; delete s.text; delete s.name; }
    }
    const before = content;
    content = keepThemes(old.content, before); // custom themes made since then stay
    view = { kind: 'page', index: 0 };
    draw();
    toast('You’re looking at an earlier version. Publish to bring it back.', { action: 'Undo', run: () => { content = before; view = { kind: 'page', index: 0 }; draw(); }, stay: true });
  } catch (error) { toast(error.message, { error: true }); }
}

/* ---------- Start ---------- */

function load(data) {
  content = data.content;
  saved = JSON.stringify(data.content);
  baseVersion = data.base;
}

function buildShell() {
  const device = (label, value) => h('button', { type: 'button', 'aria-pressed': String(phone === value), onclick: (e) => { phone = value; for (const b of e.target.parentElement.children) b.setAttribute('aria-pressed', String(b === e.target)); sizePreview(); } }, label);
  ui = {
    nav: h('nav', { class: 'nav', 'aria-label': 'What to edit' }),
    form: h('main', { class: 'form', onchange: checkConditions }),
    frame: h('iframe', { title: 'Preview of the website' }),
    state: h('span', { class: 'state', role: 'status' }),
    showing: h('span', { class: 'hint' }, 'Click anything to edit it'),
    publish: h('button', { type: 'button', class: 'primary', onclick: publish }, 'Publish'),
    toggle: h('button', { type: 'button', class: 'quiet toggle', onclick: () => { showPreview = !showPreview; ui.shell.classList.remove('nav-open'); ui.shell.classList.toggle('show-preview', showPreview); ui.toggle.textContent = showPreview ? 'Back to editing' : 'See preview'; drawPreview(); } }, 'See preview'),
  };
  ui.stage = h('div', { class: 'stage' }, ui.frame);
  ui.shell = h('div', { class: 'shell' },
    h('header', { class: 'topbar' }, h('img', { src: '../images/logo.webp', alt: 'CHROME', width: 84 }), ui.state,
      h('button', { type: 'button', class: 'quiet', onclick: showHistory }, 'Earlier versions'), ui.toggle, ui.publish),
    ui.nav, ui.form,
    h('section', { class: 'preview', 'aria-label': 'Preview' }, h('div', { class: 'preview-bar' }, ui.showing, h('div', { class: 'segments', role: 'group', 'aria-label': 'Preview size' }, device('Computer', false), device('Phone', true))), ui.stage));
  app.replaceChildren(ui.shell);
  new ResizeObserver(sizePreview).observe(ui.stage);
}

addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });

try {
  if (!token) app.replaceChildren();
  load(await signedIn(() => call('/content')));
  buildShell();
  draw();
} catch (error) {
  app.replaceChildren(h('p', { class: 'loading' }, error.message, ' ', h('button', { type: 'button', class: 'quiet', onclick: () => location.reload() }, 'Try again')));
}
