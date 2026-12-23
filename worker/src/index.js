// The save service. It checks who is signed in, then saves the editor's changes to
// GitHub as a normal commit on main. The GitHub token never reaches the browser.
import { keepThemes } from '../../src/themes.js';
import { findProblem } from '../../src/validate.js';

const CONTENT = 'content/content.json';
const SESSION_HOURS = 12;
const MAX_IMAGE = 4_000_000; // base64 characters, about 3 MB
const MAX_CONTENT = 1_000_000;
const encoder = new TextEncoder();

class Refusal extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const readPart = (part) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));

const isAllowed = (email, env) =>
  (env.ALLOWED_EMAILS ?? '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean).includes(String(email).toLowerCase());

/* ---------- Signing in ---------- */

let googleKeys = { keys: [], until: 0 };
async function googleKey(kid) {
  if (Date.now() > googleKeys.until || !googleKeys.keys.some((k) => k.kid === kid)) {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!res.ok) throw new Refusal(502, 'Google sign-in isn’t responding. Try again in a minute.');
    googleKeys = { keys: (await res.json()).keys, until: Date.now() + 3_600_000 };
  }
  return googleKeys.keys.find((k) => k.kid === kid);
}

async function checkGoogle(credential, env) {
  const failed = new Refusal(401, 'Google sign-in didn’t work. Please try again.');
  if (!env.GOOGLE_CLIENT_ID || !env.SESSION_SECRET) throw new Refusal(500, 'Sign-in hasn’t been set up yet.');
  let header, claims, signature;
  const [h, c, s, extra] = String(credential).split('.');
  try { header = readPart(h); claims = readPart(c); signature = fromBase64Url(s); } catch { throw failed; }
  if (extra !== undefined || header.alg !== 'RS256') throw failed;
  const jwk = await googleKey(header.kid);
  if (!jwk) throw failed;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, encoder.encode(`${h}.${c}`));
  const now = Date.now() / 1000;
  if (!valid || claims.aud !== env.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)
    || !(claims.exp > now) || claims.email_verified !== true) throw failed;
  if (!isAllowed(claims.email, env)) throw new Refusal(403, `${claims.email} doesn’t have access to this editor.`);
  return { email: claims.email, name: claims.given_name || claims.name || claims.email };
}

const sessionKey = (env, use) =>
  crypto.subtle.importKey('raw', encoder.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [use]);

async function startSession(person, env) {
  const body = toBase64Url(encoder.encode(JSON.stringify({ email: person.email, exp: Date.now() + SESSION_HOURS * 3_600_000 })));
  return `${body}.${toBase64Url(await crypto.subtle.sign('HMAC', await sessionKey(env, 'sign'), encoder.encode(body)))}`;
}

async function requireSession(request, env) {
  const expired = new Refusal(401, 'Please sign in again.');
  const [body, signature] = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '').split('.');
  if (!body || !signature || !env.SESSION_SECRET) throw expired;
  let claims;
  try {
    if (!await crypto.subtle.verify('HMAC', await sessionKey(env, 'verify'), fromBase64Url(signature), encoder.encode(body))) throw expired;
    claims = readPart(body);
  } catch { throw expired; }
  // The list is checked on every request, so removing someone takes effect right away.
  if (!(claims.exp > Date.now()) || !isAllowed(claims.email, env)) throw expired;
}

/* ---------- GitHub ---------- */

