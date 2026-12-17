import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  Trophy, Crown, Medal, Check, X, Hourglass, Gift, Target, TrendingUp, Clock, Scale, Users, Wallet,
} from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { LIVE, STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { PHASES, pickCurrent, qualifyPct, qualifyWords, windowText } from '@/lib/competition';
import { useNow, amountOf } from '@/components/CompetitionCard';
import { FestiveArt, CountdownTiles, isFestive } from '@/components/CompetitionArt';
import { PageHeader, PageTabs, PageSpinner, EmptyState, LoadError } from '@/components/ui';

// A rep's sales competition (18 Dec 2026; made festive and fuller the same night at Nino's word): a banner with
// the countdown and the prize pool, where the rep stands and what to do next, the prizes and who holds them, the
// whole race by name (Nino: "just say the name"), the rep's own days, and how it works in plain words. Read
// only: nothing here changes a sale. Every figure comes from the server.

const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const placeOf = (n) => PLACE[n - 1] || `#${n}`;
const MEDAL = {
  1: 'linear-gradient(145deg,#fff1c4,#e9c77b 45%,#a87a26)',
  2: 'linear-gradient(145deg,#ffffff,#cfd4dc 45%,#7d8591)',
  3: 'linear-gradient(145deg,#ffd9bd,#d08a5a 45%,#7c4423)',
};
const dayParts = (day) => {
  const d = new Date(`${day}T12:00:00Z`);
  return { wd: d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }), n: d.getUTCDate() };
};
const dayLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
// The total that qualifies: "more than 10" is 11.
const qualifyMark = (c) => (c.thresholdRule === 'GTE' ? Number(c.threshold) : Math.floor(Number(c.threshold)) + 1);
const short = (c, n) => (c.metric === 'BOXES' ? formatNumber(n)
  : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : formatNumber(n));

function PhaseChip({ phase }) {
  const p = PHASES[phase] || PHASES.COMPLETED;
  return <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1', p.cls)}>{p.label}</span>;
}

function SectionTitle({ title, note }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
      <h2 className="text-base font-semibold text-foreground lg:text-sm">{title}</h2>
      {note && <span className="truncate text-[11px] text-faint">{note}</span>}
    </div>
  );
}

