import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Trophy, Check, Gift } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { LIVE, STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { PHASES, countdownText, isFestive, pickCurrent, qualifyPct, qualifyWords } from '@/lib/competition';
import { useNow, amountOf } from '@/components/CompetitionCard';
import { PageHeader, PageTabs, PageSpinner, EmptyState, LoadError } from '@/components/ui';

// A rep's sales competition (18 Dec 2026). Only the key things, simply (Nino, the same night: "too detailed,
// overwhelming — focus on the key things", and no banner): a heading with the prize money and time left, where the rep
// stands, the three prizes and who holds them, the race by name, and four lines of rules. Read only: nothing here
// changes a sale. Every figure comes from the server.

const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const placeOf = (n) => PLACE[n - 1] || `#${n}`;
const MEDAL = {
  1: 'linear-gradient(145deg,#fff1c4,#e9c77b 45%,#a87a26)',
  2: 'linear-gradient(145deg,#ffffff,#cfd4dc 45%,#7d8591)',
  3: 'linear-gradient(145deg,#ffd9bd,#d08a5a 45%,#7c4423)',
};
const qualifyMark = (c) => (c.thresholdRule === 'GTE' ? Number(c.threshold) : Math.floor(Number(c.threshold)) + 1);
const endText = (c) => new Date(c.endsAt).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '').replace(' at ', ' ');

function Title({ children }) {
  return <h2 className="mb-2 px-1 text-base font-semibold text-foreground lg:text-sm">{children}</h2>;
}

// ── The heading: name, prize money, time left (no banner: Nino, 18 Dec 2026) ──
function Heading({ c, now }) {
  const p = PHASES[c.phase] || PHASES.COMPLETED;
  const clock = c.phase === 'LIVE' ? `Ends in ${countdownText(new Date(c.endsAt) - now)}`
    : c.phase === 'UPCOMING' ? `Starts in ${countdownText(new Date(c.startsAt) - now)}`
      : c.phase === 'CLOSING' ? 'Ended — checking the last settles'
        : `Ended ${endText(c)}`;
  return (
    <header className="px-1">
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-lg font-bold leading-tight text-foreground sm:text-2xl">{c.name}</h1>
        <span className={clsx('mt-0.5 inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1', p.cls)}>{p.label}</span>
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-earn-300">
          {isFestive(c) ? <Gift className="h-3.5 w-3.5" aria-hidden="true" /> : <Trophy className="h-3.5 w-3.5" aria-hidden="true" />}
          {formatCurrency(c.pool)} in prizes
        </span>
        <span className="text-faint" aria-hidden="true">·</span>
        <span className={clsx('tabular-nums', c.phase === 'CLOSING' ? 'text-amber-300' : 'text-muted')}>{clock}</span>
      </p>
    </header>
  );
}

