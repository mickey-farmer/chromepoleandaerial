// The website's color themes. Used by the build, the editor and the save service.
//
// paper  page background          ink    text
// soft   quieter text             blush  pale areas
// big    opening photo and bar    tint   small touches and the logo
// accent links and highlights     night  dark sections and footer
// Nothing is pure white or pure black. Text colors reach 4.5:1 contrast (see test/themes.test.mjs).
import { studioDate } from './curriculum.js';

const rainbow = 'linear-gradient(90deg,#d9534f 0 16.6%,#e8934a 0 33.3%,#ecc94f 0 50%,#5aa469 0 66.6%,#4a7fc1 0 83.3%,#8a5bb0 0)';

export const builtIn = [
  { id: 'chrome', name: 'Chrome', paper: '#fcf9f7', ink: '#2a2223', soft: '#655a5a', blush: '#fff1ea', big: '#fff1ea', callout: '#fde5dc', tint: '#f3c5bb', accent: '#a3474c', night: '#2b2224', line: '#eee1db' },
  { id: 'rosewood', name: 'Rosewood', paper: '#fbf7f6', ink: '#2b1c20', soft: '#67555a', blush: '#f7e8e7', big: '#edcfcf', tint: '#dba6aa', accent: '#7d2a3f', night: '#35191f', line: '#eadbda' },
  { id: 'sage', name: 'Sage', paper: '#fafaf6', ink: '#21271f', soft: '#566052', blush: '#eff4eb', big: '#e1eada', tint: '#b7caad', accent: '#9d4b38', night: '#25302a', line: '#dfe5d9' },
  { id: 'lagoon', name: 'Lagoon', paper: '#f8fafa', ink: '#182527', soft: '#4f6063', blush: '#e8f3f3', big: '#cfe6e7', tint: '#93c9cc', accent: '#11656f', night: '#12292d', line: '#d8e5e6' },
  { id: 'pink-grey', name: 'Pink & Grey', paper: '#f9f8f8', ink: '#2a282b', soft: '#5f5c61', blush: '#efedee', big: '#f8dce3', tint: '#ecb3c2', accent: '#a43c61', night: '#39363a', line: '#e0dddf' },
  { id: 'after-dark', name: 'After Dark', dark: true, paper: '#1d181a', ink: '#f6ece8', soft: '#c3b3af', blush: '#2a2124', big: '#3a2a2e', tint: '#f3c5bb', accent: '#f0a69b', night: '#130f11', line: '#45383b' },
  { id: 'valentines', name: 'Valentine’s', season: true, paper: '#fdf8f8', ink: '#2e1a20', soft: '#6b535a', blush: '#ffecf0', big: '#ffd6df', tint: '#f6a9ba', accent: '#b0213f', night: '#3c1520', line: '#f1dce0' },
  { id: 'pride', name: 'Pride', season: true, stripe: rainbow, paper: '#faf9fb', ink: '#241f2a', soft: '#5e5766', blush: '#f4effa', big: '#e8def4', tint: '#c4aee0', accent: '#6a3d9a', night: '#271d33', line: '#e3dcea' },
  { id: 'halloween', name: 'Halloween', season: true, paper: '#fbf8f4', ink: '#251c2b', soft: '#61566a', blush: '#fbeddf', big: '#f8d3ad', tint: '#eea566', accent: '#923d0b', night: '#241a2e', line: '#ebdfd3' },
  { id: 'winter', name: 'Winter holidays', season: true, paper: '#f8fafa', ink: '#1b2624', soft: '#52605d', blush: '#e9f1f3', big: '#d5e4ea', tint: '#a6c4d0', accent: '#8f2438', night: '#17322c', line: '#d9e3e6' },
];

/* ---------- Color math ---------- */

