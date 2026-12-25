'use strict';

// ── Sales competitions (18 Dec 2026) ─────────────────────────────────────────────────────────────────────────────
//
// A race between reps over a stretch of time, set up by the owner (Christmas 2026 was the first: 18–24 Dec, more
// than 10 boxes to qualify, 50,000 / 30,000 / 20,000 for the top three).
//
// THE SCORE IS READ, NEVER RECORDED. A rep's total is the boxes (or TSh) of their approved settlement sales — the
// Sale rows an approved settle creates, the very rows commission counts — whose settle the rep sent inside the
// window. So:
//   - nothing is counted twice: one approved settle is one Sale, read once;
//   - a request, an issued-but-unsettled order, a settle still waiting or a rejected one counts nothing (no Sale);
//   - a cancelled sale stops counting by itself, and its history stays where it is;
//   - commission, settlements, stock and the reps' own steps are not touched.
// A box counts by the moment the rep sent the settle (SettlementSubmission.submittedAt), not by when the office
// approved it, so a settle sent at 23:50 on the last day counts once it is approved. A competition is closed only
// when no settle sent inside its window is still waiting.
//
// Stored: the rules, who takes part (each with a random number other reps see instead of the name), each day's
// progress report as it stood at the end of that day, and the final results with the prize payments.
//
// Ranking, the same for everyone and shown to the owner: more boxes first; on equal boxes, whoever reached that
// total first (their last counted settle was earlier); then whoever started first; then the competitor number,
// which was drawn at random when they joined.

