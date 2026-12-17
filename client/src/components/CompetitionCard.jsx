import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Trophy, ChevronsRight } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { countdownText, pickCurrent, qualifyPct, qualifyWords } from '@/lib/competition';

// The clock, ticking every `ms` (a countdown that moves).
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

// "14 boxes" or "TSh 1,250,000", by what the competition counts.
export const amountOf = (metric, n) => (metric === 'BOXES'
  ? `${formatNumber(n)} ${Number(n) === 1 ? 'box' : 'boxes'}`
  : formatCurrency(n));

// The rep's Home: one small card while a competition is coming, running or just finished (Sales competitions,
// 18 Dec 2026). Nothing at all when there is none. Taps open the competition page.
export default function CompetitionCard({ onOpen }) {
  const { data } = useQuery({ ...pageQueries.competitionsMine(), refetchInterval: STEADY });
  const now = useNow(30_000);
  const c = pickCurrent((data || []).filter((x) => x.recent));
  if (!c) return null;
  const me = c.me || { rank: null, total: 0, qualified: false, toQualify: null };
  const unit = (n) => amountOf(c.metric, n);
  const live = c.phase === 'LIVE';

  let big;
  let side;
  let hint;
  if (c.phase === 'UPCOMING') {
    big = <span className="text-[15px] font-semibold text-foreground">Starts in {countdownText(new Date(c.startsAt) - now, { seconds: false })}</span>;
    hint = `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} qualifies · ${formatCurrency(c.pool)} in prizes`;
  } else if (c.phase === 'COMPLETED') {
    big = <span className="text-[15px] font-semibold text-foreground">You finished #{me.rank}</span>;
    side = me.prize > 0 ? <span className="text-[13px] font-semibold tabular-nums text-emerald-400">{formatCurrency(me.prize)}{me.paid ? ' · paid' : ''}</span> : null;
    hint = me.prize > 0 ? (me.paid ? 'Your prize has been paid.' : 'You won a prize — ZELab will pay it to you.') : `${unit(me.total)} · thank you for taking part`;
  } else {
    big = (
      <span className="inline-flex items-baseline gap-1.5">
        <span className="text-xl font-bold leading-none tabular-nums text-earn-300">#{me.rank}</span>
        <span className="text-[11px] font-medium text-faint">of {c.participants}</span>
        <span className="ml-1.5 text-[13.5px] font-semibold tabular-nums text-foreground">{unit(me.total)}</span>
      </span>
    );
    side = live
      ? <span className="text-[11px] tabular-nums text-muted">ends in {countdownText(new Date(c.endsAt) - now, { seconds: false })}</span>
      : <span className="text-[11px] text-amber-300">checking results</span>;
    hint = !me.qualified
      ? `${unit(me.toQualify)} more to qualify`
      : me.rank === 1 ? (me.leadBy > 0 ? `Leading by ${unit(me.leadBy)}` : 'You are first')
        : `Qualified · ${unit(me.toOvertake)} to pass #${me.rank - 1}`;
  }

  return (
    <button type="button" onClick={onOpen} className="active-card active-card--compact block" aria-label={`${c.name}: open the competition`}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted">
          <Trophy className="h-3.5 w-3.5 shrink-0 text-earn-300" aria-hidden="true" />
          <span className="truncate">{c.name}</span>
        </p>
        <ChevronsRight className="wallet-nudge h-3.5 w-3.5 shrink-0 text-white/50" strokeWidth={2.4} aria-hidden="true" />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        {big}
        {side}
      </div>
      {(live || c.phase === 'CLOSING') && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-300')}
            style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
          />
        </div>
      )}
      <p className={clsx('mt-1.5 text-[11px] leading-tight', me.qualified && c.phase !== 'COMPLETED' ? 'text-emerald-400' : 'text-muted')}>{hint}</p>
    </button>
  );
}
