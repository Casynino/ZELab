import test from 'node:test';
import assert from 'node:assert/strict';
import { timeLeftLabel, approvalLeftLabel, pluralizeUnit, unitWord, bonusTrack, bonusFillPct, reportPeriodLabel, reportMonthLabel, bonusRow, walletRow } from './labels.js';

test('time left is rounded down, never up to a day that is not there', () => {
  assert.equal(timeLeftLabel(86.87), '3d left'); // 3 days 14.9 h — it used to read "4d left"
  assert.equal(timeLeftLabel(92.94), '3d left');
  assert.equal(timeLeftLabel(36), '1d left'); // used to read "2d left"
  assert.equal(timeLeftLabel(60), '2d left'); // used to read "3d left"
  assert.equal(timeLeftLabel(48), '2d left');
  assert.equal(timeLeftLabel(153.05), '6d left');
});

test('under a day it is told in hours, rounded down; the last hour is due now', () => {
  assert.equal(timeLeftLabel(23.9), '23h left'); // not "24h left"
  assert.equal(timeLeftLabel(24), '1d left');
  assert.equal(timeLeftLabel(1.5), '1h left');
  assert.equal(timeLeftLabel(0.99), 'due now');
  assert.equal(timeLeftLabel(0), 'due now');
});

test('late: the first hour is "just overdue", then whole hours late', () => {
  assert.equal(timeLeftLabel(-0.5), 'just overdue');
  assert.equal(timeLeftLabel(-1.7), '1h overdue');
  assert.equal(timeLeftLabel(-23.9), '23h overdue');
  // Past a day, whole days (audit ui-r10: "234h overdue" beside "6d left").
  assert.equal(timeLeftLabel(-49.2), '2d overdue');
  assert.equal(timeLeftLabel(-234), '9d overdue');
});

test('no figure gives the placeholder', () => {
  assert.equal(timeLeftLabel(null), '—');
  assert.equal(timeLeftLabel(undefined, ''), '');
  assert.equal(timeLeftLabel('x'), '—');
});

test('unit names: singular for exactly one, the plural otherwise', () => {
  assert.equal(unitWord(1, 'Box'), 'Box');
  assert.equal(unitWord(2, 'Box'), 'Boxes');
  assert.equal(unitWord(0, 'Box'), 'Boxes');
  assert.equal(unitWord(-1, 'Box'), 'Box');
  assert.equal(unitWord(3), 'boxes');
  assert.equal(unitWord(1), 'box');
  assert.equal(unitWord(5, 'Carton'), 'Cartons');
  assert.equal(pluralizeUnit('Battery'), 'Batteries');
  assert.equal(pluralizeUnit(''), 'units');
});

// Mrema on the audit copy: 9,407,500 sold, tiers at 10M (94%, not reached) and 15M (63%).
const MREMA = {
  configured: true,
  sales: 9407500,
  next: { target: 10000000, progress: 94, reached: false },
  tiers: [
    { target: 10000000, progress: 94, reached: false },
    { target: 15000000, progress: 63, reached: false },
  ],
};

test('the bonus bar is filled on the same scale as its notches', () => {
  const t = bonusTrack(MREMA);
  assert.equal(t.pct, 94); // the headline: the way to the next tier
  assert.equal(Math.round(t.barPct), 63); // the fill: 9.4M of the 15M track
  assert.deepEqual(t.markers.map((m) => Math.round(m.at)), [67, 100]);
  // the fill stops short of the 10M notch it has not reached
  assert.ok(t.barPct < t.markers[0].at);
});

test('a reached tier sits under the fill; past the top the bar is full', () => {
  const t = bonusTrack({ ...MREMA, sales: 12000000, next: MREMA.tiers[1], tiers: [{ ...MREMA.tiers[0], reached: true }, MREMA.tiers[1]] });
  assert.ok(t.barPct >= t.markers[0].at);
  assert.equal(t.markers[0].passed, true);
  const done = bonusTrack({ ...MREMA, sales: 20000000, next: null, tiers: MREMA.tiers.map((t) => ({ ...t, reached: true })) });
  assert.equal(done.barPct, 100);
});

// audit money-flows-1: each tier counts from its own start, so a tier added later can be unreached while
// the whole run is far past its notch. Mrema: 9.72M this run; 1M added today (0 sold since), 9M reached,
// 10M and 15M not reached.
test('the fill never passes a notch that has not been reached', () => {
  const tiers = [
    { target: 1000000, progress: 0, reached: false },
    { target: 9000000, progress: 100, reached: true },
    { target: 10000000, progress: 97, reached: false },
    { target: 15000000, progress: 65, reached: false },
  ];
  const t = bonusTrack({ configured: true, sales: 9722500, next: tiers[2], tiers });
  t.markers.filter((m) => !m.passed).forEach((m) => assert.ok(t.barPct < m.at, `fill ${t.barPct} runs past the notch at ${m.at}`));
  // The admin card uses the same fill.
  assert.equal(bonusFillPct(9722500, tiers, 15000000), t.barPct);
  // With one shared start nothing changes: the plain sales / top.
  assert.equal(Math.round(bonusFillPct(9722500, tiers.slice(1), 15000000)), 65);
  assert.equal(bonusFillPct(5, tiers, 0), 0);
});

