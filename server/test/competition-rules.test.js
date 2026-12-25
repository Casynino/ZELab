'use strict';

// Sales competitions (18 Dec 2026): the ranking, qualifying and prize rules, alone (no database).

const test = require('node:test');
const assert = require('node:assert');
const c = require('../src/services/competition.service');

// Christmas 2026: 18 Dec 08:00 – 24 Dec 23:59:59.999 in Dar es Salaam (UTC+3).
const XMAS = {
  id: 'x', status: 'SCHEDULED', metric: 'BOXES', threshold: 10, thresholdRule: 'GT',
  startsAt: new Date('2026-12-18T05:00:00Z'), endsAt: new Date('2026-12-24T20:59:59.999Z'),
  prizes: [{ position: 1, amount: 50000 }, { position: 2, amount: 30000 }, { position: 3, amount: 20000 }],
};
const people = (...names) => names.map((n, i) => ({ salesRepId: n, alias: i + 1, name: n, code: n }));
const at = (iso, repId, amount) => ({ repId, at: new Date(iso), amount });

test('more than 10: exactly 10 does not qualify, 11 does; "at least" takes 10', () => {
  assert.equal(c.qualifies(XMAS, 10), false);
  assert.equal(c.qualifies(XMAS, 11), true);
  assert.equal(c.toQualify(XMAS, 10), 1);
  assert.equal(c.toQualify(XMAS, 0), 11);
  assert.equal(c.toQualify(XMAS, 11), 0);
  const gte = { ...XMAS, thresholdRule: 'GTE' };
  assert.equal(c.qualifies(gte, 10), true);
  assert.equal(c.toQualify(gte, 7), 3);
});

test('totals add up across days; positions, gaps and prizes', () => {
  const rows = c.standings(XMAS, people('A', 'B', 'C', 'D'), [
    at('2026-12-18T06:00:00Z', 'A', 6), at('2026-12-19T06:00:00Z', 'A', 9), // 15
    at('2026-12-18T07:00:00Z', 'B', 12), // 12
    at('2026-12-20T07:00:00Z', 'C', 10), // 10: not qualified
  ], { now: new Date('2026-12-20T09:00:00Z') });
  assert.deepEqual(rows.map((r) => [r.salesRepId, r.rank, r.total, r.qualified, r.prize]), [
    ['A', 1, 15, true, 50000], ['B', 2, 12, true, 30000], ['C', 3, 10, false, 0], ['D', 4, 0, false, 0],
  ]);
  assert.equal(rows[1].gapToLeader, 3);
  assert.equal(rows[1].toOvertake, 4); // 15 − 12 + 1: equal is not enough, A got there first
  assert.equal(rows[0].toOvertake, null);
  assert.equal(rows[2].today, 10); // 20 Dec in Dar es Salaam
  assert.deepEqual(rows[0].days, { '2026-12-18': 6, '2026-12-19': 9 });
});

test('nobody qualified: no prizes; one qualified: only first place is paid', () => {
  const none = c.standings(XMAS, people('A', 'B'), [at('2026-12-18T06:00:00Z', 'A', 9)]);
  assert.ok(none.every((r) => r.prize === 0));
  const one = c.standings(XMAS, people('A', 'B', 'C'), [at('2026-12-18T06:00:00Z', 'A', 30), at('2026-12-18T06:00:00Z', 'B', 5)]);
  assert.deepEqual(one.map((r) => r.prize), [50000, 0, 0]);
});

test('tie-break: equal totals, whoever reached the total first wins; then who started first; then the number', () => {
  const rows = c.standings(XMAS, people('A', 'B'), [
    at('2026-12-18T06:00:00Z', 'A', 5), at('2026-12-22T06:00:00Z', 'A', 10), // 15, reached 22 Dec
    at('2026-12-19T06:00:00Z', 'B', 15), // 15, reached 19 Dec
  ]);
  assert.deepEqual(rows.map((r) => r.salesRepId), ['B', 'A']);
  const same = c.standings(XMAS, people('A', 'B'), [
    at('2026-12-18T06:00:00Z', 'B', 5), at('2026-12-21T06:00:00Z', 'B', 10),
    at('2026-12-19T06:00:00Z', 'A', 5), at('2026-12-21T06:00:00Z', 'A', 10),
  ]);
  assert.deepEqual(same.map((r) => r.salesRepId), ['B', 'A']); // same moment reached; B started first
  const zero = c.standings(XMAS, [{ salesRepId: 'A', alias: 7, name: 'A' }, { salesRepId: 'B', alias: 2, name: 'B' }], []);
  assert.deepEqual(zero.map((r) => r.salesRepId), ['B', 'A']); // nothing sold: by competitor number
});

test('dates: the seven Dar es Salaam days; the phase moves with the clock', () => {
  assert.deepEqual(c.daysOf(XMAS), ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  assert.equal(c.eatDay(new Date('2026-12-18T21:30:00Z')), '2026-12-19'); // 00:30 in Dar es Salaam
  assert.equal(c.dayEnd('2026-12-24').toISOString(), '2026-12-24T20:59:59.999Z');
  assert.equal(c.phaseOf(XMAS, new Date('2026-12-18T04:59:00Z')), 'UPCOMING');
  assert.equal(c.phaseOf(XMAS, new Date('2026-12-18T05:00:00Z')), 'LIVE');
  assert.equal(c.phaseOf(XMAS, new Date('2026-12-24T20:59:59.999Z')), 'LIVE');
  assert.equal(c.phaseOf(XMAS, new Date('2026-12-24T21:00:00Z')), 'CLOSING');
  assert.equal(c.phaseOf({ ...XMAS, status: 'FINALIZED' }), 'COMPLETED');
  assert.equal(c.phaseOf({ ...XMAS, status: 'CANCELLED' }), 'CANCELLED');
});

test('competitor numbers: random, never reused, all different', () => {
  const pairs = c.shuffledAliases(['a', 'b', 'c', 'd'], [2, 5]);
  const nums = pairs.map(([, n]) => n);
  assert.equal(new Set(nums).size, 4);
  assert.ok(nums.every((n) => n !== 2 && n !== 5));
  assert.equal(c.aliasLabel(4), 'Competitor #04');
});

test('reps see a finished one for 24 hours after the winners are known, then it is gone', () => {
  const finalizedAt = new Date('2026-12-24T21:05:00Z');
  const done = { ...XMAS, status: 'FINALIZED', finalizedAt };
  const after = (ms) => new Date(finalizedAt.getTime() + ms);
  const DAY = 24 * 3600 * 1000;
  assert.equal(c.shownToReps(done, after(0)), true);
  assert.equal(c.shownToReps(done, after(DAY - 1)), true);
  assert.equal(c.shownToReps(done, after(DAY)), false);
  // Upcoming, live, or ended with settles still waiting: always shown, however long the wait.
  assert.equal(c.shownToReps(XMAS, after(9 * DAY)), true);
  assert.equal(c.shownToReps({ ...XMAS, status: 'CANCELLED' }, after(0)), false);
});
