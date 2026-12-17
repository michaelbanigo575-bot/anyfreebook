'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Second step after sign-in: the admin access code. */
export function CodeGate({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) { setError('Enter the access code.'); return; }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/admin/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      if (res.ok) { router.refresh(); return; }
      setError((await res.json().catch(() => null))?.error || 'Could not check the code. Try again.');
    } catch { setError('Could not reach the server. Try again.'); }
    setBusy(false);
    setCode('');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 text-[var(--text)]">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-lg">
        <h1 className="text-lg font-bold">Admin access code</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {configured ? 'Enter the code to open the admin area.' : 'No access code is set on the server yet, so the admin area stays closed.'}
        </p>
        {configured && (
          <>
            <input
              type="password" inputMode="numeric" autoComplete="one-time-code" autoFocus
              value={code} onChange={e => { setCode(e.target.value); setError(''); }}
              aria-label="Access code" aria-invalid={!!error}
              className="mt-4 min-h-[48px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-center text-lg tracking-[0.4em] outline-none focus:border-[var(--primary)]"
            />
            {error && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
            <button type="submit" disabled={busy} className="mt-4 min-h-[48px] w-full rounded-xl accent-gradient text-sm font-semibold disabled:opacity-60">
              {busy ? 'Checking…' : 'Open admin'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