test('no tiers, no track', () => {
  assert.equal(bonusTrack(null), null);
  assert.equal(bonusTrack({ configured: false, tiers: [] }), null);
  const zeroTop = bonusTrack({ configured: true, sales: 5, tiers: [{ target: 0, progress: 40 }] });
  assert.equal(zeroTop.barPct, 40);
  assert.deepEqual(zeroTop.markers, []);
});

test("a return's 24 h decision never reads 'due now' to the rep (the clock runs on ZELab)", () => {
  assert.equal(approvalLeftLabel(24), '24h left');
  assert.equal(approvalLeftLabel(5.9), '5h left'); // rounded down
  assert.equal(approvalLeftLabel(1), '1h left');
  assert.equal(approvalLeftLabel(0.6), 'under 1h left');
  assert.equal(approvalLeftLabel(0), 'under 1h left'); // window over, expiry job not run yet
  assert.equal(approvalLeftLabel(null), '—');
});

// Final audit, 12 Nov 2026: the archive named reports in the device's time zone; in UTC the 12 Nov daily
// read "Wednesday, 11 Nov" and October's report "September 2026". Rows as the server stores them.
test('archived reports are named on the Tanzanian calendar in any device time zone', () => {
  const rows = {
    daily: { type: 'DAILY', from: '2026-11-11T21:00:00.000Z', to: '2026-11-12T20:59:59.999Z' },
    // since 15 Nov 2026 a daily covers 21:00 the evening before to 21:00 on its day (audit repo01)
    daily2100: { type: 'DAILY', from: '2026-11-11T18:00:00.000Z', to: '2026-11-12T17:59:59.999Z' },
    firstOfMonth: { type: 'DAILY', from: '2026-11-30T18:00:00.000Z', to: '2026-12-01T17:59:59.999Z' },
    monthly: { type: 'MONTHLY', from: '2026-09-30T21:00:00.000Z', to: '2026-10-31T20:59:59.999Z' },
    january: { type: 'MONTHLY', from: '2026-12-31T21:00:00.000Z', to: '2027-01-31T20:59:59.999Z' },
    yearly: { type: 'YEARLY', from: '2024-12-31T21:00:00.000Z', to: '2025-12-31T20:59:59.999Z' },
    weekly: { type: 'WEEKLY', from: '2026-11-02T00:00:00.000Z', to: '2026-11-08T00:00:00.000Z' },
  };
  const env = globalThis.process.env; // the device's time zone, changed for each pass
  const saved = env.TZ;
  try {
    for (const tz of ['UTC', 'America/Los_Angeles', 'Africa/Dar_es_Salaam', 'Pacific/Kiritimati']) {
      env.TZ = tz;
      assert.equal(reportPeriodLabel(rows.daily), 'Thursday, 12 Nov 2026', tz);
      assert.equal(reportPeriodLabel(rows.monthly), 'October 2026', tz);
      assert.equal(reportMonthLabel(rows.monthly), 'October 2026', tz);
      assert.equal(reportPeriodLabel(rows.january), 'January 2027', tz);
      assert.equal(reportPeriodLabel(rows.yearly), 'The year 2025', tz);
      assert.equal(reportPeriodLabel(rows.weekly), '2 Nov – 8 Nov 2026', tz);
      assert.equal(reportMonthLabel(rows.daily), 'November 2026', tz);
      assert.equal(reportPeriodLabel(rows.daily2100), 'Thursday, 12 Nov 2026', tz);
      assert.equal(reportPeriodLabel(rows.firstOfMonth), 'Tuesday, 1 Dec 2026', tz);
      assert.equal(reportMonthLabel(rows.firstOfMonth), 'December 2026', tz);
    }
  } finally {
    if (saved === undefined) delete env.TZ; else env.TZ = saved;
  }
});

// ── The two rows on the rep's Home (audit, 12 Nov 2026) ──────────────────────────────────────────────
// Since 27 Nov 2026 (Nino: "don't say 100%, it should continue to count for 1,000,000"): a reached bonus with
// a bigger one still ahead keeps counting to that one; what is already in hand is `banked`.
test('a reached bonus with another ahead keeps counting to it, with the reached one banked', () => {
  const nyoya = {
    configured: true,
    sales: 1300000,
    claimable: { target: 1000000, bonusAmount: 50000, reached: true },
    next: { target: 10000000, bonusAmount: 500000, progress: 13, reached: false },
    tiers: [
      { target: 1000000, bonusAmount: 50000, progress: 100, reached: true },
      { target: 10000000, bonusAmount: 500000, progress: 13, reached: false },
    ],
  };
  const r = bonusRow(nyoya);
  assert.equal(r.ready, false, 'not "100%": the next bonus is still ahead');
  assert.equal(r.banked, 50000); // the reached bonus, in hand
  assert.equal(r.reward, 500000); // the bonus the bar now leads to
  assert.equal(r.pct, 13);
  assert.equal(r.markers.length, 2);
  assert.equal(r.markers[0].passed, true);
  // Nothing reached yet: the way to the next tier, as before.
  const chasing = bonusRow(MREMA);
  assert.equal(chasing.ready, false);
  assert.equal(chasing.pct, 94);
  assert.equal(bonusRow(null), null);
});

