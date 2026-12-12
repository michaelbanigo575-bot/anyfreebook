'use client';

import { useCallback, useEffect, useState } from 'react';
import { OFFICIAL_DOMAIN, OFFICIAL_NAME, WELCOME_LIMIT, isOfficialEmail, type WelcomeState } from '@/lib/chat/welcome';

export interface WelcomeSource {
  load(): Promise<WelcomeState>;
  save(body: string, enabled: boolean, senderEmail: string): Promise<void>;
  /** Returns how many were sent. */
  sendExisting(): Promise<number>;
}

const button = 'min-h-[40px] rounded-lg px-4 text-xs font-semibold border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50';
const solid = 'min-h-[40px] rounded-lg px-4 text-xs font-semibold bg-[var(--primary)] text-[var(--on-primary)] disabled:opacity-50';

export function WelcomeMessage({ source }: { source: WelcomeSource }) {
  const [state, setState] = useState<WelcomeState | null>(null);
  const [body, setBody] = useState('');
  const [from, setFrom] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const next = await source.load(); setState(next); setBody(next.body); setFrom(next.senderIsOfficial ? next.senderEmail || '' : ''); }
    catch (e) { setError((e as Error).message || 'Could not load the welcome message.'); }
  }, [source]);
  useEffect(() => { load(); }, [load]);

  const act = async (work: () => Promise<string>) => {
    setBusy(true); setError(''); setNote('');
    try { const done = await work(); await load(); setNote(done); }
    catch (e) { setError((e as Error).message || 'That didn’t work.'); }
    setBusy(false);
    setConfirm(false);
  };
  const official = !!state?.senderIsOfficial;
  const changed = !!state && (body !== state.body || from.trim().toLowerCase() !== (official ? state.senderEmail || '' : ''));
  const ready = !!body.trim() && isOfficialEmail(from);

  return (
    <section className="max-w-3xl mb-4 rounded-xl bg-[var(--surface)] px-4">
      <h2 className="min-h-[44px] flex items-center text-sm font-semibold text-[var(--text)]">
        Welcome message: {state ? (state.enabled ? 'on' : 'off') : 'loading…'}
      </h2>
      <div className="pb-4 space-y-3">
        {error && <p role="alert" className="text-sm text-amber-600 dark:text-amber-300">{error}</p>}
        {note && <p role="status" className="text-sm text-[var(--success)]">{note}</p>}
        {state && (
          <>
            <p className="text-xs text-[var(--text-muted)]">
              Sent as a direct message from <strong className="text-[var(--text)]">{OFFICIAL_NAME}</strong> when someone turns chat on. To read replies, sign in as the team account.
            </p>
            {state.enabled && !official && <p role="alert" className="text-sm text-amber-600 dark:text-amber-300">It is currently sent from {state.senderName}, a personal account. Choose the team account and save, or switch it off.</p>}
            <label className="block text-xs text-[var(--text-muted)]">Team account email (ends in {OFFICIAL_DOMAIN})
              <input type="email" value={from} onChange={e => setFrom(e.target.value)} maxLength={254} placeholder={`hello${OFFICIAL_DOMAIN}`} className="mt-1 w-full rounded-lg bg-[var(--bg)] border border-[var(--border)] px-3 py-2 text-sm text-[var(--text)]" />
            </label>
            <p className="text-[11px] text-[var(--text-muted)]">Saving names that account {OFFICIAL_NAME}. It must already exist and have messages turned on.</p>
            <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={WELCOME_LIMIT} rows={14} aria-label="Welcome message" className="w-full rounded-lg bg-[var(--bg)] border border-[var(--border)] px-3 py-2 text-sm text-[var(--text)]" />
            <p className="text-[11px] text-[var(--text-muted)]">{body.length} of {WELCOME_LIMIT} characters. Each person gets it once. Changing the words doesn’t send it again.</p>
            <div className="flex flex-wrap gap-2">
              {state.enabled ? (
                <>
                  <button type="button" disabled={busy || !ready || !changed} onClick={() => act(async () => { await source.save(body, true, from); return 'Saved'; })} className={solid}>Save changes</button>
                  <button type="button" disabled={busy} onClick={() => act(async () => { await source.save(body, false, from); return 'Welcome message switched off'; })} className={button}>Switch off</button>
                </>
              ) : <button type="button" disabled={busy || !ready} onClick={() => act(async () => { await source.save(body, true, from); return 'Welcome message switched on'; })} className={solid}>Save and switch on</button>}
            </div>
            {state.enabled && official && state.waiting > 0 && !changed && (!confirm
              ? <button type="button" disabled={busy} onClick={() => setConfirm(true)} className={button}>Send to {state.waiting} existing {state.waiting === 1 ? 'member' : 'members'}</button>
              : (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                  <p className="text-sm text-[var(--text)]">Send this message now to {state.waiting} {state.waiting === 1 ? 'person who' : 'people who'} turned chat on earlier? It can’t be unsent.</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy} onClick={() => act(async () => { const n = await source.sendExisting(); return `Sent to ${n} ${n === 1 ? 'person' : 'people'}`; })} className={solid}>Confirm: send</button>
                    <button type="button" onClick={() => setConfirm(false)} className={button}>Cancel</button>
                  </div>
                </div>
              ))}
            {state.enabled && state.waiting === 0 && <p className="text-xs text-[var(--text-muted)]">Every current member who can receive it has had it.</p>}
          </>
        )}
      </div>
    </section>
  );
}