const crypto = require('crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const { round2, toNumber, formatCurrency } = require('../utils/money');
const { withDocNumberRetry } = require('../utils/numbering');
const audit = require('./audit.service');

const EAT_MS = 3 * 60 * 60 * 1000; // Dar es Salaam is UTC+3 all year (no summer time)
const DAY_MS = 24 * 60 * 60 * 1000;
const METRICS = ['BOXES', 'SALES_VALUE'];
const RULES = ['GT', 'GTE'];
const PRIZE_CATEGORY = 'Competition Prizes';
const TIE_BREAK = 'Whoever reached that total first ranks higher (the earlier last settle). Still equal: whoever started selling first. Still equal: a random draw made when the competition was set up.';

// ── Dates (Dar es Salaam) ────────────────────────────────────────────────────────────────────────────────────────
const eatDay = (d) => new Date(new Date(d).getTime() + EAT_MS).toISOString().slice(0, 10);
const dayStart = (day) => new Date(Date.parse(`${day}T00:00:00.000Z`) - EAT_MS);
const dayEnd = (day) => new Date(dayStart(day).getTime() + DAY_MS - 1);
function daysOf(comp) {
  const out = [];
  for (let d = eatDay(comp.startsAt); d <= eatDay(comp.endsAt); d = eatDay(dayStart(d).getTime() + DAY_MS + 1)) out.push(d);
  return out;
}

// ── Status ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Stored: SCHEDULED, FINALIZED, CANCELLED. Shown: Upcoming → Live → Closing (ended, being checked) → Completed.
function phaseOf(comp, now = new Date()) {
  if (comp.status === 'CANCELLED') return 'CANCELLED';
  if (comp.status === 'FINALIZED') return 'COMPLETED';
  if (now < new Date(comp.startsAt)) return 'UPCOMING';
  if (now <= new Date(comp.endsAt)) return 'LIVE';
  return 'CLOSING';
}

const prizesOf = (comp) => (Array.isArray(comp.prizes) ? comp.prizes : [])
  .map((p) => ({ position: Number(p.position), amount: round2(toNumber(p.amount)) }))
  .filter((p) => p.position > 0 && p.amount > 0)
  .sort((a, b) => a.position - b.position);
const prizeFor = (comp, position) => prizesOf(comp).find((p) => p.position === position)?.amount || 0;
const poolOf = (comp) => round2(prizesOf(comp).reduce((s, p) => s + p.amount, 0));

function qualifies(comp, total) {
  const t = toNumber(comp.threshold);
  return comp.thresholdRule === 'GTE' ? total >= t : total > t;
}
// What is still missing to qualify (0 when qualified). Boxes are whole: "more than 10" needs 11.
function toQualify(comp, total) {
  if (qualifies(comp, total)) return 0;
  const t = toNumber(comp.threshold);
  // "More than" needs one more whole box (or shilling) than the line; "at least" needs the line itself.
  const need = comp.thresholdRule === 'GTE' ? Math.ceil(t) - total : Math.floor(t) + 1 - total;
  return Math.max(1, round2(need));
}
const aliasLabel = (n) => `Competitor #${String(n).padStart(2, '0')}`;
const unitWord = (comp, n) => (comp.metric === 'BOXES' ? `${n} box${n === 1 ? '' : 'es'}` : formatCurrency(n));

// ── The score ────────────────────────────────────────────────────────────────────────────────────────────────────
// Every counted settle of the participants, up to `asOf` (and never past the end): { repId, at, amount }.
async function countedSettles(comp, repIds, asOf, client = prisma) {
  if (!repIds.length) return [];
  const until = new Date(Math.min(new Date(asOf || comp.endsAt).getTime(), new Date(comp.endsAt).getTime()));
  const start = new Date(comp.startsAt);
  if (until < start) return [];
  // A settle's sale is made when the office approves it, so its soldAt is never before the rep sent it: every
  // sale of a settle sent inside the window has soldAt ≥ the start.
  const sales = await client.sale.findMany({
    where: { salesRepId: { in: repIds }, settlementId: { not: null }, status: { not: 'CANCELLED' }, soldAt: { gte: start } },
    select: {
      id: true, salesRepId: true, soldAt: true,
      items: { select: { baseQuantity: true, lineTotal: true, product: { select: { brandId: true } } } },
    },
  });
  if (!sales.length) return [];
  const subs = await client.settlementSubmission.findMany({
    where: { saleId: { in: sales.map((s) => s.id) } },
    select: { saleId: true, submittedAt: true },
  });
  const sentAt = new Map(subs.map((s) => [s.saleId, s.submittedAt]));
  const brands = comp.brandIds && comp.brandIds.length ? new Set(comp.brandIds) : null;
  const out = [];
  for (const s of sales) {
    const at = new Date(sentAt.get(s.id) || s.soldAt);
    if (at < start || at > until) continue;
    const items = brands ? s.items.filter((i) => brands.has(i.product.brandId)) : s.items;
    const amount = comp.metric === 'SALES_VALUE'
      ? round2(items.reduce((sum, i) => sum + toNumber(i.lineTotal), 0))
      : items.reduce((sum, i) => sum + Number(i.baseQuantity || 0), 0);
    if (amount > 0) out.push({ repId: s.salesRepId, at, amount });
  }
  return out;
}

// Settles sent inside the window that the office has not decided yet: they may still count.
async function waitingSettles(comp, repIds, client = prisma) {
  if (!repIds.length) return [];
  return client.settlementSubmission.findMany({
    where: {
      salesRepId: { in: repIds }, status: 'PENDING',
      submittedAt: { gte: new Date(comp.startsAt), lte: new Date(comp.endsAt) },
    },
    select: { salesRepId: true, baseQuantity: true, amount: true },
  });
}

// The order of the race, one place for every screen, report and the final result (pure, so it is tested alone).
// participants: [{ salesRepId, alias, name, code }]; settles: [{ repId, at, amount }].
function standings(comp, participants, settles, { now = new Date() } = {}) {
  const today = eatDay(now);
  const by = new Map(participants.map((p) => [p.salesRepId, { ...p, total: 0, today: 0, first: null, last: null, days: {} }]));
  for (const s of settles) {
    const r = by.get(s.repId);
    if (!r) continue;
    const at = new Date(s.at);
    r.total = round2(r.total + s.amount);
    const day = eatDay(at);
    r.days[day] = round2((r.days[day] || 0) + s.amount);
    if (day === today) r.today = round2(r.today + s.amount);
    if (!r.first || at < r.first) r.first = at;
    if (!r.last || at > r.last) r.last = at;
  }
  const t = (d) => (d ? d.getTime() : Infinity);
  const rows = [...by.values()].sort((a, b) => (b.total - a.total)
    || (t(a.last) - t(b.last))
    || (t(a.first) - t(b.first))
    || (a.alias - b.alias));
  const leader = rows[0]?.total || 0;
  let qualifiedSoFar = 0;
  return rows.map((r, i) => {
    const qualified = qualifies(comp, r.total);
    if (qualified) qualifiedSoFar += 1;
    const position = i + 1;
    // Everyone qualified sits above everyone who is not (qualifying is a total), so position = prize place.
    const prize = qualified ? prizeFor(comp, position) : 0;
    return {
      ...r,
      rank: position,
      qualified,
      toQualify: toQualify(comp, r.total),
      gapToLeader: round2(leader - r.total),
      // To pass the one just above: one more than them, since on equal totals they reached it first.
      toOvertake: i === 0 ? null : round2(rows[i - 1].total - r.total + 1),
      prize,
      reachedAt: r.last,
    };
  });
}

// ── Reading a competition ────────────────────────────────────────────────────────────────────────────────────────
async function participantsOf(competitionId, client = prisma) {
  const rows = await client.competitionParticipant.findMany({
    where: { competitionId },
    select: {
      salesRepId: true, alias: true,
      salesRep: { select: { code: true, isActive: true, user: { select: { name: true } } } },
    },
    orderBy: { alias: 'asc' },
  });
  return rows.map((p) => ({ salesRepId: p.salesRepId, alias: p.alias, name: p.salesRep?.user?.name || p.salesRep?.code || 'Rep', code: p.salesRep?.code || null }));
}

async function liveStandings(comp, { asOf, now = new Date(), client = prisma } = {}) {
  const people = await participantsOf(comp.id, client);
  const settles = await countedSettles(comp, people.map((p) => p.salesRepId), asOf || now, client);
  return { people, rows: standings(comp, people, settles, { now: asOf || now }) };
}

// ── Keeping the books up to date: daily reports and closing ──────────────────────────────────────────────────────
// Run on reads (at most once a minute per server) and by the morning sweep, so nothing waits for a clock at 23:59.
let lastTick = 0;
async function tick({ force = false, now = new Date() } = {}) {
  if (!force && Date.now() - lastTick < 60_000) return { skipped: true };
  lastTick = Date.now();
  const open = await prisma.competition.findMany({ where: { status: 'SCHEDULED', startsAt: { lte: now } } });
  const done = { reports: 0, finalized: [], waiting: [] };
  for (const comp of open) {
    try {
      done.reports += await writeDailyReports(comp, now);
      if (now > new Date(comp.endsAt)) {
        const r = await finalize(comp.id, { now });
        if (r.finalized) done.finalized.push(comp.id);
        else if (r.waiting) done.waiting.push({ id: comp.id, waiting: r.waiting });
      }
    } catch (e) {
      // One competition failing never stops the others, nor the read that ran this.
      console.error('[competition] tick failed for', comp.id, e?.message);
    }
  }
  return done;
}

// One report per finished day (and for the last day once the competition has ended), as it stood at 23:59:59.
// For watching only: no daily winner, nothing paid.
async function writeDailyReports(comp, now = new Date()) {
  const have = new Set((await prisma.competitionDailyReport.findMany({ where: { competitionId: comp.id }, select: { day: true } })).map((r) => r.day));
  const due = daysOf(comp).filter((d) => !have.has(d) && dayEnd(d) < now && dayStart(d) <= new Date(comp.endsAt));
  let made = 0;
  for (const day of due) {
    const asOf = new Date(Math.min(dayEnd(day).getTime(), new Date(comp.endsAt).getTime()));
    const { rows } = await liveStandings(comp, { asOf, now: asOf });
    const leader = rows[0] && rows[0].total > 0 ? { alias: rows[0].alias, name: rows[0].name, total: rows[0].total } : null;
    try {
      await prisma.competitionDailyReport.create({
        data: {
          competitionId: comp.id, day, asOf,
          rows: rows.map((r) => ({
            salesRepId: r.salesRepId, name: r.name, code: r.code, alias: r.alias, rank: r.rank,
            total: r.total, today: r.days[day] || 0, qualified: r.qualified, gapToLeader: r.gapToLeader,
          })),
          leader,
        },
      });
      made += 1;
      notifyDay(comp, day, rows).catch(() => {});
    } catch (e) {
      if (e?.code !== 'P2002') throw e; // another read wrote it first
    }
  }
  return made;
}

// The owner's note for each finished day (Nino, 18 Dec 2026: tell me every day who leads, call me Boss). In the
// app only, written once with the day's report (a second writer stops at the report's unique day).
async function notifyDay(comp, day, rows) {
  const all = daysOf(comp);
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const top = rows.filter((r) => r.total > 0).slice(0, 3);
  const qualified = rows.filter((r) => r.qualified).length;
  await require('./notification.service').create({
    type: 'GENERAL', severity: 'INFO', userId: null, entityType: 'Competition', entityId: comp.id,
    title: `${comp.name}: day ${all.indexOf(day) + 1} of ${all.length}`,
    message: top.length
      ? `Boss, at the end of ${label}: ${top.map((r, i) => `${i === 0 ? 'leading' : i === 1 ? 'then' : 'and'} ${r.name} with ${unitWord(comp, r.total)}`).join(', ')}. ${qualified === 0 ? 'Nobody has qualified yet.' : `${qualified} rep${qualified === 1 ? ' has' : 's have'} qualified.`}`
      : `Boss, at the end of ${label} nothing has been counted yet.`,
  });
}

// Close a competition that has ended: count it once more, keep every rep's final place, decide the prizes.
// Waits while a settle sent inside the window is still waiting for the office.
async function finalize(id, { now = new Date(), actor = null, req = null } = {}) {
  const comp = await prisma.competition.findUnique({ where: { id } });
  if (!comp) throw ApiError.notFound('Competition not found');
  if (comp.status !== 'SCHEDULED') return { finalized: false, status: comp.status };
  if (now <= new Date(comp.endsAt)) throw ApiError.badRequest('This competition has not ended yet.');
  const people = await participantsOf(id);
  const waiting = await waitingSettles(comp, people.map((p) => p.salesRepId));
  if (waiting.length) return { finalized: false, waiting: waiting.length };
  await writeDailyReports(comp, now);

  const result = await prisma.$transaction(async (tx) => {
    // One closing at a time: the row lock queues a second closer, which then finds it already closed.
    await tx.$queryRaw`SELECT id FROM "competitions" WHERE id = ${id} FOR UPDATE`;
    const fresh = await tx.competition.findUnique({ where: { id } });
    if (fresh.status !== 'SCHEDULED') return { finalized: false, status: fresh.status };
    const settles = await countedSettles(fresh, people.map((p) => p.salesRepId), fresh.endsAt, tx);
    const rows = standings(fresh, people, settles, { now: fresh.endsAt });
    await tx.competitionResult.createMany({ data: rows.map((r) => resultRow(fresh, r)) });
    await tx.competition.update({ where: { id }, data: { status: 'FINALIZED', finalizedAt: now, finalizedById: actor?.id || null } });
    const entry = {
      action: 'COMPETITION_FINALIZED', entityType: 'Competition', entityId: id,
      newValues: { auto: !actor, results: rows.map((r) => ({ rank: r.rank, rep: r.name, total: r.total, qualified: r.qualified, prize: r.prize })) },
    };
    if (req) await audit.record(req, entry, tx); else await audit.log(entry, tx);
    return { finalized: true, rows };
  });
  if (result.finalized) notifyResults(comp, result.rows).catch(() => {});
  return result;
}

const resultRow = (comp, r) => ({
  competitionId: comp.id, salesRepId: r.salesRepId, repName: r.name, repCode: r.code, alias: r.alias,
  rank: r.rank, total: r.total, qualified: r.qualified, prizeAmount: r.prize, reachedAt: r.reachedAt || null,
});

// In the app only (no WhatsApp): each rep hears their own place, the owner hears that prizes are ready to pay.
async function notifyResults(comp, rows) {
  const notification = require('./notification.service');
  const users = new Map((await prisma.salesRepresentative.findMany({
    where: { id: { in: rows.map((r) => r.salesRepId) } }, select: { id: true, userId: true },
  })).map((r) => [r.id, r.userId]));
  const winners = rows.filter((r) => r.prize > 0);
  const PLACE = ['1st', '2nd', '3rd', '4th', '5th'];
  const place = (n) => PLACE[n - 1] || `#${n}`;
  const named = winners.map((w) => `${place(w.rank)} ${w.name}`).join(', ');
  for (const r of rows) {
    const userId = users.get(r.salesRepId);
    if (!userId) continue;
    // Everybody hears who won (Nino, 18 Dec 2026: the other reps see the winners and the ranking too).
    const message = r.prize > 0
      ? `Congratulations — you won ${place(r.rank)} place with ${unitWord(comp, r.total)}: ${formatCurrency(r.prize)}. ZELab will pay it to you.${winners.length > 1 ? ` Winners: ${named}.` : ''}`
      : `${winners.length ? `Winners: ${named}. ` : 'Nobody qualified this time. '}You finished #${r.rank} with ${unitWord(comp, r.total)}${r.qualified ? ' and qualified — well done' : ''}. Thank you for taking part.`;
    await notification.create({ type: 'GENERAL', severity: 'INFO', title: r.prize > 0 ? `${comp.name}: you won!` : `${comp.name}: final results`, message, userId, entityType: 'Competition', entityId: comp.id });
  }
  await notification.create({
    type: 'GENERAL', severity: 'INFO', userId: null, entityType: 'Competition', entityId: comp.id,
    title: `${comp.name} has ended`,
    message: winners.length
      ? `Boss, the ${winners.length === 1 ? 'winner is' : 'winners are'}: ${winners.map((w) => `${place(w.rank)} ${w.name} — ${unitWord(comp, w.total)}, ${formatCurrency(w.prize)}`).join('; ')}. Pay them from Reps → Competitions.`
      : 'Boss, nobody qualified, so there are no prizes to pay.',
  });
}

// ── Owner: list, read, set up, change ────────────────────────────────────────────────────────────────────────────
const brief = (comp, now = new Date()) => ({
  id: comp.id, name: comp.name, description: comp.description, startsAt: comp.startsAt, endsAt: comp.endsAt,
  timezone: comp.timezone, metric: comp.metric, brandIds: comp.brandIds, threshold: toNumber(comp.threshold),
  thresholdRule: comp.thresholdRule, periodRule: comp.periodRule, prizes: prizesOf(comp), pool: poolOf(comp),
  status: comp.status, phase: phaseOf(comp, now), finalizedAt: comp.finalizedAt, cancelledAt: comp.cancelledAt,
  cancelReason: comp.cancelReason, tieBreak: TIE_BREAK, days: daysOf(comp).length,
});

async function list() {
  await tick();
  const now = new Date();
  const comps = await prisma.competition.findMany({
    orderBy: { startsAt: 'desc' },
    include: { _count: { select: { participants: true } }, results: { where: { prizeAmount: { gt: 0 } }, select: { prizeAmount: true, paidAt: true } } },
  });
  return comps.map((c) => ({
    ...brief(c, now),
    participants: c._count.participants,
    prizesDue: round2(c.results.filter((r) => !r.paidAt).reduce((s, r) => s + toNumber(r.prizeAmount), 0)),
    prizesPaid: round2(c.results.filter((r) => r.paidAt).reduce((s, r) => s + toNumber(r.prizeAmount), 0)),
  }));
}

async function detail(id) {
  await tick();
  const now = new Date();
  const comp = await prisma.competition.findUnique({ where: { id } });
  if (!comp) throw ApiError.notFound('Competition not found');
  const phase = phaseOf(comp, now);
  const { people, rows } = phase === 'COMPLETED' ? { people: await participantsOf(id), rows: null } : await liveStandings(comp, { now });
  const waiting = phase === 'COMPLETED' || phase === 'CANCELLED' ? [] : await waitingSettles(comp, people.map((p) => p.salesRepId));
  const waitingBy = waiting.reduce((m, w) => m.set(w.salesRepId, (m.get(w.salesRepId) || 0) + (comp.metric === 'BOXES' ? Number(w.baseQuantity || 0) : toNumber(w.amount))), new Map());
  const [reports, results] = await Promise.all([
    prisma.competitionDailyReport.findMany({ where: { competitionId: id }, orderBy: { day: 'asc' } }),
    prisma.competitionResult.findMany({ where: { competitionId: id }, orderBy: { rank: 'asc' } }),
  ]);
  const accounts = results.some((r) => r.paidAccountId)
    ? new Map((await prisma.businessAccount.findMany({ where: { id: { in: results.map((r) => r.paidAccountId).filter(Boolean) } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]))
    : new Map();
  const txns = results.some((r) => r.paidTxnId)
    ? new Map((await prisma.financeTransaction.findMany({ where: { id: { in: results.map((r) => r.paidTxnId).filter(Boolean) } }, select: { id: true, txnNumber: true } })).map((t) => [t.id, t.txnNumber]))
    : new Map();
  return {
    ...brief(comp, now),
    dayList: daysOf(comp),
    today: eatDay(now),
    waiting: waiting.length,
    participants: people.map((p) => ({ salesRepId: p.salesRepId, name: p.name, code: p.code, alias: p.alias })),
    leaderboard: rows && rows.map((r) => ({
      salesRepId: r.salesRepId, name: r.name, code: r.code, alias: r.alias, rank: r.rank, total: r.total, today: r.today,
      qualified: r.qualified, toQualify: r.toQualify, gapToLeader: r.gapToLeader, potentialPrize: r.prize,
      waiting: waitingBy.get(r.salesRepId) || 0, days: r.days,
    })),
    reports: reports.map((r) => ({ day: r.day, asOf: r.asOf, rows: r.rows, leader: r.leader })),
    results: results.map((r) => ({
      id: r.id, salesRepId: r.salesRepId, name: r.repName, code: r.repCode, alias: r.alias, rank: r.rank,
      total: toNumber(r.total), qualified: r.qualified, prize: toNumber(r.prizeAmount), reachedAt: r.reachedAt,
      paidAt: r.paidAt, paidAccount: accounts.get(r.paidAccountId) || null, paidTxn: txns.get(r.paidTxnId) || null,
    })),
  };
}

// The rules a person sends, checked. `partial` for a change (only the fields given).
function cleanRules(body, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has('name')) {
    const name = String(body.name || '').trim();
    if (!name) throw ApiError.badRequest('Give the competition a name.');
    out.name = name.slice(0, 120);
  }
  if (has('description')) out.description = String(body.description || '').trim().slice(0, 1000) || null;
  if (!partial || has('startsAt')) out.startsAt = new Date(body.startsAt);
  if (!partial || has('endsAt')) out.endsAt = new Date(body.endsAt);
  for (const k of ['startsAt', 'endsAt']) {
    if (out[k] && Number.isNaN(out[k].getTime())) throw ApiError.badRequest('Choose a real start and end time.');
  }
  if (!partial || has('metric')) {
    out.metric = body.metric || 'BOXES';
    if (!METRICS.includes(out.metric)) throw ApiError.badRequest('Count boxes or sales value.');
  }
  if (!partial || has('threshold')) {
    out.threshold = round2(toNumber(body.threshold ?? 0));
    if (!(out.threshold >= 0)) throw ApiError.badRequest('The qualifying line cannot be below zero.');
  }
  if (!partial || has('thresholdRule')) {
    out.thresholdRule = body.thresholdRule || 'GT';
    if (!RULES.includes(out.thresholdRule)) throw ApiError.badRequest('Choose "more than" or "at least".');
  }
  if (has('brandIds')) out.brandIds = Array.isArray(body.brandIds) ? [...new Set(body.brandIds.map(String))] : [];
  if (!partial || has('prizes')) {
    const list = (Array.isArray(body.prizes) ? body.prizes : []).map((p, i) => ({ position: i + 1, amount: round2(toNumber(p.amount ?? p)) }));
    if (!list.length) throw ApiError.badRequest('Add at least one prize.');
    if (list.length > 10) throw ApiError.badRequest('At most ten prize places.');
    if (list.some((p) => !(p.amount > 0) || p.amount > 100_000_000)) throw ApiError.badRequest('Each prize needs a real amount.');
    out.prizes = list;
  }
  return out;
}

function checkWindow(startsAt, endsAt) {
  if (!(endsAt > startsAt)) throw ApiError.badRequest('The end must be after the start.');
  if (endsAt - startsAt > 92 * DAY_MS) throw ApiError.badRequest('A competition can run at most three months.');
}

// A new competition. Participants: every active rep, or the ones chosen. Each gets a random number (crypto), so
// the number says nothing about who it is.
async function create(body, actor, req) {
  const rules = cleanRules(body);
  checkWindow(rules.startsAt, rules.endsAt);
  if (rules.endsAt < new Date()) throw ApiError.badRequest('That time is already over. Choose an end in the future.');
  const repIds = await chooseReps(body.participants);
  if (!repIds.length) throw ApiError.badRequest('Choose at least one rep to take part.');
  const comp = await prisma.$transaction(async (tx) => {
    const c = await tx.competition.create({ data: { ...rules, timezone: 'Africa/Dar_es_Salaam', periodRule: 'CUMULATIVE', createdById: actor?.id || null } });
    await tx.competitionParticipant.createMany({ data: shuffledAliases(repIds, []).map(([salesRepId, alias]) => ({ competitionId: c.id, salesRepId, alias })) });
    await audit.record(req, { action: 'COMPETITION_CREATED', entityType: 'Competition', entityId: c.id, newValues: { ...rules, participants: repIds.length } }, tx);
    return c;
  });
  return detail(comp.id);
}

async function chooseReps(participants) {
  const active = await prisma.salesRepresentative.findMany({ where: { isActive: true, user: { isActive: true } }, select: { id: true } });
  if (!participants || participants === 'ALL_ACTIVE') return active.map((r) => r.id);
  if (!Array.isArray(participants)) throw ApiError.badRequest('Choose the reps who take part.');
  const ok = new Set(active.map((r) => r.id));
  const chosen = [...new Set(participants.map(String))];
  const bad = chosen.filter((id) => !ok.has(id));
  if (bad.length) throw ApiError.badRequest('Only active reps can take part.');
  return chosen;
}

// New numbers for new reps: random, never one already used in this competition.
function shuffledAliases(repIds, used) {
  const taken = new Set(used);
  const free = [];
  for (let n = 1; free.length < repIds.length; n += 1) if (!taken.has(n)) free.push(n);
  for (let i = free.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [free[i], free[j]] = [free[j], free[i]];
  }
  return repIds.map((id, i) => [id, free[i]]);
}

// Changes: the full rules only before it starts. Once it is running, only the name and the words (a race whose
// rules move is not fair). Nothing after it is closed or cancelled.
async function update(id, body, actor, req) {
  const comp = await prisma.competition.findUnique({ where: { id } });
  if (!comp) throw ApiError.notFound('Competition not found');
  const phase = phaseOf(comp);
  if (phase === 'COMPLETED' || phase === 'CANCELLED') throw ApiError.badRequest('This competition is closed; it can no longer be changed.');
  const rules = cleanRules(body, { partial: true });
  if (phase !== 'UPCOMING') {
    const moving = Object.keys(rules).filter((k) => !['name', 'description'].includes(k));
    if (moving.length) throw ApiError.badRequest('The competition has started: only its name and description can change now, so the rules stay fair.');
  }
  checkWindow(rules.startsAt || comp.startsAt, rules.endsAt || comp.endsAt);
  const old = Object.fromEntries(Object.keys(rules).map((k) => [k, comp[k]]));
  await prisma.$transaction(async (tx) => {
    await tx.competition.update({ where: { id }, data: rules });
    await audit.record(req, { action: 'COMPETITION_UPDATED', entityType: 'Competition', entityId: id, oldValues: old, newValues: rules }, tx);
  });
  return detail(id);
}

// Adding reps: until the end. Taking a rep out: only before it starts (once it runs, their sales are in the race).
async function addParticipants(id, repIds, actor, req) {
  const comp = await prisma.competition.findUnique({ where: { id } });
  if (!comp) throw ApiError.notFound('Competition not found');
  if (!['UPCOMING', 'LIVE'].includes(phaseOf(comp))) throw ApiError.badRequest('Reps can join only before the competition ends.');
  const chosen = await chooseReps(repIds);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "competitions" WHERE id = ${id} FOR UPDATE`;
    const have = await tx.competitionParticipant.findMany({ where: { competitionId: id }, select: { salesRepId: true, alias: true } });
    const inIt = new Set(have.map((p) => p.salesRepId));
    const fresh = chosen.filter((r) => !inIt.has(r));
    if (!fresh.length) return;
    await tx.competitionParticipant.createMany({ data: shuffledAliases(fresh, have.map((p) => p.alias)).map(([salesRepId, alias]) => ({ competitionId: id, salesRepId, alias })) });
    await audit.record(req, { action: 'COMPETITION_PARTICIPANTS_ADDED', entityType: 'Competition', entityId: id, newValues: { salesRepIds: fresh } }, tx);
  });
  return detail(id);
}

async function removeParticipant(id, salesRepId, actor, req) {
  const comp = await prisma.competition.findUnique({ where: { id } });
  if (!comp) throw ApiError.notFound('Competition not found');
  if (phaseOf(comp) !== 'UPCOMING') throw ApiError.badRequest('The competition has started: a rep can no longer be taken out.');
  const gone = await prisma.competitionParticipant.deleteMany({ where: { competitionId: id, salesRepId } });
  if (gone.count) await audit.record(req, { action: 'COMPETITION_PARTICIPANT_REMOVED', entityType: 'Competition', entityId: id, oldValues: { salesRepId } });
  return detail(id);
}

async function cancel(id, reason, actor, req) {
  const why = String(reason || '').trim();
  if (!why) throw ApiError.badRequest('Say why the competition is cancelled.');
  const changed = await prisma.$transaction(async (tx) => {
    const r = await tx.competition.updateMany({
      where: { id, status: 'SCHEDULED' },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actor?.id || null, cancelReason: why.slice(0, 500) },
    });
    if (r.count) await audit.record(req, { action: 'COMPETITION_CANCELLED', entityType: 'Competition', entityId: id, newValues: { reason: why } }, tx);
    return r.count;
  });
  if (!changed) {
    const comp = await prisma.competition.findUnique({ where: { id }, select: { status: true } });
    if (!comp) throw ApiError.notFound('Competition not found');
    throw ApiError.badRequest(comp.status === 'FINALIZED' ? 'Its results are final; a closed competition cannot be cancelled.' : 'Already cancelled.');
  }
  return detail(id);
}

// The owner closing it by hand (the same closing the app does by itself).
async function finalizeNow(id, actor, req) {
  const r = await finalize(id, { actor, req });
  if (r.waiting) throw ApiError.badRequest(`${r.waiting} settle${r.waiting === 1 ? ' is' : 's are'} still waiting for approval from inside the competition. Approve or reject ${r.waiting === 1 ? 'it' : 'them'} first, then close it.`);
  return detail(id);
}

// Counting a closed competition again (a settle was cancelled after it closed, say). Only the owner, with a
// reason, and only while no prize has been paid. The old and new results are both kept in the audit log.
async function recount(id, reason, actor, req) {
  const why = String(reason || '').trim();
  if (!why) throw ApiError.badRequest('Say why the results are counted again.');
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "competitions" WHERE id = ${id} FOR UPDATE`;
    const comp = await tx.competition.findUnique({ where: { id } });
    if (!comp) throw ApiError.notFound('Competition not found');
    if (comp.status !== 'FINALIZED') throw ApiError.badRequest('Only a closed competition can be counted again.');
    const before = await tx.competitionResult.findMany({ where: { competitionId: id }, orderBy: { rank: 'asc' } });
    if (before.some((r) => r.paidTxnId)) throw ApiError.badRequest('A prize has already been paid, so the results can no longer be counted again.');
    const people = await participantsOf(id, tx);
    const settles = await countedSettles(comp, people.map((p) => p.salesRepId), comp.endsAt, tx);
    const rows = standings(comp, people, settles, { now: comp.endsAt });
    await tx.competitionResult.deleteMany({ where: { competitionId: id } });
    await tx.competitionResult.createMany({ data: rows.map((r) => resultRow(comp, r)) });
    const sum = (list) => list.map((r) => ({ rank: r.rank, rep: r.repName || r.name, total: toNumber(r.total), qualified: r.qualified, prize: toNumber(r.prizeAmount ?? r.prize) }));
    await audit.record(req, { action: 'COMPETITION_RECOUNTED', entityType: 'Competition', entityId: id, oldValues: { results: sum(before) }, newValues: { reason: why, results: sum(rows) } }, tx);
  });
  return detail(id);
}

