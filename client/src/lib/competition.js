// Sales competitions (18 Dec 2026): the small rules the rep's page, the Home card and the owner's tab share.
// The server decides every figure (totals, places, prizes); these only word and time them.

const EAT_MS = 3 * 60 * 60 * 1000; // Dar es Salaam, UTC+3 all year

export const PHASES = {
  UPCOMING: { label: 'Upcoming', cls: 'bg-sky-500/15 text-sky-300 ring-sky-400/25' },
  LIVE: { label: 'Live', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/25' },
  CLOSING: { label: 'Checking results', cls: 'bg-amber-500/15 text-amber-300 ring-amber-400/25' },
  COMPLETED: { label: 'Completed', cls: 'bg-white/[0.08] text-white/70 ring-white/15' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-rose-500/15 text-rose-300 ring-rose-400/25' },
};

const two = (n) => String(n).padStart(2, '0');

// "6d 14h 03m", "14h 03m 12s", "03m 12s" — the time left, never below zero.
export function countdownText(ms, { seconds = true } = {}) {
  const left = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  if (d > 0) return `${d}d ${h}h ${two(m)}m`;
  if (h > 0) return seconds ? `${h}h ${two(m)}m ${two(s)}s` : `${h}h ${two(m)}m`;
  return seconds ? `${two(m)}m ${two(s)}s` : `${m}m`;
}

// A datetime field's value ("2026-12-18T08:00") read as Dar es Salaam time, as an instant (ISO, UTC).
export function eatLocalToIso(local) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(local || ''));
  if (!m) return null;
  return new Date(Date.parse(`${m[1]}T${m[2]}:${m[3]}:00.000Z`) - EAT_MS).toISOString();
}

// An instant as a datetime field shows it in Dar es Salaam ("2026-12-18T08:00").
export function isoToEatLocal(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  return new Date(t + EAT_MS).toISOString().slice(0, 16);
}

// A run of whole days from a start: the last day ends at 23:59:59 (Christmas 2026: 18 Dec 08:00, 7 days → 24 Dec 23:59).
export function endForDays(startLocal, days) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(startLocal || ''));
  const n = Math.trunc(Number(days));
  if (!m || !(n > 0)) return null;
  const lastDay = new Date(Date.parse(`${m[1]}T00:00:00.000Z`) + (n - 1) * 86400000).toISOString().slice(0, 10);
  return new Date(Date.parse(`${lastDay}T23:59:59.999Z`) - EAT_MS).toISOString();
}

// "More than 10 boxes" / "At least TSh 500,000" (the amount worded by the caller).
export const qualifyWords = (rule) => (rule === 'GTE' ? 'At least' : 'More than');

// How far along the way to qualifying (the fill of the bar): "more than 10" is full at 11.
export function qualifyPct(threshold, rule, total) {
  const t = Number(threshold || 0);
  const mark = rule === 'GTE' ? t : Math.floor(t) + 1;
  if (!(mark > 0)) return 100;
  return Math.max(0, Math.min(100, (Number(total || 0) / mark) * 100));
}

// A finished one leaves the rep's side at `showUntil` (24 hours after the winners are known; the server decides).
export const stillShown = (c, now = Date.now()) => !c.showUntil || now < new Date(c.showUntil).getTime();

// Which of a rep's competitions to open first: a live one, then one being checked, then the next to start,
// then the latest finished.
export function pickCurrent(list = []) {
  const by = (phase) => list.filter((c) => c.phase === phase);
  return by('LIVE')[0] || by('CLOSING')[0]
    || by('UPCOMING').sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0]
    || by('COMPLETED').sort((a, b) => new Date(b.endsAt) - new Date(a.endsAt))[0]
    || null;
}

// "18 Dec 08:00 – 24 Dec 23:59" in Dar es Salaam.
export function windowText(startsAt, endsAt) {
  const f = (v) => new Date(v).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '').replace(' at ', ' ');
  return `${f(startsAt)} – ${f(endsAt)}`;
}

// A Christmas competition, by its name ("Christmas Sales Competition 2026", "Xmas push", "Krismasi"): a gold gift
// marks it on the rep's Home card and page.
export const isFestive = (c) => /christmas|x-?mas|krismasi/i.test(String(c?.name || ''));
