import test from 'node:test';
import assert from 'node:assert/strict';
import { isNoAnswer, askAgain, readTimeout, READ_TIMEOUT } from './noAnswer.js';

const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const slow = () => Object.assign(new Error('timeout of 12000ms exceeded'), { code: 'ECONNABORTED' });
const refused = () => Object.assign(new Error('Request failed'), { code: 'ERR_BAD_REQUEST', response: { status: 401 } });
const quiet = { pause: async () => {}, online: () => true };

test('a lost or late answer is no answer; a refusal is one', () => {
  assert.equal(isNoAnswer(lost()), true);
  assert.equal(isNoAnswer(slow()), true);
  assert.equal(isNoAnswer(refused()), false);
  assert.equal(isNoAnswer(null), false);
  assert.equal(isNoAnswer(new Error('a bug in our own code')), false);
});

test('a sign-in whose answer was lost is asked again until it arrives', async () => {
  const tries = [];
  const told = [];
  const res = await askAgain(async (ms) => {
    tries.push(ms);
    if (tries.length === 1) throw lost();
    if (tries.length === 2) throw slow();
    return 'in';
  }, { ...quiet, onRetry: (n) => told.push(n) });
  assert.equal(res, 'in');
  assert.deepEqual(tries, [12_000, 15_000, 20_000]);
  assert.deepEqual(told, [1, 2]);
});

test('a wrong password is never sent twice', async () => {
  let n = 0;
  await assert.rejects(askAgain(async () => { n += 1; throw refused(); }, quiet), /Request failed/);
  assert.equal(n, 1);
});

test('it gives up after three tries, and at once on a device with no connection', async () => {
  let n = 0;
  await assert.rejects(askAgain(async () => { n += 1; throw lost(); }, quiet), /Network Error/);
  assert.equal(n, 3);
  n = 0;
  await assert.rejects(askAgain(async () => { n += 1; throw lost(); }, { ...quiet, online: () => false }), /Network Error/);
  assert.equal(n, 1);
});

test('only plain reads are given up; saves and files never are', () => {
  assert.equal(readTimeout({ method: 'get' }), READ_TIMEOUT);
  assert.equal(readTimeout({}), READ_TIMEOUT);
  assert.equal(readTimeout({ method: 'post' }), 0);
  assert.equal(readTimeout({ method: 'PATCH' }), 0);
  assert.equal(readTimeout({ method: 'get', responseType: 'blob' }), 0);
  assert.equal(readTimeout({ method: 'post', timeout: 12_000 }), 12_000);
});
