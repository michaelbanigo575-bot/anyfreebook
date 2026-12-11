'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Emblem } from '@/components/a/Emblem';
import { STANDINGS, aError, fmtA, history, myWallet, shareA, standing, worth, type Entry, type Wallet } from '@/lib/a/api';

export function Ledger() {
  const [w, setW] = useState<Wallet | null>(null);
  const [rows, setRows] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  const [handle, setHandle] = useState('');
  const [amount, setAmount] = useState('0.010');
  const [why, setWhy] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setW(await myWallet()); setRows(await history()); setError(''); }
    catch (e) { const m = String((e as Error).message); setError(/sign-in|permission/.test(m) ? 'sign-in' : aError(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const units = Math.round(Number(amount) * 1000);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg('');
    try { await shareA(handle, units, why); setMsg(`${fmtA(units)} sent to ${handle}.`); setHandle(''); setWhy(''); await load(); }
    catch (err) { setMsg(aError(err)); }
    setBusy(false);
  };

  const i = w ? standing(w.given) : 0, next = STANDINGS[i + 1];
  const card = 'rounded-2xl border border-[#C9A45C]/25 bg-[#0B1224] p-5 text-[#F4EBD6]';
  const field = 'min-h-[48px] w-full rounded-xl border border-white/10 bg-white/5 px-3 text-[16px] text-[#F4EBD6] placeholder:text-[#F4EBD6]/35';

  return (
    <div className="content-wrapper mx-auto max-w-xl space-y-4 py-5">
      {error === 'sign-in' ? (
        <div className={`${card} text-center`}><h1 className="font-serif text-2xl">Your A</h1><p className="my-3 text-sm">Sign in to honour your colleagues.</p><Link href="/login?redirect=/a" className="text-[#C9A45C] underline">Sign in</Link></div>
      ) : error ? <p role="alert" className={card}>{error}</p> : !w ? <p className={card}>Opening your ledger…</p> : (
        <>
          <section className={`${card} text-center`}>
            <p className="text-[10px] uppercase tracking-[.35em] text-[#C9A45C]">Standing</p>
            <h1 className="mt-1 font-serif text-3xl">{STANDINGS[i][0]}</h1>
            <div className="mx-auto my-3 h-1 max-w-xs overflow-hidden rounded bg-white/10"><div className="h-full bg-[#C9A45C]" style={{ width: `${next ? ((w.given - STANDINGS[i][1]) / (next[1] - STANDINGS[i][1])) * 100 : 100}%` }} /></div>
            <p className="text-xs text-[#F4EBD6]/60">{next ? `Give ${fmtA(next[1] - w.given)} more to become ${next[0]}` : 'The highest standing'}</p>
            <div className="mt-4 grid grid-cols-3 divide-x divide-white/10">
              {([['To give', w.balance], ['Given', w.given], ['Merit received', w.received]] as const).map(([label, n]) => (
                <div key={label}><p className="font-serif text-xl tabular-nums text-[#E7C77A]">{fmtA(n)}</p><p className="text-[11px] text-[#F4EBD6]/55">{label}</p></div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-[#F4EBD6]/45">You receive {fmtA(w.weeklyGrant)} to give each Monday. 0.001 A is worth {worth(1, w)}. A cannot be exchanged for cash.</p>
          </section>

          <form onSubmit={send} className={`${card} space-y-3`}>
            <h2 className="font-serif text-xl">Honour a colleague</h2>
            <input required value={handle} onChange={e => setHandle(e.target.value)} placeholder="Their handle, e.g. @ada" aria-label="Colleague's handle" className={field} />
            <div className="flex gap-2">
              {['0.005', '0.010', '0.050'].map(a => <button key={a} type="button" onClick={() => setAmount(a)} aria-pressed={amount === a} className={`min-h-[44px] flex-1 rounded-xl border font-serif ${amount === a ? 'border-[#C9A45C] bg-[#C9A45C]/15' : 'border-white/10'}`}>{a} A</button>)}
              <input type="number" step="0.001" min="0.001" required value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount in A" className={`${field} max-w-[110px]`} />
            </div>
            <input value={why} onChange={e => setWhy(e.target.value)} maxLength={140} placeholder="What did they do well?" aria-label="Reason" className={field} />
            <button type="submit" disabled={busy || units < 1} className="min-h-[48px] w-full rounded-xl bg-[#C9A45C] font-serif text-[#0B1224] disabled:opacity-40">{busy ? 'Sending…' : `Send ${units > 0 ? fmtA(units) : 'A'}`}</button>
            {msg && <p role="status" className="text-center text-sm text-amber-200">{msg}</p>}
          </form>

          <section className={card}>
            <h2 className="mb-2 font-serif text-xl">Record</h2>
            {!rows.length && <p className="text-sm text-[#F4EBD6]/55">Nothing yet. Honour someone whose work helped you.</p>}
            <ul className="divide-y divide-white/10">
              {rows.map(r => (
                <li key={r.id} className="flex items-center gap-3 py-3">
                  <Emblem id={r.title ? 'medal' : 'citation'} className="h-8 w-8 shrink-0 text-[#C9A45C]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{r.incoming ? 'From' : 'To'} {r.name}{r.title ? ` · ${r.title}` : ''}</p>
                    <p className="truncate text-xs italic text-[#F4EBD6]/55">{r.note || new Date(r.at).toLocaleDateString()}</p>
                  </div>
                  <span className={`font-serif tabular-nums ${r.incoming ? 'text-emerald-300' : 'text-[#F4EBD6]/60'}`}>{r.incoming ? '+' : '−'}{fmtA(r.units)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
