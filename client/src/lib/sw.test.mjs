import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

/** The service worker with a pretend network: `net(path)` answers, or throws when there is no signal. */
function worker(net) {
  const on = {}; const kept = new Map(); const asked = [];
  const page = (body, { status = 200, type = 'text/html; charset=utf-8', redirected = false } = {}) => ({
    ok: status >= 200 && status < 300, status, body, redirected, headers: { get: () => type }, clone() { return this; },
  });
  const self = { addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://zelab.test' } };
  const caches = { open: async () => ({ put: async (k, v) => { kept.set(k, v); }, match: async (k) => kept.get(k) }) };
  const fetch = async (r) => { asked.push(new URL(r.url, 'https://zelab.test').pathname); return net(page); };
  class Request { constructor(url) { this.url = url; } }
  new Function('self', 'caches', 'fetch', 'Request', 'setTimeout', code)(self, caches, fetch, Request, (f, ms) => setTimeout(f, ms / 10)); // ten times faster
  const open = async (path, { mode = 'navigate', method = 'GET' } = {}) => {
    let answer = 'left alone'; const later = [];
    on.fetch({ request: { url: `https://zelab.test${path}`, mode, method }, respondWith: (p) => { answer = p; }, waitUntil: (p) => later.push(p) });
    const res = await answer;
    return { res, settled: () => Promise.all(later) };
  };
  return { open, kept, asked };
}
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('a good line always gets the newest page, and it is kept for a weak one', async () => {
  let v = 1; const w = worker(async (page) => page(`v${v}`));
  assert.equal((await w.open('/')).res.body, 'v1');
  v = 2;
  assert.equal((await w.open('/sales?tab=invoice')).res.body, 'v2');
  assert.equal(w.kept.get('/').body, 'v2');
});

test('a weak line opens the kept page at once and takes the new one for next time', async () => {
  let slow = false; let v = 1;
  const w = worker(async (page) => { if (slow) await wait(150); return page(`v${v}`); });
  await w.open('/');
  slow = true; v = 2;
  const { res, settled } = await w.open('/login');
  assert.equal(res.body, 'v1');
  await settled();
  assert.equal(w.kept.get('/').body, 'v2');
});

test('no signal: the kept page opens; with nothing kept it fails as it always did', async () => {
  let up = true; const w = worker(async (page) => { if (!up) throw new TypeError('offline'); return page('v1'); });
  await w.open('/'); up = false;
  assert.equal((await w.open('/')).res.body, 'v1');
  await assert.rejects(worker(async () => { throw new TypeError('offline'); }).open('/'));
});

test('a refusal is shown, never kept, and never hidden behind the kept page', async () => {
  let status = 200; let slow = false;
  const w = worker(async (page) => { if (slow) await wait(150); return page(`s${status}`, { status }); });
  await w.open('/');
  status = 403;
  assert.equal((await w.open('/')).res.status, 403);
  slow = true;
  assert.equal((await w.open('/')).res.status, 403); // slow and refused: still the refusal, so it can be answered
  assert.equal(w.kept.get('/').body, 's200');
});

test('answers, files and the public pages are left alone', async () => {
  const w = worker(async (page) => page('x'));
  for (const path of ['/api/auth/me', '/p', '/P', '/p/', '/p2', '/P2/', '/pepa/a', '/nino', '/brand/zelab-dark.svg', '/assets/index-x.js', '/manifest.webmanifest', '/video/rep-guide.mp4']) {
    assert.equal((await w.open(path)).res, 'left alone', path);
  }
  assert.equal((await w.open('/', { mode: 'cors' })).res, 'left alone'); // the "is there a new version" question
  assert.equal((await w.open('/api/sales', { mode: 'cors', method: 'POST' })).res, 'left alone');
  assert.deepEqual(w.asked, []);
  assert.notEqual((await w.open('/products')).res, 'left alone'); // an app page that only starts with a p
});
