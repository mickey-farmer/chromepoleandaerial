// Runs the real save service against stand-ins for Google and GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import worker from '../worker/src/index.js';

const content = JSON.parse(await readFile(new URL('../content/content.json', import.meta.url), 'utf8'));
const ORIGIN = 'https://chromepoleandaerial.com';
const env = {
  GITHUB_REPO: 'o/r', GITHUB_BRANCH: 'main', ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: 'client-1',
  ALLOWED_EMAILS: 'owner@example.com, Other@Example.com', GITHUB_TOKEN: 'gh-secret', SESSION_SECRET: 'session-secret',
};
const sha = (x) => createHash('sha1').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

const rsa = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const google = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
const stranger = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', google.publicKey)), kid: 'k1' };

async function credential(changes = {}, key = google.privateKey, header = {}) {
  const head = b64({ alg: 'RS256', kid: 'k1', ...header });
  const body = b64({ aud: 'client-1', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, email: 'owner@example.com', email_verified: true, given_name: 'Owner', ...changes });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(signature).toString('base64url')}`;
}

// A tiny in-memory GitHub.
let repo;
function resetRepo() {
  const text = `${JSON.stringify(content, null, 2)}\n`;
  repo = { head: 'c'.repeat(40), blobs: { [sha(text)]: text }, commits: {}, trees: {}, calls: [], fail: null };
  repo.commits[repo.head] = { content: sha(text), message: 'start', extra: [] };
}
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [jwk] });
  assert.equal(u.hostname, 'api.github.com');
  assert.equal(init.headers.authorization, 'Bearer gh-secret');
  const path = u.pathname.replace('/repos/o/r', '');
  const body = init.body && JSON.parse(init.body);
  repo.calls.push(`${init.method} ${path}`);
  if (repo.fail) return json({}, repo.fail);
  if (path === '/git/ref/heads/main') return json({ object: { sha: repo.head } });
  if (path === '/contents/content') return json([{ path: 'content/content.json', sha: repo.commits[u.searchParams.get('ref')].content }]);
  if (path === '/git/blobs') { const s = sha(body.content); repo.blobs[s] = body.content; return json({ sha: s }); }
  if (path.startsWith('/git/blobs/')) return new Response(repo.blobs[path.split('/').pop()]);
  if (path.startsWith('/git/commits/')) return json({ tree: { sha: 'tree' } });
  if (path === '/git/trees') { const s = sha(body); repo.trees[s] = body; return json({ sha: s }); }
  if (path === '/git/commits') {
    const s = sha(body);
    const { tree } = repo.trees[body.tree];
    const file = tree.find((t) => t.path === 'content/content.json');
    repo.blobs[sha(file.content)] = file.content;
    repo.commits[s] = { content: sha(file.content), message: body.message, parents: body.parents, tree };
    repo.raced?.();
    return json({ sha: s });
  }
  if (path === '/git/refs/heads/main') {
    assert.equal(body.force, false);
    if (repo.commits[body.sha].parents[0] !== repo.head) return json({}, 422);
    repo.head = body.sha;
    return json({});
  }
  if (path === '/commits') return json([{ sha: repo.head, commit: { committer: { date: '2026-12-22T00:00:00Z' }, message: 'Update website: Home\n\nmore' } }]);
  throw new Error(`Unexpected ${path}`);
};

const ask = async (method, path, { body, token, origin = ORIGIN, environment = env } = {}) => {
  const res = await worker.fetch(new Request(`https://api.test${path}`, { method, body: typeof body === 'object' ? JSON.stringify(body) : body, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}) } }), environment);
  return { status: res.status, headers: res.headers, data: res.status === 204 ? null : await res.json() };
};
const signIn = async () => (await ask('POST', '/session', { body: { credential: await credential() } })).data.token;

test('an approved Google account can sign in, whatever its capitalization', async () => {
  assert.equal((await ask('POST', '/session', { body: { credential: await credential() } })).status, 200);
  assert.equal((await ask('POST', '/session', { body: { credential: await credential({ email: 'other@example.com' }) } })).status, 200);
});

test('everyone else is turned away', async () => {
  const cases = {
    'not on the list': [await credential({ email: 'someone@example.com' }), 403],
    'unverified email': [await credential({ email_verified: false }), 401],
    'another app’s sign-in': [await credential({ aud: 'client-2' }), 401],
    'wrong issuer': [await credential({ iss: 'https://evil.example' }), 401],
    expired: [await credential({ exp: Date.now() / 1000 - 1 }), 401],
    'signed by someone else': [await credential({}, stranger.privateKey), 401],
    'no signature': [`${b64({ alg: 'none', kid: 'k1' })}.${b64({ email: 'owner@example.com' })}.`, 401],
    garbage: ['nope', 401],
    missing: [undefined, 401],
  };
  for (const [name, [value, status]] of Object.entries(cases)) {
    assert.equal((await ask('POST', '/session', { body: { credential: value } })).status, status, name);
  }
});

test('nothing works without a valid session', async () => {
  const token = await signIn();
  const [body, signature] = token.split('.');
  const forged = `${b64({ email: 'owner@example.com', exp: Date.now() + 1e9 })}.${signature}`;
  for (const bad of [undefined, 'x', 'x.y', forged, `${body}.`]) {
    for (const [method, path] of [['GET', '/content'], ['GET', '/history'], ['POST', '/image'], ['POST', '/save']]) {
      assert.equal((await ask(method, path, { token: bad, body: method === 'POST' ? '{}' : undefined })).status, 401);
    }
  }
  assert.equal((await ask('GET', '/content', { token, environment: { ...env, ALLOWED_EMAILS: 'other@example.com' } })).status, 401, 'removed from the list');
});

