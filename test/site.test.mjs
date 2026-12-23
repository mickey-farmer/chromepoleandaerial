import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.mjs';
import { renderPage, safeHref } from '../src/render.js';

const content = JSON.parse(await readFile(new URL('../content/content.json', import.meta.url), 'utf8'));

for (const base of ['', '/chromepoleandaerial']) {
  test(`every internal link, photo and anchor works with base "${base}"`, async () => {
    const out = await mkdtemp(join(tmpdir(), 'chrome-site-'));
    await build({ out, base, sha: 'abc' });
    const files = (await readdir(out, { recursive: true })).filter((f) => f.endsWith('.html') && !f.startsWith('admin'));
    assert.ok(files.length > 20);
    for (const file of files) {
      const html = await readFile(join(out, file), 'utf8');
      const links = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g), ...html.matchAll(/url=(\/[^"]*)"/g)].map((m) => m[1]);
      for (const link of links) {
        assert.ok(link.startsWith(`${base}/`), `${file}: ${link}`);
        const [address, hash] = link.slice(base.length).split('#');
        const path = address.replace(/\?v=[0-9a-f]{10}$/, '');
        const target = join(out, path.endsWith('/') ? `${path}index.html` : path);
        assert.ok(existsSync(target), `${file} links to missing ${link}`);
        if (hash && !link.includes('/instructors/')) assert.ok((await readFile(target, 'utf8')).includes(`id="${hash}"`), `${file}: no #${hash}`);
      }
      if (!/http-equiv="refresh"/.test(html)) assert.match(html, /site\.css\?v=[0-9a-f]{10}"/, `${file}: stylesheet has no version`);
      assert.ok((html.match(/<h1/g) ?? []).length <= 1, `${file} has more than one h1`);
    }
    assert.equal(JSON.parse(await readFile(join(out, 'version.json'), 'utf8')).sha, 'abc');
  });
}

test('typed text can never become code', () => {
  const nasty = '<img src=x onerror=alert(1)>"\'';
  const evil = JSON.parse(JSON.stringify(content), (k, v) => (typeof v === 'string' && !['type', 'slug', 'momenceId', 'href', 'until', 'id'].includes(k) ? `${v}${nasty}` : v));
  for (const page of evil.pages) {
    const html = renderPage(evil, page, {});
    assert.ok(!html.includes('<img src=x'), page.slug);
    assert.ok(!/<[^>]*\sonerror=alert\(1\)>"/.test(html), page.slug);
  }
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', '//evil.example', '/\\evil.example', 'data:text/html,x']) assert.equal(safeHref(bad), '#');
  const page = { slug: 'x', title: 'x', description: '', sections: [{ type: 'text', heading: '', text: '[a](javascript:alert) [b](https://x.test/?a=1&b=2"onclick=x)' }] };
  const html = renderPage(content, page, {});
  assert.ok(!html.includes('javascript:alert'));
  assert.ok(!html.includes('"onclick=x'));
});

test('hidden people and an expired announcement stay off the site', () => {
  const c = structuredClone(content);
  c.instructors[0].hidden = true;
  c.site.announcement = { ...c.site.announcement, show: true, text: 'OLD NEWS', until: '2020-01-01' };
  const html = renderPage(c, c.pages.find((p) => p.slug === 'instructors'), {});
  assert.ok(!html.includes(`id="${c.instructors[0].id}"`));
  assert.ok(!html.includes('OLD NEWS'));
});

test('the editor never mixes new files with old saved copies', async () => {
  const out = await mkdtemp(join(tmpdir(), 'chrome-site-'));
  await build({ out });
  const page = await readFile(join(out, 'admin/index.html'), 'utf8');
  const stamp = page.match(/data-version="(\w+)"/)[1];
  assert.ok(page.includes(`admin.js?v=${stamp}`) && page.includes(`admin.css?v=${stamp}`));
  for (const f of ['admin.js', 'render.js', 'themes.js', 'validate.js']) {
    const imports = (await readFile(join(out, 'admin', f), 'utf8')).match(/^import .*$/gm) ?? [];
    assert.ok(imports.length, f);
    for (const line of imports) assert.ok(line.includes(`?v=${stamp}'`), `${f}: ${line}`);
  }
});

test('the New here section keeps its address when the heading changes', () => {
  const c = structuredClone(content);
  c.pages[0].sections = [{ type: 'start', heading: 'Welcome in', text: '', items: [{ title: 'Pick', text: 'One', href: 'javascript:alert(1)' }, { title: 'Go', text: '' }] }];
  const html = renderPage(c, c.pages[0]);
  assert.match(html, /<section id="new-here" class="section s-start/);
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('<h3>Go</h3>'));
});
