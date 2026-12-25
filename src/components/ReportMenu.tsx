'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { REPORT_REASONS, type ReportKind } from '@/lib/reportTypes';

const WORD: Record<ReportKind, string> = { post: 'post', publication: 'work', comment: 'comment', class: 'class', author_message: 'message', brief: 'Brief' };

/** A "..." menu to report an item or block the person who made it. Hidden on your own content. */
export function ReportMenu({ kind, id, ownerId, ownerName, onHidden }: {
  kind: ReportKind; id: string; ownerId: string; ownerName: string; onHidden?: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<'closed' | 'menu' | 'reason' | 'block' | 'done'>('closed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (user?.id === ownerId) return null;
  const close = () => { setStep('closed'); setError(''); };
  const needSignIn = () => router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));

  const report = async (reason: string) => {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id, reason }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Something went wrong.'); setBusy(false); return; }
      setStep('done'); setBusy(false);
    } catch { setError('No connection. Try again.'); setBusy(false); }
  };
  const block = async () => {
    setBusy(true); setError('');
    const { error: e } = await createClient().rpc('chat_block', { p_user: ownerId });
    if (e) { setError('Could not block. Try again.'); setBusy(false); return; }
    setBusy(false); close(); onHidden?.(); router.refresh();
  };
  const finish = () => { close(); onHidden?.(); router.refresh(); };

  const item = 'block w-full text-left px-4 min-h-[44px] text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]';
  return (
    <>
      <button type="button" aria-label={`More options for this ${WORD[kind]}`} onClick={() => (user ? setStep('menu') : needSignIn())}
        className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-full text-lg leading-none text-[var(--text-muted)] hover:bg-[var(--surface-hover)]">⋯</button>
      {step !== 'closed' && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50" onClick={step === 'done' ? finish : close}>
          <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-2 pb-4 text-left">
            {step === 'menu' && (<>
              <button className={item} onClick={() => setStep('reason')}>Report this {WORD[kind]}</button>
              <button className={item} onClick={() => setStep('block')}>Block {ownerName}</button>
              <button className={`${item} text-[var(--text-muted)]`} onClick={close}>Cancel</button>
            </>)}
            {step === 'reason' && (<>
              <p className="px-4 py-2 text-sm font-semibold text-[var(--text)]">Why are you reporting this?</p>
              {REPORT_REASONS.map(r => <button key={r.id} disabled={busy} className={item} onClick={() => report(r.id)}>{r.label}</button>)}
              {error && <p role="alert" className="px-4 text-sm text-red-500">{error}</p>}
              <button className={`${item} text-[var(--text-muted)]`} onClick={close}>Cancel</button>
            </>)}
            {step === 'block' && (
              <div className="px-4 py-2">
                <p className="text-sm font-semibold text-[var(--text)]">Block {ownerName}?</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">You will no longer see their posts, comments or classes, and they cannot message you. You can undo this in Messages.</p>
                {error && <p role="alert" className="mt-2 text-sm text-red-500">{error}</p>}
                <button disabled={busy} onClick={block} className="mt-3 w-full min-h-[44px] rounded-xl bg-red-600 text-white text-sm font-semibold">{busy ? 'Blocking…' : 'Block'}</button>
                <button onClick={close} className="mt-2 w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text)]">Cancel</button>
              </div>
            )}
            {step === 'done' && (
              <div className="px-4 py-2">
                <p className="text-sm font-semibold text-[var(--text)]">Thanks. Our team will review this.</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">It is now hidden for you.</p>
                <button onClick={finish} className="mt-3 w-full min-h-[44px] rounded-xl accent-gradient text-sm font-semibold">Done</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
