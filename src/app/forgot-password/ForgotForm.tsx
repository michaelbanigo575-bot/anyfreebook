'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { AuthCard, authButton, authField } from '@/components/AuthCard';

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    const { error: err } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    if (!err) setSent(true);
    else setError(err.status === 429 ? 'Too many requests. Wait a few minutes, then try again.' : 'We could not send the email. Please try again.');
  };

  const back = <Link href="/login" className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--primary)] hover:underline">Back to sign in</Link>;

  // the same answer whether or not the address has an account
  if (sent) return (
    <AuthCard title="Check your email" text={`If ${email.trim()} has an account, a reset link is on its way. Open it on this device, in this browser. Check spam if you do not see it.`}>
      {back}
    </AuthCard>
  );

  return (
    <AuthCard title="Forgot your password?" text="Enter your email and we will send you a link to choose a new one.">
      <form onSubmit={send} className="space-y-3">
        <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email address" aria-label="Email address" className={authField} />
        {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
        <button type="submit" disabled={busy} className={authButton}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      {back}
    </AuthCard>
  );
}
