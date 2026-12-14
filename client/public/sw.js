/*
 * ZELab's service worker. It does two things.
 *
 * 1. IT LETS THE APP BE INSTALLED. Chrome — and with it every Chromium browser on Android, Samsung Internet,
 *    Opera, Edge and Huawei's Petal — only offers "Install app" for a site that has a service worker with a fetch
 *    handler. Without one, the browser's menu offers a plain shortcut that opens in a tab WITH the address bar.
 *
 * 2. IT KEEPS THE FRONT PAGE ON THE PHONE (Nino, 14 Dec 2026: the saved app took even longer to open). The saved
 *    app used to wait for the network before it could draw anything at all. Now the page the app starts from —
 *    index.html: the sign-in scene, the logo, and the names of the code files, no figure and no name in it — is
 *    asked for as always, and if the line has not answered in 0.4 s the copy from the last visit opens instead,
 *    while the new one is fetched and kept for next time. On a good line everybody gets the newest page, as before;
 *    on a weak one the "New update is up" pill (lib/version.js) says when there is a newer one.
 *
 * NOTHING ELSE IS KEPT. The Lab is a live system — stock, settlements, money — and a cached answer is a wrong
 * answer. Every /api request, and everything that is not the opening of an app page, goes to the network untouched:
 * not calling respondWith leaves it exactly as it would be with no service worker at all.
 */

const KEPT = 'zelab-front-page-v1';
const WAIT = 400;
// Addresses that are not the app's own pages: the API, the boxes' public pages, files.
const NOT_THE_APP = /^\/(api|assets|brand|pepa|video|nino)(\/|$)|^\/p\d*\/?$|\.[a-z0-9]+$/i;

// The last answer was a refusal (Vercel's "prove you are a browser" page, an outage): the next opening has to see
// it, not a kept page that hides it.
let refused = false;

async function ask(request) {
  const res = await fetch(request);
  refused = !res.ok;
  if (res.ok && !res.redirected && (res.headers.get('content-type') || '').includes('text/html')) {
    const copy = res.clone();
    await (await caches.open(KEPT)).put('/', copy).catch(() => {});
  }
  return res;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(ask(new Request('/', { cache: 'no-cache' })).catch(() => {}));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || NOT_THE_APP.test(url.pathname)) return;

  const live = ask(request);
  event.waitUntil(live.catch(() => {}));
  event.respondWith((async () => {
    const kept = refused ? null : await caches.open(KEPT).then((c) => c.match('/')).catch(() => null);
    if (!kept) return live;
    return Promise.race([
      live.catch(() => kept), // no signal: the app opens and says so itself
      new Promise((done) => { setTimeout(() => done(kept), WAIT); }),
    ]);
  })());
});
