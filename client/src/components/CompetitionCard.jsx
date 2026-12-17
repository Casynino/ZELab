import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Trophy, ChevronsRight, Gift } from 'lucide-react';
import { pageQueries } from '@/lib/pageQueries';
import { STEADY } from '@/lib/polling';
import { formatCurrency, formatNumber } from '@/lib/format';
import { countdownText, pickCurrent, qualifyPct, qualifyWords } from '@/lib/competition';
import { FestiveArt, isFestive } from '@/components/CompetitionArt';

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

// The rep's Home: one card while a competition is coming, running or just finished (Sales competitions,
// 18 Dec 2026), in the competition's own red banner; a Christmas one hangs its baubles in the corner. Once it
// is over it names the winners to everybody. Nothing at all when there is none. Taps open the competition page.
export default function CompetitionCard({ onOpen }) {
  const { data } = useQuery({ ...pageQueries.competitionsMine(), refetchInterval: STEADY });
  const now = useNow(30_000);
  const c = pickCurrent((data || []).filter((x) => x.recent));
  if (!c) return null;
  const me = c.me || { rank: null, total: 0, qualified: false, toQualify: null };
  const unit = (n) => amountOf(c.metric, n);
  const live = c.phase === 'LIVE';
  const festive = isFestive(c);

  let big;
  let hint;
  let side = null;
  if (c.phase === 'UPCOMING') {
    big = <span className="text-[17px] font-bold tabular-nums text-white">Starts in {countdownText(new Date(c.startsAt) - now, { seconds: false })}</span>;
    hint = `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} qualifies · ${formatCurrency(c.pool)} in prizes`;
  } else if (c.phase === 'COMPLETED') {
    const won = me.prize > 0;
    big = won
      ? <span className="text-[17px] font-bold text-white">You won <span className="tabular-nums text-earn-200">{formatCurrency(me.prize)}</span></span>
      : <span className="text-[17px] font-bold text-white">You finished #{me.rank}</span>;
    const winners = (c.winners || []).map((w) => `${w.rank}. ${w.name}`).join(' · ');
    hint = won ? (me.paid ? `${PLACE_WORD[me.rank - 1] || `#${me.rank}`} place · paid` : `${PLACE_WORD[me.rank - 1] || `#${me.rank}`} place · ZELab will pay you`)
      : winners ? `Winners: ${winners}` : 'Nobody qualified this time';
  } else {
    big = (
      <span className="inline-flex items-baseline gap-1.5">
        <span className="text-[26px] font-bold leading-none tabular-nums text-earn-200">#{me.rank}</span>
        <span className="text-[11px] font-medium text-white/50">of {c.participants}</span>
        <span className="ml-2 text-[15px] font-semibold tabular-nums text-white">{unit(me.total)}</span>
      </span>
    );
    hint = !me.qualified
      ? `${unit(me.toQualify)} more to qualify`
      : me.rank === 1 ? (me.leadBy > 0 ? `Leading by ${unit(me.leadBy)}` : 'You are first')
        : `Qualified · ${unit(me.toOvertake)} to pass #${me.rank - 1}`;
    side = live
      ? <span className="shrink-0 text-[11px] tabular-nums text-white/60">ends in {countdownText(new Date(c.endsAt) - now, { seconds: false })}</span>
      : <span className="shrink-0 text-[11px] text-amber-300">checking results</span>;
  }

  return (
    <button type="button" onClick={onOpen} className="comp-hero comp-hero--card block w-full px-3.5 pb-3 pt-3 text-left" aria-label={`${c.name}: open the competition`}>
      {festive
        ? <FestiveArt small className="absolute right-2 top-0 w-[92px]" />
        : <Trophy className="pointer-events-none absolute -right-2 -top-2 h-20 w-20 text-white/[0.06]" aria-hidden="true" />}
      <div className="relative">
        <p className="flex max-w-[72%] items-center gap-1.5 text-[12px] font-medium text-white/75">
          {festive ? <Gift className="h-3.5 w-3.5 shrink-0 text-earn-200" aria-hidden="true" /> : <Trophy className="h-3.5 w-3.5 shrink-0 text-earn-200" aria-hidden="true" />}
          <span className="truncate">{c.name}</span>
        </p>
        <div className="mt-2 max-w-[72%]">{big}</div>
        {(live || c.phase === 'CLOSING') && (
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-black/30">
            <div
              className={clsx('h-full rounded-full transition-[width] duration-700 ease-out', me.qualified ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-earn-500 to-earn-200')}
              style={{ width: `${qualifyPct(c.threshold, c.thresholdRule, me.total)}%` }}
            />
          </div>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className={clsx('min-w-0 truncate text-[11.5px] leading-tight', me.qualified && c.phase !== 'COMPLETED' ? 'text-emerald-300' : 'text-white/65')}>{hint}</p>
          <span className="flex shrink-0 items-center gap-1">
            {side}
            <ChevronsRight className="wallet-nudge h-3.5 w-3.5 text-white/50" strokeWidth={2.4} aria-hidden="true" />
          </span>
        </div>
      </div>
    </button>
  );
}

const PLACE_WORD = ['1st', '2nd', '3rd', '4th', '5th'];
