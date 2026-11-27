import clsx from 'clsx';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { bonusRow, walletRow } from '@/lib/labels';

// A rep is running at two things at once — a withdrawal minimum and a bonus
// tier — and both ask the same question: how far along, how much is left, what
// it unlocks. One row type answers it for both, so they read as a pair rather
// than two unrelated widgets competing for the same screen.
// `pct` is the headline; `barPct` (when given) is the fill, for a track whose notches use another scale.
function Row({ label, pct, barPct, hint, reward, ready, readyLabel, markers = [], onClick }) {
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
        <span className={clsx(
          'text-xl font-bold leading-none tabular-nums',
          // Gold, not the brand red: red reads as money owed (Nino, 15 Nov 2026).
          ready ? 'text-emerald-400' : 'text-earn-300',
        )}>
          {Math.round(width)}<span className="text-xs font-semibold text-faint">%</span>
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
        {reward != null && (
          <span className="shrink-0 text-[11px] font-semibold leading-none tabular-nums text-emerald-400">
            {formatCurrency(reward)}
          </span>
        )}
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
        label="Commission"
        pct={w.pct}
        // Ready: his balance, the money he can take out. Below the line: the minimum he is working towards.
        // Showing the minimum next to "Ready to withdraw" read as "I can withdraw TSh 250,000" (audit rep-app-4).
        reward={w.ready ? w.avail : w.min}
        ready={w.ready}
        // A window the owner opened lets him withdraw under the minimum, until a set time (as the Wallet says).
        readyLabel={<>{w.windowUntil ? `Withdrawal open until ${formatDateTime(w.windowUntil)}` : 'Ready to withdraw'}{pending}</>}
        // Below zero (fines above earnings) the real balance, in rose, as on the Wallet — never "TSh 0".
        hint={w.negative
          ? <><span className="font-medium text-rose-300">{formatCurrency(w.balance)} · {w.fromFines ? 'overdue fines' : 'paid off by new commission'}</span>{pending}</>
          // What he has, then how much more before he can withdraw (27 Nov 2026), always both.
          : <><span className="font-medium text-foreground/90">{formatCurrency(w.avail)}</span> · {formatCurrency(Math.max(0, w.min - w.avail))} to go{pending}</>}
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
        label="Sales bonus"
        pct={b.pct}
        barPct={b.barPct}
        reward={b.reward}
        ready={b.ready}
        readyLabel={forStaff
          ? 'In the wallet — the rep withdraws it'
          : <>{b.more ? 'In your wallet — withdraw it, or push on' : 'In your wallet — ready to withdraw'}{waiting}</>}
        hint={b.banked > 0
          // The first bonus is in his wallet and the next is still ahead: say the choice, in green (27 Nov 2026).
          // Short and plain (Nino, 27 Nov 2026): what is ready, then how much more to the top — the same shape as
          // the Commission row ("124,500 · 125,500 to go").
          ? <><span className="font-medium text-emerald-400">{formatCurrency(b.banked)} ready</span>
              {b.reward > b.banked && <> · {formatCurrency(b.reward - b.banked)} to go</>}</>
          // What he has sold towards the bonus, then how much more to unlock it (27 Nov 2026), always both.
          // The tier's own count: a tier added later counts only from its start (audit money-flows-1).
          : <><span className="font-medium text-foreground/90">{formatCurrency(aim.sales ?? bonus.sales)}</span> sold · {formatCurrency(aim.remaining)} to go{waiting}</>}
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
