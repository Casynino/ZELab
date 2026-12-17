import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Trophy, Crown, Medal, Check, Hourglass } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { LIVE, STEADY } from '@/lib/polling';
import { formatCurrency } from '@/lib/format';
import { PHASES, countdownText, pickCurrent, qualifyPct, qualifyWords, windowText } from '@/lib/competition';
import { useNow, amountOf } from '@/components/CompetitionCard';
import { PageHeader, PageTabs, PageSpinner, EmptyState, LoadError } from '@/components/ui';

// A rep's sales competition (18 Dec 2026): where they stand, the race (everyone else by number only — the server
// sends nothing more about them), their own days, and the rules. Read only: nothing here changes a sale.

const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const dayLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function PhaseChip({ phase }) {
  const p = PHASES[phase] || PHASES.COMPLETED;
  return <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1', p.cls)}>{p.label}</span>;
}

function Figure({ label, value, tone = 'text-foreground' }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] text-faint">{label}</p>
      <p className={clsx('mt-0.5 truncate text-sm font-semibold tabular-nums', tone)}>{value}</p>
    </div>
  );
}

function Standing({ c, now }) {
  const me = c.me;
  const unit = (n) => amountOf(c.metric, n);
  const ends = new Date(c.endsAt) - now;
  const starts = new Date(c.startsAt) - now;
  const clock = c.phase === 'LIVE' ? `Ends in ${countdownText(ends)}`
    : c.phase === 'UPCOMING' ? `Starts in ${countdownText(starts)}`
      : c.phase === 'CLOSING' ? 'Ended · checking the last settles'
        : 'Final results';

  if (c.phase === 'UPCOMING') {
    return (
      <section className="stat-glass p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3"><PhaseChip phase={c.phase} /><span className="text-xs text-muted">{windowText(c.startsAt, c.endsAt)}</span></div>
        <p className="mt-4 text-[11px] text-faint">Starts in</p>
        <p className="mt-1 text-3xl font-bold tabular-nums text-foreground">{countdownText(starts)}</p>
        <p className="mt-3 text-sm text-muted">
          {qualifyWords(c.thresholdRule)} {unit(c.threshold)} over the whole competition qualifies. The top {c.prizes.length} qualified share {formatCurrency(c.pool)}.
        </p>
      </section>
    );
  }

  const done = c.phase === 'COMPLETED';
  const leader = me.rank === 1 && me.total > 0;
  const top3 = me.qualified && me.rank <= 3;
  return (
    // Neutral glass even for the leader: red on this app reads as money owed (Nino, 15 Nov 2026).
    <section className="stat-glass p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <PhaseChip phase={c.phase} />
        <span className={clsx('text-xs tabular-nums', c.phase === 'LIVE' ? 'text-foreground' : 'text-muted')}>{clock}</span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-4">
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

      {(leader || top3) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {leader && <span className="inline-flex items-center gap-1 rounded-full bg-earn-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-earn-200 ring-1 ring-earn-400/30"><Crown className="h-3 w-3" aria-hidden="true" />{done ? 'Winner' : 'Leader'}</span>}
          {top3 && !leader && <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-foreground ring-1 ring-white/15"><Medal className="h-3 w-3" aria-hidden="true" />Top 3</span>}
        </div>
      )}

      {done && me.prize > 0 && (
        <p className="mt-4 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-300 ring-1 ring-emerald-500/20">
          You won <span className="font-bold tabular-nums">{formatCurrency(me.prize)}</span> for {PLACE[me.rank - 1] || `#${me.rank}`} place. {me.paid ? 'It has been paid.' : 'ZELab will pay it to you.'}
        </p>
      )}

      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-3 text-[11px]">
          <span className="text-muted">To qualify: {qualifyWords(c.thresholdRule).toLowerCase()} {unit(c.threshold)}</span>
          <span className={clsx('font-semibold', me.qualified ? 'text-emerald-400' : 'text-earn-300')}>
            {me.qualified ? <span className="inline-flex items-center gap-1"><Check className="h-3 w-3" aria-hidden="true" />Qualified</span> : `${unit(me.toQualify)} to go`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-300')}
            style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
          />
        </div>
      </div>

      {!done && (
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-3">
          <Figure
            label={me.rank === 1 ? 'Your lead' : `To pass #${me.rank - 1}`}
            value={me.rank === 1 ? (me.leadBy != null ? unit(me.leadBy) : '—') : unit(me.toOvertake)}
            tone={me.rank === 1 ? 'text-emerald-400' : 'text-earn-300'}
          />
          <Figure label="Leader's total" value={unit(c.leaderTotal)} />
          <Figure label="Waiting approval" value={me.waiting > 0 ? unit(me.waiting) : '—'} tone={me.waiting > 0 ? 'text-amber-300' : 'text-muted'} />
        </div>
      )}
      {!done && me.waiting > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-muted">
          <Hourglass className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
          Settles waiting for ZELab count once approved, on the day you sent them.
        </p>
      )}
    </section>
  );
}

