'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';

interface Request { status: 'pending' | 'approved' | 'rejected'; reason: string | null }
const field = 'w-full border-b border-[var(--border)] bg-transparent py-3 text-[16px] text-[var(--text)] outline-none focus:border-[#cbb27c]';

/** Readers become creators at once; new creators have limits for 14 days. */
export function BecomeCreator({ config }: { config: { min_payout_usd: number } }) {
  const { user, profile } = useAuth();
  const [request, setRequest] = useState<Request | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [link, setLink] = useState('');
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    createClient().from('creator_applications').select('status, reason').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => setRequest(data as Request | null));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)]">Become a creator</h1>
        <p className="my-3 text-sm text-[var(--text-muted)]">Sign in first.</p>
        <Link href="/login?redirect=/creators/dashboard" className="font-bold text-[#8a6d2f] underline dark:text-[#cbb27c]">Sign in</Link>
      </div>
    );
  }

  if (request?.status === 'pending') {
    return (
      <div className="mx-auto max-w-md py-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)]">Request sent</h1>
        <p className="mt-3 text-[var(--text-muted)]">We are checking it. You will get an alert in your Inbox.</p>
      </div>
    );
  }

  return (
    <form className="mx-auto max-w-md py-3" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError('');
      const { data, error } = await createClient().rpc('apply_creator', { p_name: name.trim() || profile?.display_name || '', p_about: about, p_link: link });
      setBusy(false);
      if (error) setError(error.message.startsWith('Confirm your email') ? 'Confirm your email first. Check your inbox.' : 'Could not send. Check the fields and try again.');
      else if (data === 'approved') window.location.assign('/creators/dashboard');
      else setRequest({ status: data as Request['status'], reason: null });
    }}>
      <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)]">Become a creator</h1>
      <p className="mb-4 mt-2 text-sm text-[var(--text-muted)]">You can post straight away. For 14 days: 3 Briefs and 1 book or post a day, and no public live classes. Payouts from the creator pool start at ${config.min_payout_usd} and are checked first.</p>
      {request?.status === 'rejected' && <p className="mb-3 text-sm text-red-600">Your last request was not approved{request.reason ? `: ${request.reason}` : '.'} You can send a new one.</p>}
      <input className={field} value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder={profile?.display_name || 'Your author name'} aria-label="Author name" />
      <textarea className={field} required minLength={20} maxLength={1000} rows={3} value={about} onChange={e => setAbout(e.target.value)} placeholder="What will you publish or teach?" aria-label="What will you publish or teach?" />
      <input className={field} maxLength={300} value={link} onChange={e => setLink(e.target.value)} placeholder="A link to your work (optional)" aria-label="Link to your work" />
      <label className="flex min-h-[48px] items-center gap-3 text-sm text-[var(--text)]">
        <input type="checkbox" required checked={mine} onChange={e => setMine(e.target.checked)} className="h-5 w-5 accent-[#cbb27c]" />
        <span>I will publish only work I have the right to share, and I accept the <Link href="/terms" className="underline">terms</Link>.</span>
      </label>
      {error && <p role="status" className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={busy || request === undefined} className="mt-4 min-h-[52px] w-full rounded-2xl bg-[#cbb27c] text-base font-extrabold text-[#1c1608] disabled:opacity-50">{busy ? 'One moment…' : 'Become a creator'}</button>
    </form>
  );
}