// The bonus in the wallet (owner, 14 Nov 2026): the row shows what the wallet holds, not a tier's total.
test('a bonus in the wallet shows the wallet figure; a waiting withdrawal never reads as ready', () => {
  const tiers = [
    { ruleId: 'a', target: 10000000, bonusAmount: 500000, progress: 100, reached: true, credited: true },
    { ruleId: 'b', target: 15000000, bonusAmount: 1000000, progress: 73, reached: false, credited: false },
  ];
  const held = bonusRow({
    configured: true, sales: 11000000, claimable: tiers[0], next: tiers[1], tiers,
    wallet: { available: 500000, pending: 0 },
  });
  assert.equal(held.ready, false); // keeps counting to the 15M tier (27 Nov 2026)
  assert.equal(held.banked, 500000); // the wallet figure, ready to withdraw
  assert.equal(held.reward, 1000000); // the 15M tier's total
  assert.equal(held.pct, 73);
  assert.equal(held.more, true); // the 15M tier is still ahead in this cycle
  const both = bonusRow({
    configured: true, sales: 15200000, claimable: { ...tiers[1], reached: true }, next: null,
    tiers: tiers.map((t) => ({ ...t, reached: true, credited: true })), wallet: { available: 1000000, pending: 0 },
  });
  assert.equal(both.reward, 1000000); // the cycle's whole bonus, never 1,500,000
  assert.equal(both.more, false);
  // Asked for: the count starts again; a tier reached since is not in the wallet until that one is paid.
  const frozen = bonusRow({
    configured: true, sales: 10500000, frozen: true, claimable: tiers[0], next: tiers[1], tiers,
    wallet: { available: 0, pending: 1000000 },
  });
  assert.equal(frozen.ready, false);
  assert.equal(frozen.waiting, 1000000);
});

// The % rule (27 Nov 2026): once the first bonus is collected, the Home row shows his money as a share of
// the top — 516,500 of 1,000,000 = 52% — not the sales count (68%).
test('under the % rule the Home row is his money as a share of the top', () => {
  const tiers = [
    { ruleId: 'a', target: 10000000, bonusAmount: 500000, progress: 100, reached: true, credited: true },
    { ruleId: 'b', target: 15000000, bonusAmount: 1000000, progress: 68, reached: false, credited: false, remaining: 4835000 },
  ];
  const r = bonusRow({
    configured: true, sales: 10165000, claimable: tiers[0], next: tiers[1], tiers,
    wallet: { available: 516500, pending: 0 },
    percent: { unlockTarget: 10000000, unlockAmount: 500000, topTarget: 15000000, topAmount: 1000000, perMillion: 100000, unlocked: true, earned: 516500, percent: 52, reachedTop: false },
  });
  assert.equal(r.ready, false);
  assert.equal(r.banked, 516500);
  assert.equal(r.pct, 52);
  assert.equal(r.barPct, 52);
  assert.equal(r.reward, 1000000);
  assert.deepEqual(r.markers, [{ at: 50, passed: true }]);
});

test('the wallet row keeps a negative balance and blames the fines only when they explain it', () => {
  const r = walletRow({ minWithdrawal: 250000, available: -6500, penalties: 20000, eligible: false, pendingRequests: 0 });
  assert.equal(r.balance, -6500);
  assert.equal(r.avail, 0);
  assert.equal(r.pct, 0); // the bar never goes below zero
  assert.equal(r.negative, true);
  assert.equal(r.fromFines, true);
  assert.equal(r.ready, false);
  // A claw-back took it below zero, not the fines.
  assert.equal(walletRow({ minWithdrawal: 250000, available: -30000, penalties: 10000 }).fromFines, false);
});

test('an open withdrawal window makes the wallet ready below the minimum and says until when', () => {
  const until = '2026-11-13T23:48:00.000Z';
  const r = walletRow({ minWithdrawal: 250000, available: 22500, eligible: true, emergency: { open: true, until } });
  assert.equal(r.ready, true);
  assert.equal(r.windowUntil, until);
  // A window open but under the floor: not ready, no date.
  assert.equal(walletRow({ minWithdrawal: 250000, available: 5000, eligible: false, emergency: { open: true, until } }).windowUntil, null);
  // Over the minimum the window changes nothing.
  assert.equal(walletRow({ minWithdrawal: 250000, available: 300000, eligible: true, emergency: { open: true, until } }).windowUntil, null);
  // A withdrawal waiting to be paid is reported, and no minimum means no row.
  assert.equal(walletRow({ minWithdrawal: 250000, available: 0, pendingRequests: 30000 }).pending, 30000);
  assert.equal(walletRow({ minWithdrawal: 0, available: 10 }), null);
});
