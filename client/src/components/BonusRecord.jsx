import clsx from 'clsx';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';

// A rep's sales bonus as the owner reads it (Nino, 14 Dec 2026: once a rep withdraws, the count starts again at
// zero and "I can't see anything"). The count restarts; the record does not. Every figure is the server's
// `record` (bonus.service recordOf): earned and paid since the first bonus, and each past round.

const num = (v) => Number(v) || 0;

// The bonus on one line of a rep's card: everything earned since the first bonus, then where it is now.
export function BonusLine({ b, className }) {
  if (!b) return null;
  const earned = num(b.record?.earned);
  const inWallet = num(b.wallet?.available);
  const requested = num(b.wallet?.pending);
  const pct = b.next ? num(b.next.progress) : null;
  const paid = num(b.record?.paid);
  const state = inWallet > 0
    ? <span className="text-emerald-300">{inWallet === earned ? 'in wallet' : `${formatCurrency(inWallet)} in wallet`}</span>
    : requested > 0
      ? <span className="text-amber-300">{requested === earned ? 'requested' : `${formatCurrency(requested)} requested`}</span>
      : <>
          {paid > 0 && <span>paid</span>}
          {pct != null && <span><b className="font-semibold tabular-nums text-sky-300">{pct}%</b> to {paid > 0 ? 'next' : 'first bonus'}</span>}
        </>;
  const detail = [
    `Bonus earned ${formatCurrency(earned)}`,
    paid > 0 ? `${formatCurrency(paid)} paid` : null,
    inWallet > 0 ? `${formatCurrency(inWallet)} in wallet` : null,
    requested > 0 ? `${formatCurrency(requested)} requested` : null,
    b.next ? `${formatCurrency(b.next.remaining)} more sales → ${formatCurrency(b.next.bonusAmount)}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <span className={clsx('flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11px] leading-[15px] text-muted', className)} title={detail}>
      <span className="whitespace-nowrap">
        Bonus{' '}
        <b className={clsx('font-semibold tabular-nums', earned > 0 ? 'text-foreground' : 'text-faint')}>{formatCurrency(earned)}</b>
      </span>
      <span className="flex items-baseline gap-x-2 whitespace-nowrap">{state}</span>
    </span>
  );
}

function Figure({ label, value, sub, tone }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-muted">{label}</dt>
      <dd className={clsx('mt-0.5 whitespace-nowrap text-[14px] font-semibold leading-tight tabular-nums', tone || 'text-foreground')}>{value}</dd>
      {sub && <dd className="mt-0.5 truncate text-[11px] text-faint">{sub}</dd>}
    </div>
  );
}

// The whole record: the four figures, the open count (`children`, when the page draws one), then every past
// bonus — what was sold for it, what it earned, the days it ran and when it was paid.
export default function BonusRecord({ b, children, narrow = false }) {
  if (!b) return null;
  const r = b.record || {};
  const past = r.past || [];
  const earned = num(r.earned);
  const paid = num(r.paid);
  const inWallet = num(b.wallet?.available);
  const requested = num(b.wallet?.pending);
  return (
    <>
      <dl className={clsx('grid grid-cols-2 gap-x-4 gap-y-3', !narrow && 'sm:grid-cols-4')}>
        <Figure label="Earned · all time" value={formatCurrency(earned)} tone={earned > 0 ? undefined : 'text-faint'} />
        <Figure
          label="Paid out"
          value={formatCurrency(paid)}
          tone={paid > 0 ? 'text-emerald-300' : 'text-faint'}
          sub={r.paidCount > 0 ? `${formatNumber(r.paidCount)} bonus${r.paidCount === 1 ? '' : 'es'} · last ${formatDate(r.lastPaidAt)}` : undefined}
        />
        <Figure label="In wallet" value={formatCurrency(inWallet)} tone={inWallet > 0 ? 'text-emerald-300' : 'text-faint'} />
        <Figure label="Requested" value={formatCurrency(requested)} tone={requested > 0 ? 'text-amber-300' : 'text-faint'} />
      </dl>
      {children}
      {past.length > 0 && (
        <div className="mt-4 border-t border-white/[0.06] pt-3">
          <p className="text-[11px] font-medium text-muted">Past bonuses</p>
          <ul className="divide-y divide-white/[0.06]">
            {past.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2.5 last:pb-0">
                <span className="min-w-0">
                  <span className="block text-[13px] text-foreground">
                    {p.sales > 0 ? <>Sold <span className="tabular-nums">{formatCurrency(p.sales)}</span></> : 'Sales bonus'}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-faint">
                    {p.from ? `${formatDate(p.from)} to ${formatDate(p.to)}` : `Asked ${formatDate(p.to)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={clsx('block whitespace-nowrap text-[14px] font-semibold tabular-nums', p.status === 'PAID' ? 'text-emerald-300' : 'text-amber-300')}>
                    {formatCurrency(p.amount)}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-faint">
                    {p.status === 'PAID' ? `${p.byHand ? 'Paid by hand' : 'Paid'} ${p.byHand ? formatDate(p.paidAt) : formatDateTime(p.paidAt)}` : 'Waiting for payment'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
