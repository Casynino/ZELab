import clsx from 'clsx';
import { ChevronsRight } from 'lucide-react';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { bonusRow, walletRow } from '@/lib/labels';

// The money on a Home row, big enough to read at a glance (Nino, 27 Nov 2026: "the numbers are not well
// visible"), with one small word after it; and the target, small and quiet, on the right. No "to go".
const Amount = ({ value, word, tone = 'text-foreground' }) => (
  <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
    <span className={clsx('text-[13.5px] font-semibold leading-none tabular-nums', tone)}>{value}</span>
    {word && <span className={clsx('text-[10.5px] font-medium leading-none', tone === 'text-foreground' ? 'text-muted' : tone)}>{word}</span>}
  </span>
);
const Target = ({ children }) => <span className="shrink-0 whitespace-nowrap text-[11px] leading-none tabular-nums text-muted">{children}</span>;

// A rep is running at two things at once — a withdrawal minimum and a bonus
// tier — and both ask the same question: how far along, how much is left, what
// it unlocks. One row type answers it for both, so they read as a pair rather
// than two unrelated widgets competing for the same screen.
// `pct` is the headline; `barPct` (when given) is the fill, for a track whose notches use another scale.
// `side`: what sits on the right of the bottom line (the target, small); `false` leaves it empty.
function Row({ label, pct, barPct, hint, reward, ready, readyLabel, markers = [], onClick, side }) {
  const width = Math.max(0, Math.min(100, pct || 0));
  const fill = barPct == null ? width : Math.max(0, Math.min(100, barPct));
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={clsx('active-card active-card--compact block', !onClick && 'pointer-events-none')}
    >
      {/* The share of the way there is the headline, not the money. A long
          currency string set large dominates the screen and reads as a wall;
          a percentage is one glance, and the amounts stay legible below it. */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        <span className="flex items-center gap-1.5">
          <span className={clsx(
            'text-xl font-bold leading-none tabular-nums',
            // Gold, not the brand red: red reads as money owed (Nino, 15 Nov 2026).
            ready ? 'text-emerald-400' : 'text-earn-300',
          )}>
            {Math.round(width)}<span className="text-xs font-semibold text-faint">%</span>
          </span>
          {/* The small moving arrow, as on the wallet card: the card opens (Nino, 27 Nov 2026). */}
          {onClick && <ChevronsRight className="wallet-nudge h-3.5 w-3.5 shrink-0 text-white/50" strokeWidth={2.4} aria-hidden="true" />}
        </span>
      </div>

      <div className="relative mt-2">
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={clsx(
              'h-full rounded-full transition-[width] duration-700 ease-out',
              ready
                ? 'bg-gradient-to-r from-emerald-500 to-emerald-300'
                : 'bg-gradient-to-r from-earn-500 to-earn-300',
            )}
            style={{ width: `${fill}%` }}
          />
        </div>
        {/* A notch per bonus tier, so the next milestone is visible on the track
            rather than buried on another page. */}
        {markers.map((m) => (
          <span
            key={m.at}
            className={clsx(
              'absolute top-1/2 h-2 w-[2px] -translate-y-1/2 rounded-full',
              m.passed ? 'bg-emerald-200/80' : 'bg-white/25',
            )}
            style={{ left: `calc(${Math.min(100, m.at)}% - 1px)` }}
          />
        ))}
      </div>

      <div className="mt-1.5 flex items-baseline justify-between gap-3">
        {/* It may carry a figure ("TSh 150,000 ready — or push on"), so it wraps rather than cutting it. */}
        <p className="min-w-0 text-[11px] leading-tight text-muted">
          {ready ? <span className="font-semibold text-emerald-400">{readyLabel}</span> : hint}
        </p>
        {side ?? (reward != null && (
          <span className="shrink-0 text-[11px] font-semibold leading-none tabular-nums text-emerald-400">
            {formatCurrency(reward)}
          </span>
        ))}
      </div>
    </Tag>
  );
}

