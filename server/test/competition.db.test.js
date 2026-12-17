'use strict';

// ── Sales competitions against a REAL database (18 Dec 2026) ───────────────────────────────────────────────────
// Drives the app's own steps — a rep sends a settle, the office approves or rejects it, a sale is cancelled — and
// checks the competition counts only what it should, keeps other reps anonymous, closes once and pays a prize once.
// It writes settles, sales and payments, so it runs only against a throwaway copy of the data, with nothing able to
// leave the machine (the copies hold real WhatsApp keys):
//
//   COMPETITION_TEST_DATABASE_URL=postgresql://localhost/zelab_comp \
//     node -r ../.claude/no-outbound.js --test test/competition.db.test.js
//
// Never point it at production.

const test = require('node:test');
const assert = require('node:assert/strict');

const url = process.env.COMPETITION_TEST_DATABASE_URL;
if (!url) {
  test('sales competitions (real database)', { skip: 'set COMPETITION_TEST_DATABASE_URL to a throwaway database' }, () => {});
  return;
}
process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;

const prisma = require('../src/config/prisma');
const comp = require('../src/services/competition.service');
const subs = require('../src/services/settlementSubmission.service');
const settlement = require('../src/services/settlement.service');
const sales = require('../src/services/sales.service');
const finance = require('../src/services/finance.service');

const ctx = {};
const req = () => ({ user: ctx.admin, headers: {}, ip: '127.0.0.1' });
const totalOf = (d, repId) => d.leaderboard.find((r) => r.salesRepId === repId).total;

// An open order of a rep with at least `need` boxes of one product still to settle.
async function findSettleable(need) {
  const open = await prisma.settlement.findMany({ where: { status: { not: 'SETTLED' } }, include: { salesRep: { include: { user: true } } } });
  for (const s of open) {
    if (!s.salesRep?.isActive || !s.salesRep.user?.isActive) continue;
    const held = await prisma.repStock.findMany({ where: { salesRepId: s.salesRepId, baseQuantity: { gt: 0 } }, select: { productId: true } });
    for (const { productId } of held) {
      const p = await prisma.product.findUnique({ where: { id: productId }, select: { isActive: true } });
      if (!p?.isActive) continue;
      const pending = (await settlement.pendingSubmissionBoxes(prisma, s.id)).get(productId) || 0;
      const left = (await settlement.productOutstanding(prisma, s, productId)) - pending;
      if (left >= need) return { s, productId };
    }
  }
  return null;
}

test.before(async () => {
  const admin = await prisma.user.findFirst({ where: { role: { name: 'ADMIN' }, isActive: true } });
  ctx.admin = { ...admin, role: 'ADMIN' };
  ctx.found = await findSettleable(4);
  assert.ok(ctx.found, 'needs an open order with 4 boxes still to settle');
  const rep = ctx.found.s.salesRep;
  ctx.rep = rep;
  ctx.repActor = { id: rep.userId, role: 'SALES_REP', salesRepId: rep.id };
  // A test competition from an hour ago to an hour from now: more than 1 box qualifies, two prizes.
  const now = Date.now();
  ctx.c = await comp.create({
    name: `Test race ${now}`, startsAt: new Date(now - 3600e3).toISOString(), endsAt: new Date(now + 3600e3).toISOString(),
    metric: 'BOXES', threshold: 1, thresholdRule: 'GT', prizes: [{ amount: 5000 }, { amount: 3000 }], participants: 'ALL_ACTIVE',
  }, ctx.admin, req());
  ctx.base = totalOf(ctx.c, rep.id);
});

const send = (boxes) => subs.submit(ctx.found.s.id, { productId: ctx.found.productId, boxes }, ctx.repActor);

test('a settle waiting for approval counts nothing; once approved it counts by its boxes', async () => {
  const sub = await send(2);
  let d = await comp.detail(ctx.c.id);
  assert.equal(totalOf(d, ctx.rep.id), ctx.base);
  assert.equal(d.waiting, 1);
  const lb = d.leaderboard.find((r) => r.salesRepId === ctx.rep.id);
  assert.equal(lb.waiting, 2);
  await subs.approve(sub.id, ctx.admin);
  d = await comp.detail(ctx.c.id);
  assert.equal(totalOf(d, ctx.rep.id), ctx.base + 2);
  ctx.firstSale = (await prisma.settlementSubmission.findUnique({ where: { id: sub.id } })).saleId;
});

test('a rejected settle counts nothing; approving the same settle twice counts it once', async () => {
  const bad = await send(1);
  await subs.reject(bad.id, ctx.admin, 'test: wrong count');
  const good = await send(1);
  await subs.approve(good.id, ctx.admin);
  await assert.rejects(subs.approve(good.id, ctx.admin));
  const d = await comp.detail(ctx.c.id);
  assert.equal(totalOf(d, ctx.rep.id), ctx.base + 3);
  assert.equal(d.leaderboard.find((r) => r.salesRepId === ctx.rep.id).qualified, true);
});

test('a cancelled sale drops out of the total; its record stays', async () => {
  await sales.cancelSale(ctx.firstSale, ctx.admin, 'test: competition recount');
  const d = await comp.detail(ctx.c.id);
  assert.equal(totalOf(d, ctx.rep.id), ctx.base + 1);
  assert.equal((await prisma.sale.findUnique({ where: { id: ctx.firstSale } })).status, 'CANCELLED');
});

