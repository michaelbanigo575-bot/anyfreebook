'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';

interface Preview { institution: string; slug: string; role: string; department: string | null; usable: boolean }

const ROLE: Record<string, string> = { head: 'Head of department', teacher: 'Lecturer', admin: 'Administrator', student: 'Student' };
const gold = 'inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#cbb27c] px-6 text-sm font-semibold text-[#1c1608] disabled:opacity-60';

export default function JoinInstitutionPage() {
  const router = useRouter();
  const { token } = useParams<{ token: string }>();
  const { user, loading } = useAuth();
  const [invite, setInvite] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    createClient().rpc('invite_preview', { p_token: token }).then(({ data, error: e }) => {
      const row = (data as Preview[] | null)?.[0];
      if (e) setError('Could not open this invite.');
      else if (!row || !row.usable) setError('This invite link has expired or was already used. Ask for a new one.');
      else setInvite(row);
    });
  }, [user, token]);

  const accept = async () => {
    setBusy(true); setError('');
    const { data, error: e } = await createClient().rpc('redeem_institution_invite', { p_token: token });
    if (e) { setError(e.message); setBusy(false); return; }
    router.push(invite?.role === 'student' ? `/institutions/${data}` : `/institutions/${data}/dashboard`);
  };

  return (
    <div className="content-wrapper mx-auto max-w-sm py-10">
      {!loading && !user ? (
        <>
          <h1 className="text-xl font-semibold text-[var(--text)]">You have an invite</h1>
          <p className="mt-2 mb-6 text-sm text-[var(--text-muted)]">Sign in, or make an account, to see it.</p>
          <Link href={`/login?redirect=/institutions/join/${token}`} className={gold}>Sign in</Link>
        </>
      ) : error ? (
        <p role="alert" className="text-sm text-[var(--text)]">{error}</p>
      ) : !invite ? (
        <p className="text-sm text-[var(--text-muted)]">Opening your invite…</p>
      ) : (
        <>
          <p className="text-sm text-[var(--text-muted)]">{invite.institution}</p>
          <h1 className="mt-1 text-2xl font-semibold text-[var(--text)]">{ROLE[invite.role] || invite.role}</h1>
          {invite.department && <p className="mt-1 text-sm text-[var(--text-muted)]">{invite.department}</p>}
          <button type="button" onClick={accept} disabled={busy} className={`${gold} mt-8`}>{busy ? 'Joining…' : 'Accept'}</button>
        </>
      )}
    </div>
  );
}
