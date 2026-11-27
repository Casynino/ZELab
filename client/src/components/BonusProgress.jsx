import clsx from 'clsx';
import { formatCurrency, formatDate } from '@/lib/format';
import { EARN_LIGHT, earnA } from '@/lib/brand';
import { Ring } from '@/components/Ring';

// The sales bonuses as small rings, one for each (Nino, 11 Nov 2026: "there are two bonuses, so the pie
// chart should be nice and small, but show all the percentages"). Each ring has its own percentage in the
// middle, the bonus it pays under it and the sales it needs. One quiet line says how much is left for the
// next one. The old extras — a big ring, bars, repeated percentages, a footnote — are gone.
// Since 14 Nov 2026 a reached bonus goes INTO HIS WALLET (owner's rule): the amounts under the rings are
// each tier's total for the cycle (500,000 at 10M, 1,000,000 in all at 15M), and the money words come from
// the server's `wallet`, never from the rings.
const GREEN = '#34d399';

// Past bonus cycles (audit money-flows-10): every bonus withdrawal paid from the wallet, and the bonuses
// paid by hand before the wallet existed. Each one ended a cycle and started the count again at 0%.
// Plain rows on the page, like "My withdrawals".
export function PaidBonuses({ items, history }) {
  const rows = [
    ...(history || []).filter((h) => h.status === 'PAID').map((h) => ({
      id: h.id,
      amount: h.amount,
      paidAt: h.paidAt || h.decidedAt || h.requestedAt,
      // What he had sold for it (the % rule tops one row up past its tier), else the tier's target.
      target: (h.credits || []).reduce((m, c) => Math.max(m, Number(c.sales) || Number(c.target) || 0), 0),
    })),
    ...(items || []),
  ].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  if (!rows.length) return null;
  return (
    <section className="mt-9 px-1">
      <h3 className="text-sm font-semibold text-foreground">Paid to you</h3>
      <p className="mt-0.5 text-xs text-muted">Each bonus paid started your bonus count again from zero.</p>
      <ul className="mt-2 divide-y divide-white/[0.06]">
        {rows.map((a) => (
          <li key={a.id} className="flex items-baseline justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-[13px] text-foreground">Paid {formatDate(a.paidAt)}</span>
              {a.target > 0 && <span className="block text-[11px] text-faint">For selling {formatCurrency(a.target)}</span>}
            </span>
            <span className="shrink-0 whitespace-nowrap text-[14px] font-semibold tabular-nums text-emerald-300">{formatCurrency(a.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Where his bonus money is: in the wallet, waiting for payment, withdrawn — three small figures, the way the
// wallet card shows its own, and one plain sentence about what he can do. Nothing to show, nothing drawn.
function BonusWallet({ p, said = false }) {
  const w = p.wallet || {};
  const inWallet = Number(w.available) || 0;
  const pending = Number(w.pending) || 0;
  const paid = Number(w.paid) || 0;
  if (!(inWallet > 0 || pending > 0 || paid > 0)) return null;
  const next = p.next;
  // `said`: the amount is already written under the ring (the % rule), so it is not repeated here, and a figure
  // of nothing is left out (Nino, 27 Nov 2026: "repeating for no reason").
  const figs = [
    !said && { label: 'In your wallet', value: inWallet, tone: inWallet > 0 ? 'text-emerald-300' : 'text-foreground/85' },
    (!said || pending > 0) && { label: 'Waiting for payment', value: pending, tone: pending > 0 ? 'text-amber-300' : 'text-foreground/85' },
    (!said || paid > 0) && { label: 'Withdrawn', value: paid, tone: 'text-foreground/85' },
  ].filter(Boolean);
  return (
    <>
      {figs.length > 0 && <dl className="mt-7 grid gap-x-3 text-center" style={{ gridTemplateColumns: `repeat(${figs.length}, minmax(0, 1fr))` }}>
        {figs.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-[10px] leading-tight text-faint">{f.label}</dt>
            <dd className={clsx('mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums', f.tone)}>{formatCurrency(f.value)}</dd>
          </div>
        ))}
      </dl>}
      <p className={clsx('text-center leading-snug [text-wrap:pretty]', said ? 'mt-5 text-[11px] text-faint' : 'mt-3 text-xs text-muted')}>
        {inWallet > 0
          ? (next && !p.frozen
            ? <>Withdrawing starts your count again from zero.</>
            : <>Withdraw it from your wallet whenever you are ready. Withdrawing starts your bonus count again from zero.</>)
          : pending > 0
            ? <>Your bonus withdrawal is waiting for payment. Your count started again from zero when you asked for it{p.claimable ? '; a bonus reached since then goes into your wallet once it is paid' : ''}.</>
            : null}
      </p>
    </>
  );
}

// Gold, not the house red: a bonus is money earned, and red reads as money owed (Nino, 15 Nov 2026; audit
// ui-re04). The bonus being worked towards is full gold, a later one paler; a reached one stays green.
const NOW_RING = EARN_LIGHT;
const LATER_RING = earnA(0.45);

export default function BonusProgress({ p }) {
  // A tier switched off after a bonus was credited: no rings to draw, but the money is still his.
  if (!p?.configured || !p.tiers?.length) return p?.wallet ? <div className="px-1 pt-2"><BonusWallet p={p} /></div> : null;

  const next = p.next;
  // A bonus already in his wallet, with a bigger one ahead (Nino, 27 Nov 2026): its ring is done, so only the
  // rings still to reach are drawn — one, for the 1,000,000 — and a green note says the 500,000 is ready to
  // withdraw or to keep going. Before any bonus is reached, every ring shows, as before; a ring reached while a
  // bonus withdrawal waits ("Added once paid") stays.
  const banked = Number(p.wallet?.available) || 0;
  const done = next && !p.frozen && banked > 0 ? p.tiers.filter((t) => t.reached && t.credited) : [];
  const tiers = done.length ? p.tiers.filter((t) => !done.includes(t)) : p.tiers;
  const cols = Math.min(tiers.length, 3);
  const big = tiers.length === 1;
  // The % rule (27 Nov 2026): once the first bonus is collected, the one ring left shows his MONEY as a share
  // of the top (516,500 of 1,000,000 = 52%), with the amount earned written under it — not the sales count.
  const pr = p.percent;
  const money = done.length > 0 && pr && pr.topAmount > 0 ? { pct: Math.max(0, Math.min(100, Number(pr.percent) || 0)), earned: banked } : null;

  return (
    // No card round it (Nino, 11 Nov 2026: "I don't like the big shape" — he likes the galaxy behind):
    // the rings sit straight on the background, each with a soft glow in its own colour.
    <div className="px-1 pt-2">
      <p className="text-xs font-medium text-muted">Sales bonus</p>

      <div className="mt-6 grid gap-x-3 gap-y-8" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {tiers.map((t) => {
          const current = next && t.ruleId === next.ruleId;
          const pct = money
            ? money.pct
            : t.reached
              ? 100
              : Math.max(0, Math.min(100, Math.round(Number.isFinite(t.progress) ? t.progress : (p.sales / Math.max(1, t.target)) * 100)));
          const color = t.reached ? GREEN : current ? NOW_RING : LATER_RING;
          return (
            <div key={t.ruleId} className="flex min-w-0 flex-col items-center text-center">
              <div style={{ filter: `drop-shadow(0 0 7px ${t.reached ? 'rgba(52,211,153,0.35)' : current ? earnA(0.38) : earnA(0.14)})` }}>
                <Ring size={big ? 108 : 84} stroke={big ? 8 : 7} total={100} segments={[{ value: pct, color }]}>
                  <span className={clsx('font-bold leading-none tabular-nums', big ? 'text-xl' : 'text-base', t.reached ? 'text-emerald-300' : 'text-foreground')}>{pct}%</span>
                </Ring>
              </div>
              {money ? (
                <>
                  {/* The amount once, then what it is: the % above is its share of the top. */}
                  <p className="mt-2.5 text-[18px] font-semibold tabular-nums text-emerald-300">{formatCurrency(money.earned)}</p>
                  <p className="text-[11px] tabular-nums text-muted">ready to withdraw · of {formatCurrency(pr.topAmount)}</p>
                </>
              ) : (
                <>
                  <p className={clsx('mt-2.5 text-[15px] font-semibold tabular-nums', t.reached ? 'text-emerald-300' : 'text-foreground')}>
                    {formatCurrency(t.bonusAmount)}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted">Sell {formatCurrency(t.target)}</p>
                </>
              )}
              {/* Reached in this cycle: credited into his wallet (nothing to ask for), or, while a bonus
                  withdrawal waits, added once that one is paid. */}
              {t.reached && (t.credited || p.frozen) && (
                <p className={clsx('mt-0.5 text-[11px] font-medium', t.credited ? 'text-emerald-300' : 'text-faint')}>
                  {t.credited ? 'In your wallet' : 'Added once paid'}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-7 text-center text-[13px] text-muted [text-wrap:pretty]">
        {money
          ? <>
              {pr.perMillion > 0 && <span className="block"><span className="font-medium text-foreground">+{formatCurrency(pr.perMillion)}</span> for every {formatCurrency(1000000)} sold</span>}
              <span className="mt-0.5 block text-[12px] text-faint">{formatCurrency(next.remaining)} more to reach the top</span>
            </>
          : next
            ? <><span className="font-medium text-foreground">{formatCurrency(next.remaining)}</span> to go for the next bonus</>
            : <span className="font-medium text-emerald-300">Every bonus reached</span>}
      </p>
      {/* Before the first bonus: how it works, in one line (the % rule, 27 Nov 2026). */}
      {!money && next && pr && !pr.unlocked && pr.topTarget > pr.unlockTarget && (
        <p className="mx-auto mt-2 max-w-sm text-center text-[11.5px] leading-snug text-faint [text-wrap:pretty]">
          Collect {formatCurrency(pr.unlockAmount)} at {formatCurrency(pr.unlockTarget)} sold. After that every sale adds to it, up to {formatCurrency(pr.topAmount)} at {formatCurrency(pr.topTarget)}.
        </p>
      )}

      <BonusWallet p={p} said={Boolean(money)} />
    </div>
  );
}
