import test from 'node:test';
import assert from 'node:assert/strict';
import { countdownText, eatLocalToIso, isoToEatLocal, endForDays, qualifyPct, pickCurrent, windowText, stillShown } from './competition.js';

test('countdown wording', () => {
  assert.equal(countdownText(((6 * 24 + 14) * 3600 + 3 * 60 + 9) * 1000), '6d 14h 03m');
  assert.equal(countdownText((14 * 3600 + 3 * 60 + 9) * 1000), '14h 03m 09s');
  assert.equal(countdownText((3 * 60 + 9) * 1000), '03m 09s');
  assert.equal(countdownText(-5000), '00m 00s');
});

test('Dar es Salaam time fields', () => {
  assert.equal(eatLocalToIso('2026-12-18T08:00'), '2026-12-18T05:00:00.000Z');
  assert.equal(isoToEatLocal('2026-12-18T05:00:00.000Z'), '2026-12-18T08:00');
  assert.equal(endForDays('2026-12-18T08:00', 7), '2026-12-24T20:59:59.999Z'); // 24 Dec 23:59:59 in Dar es Salaam
  assert.equal(endForDays('2026-12-30T08:00', 3), '2027-01-01T20:59:59.999Z');
  assert.equal(eatLocalToIso(''), null);
  assert.equal(windowText('2026-12-18T05:00:00Z', '2026-12-24T20:59:59.999Z'), '18 Dec 08:00 – 24 Dec 23:59');
});

test('qualifying bar: "more than 10" is full at 11, "at least 10" at 10', () => {
  assert.equal(qualifyPct(10, 'GT', 11), 100);
  assert.equal(Math.round(qualifyPct(10, 'GT', 10)), 91);
  assert.equal(qualifyPct(10, 'GTE', 10), 100);
  assert.equal(qualifyPct(10, 'GT', 0), 0);
});

test('the competition opened first', () => {
  const c = (id, phase, startsAt, endsAt = startsAt) => ({ id, phase, startsAt, endsAt });
  assert.equal(pickCurrent([c('a', 'COMPLETED', '2026-01-01'), c('b', 'LIVE', '2026-12-18')]).id, 'b');
  assert.equal(pickCurrent([c('a', 'UPCOMING', '2027-02-01'), c('b', 'UPCOMING', '2027-01-01')]).id, 'b');
  assert.equal(pickCurrent([c('a', 'COMPLETED', '2026-01-01'), c('b', 'COMPLETED', '2026-06-01')]).id, 'b');
  assert.equal(pickCurrent([]), null);
});

test('a finished one is hidden when its 24 hours are over; one without an end time stays', () => {
  const c = { showUntil: '2026-12-25T21:05:00.000Z' };
  assert.equal(stillShown(c, Date.parse('2026-12-25T21:04:59Z')), true);
  assert.equal(stillShown(c, Date.parse('2026-12-25T21:05:00Z')), false);
  assert.equal(stillShown({ showUntil: null }), true);
});