// ── Paying a prize ───────────────────────────────────────────────────────────────────────────────────────────────
// Only after the competition is closed, only a qualified prize place, from an account that holds the money, once.
// The payment is one business expense on that account ("Competition Prizes"), linked to the result.
async function payPrize(resultId, { accountId, occurredAt, clientKey }, actor, req) {
  const finance = require('./finance.service');
  const paid = await withDocNumberRetry(() => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "competition_results" WHERE id = ${resultId} FOR UPDATE`;
    const r = await tx.competitionResult.findUnique({ where: { id: resultId }, include: { competition: true } });
    if (!r) throw ApiError.notFound('Result not found');
    if (r.competition.status !== 'FINALIZED') throw ApiError.badRequest('Prizes are paid only after the competition is closed.');
    if (r.paidTxnId) throw ApiError.conflict('This prize is already paid.');
    const amount = round2(toNumber(r.prizeAmount));
    if (!r.qualified || !(amount > 0)) throw ApiError.badRequest('This place has no prize to pay.');
    if (!r.salesRepId) throw ApiError.badRequest('This rep is no longer in the system.');
    // A second press finds the prize paid above (the row is locked); the balance is judged only for the first.
    await finance.assertFunds(tx, accountId, amount, 'this prize');
    const txn = await finance.recordTransaction({
      accountId, direction: 'OUT', type: 'EXPENSE', amount, category: PRIZE_CATEGORY,
      description: `${r.competition.name} — #${r.rank} prize, ${r.repName}`.slice(0, 500),
      refType: 'CompetitionResult', refId: r.id, occurredAt, clientKey: clientKey || null,
    }, actor, tx);
    const claimed = await tx.competitionResult.updateMany({
      where: { id: r.id, paidTxnId: null },
      data: { paidTxnId: txn.id, paidAt: new Date(), paidById: actor?.id || null, paidAccountId: accountId },
    });
    if (claimed.count !== 1) throw ApiError.conflict('This prize is already paid.');
    await audit.record(req, {
      action: 'COMPETITION_PRIZE_PAID', entityType: 'CompetitionResult', entityId: r.id,
      newValues: { competition: r.competition.name, rank: r.rank, rep: r.repName, amount, accountId, txnNumber: txn.txnNumber },
    }, tx);
    return { r, txn, amount };
  }));
  // The winner hears it in the app (no WhatsApp).
  try {
    const rep = await prisma.salesRepresentative.findUnique({ where: { id: paid.r.salesRepId }, select: { userId: true } });
    if (rep?.userId) {
      await require('./notification.service').create({
        type: 'GENERAL', severity: 'INFO', userId: rep.userId, entityType: 'Competition', entityId: paid.r.competitionId,
        title: 'Prize paid', message: `Your ${formatCurrency(paid.amount)} prize for #${paid.r.rank} in ${paid.r.competition.name} has been paid.`,
      });
    }
  } catch { /* the payment stands either way */ }
  return detail(paid.r.competitionId);
}