async function github(env, path, { method = 'GET', body, accept = 'application/vnd.github+json' } = {}) {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept, 'user-agent': 'chrome-site-editor', 'x-github-api-version': '2022-11-28', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body && (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  if (res.ok) return accept.includes('raw') ? res.text() : res.json();
  console.error('GitHub', method, path, res.status);
  if (res.status === 401) throw new Refusal(502, 'The connection to GitHub has expired. Ask Mickey to renew the GitHub token.');
  if (res.status === 403) throw new Refusal(502, 'GitHub refused the change. Ask Mickey to check the GitHub token’s permissions.');
  if (res.status === 409 || res.status === 422) throw new Refusal(409, CONFLICT);
  throw new Refusal(502, 'GitHub isn’t responding. Your changes are still here, so try again in a minute.');
}
const CONFLICT = 'Someone else published a change while you were editing.';

const headCommit = async (env) => (await github(env, `/git/ref/heads/${env.GITHUB_BRANCH}`)).object.sha;

async function contentAt(env, ref) {
  const folder = await github(env, `/contents/content?ref=${ref}`);
  const file = folder.find((f) => f.path === CONTENT);
  if (!file) throw new Refusal(404, 'That version couldn’t be found.');
  return file.sha;
}

async function readContent(env, ref) {
  const commit = ref ?? await headCommit(env);
  const base = await contentAt(env, commit);
  const text = await github(env, `/git/blobs/${base}`, { accept: 'application/vnd.github.raw+json' });
  return { base, content: JSON.parse(text) };
}

async function history(env) {
  const commits = await github(env, `/commits?sha=${env.GITHUB_BRANCH}&path=${CONTENT}&per_page=30`);
  return commits.map((c) => ({ ref: c.sha, when: c.commit.committer.date, summary: c.commit.message.split('\n')[0] }));
}

async function saveImage(request, env) {
  const data = await request.text();
  if (data.length > MAX_IMAGE) throw new Refusal(413, 'That photo is too large.');
  // The start of the data shows the real file type, whatever the name says.
  if (!/^(\/9j\/|iVBORw0KGgo)/.test(data) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Refusal(400, 'Photos need to be JPG or PNG.');
  const blob = await github(env, '/git/blobs', { method: 'POST', body: `{"encoding":"base64","content":"${data}"}` });
  return { sha: blob.sha };
}

async function save(request, env) {
  const text = await request.text();
  if (text.length > MAX_CONTENT) throw new Refusal(413, 'That’s too much text to save at once.');
  let input;
  try { input = JSON.parse(text); } catch { throw new Refusal(400, 'The change couldn’t be read.'); }
  const { base, content, images = [], summary, removedThemes } = input;
  const problem = findProblem(content);
  if (problem) throw new Refusal(400, problem);
  if (!Array.isArray(images) || images.length > 80) throw new Refusal(400, 'That’s too many photos at once.');
  for (const i of images) {
    if (!/^images\/uploads\/[a-z0-9-]{1,120}\.(jpg|png)$/.test(i?.path) || !/^[0-9a-f]{40}$/.test(i?.sha)) throw new Refusal(400, 'One of the photos can’t be saved.');
  }

  const parent = await headCommit(env);
  if (await contentAt(env, parent) !== base) throw new Refusal(409, CONFLICT);
  // An editor tab left open for days, or any other mix-up, can't drop someone's custom theme.
  keepThemes(content, (await readContent(env, parent)).content, Array.isArray(removedThemes) ? removedThemes : []);
  const { tree } = await github(env, `/git/commits/${parent}`);
  const file = { mode: '100644', type: 'blob' };
  const newTree = await github(env, '/git/trees', { method: 'POST', body: { base_tree: tree.sha, tree: [
    { path: CONTENT, ...file, content: `${JSON.stringify(content, null, 2)}\n` },
    ...images.map((i) => ({ path: `static/${i.path}`, ...file, sha: i.sha })),
  ] } });
  const what = String(summary ?? '').replace(/[^\p{L}\p{N} ,.&’'()/+-]/gu, '').trim().slice(0, 120) || 'content';
  // No editor's name or email: the repository's history is public.
  const commit = await github(env, '/git/commits', { method: 'POST', body: { message: `Update website: ${what}`, tree: newTree.sha, parents: [parent] } });
  // force: false means GitHub rejects this if main moved in the meantime.
  await github(env, `/git/refs/heads/${env.GITHUB_BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
  return { base: await contentAt(env, commit.sha), commit: commit.sha };
}

/* ---------- Requests ---------- */

async function route(request, env) {
  const url = new URL(request.url);
  const action = `${request.method} ${url.pathname}`;
  if (action === 'POST /session') {
    const { credential } = await request.json().catch(() => ({}));
    const person = await checkGoogle(credential, env);
    return { ...person, token: await startSession(person, env) };
  }
  await requireSession(request, env);
  if (action === 'GET /content') {
    const ref = url.searchParams.get('ref');
    if (ref && !/^[0-9a-f]{40}$/.test(ref)) throw new Refusal(400, 'That version couldn’t be found.');
    return readContent(env, ref ?? undefined);
  }
  if (action === 'GET /history') return history(env);
  if (action === 'POST /image') return saveImage(request, env);
  if (action === 'POST /save') return save(request, env);
  throw new Refusal(404, 'Not found.');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') ?? '';
    const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).includes(origin);
    const headers = {
      'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin',
      ...(allowed ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' } : {}),
    };
    if (!allowed) return new Response('{"error":"Not allowed."}', { status: 403, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      return new Response(JSON.stringify(await route(request, env)), { headers });
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error);
      const known = error instanceof Refusal;
      return new Response(JSON.stringify({ error: known ? error.message : 'Something went wrong. Your changes are still here, so try again.' }), { status: known ? error.status : 500, headers });
    }
  },
};
