// Local preview: `npm run dev`, then open http://localhost:4321 (editor at /admin/).
// Stands in for the save service, writing to your files instead of GitHub. It has no
// login, so it only listens on this computer.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { keepThemes } from './src/themes.js';
import { findProblem } from './src/validate.js';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4321;
const file = join(root, 'content/content.json');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };
const hash = (data) => createHash('sha1').update(data).digest('hex');
const uploads = new Map();
let version = 0;

const body = async (req) => { const parts = []; for await (const p of req) parts.push(p); return Buffer.concat(parts).toString(); };

async function api(req, path) {
  const text = await readFile(file, 'utf8');
  if (path === '/session') return [200, { token: 'local', name: 'Local preview', email: 'local' }];
  if (path === '/content') return [200, { base: hash(text), content: JSON.parse(text) }];
  if (path === '/history') return [200, []];
  if (path === '/image') { const data = await body(req); const sha = hash(data); uploads.set(sha, data); return [200, { sha }]; }
  if (path === '/save') {
    const save = JSON.parse(await body(req));
    if (save.base !== hash(text)) return [409, { error: 'The site changed since you opened the editor.' }];
    const problem = findProblem(save.content);
    if (problem) return [400, { error: problem }];
    keepThemes(save.content, JSON.parse(text), save.removedThemes);
    for (const { path: p, sha } of save.images) {
      if (!/^images\/uploads\/[a-z0-9-]+\.(jpg|png)$/.test(p)) return [400, { error: 'That photo can’t be saved.' }];
      await mkdir(join(root, 'static/images/uploads'), { recursive: true });
      await writeFile(join(root, 'static', p), Buffer.from(uploads.get(sha), 'base64'));
    }
    const next = `${JSON.stringify(save.content, null, 2)}\n`;
    await writeFile(file, next);
    version += 1;
    return [200, { base: hash(next), commit: `local-${version}` }];
  }
  return [404, { error: 'Not found' }];
}

createServer(async (req, res) => {
  const send = (status, type, data) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(data); };
  try {
    // Refuse other websites: only pages served from here may use the local editor.
    const host = req.headers.host ?? '';
    if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) return send(403, 'text/plain', 'Forbidden');
    if (req.headers.origin && req.headers.origin !== `http://${host}`) return send(403, 'text/plain', 'Forbidden');
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.startsWith('/api/')) {
      const [status, data] = await api(req, path.slice(4));
      return send(status, 'application/json', JSON.stringify(data));
    }
    if (!extname(path) || path === '/version.json') await build({ sha: `local-${version}` });
    let target = join(root, 'dist', normalize(path));
    if (!extname(target)) target = join(target, 'index.html');
    if (!target.startsWith(join(root, 'dist'))) return send(403, 'text/plain', 'Forbidden');
    const data = await readFile(target).catch(() => null);
    if (data) return send(200, types[extname(target)] ?? 'application/octet-stream', data);
    return send(404, types['.html'], await readFile(join(root, 'dist/404.html')));
  } catch (error) {
    console.error(error);
    send(500, 'text/plain', String(error.message));
  }
}).listen(port, '127.0.0.1', () => console.log(`Site:   http://localhost:${port}\nEditor: http://localhost:${port}/admin/`));