// ── A rep's own view ─────────────────────────────────────────────────────────────────────────────────────────────
// Only competitions the rep takes part in. Other reps show by name and total (Nino, 18 Dec 2026):
// no id, no code, no day-by-day of anyone but the rep.
// A finished one stays on the reps' side for 24 hours after the winners are known, then leaves it completely (card
// and page) until the next one (Nino, 25 Dec 2026). The owner's page keeps the history, the results and Pay.
const SHOW_DONE_MS = 24 * 3600 * 1000;
const showUntil = (comp) => (comp.status === 'FINALIZED' && comp.finalizedAt ? new Date(new Date(comp.finalizedAt).getTime() + SHOW_DONE_MS) : null);
const shownToReps = (comp, now = new Date()) => {
  if (comp.status === 'CANCELLED') return false;
  if (comp.status !== 'FINALIZED') return true;
  const until = showUntil(comp);
  return !!until && now < until;
};

async function mine(salesRepId) {
  if (!salesRepId) throw ApiError.forbidden('Only reps take part in competitions.');
  await tick();
  const now = new Date();
  const entries = await prisma.competitionParticipant.findMany({
    where: { salesRepId, competition: { status: { not: 'CANCELLED' } } },
    include: { competition: true },
    orderBy: { competition: { startsAt: 'desc' } },
  });
  const out = [];
  for (const e of entries) {
    if (!shownToReps(e.competition, now)) continue;
    // `recent` stays for a phone still running the version before this one.
    out.push({ ...(await repView(e.competition, salesRepId, now, { compact: true })), recent: true });
  }
  return out;
}

