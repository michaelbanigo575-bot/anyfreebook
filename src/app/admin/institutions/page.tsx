'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Row { id: string; name: string; slug: string; type: string; country: string | null; website: string | null; verified: boolean; owner_email: string }

export default function AdminInstitutionsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const res = await fetch('/api/admin/institutions');
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(json.error || 'Could not load.'); return; }
    setError(''); setRows(json.institutions);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const set = async (r: Row) => {
    if (r.verified && !confirm(`Remove verification from ${r.name}?`)) return;
    const res = await fetch('/api/admin/institutions', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, verified: !r.verified }) });
    if (!res.ok) { setError('Could not save.'); return; }
    await load();
  };

  return (
    <div>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      <p className="mb-3 text-sm text-[var(--text-muted)]">Check the owner&apos;s email belongs to the institution before verifying.</p>
      {rows === null ? !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p> : rows.length === 0 ? <p className="text-sm">No institutions yet.</p> : rows.map(r => (
        <div key={r.id} className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-3">
          <div className="min-w-0 flex-1">
            <Link href={`/institutions/${r.slug}`} className="text-sm font-semibold text-[var(--text)]">{r.name}</Link>
            <p className="break-all text-xs text-[var(--text-muted)]">{[r.type, r.country, r.owner_email, r.website].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => void set(r)} className="min-h-[44px] text-sm font-semibold">{r.verified ? 'Verified ✓' : 'Verify'}</button>
        </div>
      ))}
    </div>
  );
}
