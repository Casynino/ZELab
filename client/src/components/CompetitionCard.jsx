import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Trophy, ChevronsRight, Gift } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { isFestive, pickCurrent, qualifyPct, qualifyWords } from '@/lib/competition';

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

  // The time left, short: "6d 22h", "5h 32m", "14m" — never cut off on a small phone.
  const short = (ms) => {
    const t = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(t / 1440); const h = Math.floor((t % 1440) / 60); const m = t % 60;
    return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  // Laid out like the Earnings and Bonus cards: the name on top, then one figure in bold with a few words beside
  // it on the left and the time on the right. Words wrap instead of being cut (Nino, 18 Dec 2026).
  let value; let note = null; let noteTone = 'text-muted'; let valueTone = 'text-foreground'; let right = null; let rightTone = 'text-faint'; let foot = null;
  if (c.phase === 'UPCOMING') {
    value = formatCurrency(firstPrize(c)); valueTone = 'text-earn-300'; note = '1st prize';
    right = `starts in ${short(new Date(c.startsAt) - now)}`;
    foot = `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} to qualify · the top ${c.prizes?.length || 3} win`;
  } else if (done) {
    if (me.prize > 0) {
      value = formatCurrency(me.prize); valueTone = 'text-emerald-400'; note = me.paid ? 'you won · paid' : 'you won'; noteTone = 'text-emerald-400/80';
    } else {
      value = unit(me.total); note = me.rank ? `you finished ${PLACE_WORD[me.rank - 1] || `#${me.rank}`}` : null;
    }
    const winners = (c.winners || []).map((w) => `${w.rank}. ${w.name}`).join(' · ');
    foot = winners ? `Winners: ${winners}` : 'Nobody qualified this time';
  } else {
    value = unit(me.total);
    note = !me.qualified ? `${unit(me.toQualify)} to qualify`
      : me.rank === 1 ? (me.leadBy > 0 ? `qualified · ahead by ${unit(me.leadBy)}` : 'qualified · first')
        : `qualified · ${unit(me.toOvertake)} to pass #${me.rank - 1}`;
    noteTone = me.qualified ? 'text-emerald-400' : 'text-earn-200';
    right = c.phase === 'LIVE' ? `ends in ${short(new Date(c.endsAt) - now)}` : 'checking results';
    if (c.phase === 'CLOSING') rightTone = 'text-amber-300';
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
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <p className="min-w-0 leading-snug">
          <span className={clsx('text-base font-bold tabular-nums', valueTone)}>{value}</span>
          {note && <span className={clsx('ml-1.5 text-xs font-medium', noteTone)}>{note}</span>}
        </p>
        {right && <span className={clsx('shrink-0 whitespace-nowrap text-xs tabular-nums', rightTone)}>{right}</span>}
      </div>
      {foot && <p className="mt-1 text-[11.5px] leading-snug text-faint">{foot}</p>}
    </button>
  );
}

const PLACE_WORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
// The 1st prize, not the total of all prizes: nobody wins the total, so showing it only confuses (Nino, 18 Dec 2026).
export const firstPrize = (c) => Number(([...(c.prizes || [])].sort((x, y) => x.position - y.position)[0] || {}).amount || 0);
