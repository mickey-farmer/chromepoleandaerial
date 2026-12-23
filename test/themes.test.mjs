import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { renderPage } from '../src/render.js';
import { findProblem } from '../src/validate.js';
import { builtIn, contrast, fromTwoColors, keepThemes, onColor, themeHead, themeOn } from '../src/themes.js';

const content = JSON.parse(await readFile(new URL('../content/content.json', import.meta.url), 'utf8'));
const custom = { id: 'custom-a', name: 'Recital', main: '#336699', soft: '#ddeeff' };

function readable(t, label = t.name) {
  const pairs = [];
  for (const bg of ['paper', 'blush', 'big', ...(t.callout ? ['callout'] : [])]) for (const text of ['ink', 'soft', 'accent']) pairs.push([text, bg]);
  pairs.push(['paper', 'accent'], ['blush', 'accent'], ['tint', 'night'], [t.dark ? 'ink' : 'paper', 'night']);
  for (const [a, b] of pairs) assert.ok(contrast(t[a], t[b]) >= 4.5, `${label}: ${a} on ${b} is ${contrast(t[a], t[b]).toFixed(2)}`);
  for (const [k, v] of Object.entries(t)) if (/^#/.test(v)) assert.ok(!['#ffffff', '#000000'].includes(v), `${label}: ${k} is pure ${v}`);
}

test('text is readable in every theme, and nothing is pure black or white', () => { for (const t of builtIn) readable(t); });

test('any two custom colors make a readable theme', () => {
  const levels = ['00', '40', '80', 'c0', 'ff'];
  const all = levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => `#${r}${g}${b}`)));
  for (const main of all) for (const soft of all) readable(fromTwoColors({ id: 'x', name: 'x', main, soft }), `${main} + ${soft}`);
});

const settings = { everyday: 'sage', custom: [custom], seasons: [
  { name: 'W', on: true, theme: 'winter', from: '12-01', to: '01-01' }, { name: 'P', on: true, theme: 'pride', from: '06-01', to: '06-30' },
  { name: 'Overlap', on: true, theme: 'custom-a', from: '06-15', to: '07-04' }, { name: 'Off', on: false, theme: 'halloween', from: '10-01', to: '10-31' }] };
const days = { '2026-11-30': 'sage', '2026-12-01': 'winter', '2027-01-01': 'winter', '2027-01-02': 'sage', '2028-06-01': 'pride', '2028-06-20': 'pride', '2028-07-04': 'custom-a', '2028-07-05': 'sage', '2028-10-15': 'sage' };

test('seasons start and stop on their dates every year', () => {
  for (const [day, id] of Object.entries(days)) assert.equal(themeOn(settings, day).id, id, day);
});

test('the script on the page picks the same theme as the build, on Oklahoma City time', () => {
  const { script, style } = themeHead(settings, { today: '2026-11-30' });
  const run = (now) => {
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(script, { document, Intl, Date: class extends Date { constructor() { super(now); } } });
    return document.documentElement.dataset.theme;
  };
  for (const [day, id] of Object.entries(days)) {
    assert.equal(run(`${day}T18:00:00Z`), id, day);
    assert.ok(style.includes(`[data-theme="${id}"]`), `${id} has no colors on the page`);
  }
  assert.equal(run('2026-12-01T05:30:00Z'), 'sage', 'still November 30 in Oklahoma City');
});

test('damaged theme settings are refused, and never reach the page as code', () => {
  const bad = (change) => { const c = structuredClone(content); c.site.theme.custom = [structuredClone(custom)]; change(c.site.theme); return c; };
  assert.equal(findProblem(bad(() => {})), null);
  const evil = '</style><script>alert(1)</script>';
  for (const change of [(t) => { t.custom[0].main = evil; }, (t) => { t.custom[0].id = evil; }, (t) => { t.custom[0].id = 'chrome'; }, (t) => { t.custom[0].name = ' '; }, (t) => { t.everyday = evil; }, (t) => { t.seasons[0].theme = evil; }, (t) => { t.seasons[0].from = evil; }, (t) => { t.custom = null; }]) {
    const c = bad((t) => { change(t); for (const s of t.seasons) s.on = true; });
    assert.ok(findProblem(c));
    assert.ok(!renderPage(c, c.pages[0]).includes('alert(1)'));
  }
  const old = structuredClone(content);
  delete old.site.theme; delete old.site.badges;
  assert.equal(findProblem(old), null, 'versions from before themes still open');
  assert.match(renderPage(old, old.pages[0]), /data-theme="chrome"/);
});

test('custom themes survive earlier versions and other people’s changes', () => {
  const now = structuredClone(content); now.site.theme.custom = [custom]; now.site.theme.everyday = 'custom-a';
  const before = structuredClone(content); delete before.site.theme;
  assert.deepEqual(keepThemes(before, now).site.theme, now.site.theme);
  const other = structuredClone(content); other.site.theme.custom = [{ ...custom, id: 'custom-b' }];
  assert.deepEqual(keepThemes(other, now).site.theme.custom.map((t) => t.id), ['custom-b', 'custom-a']);
  const deleted = structuredClone(content);
  assert.deepEqual(keepThemes(deleted, now, ['custom-a']).site.theme.custom, []);
});

test('the announcement is readable on any background color', () => {
  const levels = ['00', '33', '66', '80', '99', 'cc', 'ff'];
  for (const r of levels) for (const g of levels) for (const b of levels) {
    const { fill, text } = onColor(`#${r}${g}${b}`);
    assert.ok(contrast(fill, text) >= 4.5, `#${r}${g}${b}`);
  }
});

test('size and color choices reach the page, and anything else is ignored', () => {
  const c = structuredClone(content);
  c.site.announcement = { show: true, text: 'Hi', until: '', tone: 'custom', color: '#336699', size: 'xl' };
  c.pages[0].sections = [{ type: 'intro', heading: 'Hi' }, { type: 'callout', heading: 'Offer', text: '', tone: 'blush' }];
  Object.assign(c.pages[0].sections[1], { textSize: 'large', space: 'small', photoSize: '"><script>' });
  const html = renderPage(c, c.pages[0]);
  assert.match(html, /class="bar tone-custom size-xl" style="--fill:#336699;color:#fbf9f8"/);
  assert.match(html, /class="section s-callout[^"]* text-large space-small"/);
  Object.assign(c.site.announcement, { color: '"><script>x', size: '"><script>x', tone: 'custom' });
  assert.ok(!renderPage(c, c.pages[0]).includes('<script>x'));
});
