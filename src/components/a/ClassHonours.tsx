'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Emblem } from './Emblem';
import { HonourShow, SHOW_MS, type Shown } from './HonourShow';
import { A_OPEN, TIERS, aError, fmtA, honourHost, honourList, myWallet, setClassMode, worth, type Honour, type Wallet } from '@/lib/a/api';

const MODES: [string, string, string][] = [['full', 'Full', 'The whole ceremony'], ['calm', 'Calm', 'A small card in the corner'], ['later', 'At the break', 'Held until you choose Full'], ['off', 'Off', 'Nothing on screen']];

/**
 * Honours inside a live class: polls what was conferred, plays it according to the teacher's setting,
 * and offers the picker (students) or the setting (teacher). Silent if the database is not ready.
 */
export function ClassHonours({ classroomId, isHost, open, onClose, onReady, tray = false }: {
  classroomId: string; isHost: boolean; open: boolean; onClose: () => void; onReady: (ready: boolean) => void;
  /** Phones: students pick from a slim tray above the comment bar, so the class carries on behind it. */
  tray?: boolean;
}) {
  const [list, setList] = useState<Honour[]>([]);
  const [mode, setMode] = useState('full');
  const [queue, setQueue] = useState<Shown[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [tier, setTier] = useState(1);
  const [picked, setPicked] = useState<Honour | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const known = useRef<Honour[]>([]);
  const after = useRef<string | null>(null);

  // closed: the button still shows, so people know it is on the way
  useEffect(() => { if (!A_OPEN) onReady(true); }, [onReady]);

  useEffect(() => { if (A_OPEN) honourList().then(l => { known.current = l; setList(l); }).catch(() => undefined); }, []);

  const pull = useCallback(async () => {
    if (!A_OPEN) return;
    const { data, error } = await createClient().rpc('a_class_feed', { p_classroom: classroomId, p_after: after.current });
    if (error || !Array.isArray(data) || !data.length) return;
    onReady(true);
    setMode(data[0].mode as string);
    // only what is conferred from now on is shown, never the backlog
    if (!after.current) after.current = data[0].server_now as string;
    const fresh: Shown[] = [];
    for (const r of data) {
      if (!r.id) continue;
      after.current = r.sent_at as string;
      const h = known.current.find(x => x.id === r.honour);
      if (h) fresh.push({ key: r.id as string, honour: h.id, title: h.title, tier: h.tier, sender: r.sender as string, given: Number(r.sender_given) });
    }
    if (fresh.length && data[0].mode !== 'off') setQueue(q => [...q, ...fresh.filter(f => !q.some(x => x.key === f.key))].slice(-30));
  }, [classroomId, onReady]);

  useEffect(() => {
    void pull();
    const t = setInterval(() => void pull(), 4000);
    return () => clearInterval(t);
  }, [pull]);

  const playing = mode === 'full' || mode === 'calm' ? queue[0] : undefined;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setQueue(q => q.slice(1)), mode === 'calm' ? 3000 : SHOW_MS[playing.tier]);
    return () => clearTimeout(t);
  }, [playing?.key, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (open && A_OPEN) { setNote(''); setPicked(null); myWallet().then(setWallet).catch(e => setNote(aError(e))); } }, [open]);

  const confer = async () => {
    if (!picked || busy) return;
    setBusy(true); setNote('');
    try { await honourHost(classroomId, picked.id); onClose(); void pull(); }
    catch (e) { setNote(aError(e)); }
    setBusy(false);
  };

  if (!A_OPEN) return open ? (
    <div className="fixed inset-0 z-[97] flex items-end justify-center bg-black/65 sm:items-center" role="dialog" aria-modal="true" aria-label="Honours, coming soon" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-3xl border border-[#C9A45C]/30 bg-[#0B1224] p-6 text-center text-[#F4EBD6] sm:rounded-3xl" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
        <Emblem id="laurel" className="mx-auto h-16 w-16 text-[#E7C77A]" />
        <p className="mt-3 text-[10px] uppercase tracking-[.35em] text-[#C9A45C]">Coming soon</p>
        <h3 className="mt-1 font-serif text-2xl">Honours with A</h3>
        <p className="mt-2 text-sm text-[#F4EBD6]/70">Recognise great teaching and great work with academic honours.</p>
        <button type="button" onClick={onClose} className="mt-4 min-h-[48px] w-full rounded-xl bg-[#C9A45C] font-serif text-[#0B1224]">Close</button>
      </div>
    </div>
  ) : null;

  return (
    <>
      {playing && <HonourShow key={playing.key} item={playing} calm={mode === 'calm'} />}
      {mode === 'later' && queue.length > 0 && <p className="pointer-events-none absolute right-2 top-12 z-40 rounded-full border border-[#C9A45C]/50 bg-[#0B1224] px-3 py-1 text-xs text-[#F4EBD6]">{queue.length} held for the break</p>}
      {open && tray && !isHost && (
        <div className="fixed inset-x-2 z-[97] rounded-2xl border border-[#C9A45C]/30 bg-[#0B1224] p-2 text-[#F4EBD6] shadow-2xl" role="dialog" aria-label="Confer an honour" style={{ bottom: 'calc(64px + env(safe-area-inset-bottom))' }}>
          <div className="flex items-center gap-1">
            <div role="tablist" className="flex flex-1 border-b border-white/10">
              {TIERS.map((n, i) => <button key={n} type="button" role="tab" aria-selected={tier === i + 1} onClick={() => setTier(i + 1)} className={`min-h-[44px] flex-1 border-b-2 text-xs font-semibold ${tier === i + 1 ? 'border-[#C9A45C] text-[#E7C77A]' : 'border-transparent text-[#F4EBD6]/55'}`}>{n}</button>)}
            </div>
            <button type="button" onClick={onClose} aria-label="Close honours" className="flex h-11 w-11 items-center justify-center rounded-full text-lg hover:bg-white/10">✕</button>
          </div>
          <div className="flex gap-2 overflow-x-auto py-2">
            {list.filter(h => h.tier === tier).map(h => (
              <button key={h.id} type="button" aria-pressed={picked?.id === h.id} onClick={() => { setPicked(h); setNote(''); }}
                className={`flex min-h-[76px] w-[84px] flex-shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 ${picked?.id === h.id ? 'border-[#C9A45C] bg-[#C9A45C]/15' : 'border-white/10'}`}>
                <Emblem id={h.id} className="h-9 w-9 text-[#E7C77A]" />
                <span className="font-serif text-[11px] leading-tight">{h.title}</span>
                <span className="text-[10px] tabular-nums text-[#F4EBD6]/60">{fmtA(h.units)}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Link href="/a" target="_blank" className="min-w-0 flex-1 truncate text-xs text-[#C9A45C] underline">{wallet ? `${fmtA(wallet.balance)} to give` : 'My A'}</Link>
            <button type="button" onClick={() => void confer()} disabled={!picked || busy} className="min-h-[44px] flex-[2] rounded-xl bg-[#C9A45C] font-serif text-sm text-[#0B1224] disabled:opacity-40">{busy ? 'Conferring…' : picked ? `Confer ${picked.title}` : 'Choose an honour'}</button>
          </div>
          {note && <p role="alert" className="mt-1 text-center text-xs text-amber-200">{note}</p>}
        </div>
      )}
      {open && !(tray && !isHost) && (
        <div className="fixed inset-0 z-[97] flex items-end justify-center bg-black/65 sm:items-center" role="dialog" aria-modal="true" aria-label="Honours" onClick={onClose}>
          <div className="max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#C9A45C]/30 bg-[#0B1224] p-4 text-[#F4EBD6] sm:rounded-3xl" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-serif text-xl">{isHost ? 'Honours in your class' : 'Confer an honour'}</h3>
              <Link href="/a" target="_blank" className="text-xs text-[#C9A45C] underline">{wallet ? `${fmtA(wallet.balance)} to give` : 'My A'}</Link>
            </div>
            {isHost ? (
              <div className="space-y-2">
                <p className="text-sm text-[#F4EBD6]/70">How should honours appear to everyone?</p>
                {MODES.map(([k, label, hint]) => (
                  <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); void setClassMode(classroomId, k).catch(e => setNote(aError(e))); }}
                    className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-4 text-left ${mode === k ? 'border-[#C9A45C] bg-[#C9A45C]/15' : 'border-white/10'}`}>
                    <span className="font-serif">{label}</span><span className="text-xs text-[#F4EBD6]/60">{hint}</span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div role="tablist" className="mb-3 flex border-b border-white/10">
                  {TIERS.map((n, i) => <button key={n} type="button" role="tab" aria-selected={tier === i + 1} onClick={() => setTier(i + 1)} className={`min-h-[40px] flex-1 border-b-2 text-xs font-semibold ${tier === i + 1 ? 'border-[#C9A45C] text-[#E7C77A]' : 'border-transparent text-[#F4EBD6]/55'}`}>{n}</button>)}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {list.filter(h => h.tier === tier).map(h => (
                    <button key={h.id} type="button" aria-pressed={picked?.id === h.id} onClick={() => { setPicked(h); setNote(''); }}
                      className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 ${picked?.id === h.id ? 'border-[#C9A45C] bg-[#C9A45C]/15' : 'border-white/10 hover:bg-white/5'}`}>
                      <Emblem id={h.id} className="h-11 w-11 text-[#E7C77A]" />
                      <span className="font-serif text-[12px] leading-tight">{h.title}</span>
                      <span className="text-[11px] tabular-nums text-[#F4EBD6]/60">{fmtA(h.units)}</span>
                    </button>
                  ))}
                </div>
                {picked && wallet && <p className="mt-3 text-center text-xs text-[#F4EBD6]/55">{fmtA(picked.units)} is worth {worth(picked.units, wallet)}</p>}
                <button type="button" onClick={() => void confer()} disabled={!picked || busy} className="mt-3 min-h-[48px] w-full rounded-xl bg-[#C9A45C] font-serif text-base text-[#0B1224] disabled:opacity-40">{busy ? 'Conferring…' : picked ? `Confer ${picked.title}` : 'Choose an honour'}</button>
              </>
            )}
            {note && <p role="alert" className="mt-2 text-center text-sm text-amber-200">{note}</p>}
          </div>
        </div>
      )}
    </>
  );
}
