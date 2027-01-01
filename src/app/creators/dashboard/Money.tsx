'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { monthName, naira } from '@/lib/money';

interface Data {
  balance: number; minimum: number; paying_school: boolean; reads_this_month: number; open: boolean;
  lines: { month: string; source: string; reads: number; amount_kobo: number; school: string | null }[];
}
const LABEL: Record<string, string> = { public: 'Public readers', withdrawal: 'Withdrawal requested', returned: 'Withdrawal returned' };
const row = 'flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-3 text-sm';

export function Money() {
  const [data, setData] = useState<Data | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data: d, error } = await createClient().rpc('creator_money');
    if (error || !d) setNote('Your earnings could not load.'); else setData(d as Data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const withdraw = async () => {
    if (!data || !confirm(`Request ${naira(data.balance)}?`)) return;
    setBusy(true);
    const { error } = await createClient().rpc('request_withdrawal');
    setNote(error ? error.message : 'Requested. You will be contacted on your account email to be paid.');
    await load();
    setBusy(false);
  };

  if (!data) return <p className="py-4 text-sm text-[var(--text-muted)]">{note || 'Loading…'}</p>;
  const why = data.open ? 'A withdrawal is already being processed.'
    : !data.paying_school ? 'You can withdraw when you teach at a paying institution.'
    : data.balance < data.minimum ? `You can withdraw from ${naira(data.minimum)}.` : '';
  return (
    <div>
      <p className="text-xs text-[var(--text-muted)]">Your balance</p>
      <p className="text-4xl font-extrabold text-[var(--text)]">{naira(data.balance)}</p>
      <p className="mt-1 text-sm text-[var(--text-muted)]">{data.reads_this_month} verified {data.reads_this_month === 1 ? 'read' : 'reads'} this month. They are paid after the month closes.</p>
      <button type="button" disabled={busy || !!why} onClick={() => void withdraw()} className="mt-2 min-h-[44px] font-bold text-[var(--primary)] disabled:opacity-40">Withdraw</button>
      {why && <p className="text-xs text-[var(--text-muted)]">{why}</p>}
      {note && <p role="status" className="text-sm text-[var(--text)]">{note}</p>}
      <h2 className="mt-6 font-bold text-[var(--text)]">History</h2>
      {data.lines.map((l, i) => (
        <div key={i} className={row}>
          <span className="min-w-0 break-words text-[var(--text)]">{LABEL[l.source] || l.school || 'Your institution'}<span className="block text-xs text-[var(--text-muted)]">{monthName(l.month)}{l.reads ? ` · ${l.reads} reads` : ''}</span></span>
          <span className="shrink-0 font-bold text-[var(--text)]">{naira(l.amount_kobo)}</span>
        </div>
      ))}
      {!data.lines.length && <p className="py-3 text-sm text-[var(--text-muted)]">Nothing yet. Earnings appear here after a month closes.</p>}
    </div>
  );
}
