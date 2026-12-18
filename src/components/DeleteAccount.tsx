'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

/** Confirm-and-delete box for the signed-in person's account. */
export function DeleteAccount() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setSignedIn(!!data.user)).catch(() => setSignedIn(false));
  }, []);

  const remove = async () => {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.error || 'Something went wrong.'); setBusy(false); return; }
      try { await createClient().auth.signOut(); } catch { /* already signed out */ }
      setDone(true);
    } catch {
      setError('No connection. Please try again.'); setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm text-[var(--text-secondary)]">
        Your account has been deleted. <Link href="/" className="font-semibold text-[var(--primary)]">Back to home</Link>
      </div>
    );
  }
  if (signedIn === null) return <div className="h-24 rounded-2xl bg-[var(--bg-secondary)] animate-pulse" aria-hidden />;
  if (!signedIn) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm text-[var(--text-secondary)]">
        Sign in to the account you want to delete, then come back to this page.{' '}
        <Link href="/login?redirect=/delete-account" className="font-semibold text-[var(--primary)]">Sign in</Link>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-red-200 dark:border-red-900 p-4 space-y-3">
      <p className="text-sm text-[var(--text-secondary)]">
        This permanently deletes your profile, library, messages, posts and creator data. It cannot be undone.
      </p>
      <label className="block text-sm text-[var(--text)]">
        Type <strong>DELETE</strong> to confirm
        <input value={text} onChange={e => setText(e.target.value)} autoComplete="off" autoCapitalize="characters"
          className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg)] px-3 py-2.5 text-base" />
      </label>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button onClick={remove} disabled={busy || text.trim() !== 'DELETE'}
        className="w-full min-h-[44px] rounded-xl bg-red-600 text-white text-sm font-semibold disabled:opacity-40">
        {busy ? 'Deleting…' : 'Delete my account forever'}
      </button>
    </div>
  );
}