test('other websites are refused', async () => {
  const res = await ask('GET', '/content', { token: await signIn(), origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal((await ask('OPTIONS', '/save')).status, 204);
});

test('saving commits the content and photos to main without naming the editor', async () => {
  resetRepo();
  const token = await signIn();
  const { data: start } = await ask('GET', '/content', { token });
  assert.deepEqual(start.content, content);
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
  const image = await ask('POST', '/image', { token, body: photo });
  assert.equal(image.status, 200);
  const next = structuredClone(content);
  next.pages[0].sections[0].heading = 'New “headline”';
  const res = await ask('POST', '/save', { token, body: { base: start.base, content: next, images: [{ path: 'images/uploads/a-1.jpg', sha: image.data.sha }], summary: 'Home\n<script>' } });
  assert.equal(res.status, 200);
  assert.equal(repo.head, res.data.commit);
  const commit = repo.commits[repo.head];
  assert.equal(commit.message, 'Update website: Homescript');
  assert.ok(!JSON.stringify(commit).includes('owner@example.com'));
  assert.deepEqual(commit.tree.map((t) => t.path), ['content/content.json', 'static/images/uploads/a-1.jpg']);
  assert.deepEqual((await ask('GET', '/content', { token })).data, { base: res.data.base, content: next });
});

test('a save never overwrites someone else’s change', async () => {
  resetRepo();
  const token = await signIn();
  const { data } = await ask('GET', '/content', { token });
  assert.equal((await ask('POST', '/save', { token, body: { base: 'old', content, images: [] } })).status, 409);
  repo.raced = () => { repo.head = 'd'.repeat(40); };
  assert.equal((await ask('POST', '/save', { token, body: { base: data.base, content, images: [] } })).status, 409, 'main moved mid-save');
  assert.equal(repo.head, 'd'.repeat(40));
});

test('a save can’t lose a custom theme unless someone deleted it', async () => {
  const mine = { id: 'custom-a', name: 'Recital', main: '#336699', soft: '#ddeeff' };
  const setUp = async () => {
    resetRepo();
    const withTheme = structuredClone(content);
    withTheme.site.theme.custom = [mine];
    const text = JSON.stringify(withTheme);
    repo.blobs[sha(text)] = text;
    repo.commits[repo.head].content = sha(text);
    const token = await signIn();
    return { token, base: (await ask('GET', '/content', { token })).data.base };
  };
  const after = async (token) => (await ask('GET', '/content', { token })).data.content.site.theme;
  for (const lose of [(c) => { c.site.theme.custom = []; }, (c) => { delete c.site.theme; }]) {
    const { token, base } = await setUp();
    const stale = structuredClone(content);
    lose(stale);
    assert.equal((await ask('POST', '/save', { token, body: { base, content: stale, images: [] } })).status, 200);
    assert.deepEqual((await after(token)).custom, [mine]);
  }
  const { token, base } = await setUp();
  assert.equal((await ask('POST', '/save', { token, body: { base, content, images: [], removedThemes: ['custom-a'] } })).status, 200);
  assert.deepEqual((await after(token)).custom, []);
});

test('only safe photos in the uploads folder are accepted', async () => {
  resetRepo();
  const token = await signIn();
  const { data } = await ask('GET', '/content', { token });
  for (const body of [Buffer.from('<svg onload=alert(1)>').toString('base64'), '/9j/","x":"', `/9j/${'A'.repeat(4_000_001)}`]) {
    assert.ok([400, 413].includes((await ask('POST', '/image', { token, body })).status));
  }
  for (const path of ['../.github/workflows/x.jpg', 'images/uploads/../../x.jpg', 'images/uploads/x.html', 'admin/admin.js']) {
    assert.equal((await ask('POST', '/save', { token, body: { base: data.base, content, images: [{ path, sha: 'a'.repeat(40) }] } })).status, 400, path);
  }
  assert.equal(repo.head, 'c'.repeat(40));
});

test('broken content is refused with a plain explanation', async () => {
  resetRepo();
  const token = await signIn();
  const { data } = await ask('GET', '/content', { token });
  const broken = [(c) => { c.pages.shift(); }, (c) => { c.pages[1].slug = 'admin'; }, (c) => { c.pages[1].slug = '../x'; }, (c) => { c.pages[1].slug = c.pages[2].slug; }, (c) => { c.site.momenceId = '1"><script>'; }, (c) => { delete c.site; }];
  for (const breakIt of broken) {
    const c = structuredClone(content);
    breakIt(c);
    const res = await ask('POST', '/save', { token, body: { base: data.base, content: c, images: [] } });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.length > 10);
  }
});

test('an expired GitHub token gives a useful message and leaks nothing', async () => {
  resetRepo();
  const token = await signIn();
  repo.fail = 401;
  const res = await ask('GET', '/content', { token });
  assert.equal(res.status, 502);
  assert.match(res.data.error, /GitHub token/);
  assert.ok(!JSON.stringify(res.data).includes('gh-secret'));
});

test('history lists earlier versions', async () => {
  resetRepo();
  const res = await ask('GET', '/history', { token: await signIn() });
  assert.deepEqual(res.data, [{ ref: repo.head, when: '2026-12-22T00:00:00Z', summary: 'Update website: Home' }]);
});