async function mineOne(id, salesRepId) {
  if (!salesRepId) throw ApiError.forbidden('Only reps take part in competitions.');
  await tick();
  const comp = await prisma.competition.findUnique({ where: { id } });
  const inIt = comp && shownToReps(comp)
    && await prisma.competitionParticipant.findUnique({ where: { competitionId_salesRepId: { competitionId: id, salesRepId } } });
  // The same answer for "no such competition" and "not yours", so ids cannot be probed.
  if (!inIt) throw ApiError.notFound('Competition not found');
  return repView(comp, salesRepId, new Date(), { compact: false });
}

async function repView(comp, salesRepId, now, { compact }) {
  const phase = phaseOf(comp, now);
  const base = {
    id: comp.id, name: comp.name, description: comp.description, startsAt: comp.startsAt, endsAt: comp.endsAt,
    metric: comp.metric, threshold: toNumber(comp.threshold), thresholdRule: comp.thresholdRule,
    prizes: prizesOf(comp), pool: poolOf(comp), phase, tieBreak: TIE_BREAK, today: eatDay(now), days: daysOf(comp),
    showUntil: showUntil(comp), // finished: when it leaves the reps' side
  };
  let rows;
  if (phase === 'COMPLETED') {
    const results = await prisma.competitionResult.findMany({ where: { competitionId: comp.id }, orderBy: { rank: 'asc' } });
    rows = results.map((r) => ({
      salesRepId: r.salesRepId, alias: r.alias, name: r.repName, rank: r.rank, total: toNumber(r.total),
      qualified: r.qualified, prize: toNumber(r.prizeAmount), paid: !!r.paidAt, today: 0, days: null,
    }));
  } else {
    rows = (await liveStandings(comp, { now })).rows;
  }
  const me = rows.find((r) => r.salesRepId === salesRepId) || null;
  const meIdx = me ? rows.indexOf(me) : -1;
  const leaderTotal = rows[0]?.total || 0;
  let days = null;
  if (!compact) {
    // The rep's own day-by-day. A closed competition reads it again (it is the rep's own sales, nothing else).
    let own = me?.days;
    if (!own) {
      const settles = await countedSettles(comp, [salesRepId], comp.endsAt);
      own = settles.reduce((m, s) => ({ ...m, [eatDay(s.at)]: round2((m[eatDay(s.at)] || 0) + s.amount) }), {});
    }
    days = daysOf(comp).map((d) => ({ day: d, total: own[d] || 0, future: dayStart(d) > now }));
  }
  const waiting = phase === 'COMPLETED' ? [] : await waitingSettles(comp, [salesRepId]);
  return {
    ...base,
    participants: rows.length,
    me: me && {
      name: me.name, alias: me.alias, rank: me.rank, total: me.total, today: me.today || 0, qualified: me.qualified,
      toQualify: toQualify(comp, me.total),
      toOvertake: meIdx > 0 ? round2(rows[meIdx - 1].total - me.total + 1) : null,
      leadBy: meIdx === 0 && rows[1] ? round2(me.total - rows[1].total) : null,
      prize: me.prize || 0, paid: !!me.paid,
      waiting: waiting.reduce((s, w) => s + (comp.metric === 'BOXES' ? Number(w.baseQuantity || 0) : toNumber(w.amount)), 0),
    },
    leaderTotal,
    // Who won, once it is over (the Home card names them to everybody).
    winners: phase === 'COMPLETED' ? rows.filter((r) => r.prize > 0).map((r) => ({ rank: r.rank, name: r.name, total: r.total, prize: r.prize })) : [],
    // Every rep by name (Nino, 18 Dec 2026: "just say the name, simple" — the spec's numbers dropped). Built
    // field by field, so a rep's id, code, phone or anything else about them can never slip out.
    leaderboard: compact ? undefined : rows.map((r) => ({
      label: r.name, isMe: r.salesRepId === salesRepId, rank: r.rank, total: r.total, qualified: r.qualified,
      prize: phase === 'COMPLETED' ? r.prize : prizeIfEnded(comp, r),
    })),
    days: compact ? undefined : days,
  };
}
const prizeIfEnded = (comp, r) => (r.qualified ? prizeFor(comp, r.rank) : 0);

module.exports = {
  // pure (tests)
  standings, qualifies, toQualify, phaseOf, prizesOf, eatDay, dayStart, dayEnd, daysOf, shuffledAliases, aliasLabel, TIE_BREAK, shownToReps,
  // reads and steps
  countedSettles, tick, writeDailyReports, finalize,
  list, detail, create, update, addParticipants, removeParticipant, cancel, finalizeNow, recount, payPrize,
  mine, mineOne,
};