function Leaderboard({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const done = c.phase === 'COMPLETED';
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="text-base font-semibold text-foreground lg:text-sm">{done ? 'Final standings' : 'Leaderboard'}</h2>
        <span className="text-[11px] text-faint">Other reps are shown by number</span>
      </div>
      <ol className="glass-list divide-y divide-white/[0.06]">
        {c.leaderboard.map((r) => (
          <li key={`${r.rank}-${r.label}`} className={clsx('flex items-center gap-3 px-3.5 py-2.5', r.isMe && 'bg-white/[0.06]')} aria-current={r.isMe ? 'true' : undefined}>
            <span className={clsx(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
              r.rank <= 3 && r.qualified ? 'bg-earn-500/20 text-earn-200 ring-1 ring-earn-400/30' : 'bg-white/[0.06] text-muted',
            )}>{r.rank}</span>
            <span className={clsx('min-w-0 flex-1 truncate text-sm', r.isMe ? 'font-semibold text-foreground' : 'text-foreground/85')}>
              {r.label}{r.isMe && <span className="ml-1.5 text-[11px] font-medium text-earn-300">You</span>}
            </span>
            {r.qualified && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="qualified" />}
            <span className="w-24 shrink-0 text-right">
              <span className="block text-sm font-semibold tabular-nums text-foreground">{unit(r.total)}</span>
              {r.prize > 0 && <span className="block text-[10.5px] tabular-nums text-emerald-400">{formatCurrency(r.prize)}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MyDays({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const max = Math.max(1, ...c.days.map((d) => d.total));
  return (
    <section>
      <h2 className="mb-2 px-1 text-base font-semibold text-foreground lg:text-sm">Your days</h2>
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

function Rules({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  const rows = [
    ['When', `${windowText(c.startsAt, c.endsAt)} (Dar es Salaam time). One competition over all ${c.days.length} days.`],
    ['To qualify', `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} in total.${c.thresholdRule === 'GT' ? ` Exactly ${unit(c.threshold)} does not qualify.` : ''}`],
    ['Prizes', `${c.prizes.map((p) => `${PLACE[p.position - 1] || `#${p.position}`} ${formatCurrency(p.amount)}`).join(' · ')}. Paid once, after the end, to qualified reps only.`],
    ['What counts', `${c.metric === 'BOXES' ? 'Boxes' : 'Sales'} from settles ZELab approves, counted on the day you sent them. Requests, boxes not yet settled, and rejected or cancelled settles do not count.`],
    ['Equal totals', c.tieBreak],
  ];
  return (
    <section>
      <h2 className="mb-2 px-1 text-base font-semibold text-foreground lg:text-sm">Rules</h2>
      <dl className="glass-list divide-y divide-white/[0.06]">
        {rows.map(([k, v]) => (
          <div key={k} className="px-3.5 py-2.5">
            <dt className="text-[11px] text-faint">{k}</dt>
            <dd className="mt-0.5 text-[13px] leading-snug text-foreground/90">{v}</dd>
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
  const tabs = list.length > 1
    ? <PageTabs tabs={list.map((x) => [x.id, x.name])} value={current.id} onChange={(id) => setParams({ c: id }, { replace: true })} />
    : null;
  const c = oneQ.data;

  return (
    <div>
      <PageHeader title={current.name} subtitle={current.description || windowText(current.startsAt, current.endsAt)} tabs={tabs} />
      {oneQ.isLoading && <PageSpinner />}
      {oneQ.isError && !c && <LoadError what="the competition" onRetry={oneQ.refetch} />}
      {c && (
        <div className="space-y-5">
          <Standing c={c} now={now} />
          {c.phase !== 'UPCOMING' && <Leaderboard c={c} />}
          {c.phase !== 'UPCOMING' && <MyDays c={c} />}
          <Rules c={c} />
        </div>
      )}
    </div>
  );
}
