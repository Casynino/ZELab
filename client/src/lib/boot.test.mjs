import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDLE_LIMIT_MS, ACTIVE_KEY } from './idle.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../index.html');

/** Runs the script in the page's head and says whether the sign-in screen is shown first. */
function booting({ token, active, path = '/', blocked = false }) {
  const script = html.match(/<script>\s*\/\/ Is a sign-in on its way\?[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, '');
  const store = { 'haostock.accessToken': token, [ACTIVE_KEY]: active === undefined ? undefined : String(active) };
  const document = { documentElement: { className: '' } };
  const localStorage = { getItem: (k) => { if (blocked) throw new Error('blocked'); return store[k] ?? null; } };
  new Function('document', 'localStorage', 'location', script)(document, localStorage, { pathname: path });
  return document.documentElement.className === 'booting';
}

test('the first screen is the sign-in only for somebody who is signed out', () => {
  const now = Date.now();
  assert.equal(booting({}), true);
  assert.equal(booting({ blocked: true }), true);
  assert.equal(booting({ token: 'x', active: now - 60_000 }), false);
  assert.equal(booting({ token: 'x' }), false); // no record of a last touch: lib/idle.js does not sign out either
  assert.equal(booting({ token: 'x', active: now - IDLE_LIMIT_MS - 1000 }), true);
  assert.equal(booting({ token: 'x', active: now - IDLE_LIMIT_MS + 60_000 }), false);
  assert.equal(booting({ path: '/nino' }), false);
  assert.ok(read('./api.js').includes("'haostock.accessToken'")); // the same key the app writes
});

test('the scene draws every moment of its loop, for a phone and a computer', async () => {
  const world = JSON.parse(read('../scene/world.json'));
  const { default: engine } = await import('../scene/engine.js');
  const seen = { faces: 0, warnings: 0 };
  const gl = new Proxy({}, {
    get: (t, k) => {
      if (k === 'getProgramParameter') return () => true;
      if (k === 'drawElements') return (mode, n) => { seen.faces = Math.max(seen.faces, n / 6); };
      if (k === 'bufferData') return (_, data) => { if (data instanceof Float32Array) for (let i = 0; i < data.length; i += 7) if (Number.isNaN(data[i])) seen.warnings += 1; };
      return k === k.toUpperCase() ? 1 : () => ({});
    },
  });
  const box = { clientWidth: 440, clientHeight: 956, style: {} };
  const canvas = { width: 0, height: 0, parentNode: box, getContext: () => gl, addEventListener() {} };
  const classes = new Set();
  let next;
  Object.assign(globalThis, {
    window: globalThis, devicePixelRatio: 3, innerWidth: 440, innerHeight: 956, Image: class {},
    document: { getElementById: () => canvas, documentElement: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } } },
    requestAnimationFrame: (f) => { next = f; return 1; }, cancelAnimationFrame() {},
  });
  engine(world);
  const scene = globalThis.__scene;
  scene.start();
  const at = performance.now();
  for (let i = 0; i < 200; i += 1) next(at + i * 133); // more than the whole 24 s loop
  Object.assign(box, { clientWidth: 1600, clientHeight: 900 });
  for (let i = 200; i < 400; i += 1) next(at + i * 133);
  assert.equal(scene.failed, false);
  assert.equal(scene.frames, 401);
  assert.equal(seen.warnings, 0);
  assert.ok(seen.faces > 1000 && seen.faces < 2600, `${seen.faces} faces in one go`); // 2600 is the room it has
  assert.ok(classes.has('scene'));
  scene.stop();
  assert.equal(classes.has('scene'), false);
  assert.deepEqual([canvas.width, canvas.height], [1, 1]);
});
