import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { Plus, Trophy, ArrowLeft, Check, Coins, Pencil, Ban, RotateCcw, Lock, UserPlus, X } from 'lucide-react';
import api, { apiError } from '@/lib/api';
import { pageQueries } from '@/lib/pageQueries';
import { LIVE } from '@/lib/polling';
import { wentThrough, newClientKey } from '@/lib/once';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { eatISODate } from '@/lib/tz';
import { PHASES, countdownText, eatLocalToIso, isoToEatLocal, endForDays, qualifyWords, windowText } from '@/lib/competition';
import { useNow, amountOf } from '@/components/CompetitionCard';
import {
  PageHeader, Button, Modal, Field, Input, Textarea, Select, NumberInput, PageSpinner, EmptyState, LoadError, SectionTabs,
} from '@/components/ui';

// Reps → Competitions (owner only, 18 Dec 2026). Set up a sales competition, watch it live with real names, read
// each day's progress report, close it and pay the prizes from a business account. The server keeps every rule:
// what counts, the order, who qualifies, paying once. This page only asks and shows.

const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const dayLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function PhaseChip({ phase }) {
  const p = PHASES[phase] || PHASES.COMPLETED;
  return <span className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', p.cls)}>{p.label}</span>;
}

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['competitions'] });
}