// ── Where the rep stands ──
function Standing({ c }) {
  const me = c.me;
  const unit = (n) => amountOf(c.metric, n);
  const done = c.phase === 'COMPLETED';
  const hint = done
    ? (me.prize > 0 ? `You won ${formatCurrency(me.prize)}${me.paid ? ' · paid' : ''}` : me.qualified ? 'You qualified' : 'Thank you for taking part')
    : !me.qualified ? `${unit(me.toQualify)} more to qualify`
      : me.rank === 1 ? (me.leadBy > 0 ? `Qualified · leading by ${unit(me.leadBy)}` : 'Qualified · in first place')
        : `Qualified · ${unit(me.toOvertake)} to pass ${placeOf(me.rank - 1)}`;
  const good = me.qualified || (done && me.prize > 0);
  return (
    <section className="stat-glass p-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] text-faint">{done ? 'You finished' : 'Your place'}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-4xl font-bold leading-none tabular-nums text-earn-300">#{me.rank}</span>
            <span className="text-sm text-faint">of {c.participants}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-faint">Your total</p>
          <p className="mt-1 text-2xl font-bold leading-none tabular-nums text-foreground">{unit(me.total)}</p>
        </div>
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-300')}
          style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
        />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3 text-[12.5px]">
        <span className={clsx('min-w-0 font-medium', good ? 'text-emerald-400' : 'text-earn-200')}>
          {good && <Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{hint}
        </span>
        <span className="shrink-0 tabular-nums text-faint">{formatNumber(Math.min(me.total, qualifyMark(c)))} / {formatNumber(qualifyMark(c))}</span>
      </div>
      {!done && me.waiting > 0 && (
        <p className="mt-1.5 text-[11.5px] text-amber-300/90">{unit(me.waiting)} waiting for approval — they count once approved.</p>
      )}
    </section>
  );
}

// ── The prizes, and who holds each one ──
function Prizes({ c }) {
  const done = c.phase === 'COMPLETED';
  const prizes = [...c.prizes].sort((a, b) => a.position - b.position);
  return (
    <section>
      <Title>{done ? 'Winners' : 'Prizes'}</Title>
      <ol className="glass-list grid divide-x divide-white/[0.06]" style={{ gridTemplateColumns: `repeat(${prizes.length}, minmax(0, 1fr))` }}>
        {prizes.map((p) => {
          const r = c.phase !== 'UPCOMING' && (c.leaderboard || []).find((x) => x.rank === p.position && x.qualified);
          return (
            <li key={p.position} className="flex min-w-0 flex-col items-center px-2 py-3 text-center">
              <span className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-[#1a1208]" style={{ background: MEDAL[p.position] || 'rgba(255,255,255,0.2)' }}>{p.position}</span>
              <p className="mt-1.5 text-[15px] font-bold tabular-nums text-foreground">{formatNumber(p.amount)}</p>
              <p className={clsx('mt-0.5 w-full truncate text-[11.5px]', r ? (r.isMe ? 'font-semibold text-earn-200' : 'text-foreground/80') : 'text-faint')}>
                {r ? (r.isMe ? 'You' : r.label) : done ? 'Not won' : '—'}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── The race, by name; a quiet line where qualifying starts ──
function Leaderboard({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const rows = c.leaderboard;
  const lastQualified = rows.reduce((at, r, i) => (r.qualified ? i : at), -1);
  const showLine = lastQualified < rows.length - 1;
  const line = (
    <li key="line" className="px-3.5 py-1 text-center text-[10.5px] text-faint">
      {qualifyWords(c.thresholdRule)} {unit(c.threshold)} qualifies
    </li>
  );
  return (
    <section>
      <Title>{c.phase === 'COMPLETED' ? 'Final standings' : 'Leaderboard'}</Title>
      <ol className="glass-list divide-y divide-white/[0.06]">
        {showLine && lastQualified < 0 && line}
        {rows.flatMap((r, i) => {
          const medal = r.qualified && r.rank <= 3 ? MEDAL[r.rank] : null;
          return [
            <li key={`${r.rank}-${r.label}`} className={clsx('flex items-center gap-3 px-3.5 py-2.5', r.isMe && 'bg-earn-500/[0.08]')} aria-current={r.isMe ? 'true' : undefined}>
              <span className={clsx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums', medal ? 'text-[#1a1208]' : 'bg-white/[0.06] text-muted')}
                style={medal ? { background: medal } : undefined}>{r.rank}</span>
              <span className={clsx('min-w-0 flex-1 truncate text-sm', r.isMe ? 'font-semibold text-foreground' : 'text-foreground/85')}>
                {r.label}{r.isMe && <span className="ml-1.5 text-[11px] font-medium text-earn-300">You</span>}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{unit(r.total)}</span>
            </li>,
            ...(showLine && i === lastQualified ? [line] : []),
          ];
        })}
      </ol>
    </section>
  );
}

// ── The rules, in four lines ──
function Rules({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const prizes = [...c.prizes].sort((a, b) => a.position - b.position);
  const lines = [
    `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} to qualify${c.thresholdRule === 'GT' ? ` — exactly ${formatNumber(c.threshold)} does not` : ''}.`,
    'Only approved settles count, on the day you send them.',
    `The top ${prizes.length} qualified win ${prizes.map((p) => formatNumber(p.amount)).join(' · ')}.`,
    `Ends ${endText(c)} (Dar es Salaam). Equal totals: whoever got there first.`,
  ];
  return (
    <section>
      <Title>Rules</Title>
      <ul className="glass-list space-y-2 px-3.5 py-3">
        {lines.map((t) => (
          <li key={t} className="flex items-start gap-2 text-[13px] leading-snug text-foreground/85">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-earn-400" aria-hidden="true" />{t}
          </li>
        ))}
      </ul>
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
          <Heading c={c} now={now} />
          {started && c.me && <Standing c={c} />}
          <Prizes c={c} />
          {started && <Leaderboard c={c} />}
          <Rules c={c} />
        </div>
      )}
    </div>
  );
}