export const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '');
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, amount) => `#${parts(a).map((v, i) => Math.round(v + (parts(b)[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
const light = (hex) => {
  const [r, g, b] = parts(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Moves a color toward another, a little at a time, until it passes. */
const until = (color, toward, passes) => {
  for (let i = 0; i <= 20; i += 1) { const c = mix(color, toward, i / 20); if (passes(c)) return c; }
  return toward;
};

/** Works out a whole readable theme from the two colors picked in the editor. */
export function fromTwoColors({ id, name, main, soft: pale }) {
  let a = isColor(main) ? main : '#a3474c';
  if (light(a) < 0.008) a = mix(a, '#4a4345', 0.5); // near-black becomes off-black
  const b = isColor(pale) ? pale : '#fff1ea';
  const ink = mix('#231e1f', a, 0.06);
  let big = until(b, '#fbf9f8', (c) => contrast(c, ink) >= 10.5);
  const paper = mix('#fbf9f8', big, 0.12);
  if (contrast(big, paper) < 1.05) big = mix(paper, a, 0.09);
  const blush = mix(paper, big, 0.5);
  const readable = (c) => [paper, blush, big].every((bg) => contrast(c, bg) >= 4.6);
  const night = until(mix(a, '#1f1a1b', 0.72), '#1f1a1b', (c) => contrast(c, paper) >= 11);
  return {
    id, name, ink, paper, big, blush, night,
    soft: until(mix(ink, paper, 0.34), ink, readable),
    accent: until(a, ink, readable),
    tint: until(mix(big, a, 0.22), big, (c) => contrast(c, night) >= 6),
    line: mix(paper, ink, 0.12),
  };
}

/** Text that can be read on any background color. In-between colors shift slightly to make room. */
export function onColor(color) {
  const dark = '#231e1f';
  const pale = '#fbf9f8';
  const text = contrast(color, dark) >= contrast(color, pale) ? dark : pale;
  return { fill: until(color, text === dark ? pale : dark, (c) => contrast(c, text) >= 4.6), text };
}

/* ---------- Choosing a theme ---------- */

export const customThemes = (settings) => (Array.isArray(settings?.custom) ? settings.custom.filter((t) => /^[a-z0-9-]+$/.test(t?.id ?? '')) : []);

export function findTheme(settings, id) {
  const custom = customThemes(settings).find((t) => t.id === id);
  return builtIn.find((t) => t.id === id) ?? (custom && fromTwoColors(custom)) ?? null;
}

const everyday = (settings) => findTheme(settings, settings?.everyday) ?? builtIn[0];

export const isMonthDay = (d) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d ?? '');

/** Seasons that are switched on and usable. */
const seasons = (settings) => (Array.isArray(settings?.seasons) ? settings.seasons : [])
  .filter((s) => s?.on === true && isMonthDay(s.from) && isMonthDay(s.to) && findTheme(settings, s.theme));

/** The theme for a date (YYYY-MM-DD). The first matching season wins; they repeat every year. */
export function themeOn(settings, date) {
  const day = date.slice(5);
  const season = seasons(settings).find(({ from, to }) => (from <= to ? from <= day && day <= to : from <= day || day <= to));
  return season ? findTheme(settings, season.theme) : everyday(settings);
}

/* ---------- Page code ---------- */

// Momence writes class names and prices in near-black, so dark themes need to recolor them.
const darkSchedule = (at) => `${at} .s-schedule .momence-host_schedule-session_list-item :not(button.momence-button,button.momence-button *,a,a *,[class*="expand-button"],[class*="booked_button"],[class*="booked_button"] *){color:var(--ink)!important}`;

function css(t) {
  const at = `html[data-theme="${t.id}"]`;
  const rgb = (c) => parts(c).join(', ');
  const values = {
    paper: t.paper, ink: t.ink, soft: t.soft, blush: t.blush, big: t.big, callout: t.callout ?? t.blush, quote: t.callout ?? t.big,
    tint: t.tint, accent: t.accent, night: t.night, line: t.line, light: t.dark ? t.ink : t.paper, edge: t.dark ? t.line : t.ink,
    momenceColorBackground: t.paper, momenceColorPrimary: rgb(t.accent), momenceColorBlack: rgb(t.ink),
    ...(t.dark ? { cutout: '#f3ebe7' } : {}), // photos of dark gear need a pale background
    ...(t.stripe ? { stripe: t.stripe, 'stripe-size': '5px' } : {}),
  };
  return `${at}{${Object.entries(values).map(([k, v]) => `--${k}:${v}`).join(';')}${t.dark ? ';color-scheme:dark' : ''}}${t.dark ? darkSchedule(at) : ''}`;
}

/**
 * What a page needs in its <head>: the colors, and when seasons are on, a tiny script that
 * picks today's theme before anything is drawn, so seasons start and end by themselves.
 * `only` shows one theme (the editor's preview).
 */
export function themeHead(settings, { only, today = studioDate() } = {}) {
  const now = (only && findTheme(settings, only)) || themeOn(settings, today);
  if (only) return { id: now.id, style: css(now), script: '' };
  const plan = seasons(settings);
  const needed = new Map([everyday(settings), now, ...plan.map((s) => findTheme(settings, s.theme))].map((t) => [t.id, t]));
  const script = plan.length ? `(()=>{const d=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()).slice(5),s=${JSON.stringify(plan.map((s) => [s.from, s.to, s.theme]))}.find(([a,b])=>a<=b?a<=d&&d<=b:a<=d||d<=b);document.documentElement.dataset.theme=s?s[2]:${JSON.stringify(everyday(settings).id)}})()` : '';
  return { id: now.id, style: [...needed.values()].map(css).join('\n'), script };
}

/* ---------- Keeping custom themes safe ---------- */

/**
 * Puts back custom themes that `content` lost compared with `other`, except ones removed on
 * purpose. Used whenever one version of the site replaces another: saving, conflicts and
 * opening an earlier version.
 */
export function keepThemes(content, other, removed = []) {
  if (!content?.site || !other?.site?.theme) return content;
  if (!content.site.theme) { content.site.theme = structuredClone(other.site.theme); return content; }
  const mine = (content.site.theme.custom ??= []);
  for (const t of customThemes(other.site.theme)) if (!removed.includes(t.id) && !mine.some((m) => m.id === t.id)) mine.push(structuredClone(t));
  return content;
}

export function findThemeProblem(settings) {
  if (settings === undefined) return null; // versions from before themes
  if (!settings || typeof settings !== 'object' || !Array.isArray(settings.custom) || !Array.isArray(settings.seasons)) return 'The theme settings are missing.';
  const ids = new Set(builtIn.map((t) => t.id));
  for (const t of settings.custom) {
    if (typeof t?.name !== 'string' || !t.name.trim()) return 'Every custom theme needs a name.';
    if (!/^[a-z0-9-]+$/.test(t.id ?? '') || ids.has(t.id)) return `The custom theme “${t.name}” can’t be saved. Make it again.`;
    if (!isColor(t.main) || !isColor(t.soft)) return `The custom theme “${t.name}” needs two colors, like #a3474c.`;
    ids.add(t.id);
  }
  if (!ids.has(settings.everyday)) return 'Choose an everyday theme.';
  for (const s of settings.seasons) {
    if (!ids.has(s?.theme)) return `Choose a theme for “${s?.name || 'the new season'}”.`;
    if (!isMonthDay(s.from) || !isMonthDay(s.to)) return `“${s.name || 'The new season'}” needs a first and last day.`;
  }
  return null;
}