// The wallet and the bonus, one soft card each.
// `forStaff`: the admin reading a rep's profile (the rep withdraws a reached bonus from his own wallet).
export default function ProgressRows({ commission, bonus, onOpenCommission, forStaff = false }) {
  const rows = [];

  const w = commission ? walletRow(commission) : null;
  if (w) {
    // A withdrawal waiting to be paid is already out of the balance (the Wallet card calls it Pending),
    // so it is named here too, or a rep who just asked for his money reads "TSh 0" (audit, 12 Nov 2026).
    const pending = w.pending > 0
      // One piece that never splits ('pending' was left alone on the next line at 390 px); the space before
      // it stays outside, so the whole piece can still move to the next line.
      ? <>{' '}<span className="whitespace-nowrap font-medium text-amber-300">· {formatCurrency(w.pending)} pending</span></>
      : null;
    rows.push(
      <Row
        key="commission"
        // "Commission" beside "Sales bonus" (Nino, 27 Nov 2026: see how much is in commission and how much in bonus).
        label="Earnings"
        pct={w.pct}
        // Ready: his balance, the money he can take out. Below the line: the minimum he is working towards.
        // Showing the minimum next to "Ready to withdraw" read as "I can withdraw TSh 250,000" (audit rep-app-4).
        ready={w.ready}
        // Ready: the money he can take out, big and green, and no minimum beside it — next to "ready" it read as
        // "I can withdraw TSh 250,000" (audit rep-app-4). A window the owner opened says until when.
        readyLabel={<><Amount value={formatCurrency(w.avail)} word={w.windowUntil ? `open until ${formatDateTime(w.windowUntil)}` : 'ready'} tone="text-emerald-400" />{pending}</>}
        side={w.ready ? false : <Target>of {formatCurrency(w.min)}</Target>}
        // Below zero (fines above earnings) the real balance, in rose, as on the Wallet — never "TSh 0".
        hint={w.negative
          ? <><Amount value={formatCurrency(w.balance)} word={w.fromFines ? 'overdue fines' : 'paid off by new commission'} tone="text-rose-300" />{pending}</>
          : <><Amount value={formatCurrency(w.avail)} />{pending}</>}
        onClick={onOpenCommission}
      />,
    );
  }

  // Naming the shortfall only helps once it is small. Far out it reads as a
  // mountain — "6,329,500 more" is discouraging where "3,670,500 of 10,000,000"
  // is the same fact told as ground covered — so the gap appears near the line,
  // which is exactly where it becomes the encouraging number.
  // A reached bonus is shown as that bonus, whole (what his wallet holds, 100%), not the next tier's
  // percentage and amount beside it (audit, 12 Nov 2026). Since 14 Nov 2026 it is in his wallet and he
  // withdraws it himself from the Wallet, or keeps selling for the bigger total.
  const b = bonusRow(bonus);
  if (b) {
    const { aim } = b;
    // A bonus withdrawal not yet paid, named like the wallet's own pending (one piece that never splits).
    const waiting = b.waiting > 0
      ? <>{' '}<span className="whitespace-nowrap font-medium text-amber-300">· {formatCurrency(b.waiting)} pending</span></>
      : null;
    rows.push(
      <Row
        key="bonus"
        // "Earnings" and "Bonus" (Nino, 27 Nov 2026).
        label="Bonus"
        pct={b.pct}
        barPct={b.barPct}
        ready={b.ready}
        // The bonus in hand, big and green, the word "ready"; the target small on the right (27 Nov 2026).
        readyLabel={<><Amount value={formatCurrency(b.reward)} word="ready" tone="text-emerald-400" />{waiting}</>}
        // After the unlock: of the top bonus (516,500 of 1,000,000). Before it: of the sales to reach (9,407,500 sold
        // of 10,000,000).
        side={b.ready ? false : <Target>of {formatCurrency(b.banked > 0 ? b.reward : aim.target)}</Target>}
        hint={b.banked > 0
          ? <><Amount value={formatCurrency(b.banked)} word="ready" tone="text-emerald-400" />{waiting}</>
          // Before the first bonus: what he has sold towards it (its own count: a tier added later counts only
          // from its start, audit money-flows-1).
          : <><Amount value={formatCurrency(aim.sales ?? bonus.sales)} word="sold" />{waiting}</>}
        markers={b.markers}
        onClick={onOpenCommission}
      />,
    );
  }

  if (!rows.length) return null;

  return (
    // One soft card per goal (the same look as the active orders), not one box with a line through it.
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.key}>{row}</div>
      ))}
    </div>
  );
}