// ── The banner ──
function Hero({ c, now }) {
  const festive = isFestive(c);
  const me = c.me;
  const unit = (n) => amountOf(c.metric, n);
  let bottom = null;
  if (c.phase === 'LIVE') bottom = <CountdownTiles ms={new Date(c.endsAt) - now} label="Ends in" />;
  else if (c.phase === 'UPCOMING') bottom = <CountdownTiles ms={new Date(c.startsAt) - now} label="Starts in" />;
  else if (c.phase === 'CLOSING') {
    bottom = (
      <p className="flex items-start gap-2 rounded-xl bg-black/30 px-3 py-2.5 text-[13px] leading-snug text-white/85 ring-1 ring-white/10">
        <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        It has ended. ZELab is checking the last settles sent in time — the results follow as soon as they are done.
      </p>
    );
  } else if (me) {
    bottom = (
      <div className="flex items-center gap-3 rounded-xl bg-black/30 px-3 py-2.5 ring-1 ring-white/10">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold text-[#1a1208]" style={{ background: (me.prize > 0 && MEDAL[me.rank]) || 'rgba(255,255,255,0.2)' }}>
          {me.prize > 0 && me.rank === 1 ? <Crown className="h-5 w-5" aria-hidden="true" /> : `#${me.rank}`}
        </span>
        <div className="min-w-0 text-[13px] leading-snug">
          <p className="font-semibold text-white">You finished {placeOf(me.rank)} of {c.participants} · {unit(me.total)}</p>
          <p className="text-white/70">
            {me.prize > 0
              ? <>You won <span className="font-semibold tabular-nums text-earn-200">{formatCurrency(me.prize)}</span>. {me.paid ? 'It has been paid.' : 'ZELab will pay it to you.'}</>
              : 'Thank you for taking part.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="comp-hero p-4 sm:p-6">
      {festive
        ? <FestiveArt className="absolute right-1 top-0 w-[44%] max-w-[210px] sm:right-4" />
        : <Trophy className="pointer-events-none absolute -right-4 -top-3 h-36 w-36 text-white/[0.06]" aria-hidden="true" />}
      <div className="relative max-w-[60%] sm:max-w-[64%]">
        <PhaseChip phase={c.phase} />
        <h1 className="mt-2.5 text-[21px] font-bold leading-[1.15] tracking-tight text-white sm:text-3xl">{c.name}</h1>
        <p className="mt-1.5 text-[12.5px] leading-snug text-white/70">
          {qualifyWords(c.thresholdRule)} {unit(c.threshold)} qualifies · the top {c.prizes.length} win
        </p>
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-earn-500/20 px-2.5 py-1 text-[12px] font-semibold text-earn-200 ring-1 ring-earn-400/35">
          <Gift className="h-3.5 w-3.5" aria-hidden="true" />{formatCurrency(c.pool)} in prizes
        </p>
      </div>
      <p className="relative mt-3 text-[11.5px] text-white/55">{windowText(c.startsAt, c.endsAt)} · Dar es Salaam time</p>
      {bottom && <div className="relative mt-3">{bottom}</div>}
    </section>
  );
}

// ── Where the rep stands, and the one thing to do next ──
function nextStep(c) {
  const me = c.me;
  const unit = (n) => amountOf(c.metric, n);
  const above = c.leaderboard.find((r) => r.rank === me.rank - 1);
  if (!me.qualified) {
    return {
      icon: Target, tone: 'gold',
      title: `${unit(me.toQualify)} more to qualify`,
      text: c.thresholdRule === 'GT'
        ? `Reach ${unit(qualifyMark(c))} in total. Exactly ${unit(c.threshold)} does not qualify.`
        : `Reach ${unit(c.threshold)} in total.`,
    };
  }
  if (me.rank === 1) {
    return {
      icon: Crown, tone: 'gold',
      title: 'You are in first place',
      text: me.leadBy > 0 ? `You lead by ${unit(me.leadBy)}. Keep settling to stay on top.` : 'Level at the top — one more box puts you clear.',
    };
  }
  const prize = c.prizes.find((p) => p.position === me.rank - 1);
  return {
    icon: TrendingUp, tone: 'green',
    title: `${unit(me.toOvertake)} to pass ${above?.label || `#${me.rank - 1}`}`,
    text: `That takes you to ${placeOf(me.rank - 1)} place${prize ? ` and ${formatCurrency(prize.amount)}` : ''}.`,
  };
}

function Figure({ label, value, tone = 'text-foreground' }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] text-faint">{label}</p>
      <p className={clsx('mt-0.5 truncate text-sm font-semibold tabular-nums', tone)}>{value}</p>
    </div>
  );
}

function Standing({ c }) {
  const me = c.me;
  const unit = (n) => amountOf(c.metric, n);
  const done = c.phase === 'COMPLETED';
  const mine = c.leaderboard.find((r) => r.isMe);
  const prizeNow = mine?.prize || 0;
  const step = !done && nextStep(c);
  const leader = me.rank === 1 && me.total > 0;
  const top3 = me.qualified && me.rank <= 3;
  const mark = qualifyMark(c);

  return (
    <section className="stat-glass p-4 sm:p-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] text-faint">{done ? 'You finished' : 'Your place'}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-5xl font-bold leading-none tabular-nums text-earn-300">#{me.rank}</span>
            <span className="text-sm text-faint">of {c.participants}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-faint">Your total</p>
          <p className="mt-1 text-2xl font-bold leading-none tabular-nums text-foreground">{unit(me.total)}</p>
          {!done && <p className="mt-1 text-[11px] tabular-nums text-muted">{me.today > 0 ? `+${unit(me.today)} today` : 'none yet today'}</p>}
        </div>
      </div>

      {(leader || top3 || me.qualified) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {leader && <span className="inline-flex items-center gap-1 rounded-full bg-earn-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-earn-200 ring-1 ring-earn-400/30"><Crown className="h-3 w-3" aria-hidden="true" />{done ? 'Winner' : 'Leader'}</span>}
          {top3 && !leader && <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-foreground ring-1 ring-white/15"><Medal className="h-3 w-3" aria-hidden="true" />Top 3</span>}
          {me.qualified && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-400/25"><Check className="h-3 w-3" aria-hidden="true" />Qualified</span>}
        </div>
      )}

      {step && (
        <div className={clsx('mt-4 flex items-start gap-3 rounded-xl px-3 py-2.5 ring-1',
          step.tone === 'green' ? 'bg-emerald-500/[0.08] ring-emerald-400/20' : 'bg-earn-500/[0.09] ring-earn-400/25')}>
          <span className={clsx('grid h-8 w-8 shrink-0 place-items-center rounded-full', step.tone === 'green' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-earn-500/20 text-earn-200')}>
            <step.icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className={clsx('text-sm font-semibold', step.tone === 'green' ? 'text-emerald-200' : 'text-earn-200')}>{step.title}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{step.text}</p>
          </div>
        </div>
      )}

      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-3 text-[11.5px]">
          <span className="text-muted">On the way to qualify</span>
          <span className={clsx('font-semibold tabular-nums', me.qualified ? 'text-emerald-400' : 'text-earn-300')}>
            {short(c, Math.min(me.total, mark))} / {short(c, mark)}{c.metric === 'BOXES' ? ' boxes' : ''}
          </span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-300')}
            style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
          />
        </div>
      </div>

      {!done && (
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/[0.06] pt-3">
          <Figure label="If it ended now" value={prizeNow > 0 ? formatCurrency(prizeNow) : 'No prize yet'} tone={prizeNow > 0 ? 'text-emerald-400' : 'text-muted'} />
          <Figure label="Leader's total" value={unit(c.leaderTotal)} />
          <Figure label="Today" value={me.today > 0 ? unit(me.today) : '—'} />
          <Figure label="Waiting approval" value={me.waiting > 0 ? unit(me.waiting) : '—'} tone={me.waiting > 0 ? 'text-amber-300' : 'text-muted'} />
        </div>
      )}
      {!done && me.waiting > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-muted">
          <Hourglass className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
          Your settles waiting for ZELab count once approved, on the day you sent them.
        </p>
      )}
    </section>
  );
}

// ── The prizes, and who holds each one (the winners, once it is over) ──
function Prizes({ c }) {
  const done = c.phase === 'COMPLETED';
  const upcoming = c.phase === 'UPCOMING';
  const holder = (pos) => {
    if (upcoming) return { text: 'Could be you', cls: 'text-white/55' };
    const r = (c.leaderboard || []).find((x) => x.rank === pos && x.qualified);
    if (r) return { text: r.isMe ? 'You' : r.label, cls: r.isMe ? 'font-semibold text-earn-200' : 'font-medium text-foreground/90' };
    return { text: done ? 'Not won' : 'Still open', cls: 'text-faint' };
  };
  const sorted = [...c.prizes].sort((a, b) => a.position - b.position);
  const order = sorted.length === 3 ? [sorted[1], sorted[0], sorted[2]] : sorted;
  return (
    <section>
      <SectionTitle title={done ? 'Winners' : 'Prizes'} note={`${formatCurrency(c.pool)} in total`} />
      <ol className={clsx('grid items-end gap-2', order.length >= 3 ? 'grid-cols-3' : order.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {order.map((p) => {
          const h = holder(p.position);
          const first = p.position === 1;
          return (
            <li key={p.position} className={clsx('flex min-w-0 flex-col items-center rounded-2xl px-2 text-center ring-1',
              first ? 'bg-gradient-to-b from-earn-500/25 to-earn-500/[0.04] pb-4 pt-5 ring-earn-400/40' : 'bg-white/[0.045] pb-3 pt-4 ring-white/10')}>
              <span className={clsx('grid place-items-center rounded-full font-bold text-[#1a1208] shadow-[0_4px_14px_-4px_rgba(0,0,0,0.8)]', first ? 'h-11 w-11 text-base' : 'h-9 w-9 text-sm')}
                style={{ background: MEDAL[p.position] || 'rgba(255,255,255,0.2)' }}>
                {first ? <Crown className="h-5 w-5" aria-label="1" /> : p.position}
              </span>
              <p className="mt-2 text-[11px] text-white/55">{placeOf(p.position)} place</p>
              <p className={clsx('mt-0.5 font-bold leading-tight tabular-nums text-foreground', first ? 'text-xl' : 'text-[17px]')}>
                <span className="mr-0.5 text-[10px] font-medium text-faint">TSh</span>{formatNumber(p.amount)}
              </p>
              <p className={clsx('mt-2 w-full truncate text-[11.5px]', h.cls)}>{h.text}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 px-1 text-[11.5px] leading-snug text-faint">
        Only reps who qualify can win. If fewer than {c.prizes.length} qualify, only those places are paid.
      </p>
    </section>
  );
}

// ── The whole race, by name, with the qualify line drawn where it falls ──
function Leaderboard({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const done = c.phase === 'COMPLETED';
  const rows = c.leaderboard;
  const lastQualified = rows.reduce((at, r, i) => (r.qualified ? i : at), -1);
  const showLine = lastQualified < rows.length - 1;
  const line = (
    <li key="line" className="flex items-center gap-2 bg-earn-500/[0.05] px-3.5 py-1.5 text-[10.5px] text-earn-200/85">
      <span className="h-px flex-1 border-t border-dashed border-earn-400/40" aria-hidden="true" />
      {lastQualified < 0 ? 'Nobody has qualified yet' : 'Qualify line'} · {qualifyWords(c.thresholdRule).toLowerCase()} {unit(c.threshold)}
      <span className="h-px flex-1 border-t border-dashed border-earn-400/40" aria-hidden="true" />
    </li>
  );
  return (
    <section>
      <SectionTitle title={done ? 'Final standings' : 'Leaderboard'} note={`${c.participants} reps taking part`} />
      <ol className="glass-list divide-y divide-white/[0.06]">
        {showLine && lastQualified < 0 && line}
        {rows.flatMap((r, i) => {
          const medal = r.qualified && r.rank <= 3 ? MEDAL[r.rank] : null;
          return [
            <li key={`${r.rank}-${r.label}`} className={clsx('flex items-center gap-3 px-3.5 py-2.5', r.isMe && 'bg-earn-500/[0.08]')} aria-current={r.isMe ? 'true' : undefined}>
              <span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums', medal ? 'text-[#1a1208]' : 'bg-white/[0.06] text-muted')}
                style={medal ? { background: medal } : undefined}>{r.rank}</span>
              <span className={clsx('min-w-0 flex-1 truncate text-sm', r.isMe ? 'font-semibold text-foreground' : 'text-foreground/85')}>
                {r.label}{r.isMe && <span className="ml-1.5 rounded-full bg-earn-500/20 px-1.5 py-px text-[10px] font-semibold text-earn-200">You</span>}
              </span>
              {r.qualified && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="qualified" />}
              <span className="w-24 shrink-0 text-right">
                <span className="block text-sm font-semibold tabular-nums text-foreground">{unit(r.total)}</span>
                {r.prize > 0 && <span className="block text-[10.5px] tabular-nums text-emerald-400">{formatCurrency(r.prize)}</span>}
              </span>
            </li>,
            ...(showLine && i === lastQualified ? [line] : []),
          ];
        })}
      </ol>
    </section>
  );
}

// ── The rep's own days ──
function MyDays({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const max = Math.max(1, ...c.days.map((d) => d.total));
  const sold = c.days.reduce((s, d) => s + d.total, 0);
  const best = c.days.reduce((b, d) => (d.total > (b?.total || 0) ? d : b), null);
  const note = best ? `Best day: ${dayLabel(best.day)} · ${unit(best.total)}` : 'Nothing counted yet';

  if (c.days.length > 10) {
    return (
      <section>
        <SectionTitle title="Your days" note={note} />
        <ul className="glass-list divide-y divide-white/[0.06]">
          {c.days.map((d) => (
            <li key={d.day} className={clsx('flex items-center gap-3 px-3.5 py-2', d.future && 'opacity-45')}>
              <span className="w-24 shrink-0 text-xs text-muted">{d.day === c.today ? <span className="font-semibold text-foreground">Today</span> : dayLabel(d.day)}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                <span className="block h-full rounded-full bg-gradient-to-r from-earn-500 to-earn-300" style={{ width: `${(d.total / max) * 100}%` }} />
              </span>
              <span className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground">{d.total > 0 ? unit(d.total) : '—'}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const H = 96;
  return (
    <section>
      <SectionTitle title="Your days" note={note} />
      <div className="glass-list px-3 pb-3 pt-4">
        <div className="flex items-end gap-1.5" style={{ height: H + 18 }}>
          {c.days.map((d) => {
            const today = d.day === c.today;
            const h = d.future ? 6 : d.total > 0 ? Math.max(6, (d.total / max) * H) : 3;
            return (
              <div key={d.day} className="flex flex-1 flex-col items-center justify-end">
                <span className={clsx('mb-1 text-[10.5px] font-semibold tabular-nums', today ? 'text-earn-200' : 'text-foreground/85')}>{d.total > 0 ? short(c, d.total) : ''}</span>
                <span
                  className={clsx('w-full max-w-[34px] rounded-t-md',
                    d.future ? 'border border-dashed border-white/15'
                      : d.total > 0 ? (today ? 'bg-gradient-to-t from-earn-500 to-earn-200' : 'bg-gradient-to-t from-earn-600/80 to-earn-400/80')
                        : 'bg-white/10')}
                  style={{ height: h }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1.5 border-t border-white/[0.06] pt-1.5">
          {c.days.map((d) => {
            const { wd, n } = dayParts(d.day);
            const today = d.day === c.today;
            return (
              <span key={d.day} className={clsx('flex-1 text-center text-[10px] leading-tight', today ? 'font-semibold text-earn-200' : 'text-faint')}>
                {today ? 'Today' : wd}<br />{n}
              </span>
            );
          })}
        </div>
        <p className="mt-2.5 text-center text-[11.5px] text-muted">{sold > 0 ? `${unit(sold)} counted so far` : 'Your approved settles show here, day by day.'}</p>
      </div>
    </section>
  );
}

// ── How it works, in plain words ──
function HowItWorks({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const what = c.metric === 'BOXES' ? 'boxes' : 'sales';
  const prizes = [...c.prizes].sort((a, b) => a.position - b.position);
  const endText = new Date(c.endsAt).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false });
  const steps = [
    ['Sell and settle as usual', 'Nothing new to do. Every settle you send to ZELab during the competition can count.'],
    ['ZELab approves your settle', `Its ${what} join your total on the day you sent it — even when the approval comes later.`],
    [c.thresholdRule === 'GT' ? `Pass ${unit(c.threshold)}` : `Reach ${unit(c.threshold)}`,
      c.thresholdRule === 'GT'
        ? `Sell more than ${unit(c.threshold)} over the whole competition to qualify (${unit(qualifyMark(c))} or more). Exactly ${unit(c.threshold)} does not qualify.`
        : `Sell at least ${unit(c.threshold)} over the whole competition to qualify.`],
    [`The top ${prizes.length} win`, `When it ends, the top ${prizes.length} qualified reps win ${prizes.map((p) => formatCurrency(p.amount)).join(', ')}.`],
  ];
  const counts = [
    'Settles ZELab approves',
    `Settles you send between ${windowText(c.startsAt, c.endsAt)}`,
    'A settle sent before the end and approved after it',
  ];
  const notCounts = [
    `Requests, and ${what === 'boxes' ? 'boxes' : 'stock'} you hold but have not settled`,
    'Settles still waiting — until ZELab approves them',
    'Rejected settles, and sales later cancelled or returned',
  ];
  const good = [
    [Clock, 'Time', `All times are Dar es Salaam time. It ends ${endText}.`],
    [Scale, 'Equal totals', c.tieBreak],
    [Users, 'Everyone can see', 'Every rep taking part sees the names and totals on the leaderboard.'],
    [Wallet, 'Prizes', 'Paid once by ZELab after the end, when every settle is checked. Your commission does not change.'],
  ];
  return (
    <section className="space-y-3">
      <SectionTitle title="How it works" />
      <ol className="glass-list divide-y divide-white/[0.06]">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3 px-3.5 py-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-earn-500/20 text-xs font-bold text-earn-200 ring-1 ring-earn-400/30">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{t}</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{d}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="glass-list px-3.5 py-3">
          <p className="text-[13px] font-semibold text-emerald-300">Counts</p>
          <ul className="mt-2 space-y-1.5">
            {counts.map((t) => <li key={t} className="flex items-start gap-2 text-[12.5px] leading-snug text-foreground/90"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />{t}</li>)}
          </ul>
        </div>
        <div className="glass-list px-3.5 py-3">
          <p className="text-[13px] font-semibold text-rose-300">Does not count</p>
          <ul className="mt-2 space-y-1.5">
            {notCounts.map((t) => <li key={t} className="flex items-start gap-2 text-[12.5px] leading-snug text-foreground/90"><X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />{t}</li>)}
          </ul>
        </div>
      </div>
      <dl className="glass-list divide-y divide-white/[0.06]">
        {good.map(([Icon, k, v]) => (
          <div key={k} className="flex gap-3 px-3.5 py-2.5">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11.5px] font-medium text-muted">{k}</dt>
              <dd className="mt-0.5 text-[12.5px] leading-snug text-foreground/90">{v}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function RepCompetition() {
  const [params, setParams] = useSearchParams();
  const listQ = useQuery({ ...pageQueries.competitionsMine(), refetchInterval: STEADY });
  const list = listQ.data || [];
  const current = list.find((x) => x.id === params.get('c')) || pickCurrent(list);
  const oneQ = useQuery({ ...pageQueries.competitionMine(current?.id), enabled: !!current, refetchInterval: LIVE });
  const now = useNow(1000);

  if (listQ.isLoading) return <PageSpinner />;
  if (listQ.isError && !listQ.data) return <LoadError what="the competition" onRetry={listQ.refetch} />;
  if (!current) {
    return (
      <div>
        <PageHeader title="Competition" />
        <EmptyState icon={Trophy} title="No competition right now" message="When ZELab starts a sales competition you take part in, it shows here." />
      </div>
    );
  }
  const c = oneQ.data;
  const started = c && c.phase !== 'UPCOMING';

  return (
    <div>
      {list.length > 1 && (
        <div className="mb-3">
          <PageTabs tabs={list.map((x) => [x.id, x.name])} value={current.id} onChange={(id) => setParams({ c: id }, { replace: true })} />
        </div>
      )}
      {oneQ.isLoading && <PageSpinner />}
      {oneQ.isError && !c && <LoadError what="the competition" onRetry={oneQ.refetch} />}
      {c && (
        <div className="space-y-5">
          <Hero c={c} now={now} />
          {started && c.me && <Standing c={c} />}
          <Prizes c={c} />
          {started && <Leaderboard c={c} />}
          {started && <MyDays c={c} />}
          <HowItWorks c={c} />
        </div>
      )}
    </div>
  );
}
