import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Trophy, ChevronsRight, Gift } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { countdownText, pickCurrent, qualifyPct, qualifyWords } from '@/lib/competition';
import { isFestive } from '@/components/CompetitionArt';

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
// 18 Dec 2026). The same soft glass and shape as the Earnings and Bonus cards above it (Nino: smaller, lighter,
// not the big red one); a gold gift marks a Christmas one. Once it is over it names the winners to everybody.
// Nothing at all when there is none. Taps open the competition page, where the festive banner lives.
export default function CompetitionCard({ onOpen }) {
  const { data } = useQuery({ ...pageQueries.competitionsMine(), refetchInterval: STEADY });
  const now = useNow(30_000);
  const c = pickCurrent((data || []).filter((x) => x.recent));
  if (!c) return null;
  const me = c.me || { rank: null, total: 0, qualified: false, toQualify: null };
  const unit = (n) => amountOf(c.metric, n);
  const Icon = isFestive(c) ? Gift : Trophy;
  const running = c.phase === 'LIVE' || c.phase === 'CLOSING';
  const done = c.phase === 'COMPLETED';

  let left;
  let right = null;
  if (c.phase === 'UPCOMING') {
    left = `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} qualifies · ${formatCurrency(c.pool)} in prizes`;
    right = `starts in ${countdownText(new Date(c.startsAt) - now, { seconds: false })}`;
  } else if (done) {
    const winners = (c.winners || []).map((w) => `${w.rank}. ${w.name}`).join(' · ');
    left = me.prize > 0
      ? `You won ${formatCurrency(me.prize)}${me.paid ? ' · paid' : ''}`
      : winners ? `Winners: ${winners}` : 'Nobody qualified this time';
  } else {
    const next = !me.qualified ? `${unit(me.toQualify)} more to qualify`
      : me.rank === 1 ? (me.leadBy > 0 ? `leading by ${unit(me.leadBy)}` : 'you are first')
        : `${unit(me.toOvertake)} to pass #${me.rank - 1}`;
    left = `${unit(me.total)} · ${next}`;
    right = c.phase === 'LIVE' ? `ends in ${countdownText(new Date(c.endsAt) - now, { seconds: false })}` : 'checking results';
  }

  return (
    <button type="button" onClick={onOpen} className="active-card active-card--compact block" aria-label={`${c.name}: open the competition`}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted">
          <Icon className="h-3.5 w-3.5 shrink-0 text-earn-300" aria-hidden="true" />
          <span className="truncate">{c.name}</span>
        </p>
        <span className="flex shrink-0 items-center gap-1.5">
          {me.rank && c.phase !== 'UPCOMING' && (
            <span className="text-xl font-bold leading-none tabular-nums text-earn-300">
              #{me.rank}<span className="text-xs font-semibold text-faint">/{c.participants}</span>
            </span>
          )}
          <ChevronsRight className="wallet-nudge h-3.5 w-3.5 shrink-0 text-white/50" strokeWidth={2.4} aria-hidden="true" />
        </span>
      </div>
      {running && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-300')}
            style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
          />
        </div>
      )}
      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[11.5px] leading-tight">
        <span className={clsx('min-w-0 truncate', me.qualified && !done ? 'text-emerald-400' : done && me.prize > 0 ? 'font-semibold text-emerald-400' : 'text-foreground/80')}>{left}</span>
        {right && <span className={clsx('shrink-0 tabular-nums', c.phase === 'CLOSING' ? 'text-amber-300' : 'text-faint')}>{right}</span>}
      </div>
    </button>
  );
}
