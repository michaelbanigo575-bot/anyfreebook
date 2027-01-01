'use client';

import { useCallback, useEffect, useState } from 'react';
import { monthName, naira } from '@/lib/money';

interface Data {
  schools: { id: string; name: string }[]; payments: { institution_id: string; month: string; amount_kobo: number }[]; closed: string[];
  withdrawals: { id: string; email: string; amount_kobo: number; at: string }[]; held: number;
}
const field = 'min-h-[44px] w-full border-b border-[var(--border-subtle)] bg-transparent text-base text-[var(--text)]';
const act = 'min-h-[44px] text-sm font-bold disabled:opacity-40';

export default function MoneyPage() {
  const [data, setData] = useState<Data | null>(null);
  const [note, setNote] = useState('');
  const last = new Date(); last.setDate(0);
  const [month, setMonth] = useState(`${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`);
  const [school, setSchool] = useState('');
  const [amount, setAmount] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/money');
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setNote(json.error || 'Could not load.'); return; }
    setData(json);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const send = async (body: object, ask: string) => {
    if (!confirm(ask)) return;
    const res = await fetch('/api/admin/money', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setNote(res.ok ? 'Saved.' : json.error || 'Could not save.');
    await load();
  };

  if (!data) return <p className="text-sm">{note || 'Loading…'}</p>;
  const m = `${month}-01`;
  const name = (id: string) => data.schools.find(s => s.id === id)?.name || 'School';
  const value = Number(amount);
  const ready = amount !== '' && value >= 0;
  return (
    <div className="max-w-xl">
      {note && <p role="status" className="mb-3 text-sm">{note}</p>}
      <p className="text-sm text-[var(--text-muted)]">Record what was paid for a month, then close it. Closing shares the money and cannot be undone.</p>
      <label className="mt-3 block text-xs">Month<input type="month" value={month} onChange={e => setMonth(e.target.value)} className={field} /></label>
      <label className="mt-3 block text-xs">Paid by
        <select value={school} onChange={e => setSchool(e.target.value)} className={field}>
          <option value="">Public income (not a school)</option>
          {data.schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-xs">Amount in NGN<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={field} /></label>
      <div className="flex flex-wrap gap-6">
        <button type="button" disabled={!ready} className={act} onClick={() => void send({ action: school ? 'payment' : 'income', institution: school || undefined, month: m, naira: value }, `Record ${naira(value * 100)} from ${school ? name(school) : 'public income'} for ${monthName(m)}?`)}>Record money</button>
        <button type="button" className={act} disabled={data.closed.includes(m)} onClick={() => void send({ action: 'close', month: m }, `Close ${monthName(m)}? This cannot be undone.`)}>{data.closed.includes(m) ? 'Month closed' : 'Close month'}</button>
      </div>

      <h2 className="mt-8 font-bold">Withdrawals to pay</h2>
      {data.withdrawals.map(w => (
        <div key={w.id} className="border-b border-[var(--border-subtle)] py-3">
          <p className="break-all text-sm">{w.email} · <b>{naira(w.amount_kobo)}</b></p>
          <div className="flex gap-6">
            <button type="button" className={act} onClick={() => void send({ action: 'decide', id: w.id, paid: true }, `Mark ${naira(w.amount_kobo)} to ${w.email} as paid? Do this only after you have paid.`)}>Mark paid</button>
            <button type="button" className={act} onClick={() => void send({ action: 'decide', id: w.id, paid: false }, `Refuse and return ${naira(w.amount_kobo)} to the balance?`)}>Refuse</button>
          </div>
        </div>
      ))}
      {!data.withdrawals.length && <p className="py-2 text-sm text-[var(--text-muted)]">None waiting.</p>}

      <h2 className="mt-8 font-bold">Held reads</h2>
      <p className="text-sm text-[var(--text-muted)]">{data.held} held. More than 20 verified reads by one person in a day are not paid unless you release them before the month closes.</p>
      {data.held > 0 && <button type="button" className={act} onClick={() => void send({ action: 'release' }, `Release all ${data.held} held reads?`)}>Release all</button>}

      <h2 className="mt-8 font-bold">School payments</h2>
      {data.payments.map(p => <p key={p.institution_id + p.month} className="border-b border-[var(--border-subtle)] py-2 text-sm">{name(p.institution_id)} · {monthName(p.month)} · {naira(p.amount_kobo)}</p>)}
    </div>
  );
}