const ORDER = { LIVE: 0, CLOSING: 1, UPCOMING: 2, COMPLETED: 3, CANCELLED: 4 };

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────
function CompetitionList({ onOpen, onNew }) {
  const { data, isLoading, isError, refetch } = useQuery({ ...pageQueries.competitions(), refetchInterval: LIVE });
  if (isLoading) return <PageSpinner />;
  if (isError && !data) return <LoadError what="the competitions" onRetry={refetch} />;
  if (!data?.length) {
    return <EmptyState icon={Trophy} title="No competitions yet" message="Set one up: the dates, the qualifying line and the prizes. Reps see it on their Home." action={<Button onClick={onNew}><Plus className="h-4 w-4" /> New competition</Button>} />;
  }
  return (
    <ul className="space-y-2.5">
      {/* Running first, then the next to start, then the finished ones (newest first). */}
      {[...data].sort((a, b) => (ORDER[a.phase] - ORDER[b.phase]) || (new Date(b.startsAt) - new Date(a.startsAt))).map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onOpen(c.id)} className="active-card active-card--compact block">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{c.name}</p>
                <p className="mt-0.5 text-[11px] text-muted">{windowText(c.startsAt, c.endsAt)} · {c.participants} reps</p>
              </div>
              <PhaseChip phase={c.phase} />
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] text-muted">
              <span>{qualifyWords(c.thresholdRule)} {amountOf(c.metric, c.threshold)} qualifies</span>
              <span>Prizes <span className="font-semibold tabular-nums text-earn-300">{formatCurrency(c.pool)}</span></span>
              {c.prizesDue > 0 && <span className="font-semibold text-amber-300">{formatCurrency(c.prizesDue)} to pay</span>}
              {c.prizesPaid > 0 && <span className="text-emerald-400">{formatCurrency(c.prizesPaid)} paid</span>}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ── New / change ────────────────────────────────────────────────────────────────────────────────────────────────
// 1 to 5 winners (more only if a competition already has more places).
const WINNER_COUNTS = (now) => Array.from({ length: Math.max(5, now) }, (_, i) => i + 1);
const LENGTHS = [['3', '3 days'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['custom', 'Custom end']];

function CompetitionForm({ comp, onClose, onSaved }) {
  const editing = !!comp;
  const locked = editing && comp.phase !== 'UPCOMING'; // running: only the name and the words may change
  const reps = useQuery({ ...pageQueries.salesReps({ page: 1 }), enabled: !editing });
  const activeReps = (reps.data?.data || []).filter((r) => r.isActive);
  const [f, setF] = useState(() => ({
    name: comp?.name || '',
    description: comp?.description || '',
    start: comp ? isoToEatLocal(comp.startsAt) : `${eatISODate()}T08:00`,
    length: comp ? 'custom' : '7',
    end: comp ? isoToEatLocal(comp.endsAt) : '',
    metric: comp?.metric || 'BOXES',
    rule: comp?.thresholdRule || 'GT',
    threshold: comp ? String(comp.threshold) : '10',
    prizes: comp ? comp.prizes.map((p) => String(p.amount)) : ['50000', '30000', '20000'],
    everyone: true,
    chosen: [],
  }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  // A custom end includes its whole last minute (23:59 runs to 23:59:59).
  const customEnd = eatLocalToIso(f.end);
  const endsAt = f.length === 'custom' ? (customEnd ? new Date(Date.parse(customEnd) + 59_999).toISOString() : null) : endForDays(f.start, f.length);
  const pool = f.prizes.reduce((s, p) => s + (Number(p) || 0), 0);
  const save = useMutation({
    mutationFn: () => {
      const body = { name: f.name.trim(), description: f.description.trim() || null };
      if (!locked) {
        Object.assign(body, {
          startsAt: eatLocalToIso(f.start), endsAt, metric: f.metric, thresholdRule: f.rule,
          threshold: Number(f.threshold || 0), prizes: f.prizes.filter((p) => Number(p) > 0).map((p) => ({ amount: Number(p) })),
        });
      }
      if (!editing) body.participants = f.everyone ? 'ALL_ACTIVE' : f.chosen;
      return editing ? api.patch(`/competitions/${comp.id}`, body) : api.post('/competitions', body);
    },
    onSuccess: (res) => { toast.success(editing ? 'Saved' : 'Competition set up'); onSaved(res?.data?.data?.id || comp?.id); onClose(); },
    onError: (e) => toast.error(apiError(e), { duration: 8000 }),
  });
  const ready = f.name.trim() && (locked || (eatLocalToIso(f.start) && endsAt && f.prizes.every((p) => Number(p) > 0) && (f.everyone || f.chosen.length > 0)));

  return (
    <Modal open onClose={onClose} size="lg" title={editing ? `Change ${comp.name}` : 'New competition'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button loading={save.isPending} disabled={!ready} onClick={() => save.mutate()}>{editing ? 'Save' : 'Set it up'}</Button>
      </>}>
      <div className="space-y-4">
        <Field label="Name" required><Input value={f.name} onChange={set('name')} maxLength={120} placeholder="e.g. New Year Push 2027" /></Field>
        <Field label="Note" hint="For you only. Reps see the prizes and the rules, not this."><Textarea rows={2} value={f.description} onChange={set('description')} maxLength={1000} /></Field>
        {locked && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 ring-1 ring-amber-500/20">It has started, so the dates, the qualifying line and the prizes stay as they are — the race stays fair.</p>}
        <fieldset disabled={locked} className={clsx('space-y-4', locked && 'opacity-50')}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Starts (Dar es Salaam time)" required><Input type="datetime-local" value={f.start} onChange={set('start')} /></Field>
            <Field label="Length"><Select value={f.length} onChange={set('length')}>{LENGTHS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          </div>
          {f.length === 'custom'
            ? <Field label="Ends (Dar es Salaam time)" required><Input type="datetime-local" value={f.end} onChange={set('end')} /></Field>
            : endsAt && <p className="-mt-1 text-[11px] text-muted">Ends {windowText(endsAt, endsAt).split(' – ')[0]} (the last day runs to 23:59).</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Counts"><Select value={f.metric} onChange={set('metric')}><option value="BOXES">Boxes settled</option><option value="SALES_VALUE">Sales value (TSh)</option></Select></Field>
            <Field label="To qualify"><Select value={f.rule} onChange={set('rule')}><option value="GT">More than</option><option value="GTE">At least</option></Select></Field>
            <Field label={f.metric === 'BOXES' ? 'Boxes' : 'TSh'}><NumberInput min="0" value={f.threshold} onChange={set('threshold')} /></Field>
          </div>
          {/* How many winners, then one amount each (Nino, 18 Dec 2026: "sometimes only one or two winners"). */}
          <div>
            <p className="label">How many winners</p>
            <div className="mt-1.5 flex gap-2" role="radiogroup" aria-label="How many winners">
              {WINNER_COUNTS(f.prizes.length).map((n) => (
                <button key={n} type="button" role="radio" aria-checked={f.prizes.length === n}
                  onClick={() => setF((x) => ({ ...x, prizes: Array.from({ length: n }, (_, j) => x.prizes[j] ?? '') }))}
                  className={clsx('h-9 w-11 rounded-lg text-sm font-semibold tabular-nums ring-1', f.prizes.length === n ? 'bg-brand-500 text-white ring-brand-500' : 'text-muted ring-white/10 hover:text-foreground')}>{n}</button>
              ))}
            </div>
            <p className="label mt-3">Prize for each (TSh)</p>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {f.prizes.map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-10 shrink-0 text-xs font-medium text-muted">{PLACE[i]}</span>
                  <NumberInput min="0" value={p} aria-label={`${PLACE[i]} prize`} onChange={(e) => setF((x) => ({ ...x, prizes: x.prizes.map((v, j) => (j === i ? e.target.value : v)) }))} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted">
              Paid once, after the end, to qualified reps only. If fewer reps qualify, the places left are not paid.
              {pool > 0 && <> At most <span className="font-semibold tabular-nums text-earn-300">{formatCurrency(pool)}</span> in all.</>}
            </p>
          </div>
        </fieldset>
        {!editing && (
          <div>
            <p className="label">Who takes part</p>
            <div className="mt-1.5 flex gap-2">
              {[[true, 'Every active rep'], [false, 'Choose reps']].map(([v, l]) => (
                <button key={l} type="button" onClick={() => setF((x) => ({ ...x, everyone: v }))}
                  className={clsx('rounded-full px-3 py-1.5 text-xs font-semibold ring-1', f.everyone === v ? 'bg-brand-500 text-white ring-brand-500' : 'text-muted ring-white/10')}>{l}</button>
              ))}
            </div>
            {!f.everyone && (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg p-2 ring-1 ring-white/10">
                {activeReps.map((r) => (
                  <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-white/[0.04]">
                    <input type="checkbox" checked={f.chosen.includes(r.id)} onChange={(e) => setF((x) => ({ ...x, chosen: e.target.checked ? [...x.chosen, r.id] : x.chosen.filter((id) => id !== r.id) }))} />
                    <span className="text-foreground">{r.user?.name || r.code}</span><span className="text-[11px] text-faint">{r.code}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ── Paying a prize ──────────────────────────────────────────────────────────────────────────────────────────────
function PayPrizeModal({ comp, r, onClose }) {
  const refresh = useRefresh();
  const { data: all = [], isLoading } = useQuery(pageQueries.financeAccounts());
  const accounts = all.filter((a) => !a.isCommissionRecord);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(eatISODate());
  const [clientKey] = useState(newClientKey);
  const account = accounts.find((a) => a.id === (accountId || accounts.find((x) => x.isDefault)?.id || accounts[0]?.id));
  const short = account ? Math.max(0, r.prize - Number(account.balance || 0)) : 0;
  const pay = useMutation({
    mutationFn: () => api.post(`/competitions/results/${r.id}/pay`, { accountId: account?.id, occurredAt: date, clientKey }),
    onSuccess: () => { toast.success(`Paid ${formatCurrency(r.prize)} to ${r.name} from ${account?.name}`); refresh(); onClose(); },
    onError: (e) => { if (wentThrough(e)) { toast.success('Already paid'); refresh(); onClose(); return; } toast.error(apiError(e), { duration: 9000 }); },
  });
  return (
    <Modal open onClose={onClose} title={`Pay ${r.name} · ${formatCurrency(r.prize)}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button loading={pay.isPending} disabled={!account || short > 0} onClick={() => pay.mutate()}><Coins className="h-4 w-4" /> Pay {formatCurrency(r.prize)}</Button>
      </>}>
      {isLoading ? <PageSpinner /> : (
        <div className="space-y-4">
          <div className="rounded-lg bg-white/[0.03] px-3 py-2 ring-1 ring-white/[0.08] text-sm">
            <span className="text-muted">{comp.name}</span> · <span className="font-semibold text-foreground">{PLACE[r.rank - 1] || `#${r.rank}`} place</span> · {amountOf(comp.metric, r.total)}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Paid from">
              <Select value={account?.id || ''} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatCurrency(a.balance)}</option>)}
              </Select>
            </Field>
            <Field label="Date paid"><Input type="date" max={eatISODate()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          {short > 0 && (
            <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300 ring-1 ring-rose-500/20">
              {account.name} holds {formatCurrency(account.balance)} — {formatCurrency(short)} short. Pay from another account, or first record your own money in Finance with Put my money in.
            </p>
          )}
          <p className="text-[11px] leading-snug text-faint">Send the money first. This takes it from {account?.name || 'the account'} once, records it as a competition prize and tells {r.name}.</p>
        </div>
      )}
    </Modal>
  );
}

function ReasonModal({ title, action, warn, onClose, run }) {
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => run(reason.trim()), onSuccess: onClose, onError: (e) => toast.error(apiError(e), { duration: 8000 }) });
  return (
    <Modal open onClose={onClose} title={title}
      footer={<><Button variant="secondary" onClick={onClose}>Back</Button><Button variant="danger" loading={m.isPending} disabled={!reason.trim()} onClick={() => m.mutate()}>{action}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">{warn}</p>
        <Field label="Reason" required><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      </div>
    </Modal>
  );
}

// ── One competition ─────────────────────────────────────────────────────────────────────────────────────────────
function Board({ c }) {
  const unit = (n) => amountOf(c.metric, n);
  return (
    <ol className="glass-list divide-y divide-white/[0.06]">
      <li className="hidden grid-cols-[2rem_1fr_5rem_6rem_5rem_6rem] gap-3 px-3.5 py-2 text-[11px] text-faint sm:grid">
        <span>#</span><span>Rep</span><span className="text-right">Today</span><span className="text-right">Total</span><span className="text-right">Behind</span><span className="text-right">Prize if it ended now</span>
      </li>
      {c.leaderboard.map((r) => (
        <li key={r.salesRepId} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 px-3.5 py-2.5 sm:grid-cols-[2rem_1fr_5rem_6rem_5rem_6rem]">
          <span className={clsx('text-sm font-bold tabular-nums', r.rank <= 3 && r.qualified ? 'text-earn-300' : 'text-muted')}>{r.rank}</span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
              {r.name}{r.qualified && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="qualified" />}
            </span>
            <span className="block truncate text-[11px] text-faint">
              {r.code} · #{String(r.alias).padStart(2, '0')}
              {!r.qualified && ` · ${unit(r.toQualify)} to qualify`}
              {r.waiting > 0 && <span className="text-amber-300"> · {unit(r.waiting)} waiting</span>}
              <span className="sm:hidden"> · today {unit(r.today)}</span>
            </span>
          </span>
          <span className="hidden text-right text-sm tabular-nums text-muted sm:block">{r.today > 0 ? `+${unit(r.today)}` : '—'}</span>
          <span className="text-right text-sm font-semibold tabular-nums text-foreground">{unit(r.total)}</span>
          <span className="hidden text-right text-xs tabular-nums text-muted sm:block">{r.rank === 1 ? 'leader' : unit(r.gapToLeader)}</span>
          <span className={clsx('hidden text-right text-xs tabular-nums sm:block', r.potentialPrize > 0 ? 'text-emerald-400' : 'text-faint')}>{r.potentialPrize > 0 ? formatCurrency(r.potentialPrize) : '—'}</span>
        </li>
      ))}
    </ol>
  );
}

function Results({ c, onPay }) {
  const unit = (n) => amountOf(c.metric, n);
  return (
    <ol className="glass-list divide-y divide-white/[0.06]">
      {c.results.map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3.5 py-2.5">
          <span className={clsx('w-6 shrink-0 text-sm font-bold tabular-nums', r.prize > 0 ? 'text-earn-300' : 'text-muted')}>{r.rank}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">{r.name}{r.qualified && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="qualified" />}</span>
            <span className="block truncate text-[11px] text-faint">
              {unit(r.total)}{r.qualified ? ' · qualified' : ' · not qualified'}
              {r.paidAt && ` · paid ${formatDateTime(r.paidAt)} from ${r.paidAccount || 'an account'} (${r.paidTxn})`}
            </span>
          </span>
          {r.prize > 0 && (r.paidAt
            ? <span className="shrink-0 text-sm font-semibold tabular-nums text-emerald-400">{formatCurrency(r.prize)} paid</span>
            : <Button className="shrink-0" onClick={() => onPay(r)}><Coins className="h-4 w-4" /> Pay {formatCurrency(r.prize)}</Button>)}
        </li>
      ))}
    </ol>
  );
}

function DailyReports({ c }) {
  const [day, setDay] = useState(null);
  const unit = (n) => amountOf(c.metric, n);
  if (!c.reports.length) return <p className="px-1 text-xs text-muted">The first report is kept after {dayLabel(c.dayList[0])} ends at 23:59.</p>;
  const open = c.reports.find((r) => r.day === day) || c.reports[c.reports.length - 1];
  return (
    <div>
      <SectionTabs className="mt-0" value={open.day} onChange={setDay} tabs={c.reports.map((r) => ({ key: r.day, label: dayLabel(r.day) }))} />
      <p className="mt-2 px-1 text-[11px] text-faint">As it stood at {formatDateTime(open.asOf)} · for watching only, no daily prizes{open.leader ? ` · leader ${open.leader.name} (${unit(open.leader.total)})` : ''}</p>
      <ol className="glass-list mt-2 divide-y divide-white/[0.06]">
        {open.rows.map((r) => (
          <li key={r.salesRepId || r.alias} className="flex items-center gap-3 px-3.5 py-2">
            <span className="w-6 shrink-0 text-sm font-bold tabular-nums text-muted">{r.rank}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{r.name}{r.qualified && <Check className="ml-1 inline h-3.5 w-3.5 text-emerald-400" aria-label="qualified" />}</span>
            <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted">{r.today > 0 ? `+${unit(r.today)}` : '—'}</span>
            <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground">{unit(r.total)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Participants({ c }) {
  const refresh = useRefresh();
  const reps = useQuery(pageQueries.salesReps({ page: 1 }));
  const inIt = new Set(c.participants.map((p) => p.salesRepId));
  const others = (reps.data?.data || []).filter((r) => r.isActive && !inIt.has(r.id));
  const [pick, setPick] = useState('');
  const add = useMutation({ mutationFn: () => api.post(`/competitions/${c.id}/participants`, { salesRepIds: [pick] }), onSuccess: () => { setPick(''); refresh(); toast.success('Added'); }, onError: (e) => toast.error(apiError(e)) });
  const remove = useMutation({ mutationFn: (id) => api.delete(`/competitions/${c.id}/participants/${id}`), onSuccess: refresh, onError: (e) => toast.error(apiError(e)) });
  const canAdd = ['UPCOMING', 'LIVE'].includes(c.phase);
  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-1.5">
        {c.participants.map((p) => (
          <li key={p.salesRepId} className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-1 text-xs text-foreground ring-1 ring-white/10">
            {p.name} <span className="text-faint">#{String(p.alias).padStart(2, '0')}</span>
            {c.phase === 'UPCOMING' && <button type="button" aria-label={`Take ${p.name} out`} className="ml-0.5 text-faint hover:text-rose-300" onClick={() => remove.mutate(p.salesRepId)}><X className="h-3 w-3" /></button>}
          </li>
        ))}
      </ul>
      {canAdd && others.length > 0 && (
        <div className="flex items-center gap-2">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} className="max-w-xs">
            <option value="">Add a rep…</option>
            {others.map((r) => <option key={r.id} value={r.id}>{r.user?.name || r.code}</option>)}
          </Select>
          <Button variant="secondary" disabled={!pick} loading={add.isPending} onClick={() => add.mutate()}><UserPlus className="h-4 w-4" /> Add</Button>
        </div>
      )}
    </div>
  );
}

function Section({ title, note, children }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-base font-semibold text-foreground lg:text-sm">{title}</h2>
        {note && <span className="text-[11px] text-faint">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function CompetitionDetail({ id, onBack }) {
  const refresh = useRefresh();
  const { data: c, isLoading, isError, refetch } = useQuery({ ...pageQueries.competition(id), refetchInterval: LIVE });
  const now = useNow(1000);
  const [modal, setModal] = useState(null); // 'edit' | 'cancel' | 'recount' | { pay: result }
  const close = useMutation({
    mutationFn: () => api.post(`/competitions/${id}/finalize`),
    onSuccess: () => { toast.success('Closed — the results are kept'); refresh(); },
    onError: (e) => toast.error(apiError(e), { duration: 9000 }),
  });
  if (isLoading) return <PageSpinner />;
  if (isError && !c) return <LoadError what="this competition" onRetry={refetch} />;
  const unit = (n) => amountOf(c.metric, n);
  const board = c.leaderboard || [];
  const qualified = (c.phase === 'COMPLETED' ? c.results : board).filter((r) => r.qualified).length;
  const leader = c.phase === 'COMPLETED' ? c.results[0] : board[0];
  const anyPaid = c.results.some((r) => r.paidAt);
  const clock = c.phase === 'LIVE' ? `ends in ${countdownText(new Date(c.endsAt) - now)}`
    : c.phase === 'UPCOMING' ? `starts in ${countdownText(new Date(c.startsAt) - now)}` : null;
  const strip = [
    ['Taking part', `${c.participants.length} reps`],
    ['Qualified', `${qualified}`],
    ['Leader', leader && Number(leader.total) > 0 ? `${leader.name} · ${unit(leader.total)}` : '—'],
    ['Prize pool', formatCurrency(c.pool)],
  ];

  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> All competitions</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><h2 className="truncate text-lg font-bold text-foreground">{c.name}</h2><PhaseChip phase={c.phase} /></div>
            <p className="mt-0.5 text-xs text-muted">{windowText(c.startsAt, c.endsAt)} (Dar es Salaam){clock && <> · <span className="tabular-nums text-foreground">{clock}</span></>}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['UPCOMING', 'LIVE', 'CLOSING'].includes(c.phase) && <Button variant="secondary" onClick={() => setModal('edit')}><Pencil className="h-4 w-4" /> Change</Button>}
            {c.phase === 'CLOSING' && <Button loading={close.isPending} disabled={c.waiting > 0} onClick={() => close.mutate()}><Lock className="h-4 w-4" /> Close now</Button>}
            {c.phase === 'COMPLETED' && !anyPaid && <Button variant="secondary" onClick={() => setModal('recount')}><RotateCcw className="h-4 w-4" /> Count again</Button>}
            {['UPCOMING', 'LIVE', 'CLOSING'].includes(c.phase) && <Button variant="secondary" onClick={() => setModal('cancel')}><Ban className="h-4 w-4" /> Cancel</Button>}
          </div>
        </div>
      </div>

      {c.phase === 'CLOSING' && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 ring-1 ring-amber-500/20">
          {c.waiting > 0
            ? `It has ended. ${c.waiting} settle${c.waiting === 1 ? ' sent' : 's sent'} inside it ${c.waiting === 1 ? 'is' : 'are'} still waiting for approval — approve or reject ${c.waiting === 1 ? 'it' : 'them'} on Settle, then the results close by themselves.`
            : 'It has ended and nothing is waiting: the results close by themselves within a minute, or press Close now.'}
        </p>
      )}
      {c.phase === 'CANCELLED' && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300 ring-1 ring-rose-500/20">Cancelled {formatDateTime(c.cancelledAt)}: {c.cancelReason}</p>}

      <div className="glass-list">
        <dl className="grid grid-cols-2 sm:grid-cols-4">
          {strip.map(([k, v], n) => (
            <div key={k} className={clsx('min-w-0 border-white/[0.06] px-3.5 py-3', ['', 'border-l', 'border-t sm:border-l sm:border-t-0', 'border-l border-t sm:border-t-0'][n])}>
              <dt className="truncate text-[11px] text-white/55">{k}</dt>
              <dd className="mt-1 truncate text-sm font-bold tabular-nums text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {c.phase === 'COMPLETED'
        ? <Section title="Final results" note={`Finished ${formatDateTime(c.finalizedAt)}`}><Results c={c} onPay={(r) => setModal({ pay: r })} /></Section>
        : board.length > 0 && c.phase !== 'CANCELLED' && <Section title="Live leaderboard" note="Reps see the names and totals too"><Board c={c} /></Section>}

      {c.phase !== 'UPCOMING' && c.phase !== 'CANCELLED' && <Section title="Daily progress reports" note="Kept at 23:59 each day"><DailyReports c={c} /></Section>}

      <Section title="Who takes part" note="Reps see each other by name"><Participants c={c} /></Section>

      <Section title="Rules">
        <dl className="glass-list divide-y divide-white/[0.06] text-[13px]">
          {[
            ['To qualify', `${qualifyWords(c.thresholdRule)} ${unit(c.threshold)} over the whole competition.`],
            ['Prizes', `${c.prizes.map((p) => `${PLACE[p.position - 1]} ${formatCurrency(p.amount)}`).join(' · ')} — only qualified reps; if fewer qualify, the places left are not paid.`],
            ['What counts', `${c.metric === 'BOXES' ? 'Boxes' : 'Sales value'} of settles you approve, counted on the day the rep sent them. A cancelled sale stops counting. Requests, unsettled boxes, waiting and rejected settles never count.`],
            ['Equal totals', c.tieBreak],
            ['Description', c.description || '—'],
          ].map(([k, v]) => (
            <div key={k} className="px-3.5 py-2.5"><dt className="text-[11px] text-faint">{k}</dt><dd className="mt-0.5 leading-snug text-foreground/90">{v}</dd></div>
          ))}
        </dl>
      </Section>

      {modal === 'edit' && <CompetitionForm comp={c} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal?.pay && <PayPrizeModal comp={c} r={modal.pay} onClose={() => setModal(null)} />}
      {modal === 'cancel' && (
        <ReasonModal title={`Cancel ${c.name}?`} action="Cancel the competition" warn="Nobody wins and nothing is paid. Reps no longer see it. This cannot be undone."
          onClose={() => setModal(null)} run={async (reason) => { await api.post(`/competitions/${id}/cancel`, { reason }); toast.success('Cancelled'); refresh(); }} />
      )}
      {modal === 'recount' && (
        <ReasonModal title="Count the results again?" action="Count again" warn="The results are counted again from the approved settles (for example after a sale was cancelled). The old and new results both stay in the audit log. Not possible once a prize is paid."
          onClose={() => setModal(null)} run={async (reason) => { await api.post(`/competitions/${id}/recount`, { reason }); toast.success('Counted again'); refresh(); }} />
      )}
    </div>
  );
}

// The tab. `tabs` are the Reps page's own tabs, drawn under the title.
export default function Competitions({ tabs }) {
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const open = params.get('c');
  const go = useMemo(() => (id) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (id) n.set('c', id); else n.delete('c');
    return n;
  }, { replace: false }), [setParams]);
  return (
    <div>
      <PageHeader title="Sales Representatives" subtitle="Sales competitions: set them up, watch them live, pay the prizes." tabs={tabs}>
        {!open && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New competition</Button>}
      </PageHeader>
      {open ? <CompetitionDetail id={open} onBack={() => go(null)} /> : <CompetitionList onOpen={go} onNew={() => setCreating(true)} />}
      {creating && <CompetitionForm onClose={() => setCreating(false)} onSaved={(id) => id && go(id)} />}
    </div>
  );
}