test("the rep's view: their own name, everyone else a number, nothing else about them", async () => {
  const mine = await comp.mineOne(ctx.c.id, ctx.rep.id);
  assert.equal(mine.me.total, ctx.base + 1);
  assert.equal(mine.me.name, ctx.rep.user.name);
  const others = await prisma.salesRepresentative.findMany({ where: { id: { not: ctx.rep.id } }, include: { user: true } });
  const text = JSON.stringify(mine);
  for (const o of others) {
    assert.ok(!text.includes(o.id), 'another rep\'s id leaked');
    if (o.user?.name && o.user.name.length > 3 && o.user.name !== ctx.rep.user.name) assert.ok(!text.includes(o.user.name), `another rep's name leaked: ${o.user.name}`);
    if (o.code) assert.ok(!text.includes(`"${o.code}"`), 'another rep\'s code leaked');
  }
  assert.ok(mine.leaderboard.filter((r) => !r.isMe).every((r) => /^Competitor #\d{2}$/.test(r.label) && Object.keys(r).sort().join() === 'isMe,label,prize,qualified,rank,total'));
  assert.equal(mine.days.reduce((s, d) => s + d.total, 0), ctx.base + 1);
  // A rep outside the competition, or an unknown id: the same "not found".
  const outsider = await prisma.salesRepresentative.findFirst({ where: { id: { notIn: (await prisma.competitionParticipant.findMany({ where: { competitionId: ctx.c.id } })).map((p) => p.salesRepId) } } });
  if (outsider) await assert.rejects(comp.mineOne(ctx.c.id, outsider.id), (e) => e.statusCode === 404);
  await assert.rejects(comp.mineOne('nope', ctx.rep.id), (e) => e.statusCode === 404);
});

test('rules cannot move once it runs; it closes only after the end and with nothing waiting', async () => {
  await assert.rejects(comp.update(ctx.c.id, { threshold: 0 }, ctx.admin, req()), (e) => e.statusCode === 400);
  await assert.rejects(comp.finalizeNow(ctx.c.id, ctx.admin, req()), /not ended/);
  const waitingSub = await send(1); // sent inside the window, still waiting
  // The end passes (test only: the clock is moved by moving the end).
  await prisma.competition.update({ where: { id: ctx.c.id }, data: { endsAt: new Date() } });
  await new Promise((r) => setTimeout(r, 20));
  await assert.rejects(comp.finalizeNow(ctx.c.id, ctx.admin, req()), /still waiting/);
  await subs.approve(waitingSub.id, ctx.admin); // approved after the end: still counts, it was sent inside
  const d = await comp.finalizeNow(ctx.c.id, ctx.admin, req());
  assert.equal(d.phase, 'COMPLETED');
  const mineRow = d.results.find((r) => r.salesRepId === ctx.rep.id);
  assert.equal(mineRow.total, ctx.base + 2);
  assert.deepEqual(d.results.map((r) => r.rank), d.results.map((_, i) => i + 1));
  // Closing again changes nothing.
  const again = await comp.finalize(ctx.c.id);
  assert.equal(again.finalized, false);
  ctx.closed = d;
  // A settle sent after the end never counts, even once approved.
  const late = await send(1);
  await subs.approve(late.id, ctx.admin);
  const counted = await comp.countedSettles(await prisma.competition.findUnique({ where: { id: ctx.c.id } }), [ctx.rep.id]);
  assert.equal(counted.reduce((s, x) => s + x.amount, 0), ctx.base + 2);
});

test('a prize is paid once, from an account that holds it, and recounting is then refused', async () => {
  const winner = ctx.closed.results.find((r) => r.prize > 0);
  assert.ok(winner, 'the test rep qualified, so there is a prize to pay');
  const poor = await prisma.businessAccount.create({ data: { name: `Empty test ${Date.now()}`, type: 'CASH', openingBalance: 0 } });
  await assert.rejects(comp.payPrize(winner.id, { accountId: poor.id }, ctx.admin, req()), /Not enough money/);
  const rich = await prisma.businessAccount.create({ data: { name: `Prize test ${Date.now()}`, type: 'CASH', openingBalance: 100000 } });
  const before = (await finance.accountBalances({ accountId: rich.id }))[0].balance;
  const d = await comp.payPrize(winner.id, { accountId: rich.id, clientKey: `t-${Date.now()}` }, ctx.admin, req());
  const after = (await finance.accountBalances({ accountId: rich.id }))[0].balance;
  assert.equal(before - after, winner.prize);
  const paid = d.results.find((r) => r.id === winner.id);
  assert.ok(paid.paidAt && paid.paidTxn);
  await assert.rejects(comp.payPrize(winner.id, { accountId: rich.id }, ctx.admin, req()), (e) => e.statusCode === 409);
  assert.equal(await prisma.financeTransaction.count({ where: { refType: 'CompetitionResult', refId: winner.id } }), 1);
  await assert.rejects(comp.recount(ctx.c.id, 'test', ctx.admin, req()), /already been paid/);
  // A place without a prize cannot be paid.
  const loser = ctx.closed.results.find((r) => !(r.prize > 0));
  if (loser) await assert.rejects(comp.payPrize(loser.id, { accountId: rich.id }, ctx.admin, req()), /no prize/);
});

test('Christmas 2026 is set up as asked', async () => {
  const x = await comp.detail('xmas2026');
  assert.equal(x.startsAt.toISOString(), '2026-12-18T05:00:00.000Z'); // 08:00 in Dar es Salaam
  assert.equal(x.endsAt.toISOString(), '2026-12-24T20:59:59.999Z'); // 23:59:59 in Dar es Salaam
  assert.deepEqual(x.prizes.map((p) => p.amount), [50000, 30000, 20000]);
  assert.equal(x.pool, 100000);
  assert.equal(x.threshold, 10);
  assert.equal(x.thresholdRule, 'GT');
  assert.equal(x.dayList.length, 7);
});

test.after(async () => { await prisma.$disconnect(); });
