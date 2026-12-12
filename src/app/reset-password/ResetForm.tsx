'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { AuthCard, authButton, authField } from '@/components/AuthCard';

/** Reached from the emailed link, which signs the person in before landing here. */
export function ResetForm() {
  const { user, loading } = useAuth();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (password !== again) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    const { error: err } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (err) setError(err.message); else setDone(true);
  };

  if (loading) return <AuthCard title="One moment" text="Checking your link…">{null}</AuthCard>;
  if (done) return (
    <AuthCard title="Password changed" text="Use your new password the next time you sign in.">
      <Link href="/profile" className={authButton}>Continue</Link>
    </AuthCard>
  );
  if (!user) return (
    <AuthCard title="This link did not work" text="It may have expired, been used already, or been opened in a different browser from the one you asked in.">
      <Link href="/forgot-password" className={authButton}>Send a new link</Link>
    </AuthCard>
  );

  return (
    <AuthCard title="Choose a new password" text={user.email || ''}>
      <form onSubmit={save} className="space-y-3">
        <input type="password" required minLength={6} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="New password (min. 6 characters)" aria-label="New password" className={authField} />
        <input type="password" required minLength={6} autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} placeholder="Type it again" aria-label="Type the new password again" className={authField} />
        {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
        <button type="submit" disabled={busy} className={authButton}>{busy ? 'Saving…' : 'Save new password'}</button>
      </form>
    </AuthCard>
  );
}
