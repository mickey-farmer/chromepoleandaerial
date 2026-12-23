// Builds the website into dist/. No dependencies: `node build.mjs`.
//   BASE_PATH   "/chromepoleandaerial" while on github.io, empty on the real domain
//   GITHUB_SHA  set by GitHub Actions; the editor uses it to tell when a change is live
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, renderPage } from './src/render.js';
import { findProblem } from './src/validate.js';

const root = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://chromepoleandaerial.com';

// Addresses from the old Squarespace site, so existing links and search results keep working.
const redirects = {
  home: '/', login: 'https://momence.com/sign-in', 'book-with-us': '/book-a-class/', 'book-appointment': '/private-parties/#private-lessons',
  'studio-rigging': '/studio/#how-we-tie-off', weremoving: '/location/',
  'instructors/pole': '/instructors/', 'instructors/aerial': '/instructors/',
  ...Object.fromEntries(['jeanette', 'scarlett', 'mickey', 'tressa', 'christy', 'ashe', 'nina', 'micah'].map((n) => [n, `/instructors/#${n}`])),
  'jeanette-1': '/instructors/#ashe',
};

export async function build({ out = join(root, 'dist'), base = '', sha = 'local' } = {}) {
  base = base.replace(/\/$/, '');
  const content = JSON.parse(await readFile(join(root, 'content/content.json'), 'utf8'));
  const problem = findProblem(content);
  if (problem) throw new Error(problem);

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(join(root, 'static'), out, { recursive: true });
  await cp(join(root, 'admin'), join(out, 'admin'), { recursive: true });
  for (const f of ['site.css', 'site.js', 'curriculum.js']) await cp(join(root, 'src', f), join(out, f));
  for (const f of ['render.js', 'curriculum.js', 'themes.js', 'validate.js']) await cp(join(root, 'src', f), join(out, 'admin', f));

  // Give the editor's files a new address whenever any of them change. Browsers keep files for a
  // while, and mixing new controls with an old stylesheet makes the preview look stuck.
  const editor = createHash('sha256');
  const names = (await readdir(join(out, 'admin'))).sort();
  for (const f of [...names.map((n) => join('admin', n)), 'site.css']) editor.update(await readFile(join(out, f)));
  const stamp = editor.digest('hex').slice(0, 10);
  for (const f of names.filter((n) => /\.(js|html)$/.test(n))) {
    const text = await readFile(join(out, 'admin', f), 'utf8');
    await writeFile(join(out, 'admin', f), f.endsWith('.js')
      ? text.replace(/( from '\.\/[\w-]+\.js)'/g, `$1?v=${stamp}'`)
      : text.replace('<html lang="en">', `<html lang="en" data-version="${stamp}">`).replace(/"(admin\.(?:css|js))"/g, `"$1?v=${stamp}"`));
  }

  const write = async (path, text) => {
    await mkdir(dirname(join(out, path)), { recursive: true });
    await writeFile(join(out, path), text);
  };
  const design = createHash('sha256');
  for (const f of ['site.css', 'site.js', 'curriculum.js']) design.update(await readFile(join(root, 'src', f)));
  const ctx = {
    version: design.digest('hex').slice(0, 10),
    base, origin: ORIGIN, noindex: Boolean(base),
    hasSmall: (p) => existsSync(join(root, 'static', p.replace(/(\.[a-z]+)$/i, '-800$1'))),
  };
  const pages = content.pages.filter((p) => !p.hidden);
  for (const page of pages) await write(join(page.slug, 'index.html'), renderPage(content, page, ctx));

  const taken = new Set(content.pages.map((p) => p.slug));
  for (const [from, to] of Object.entries(redirects)) {
    if (taken.has(from)) continue;
    const href = to.startsWith('/') ? base + to : to;
    await write(join(from, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${esc(href)}"><p>This page moved. <a href="${esc(href)}">Continue</a>.</p></html>\n`);
  }

  const missing = { slug: '404', title: 'Page not found', description: '', sections: [{ type: 'intro', heading: 'We can’t find that page', text: 'It may have moved. Try the schedule or head back home.', buttons: [{ label: 'See the schedule', href: '/book-a-class' }, { label: 'Home', href: '/', style: 'secondary' }] }] };
  await write('404.html', renderPage(content, missing, { ...ctx, noindex: true }));
  await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${ORIGIN}/${p.slug ? `${p.slug}/` : ''}</loc></url>`).join('\n')}\n</urlset>\n`);
  await write('robots.txt', `User-agent: *\nDisallow: /admin/\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  await write('version.json', JSON.stringify({ sha }));
  return { pages: pages.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pages } = await build({ base: process.env.BASE_PATH ?? '', sha: process.env.GITHUB_SHA });
  console.log(`Built ${pages} pages into dist/`);
}
