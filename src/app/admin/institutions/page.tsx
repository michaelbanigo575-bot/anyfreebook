'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Row { id: string; name: string; slug: string; type: string; country: string | null; website: string | null; verified: boolean; owner_email: string; partner_until?: string | null; notice: { body: string; status: string } | null }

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

  const send = async (body: object) => {
    const res = await fetch('/api/admin/institutions', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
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
            {r.verified && <button type="button" onClick={() => void send({ id: r.id, partner: !r.partner_until })} className="min-h-[44px] text-xs font-semibold">{r.partner_until ? `Partner until ${r.partner_until} · end` : 'Make partner for a year'}</button>}
            {r.notice && (
              <p className="text-sm text-[var(--text)]">“{r.notice.body}” <span className="text-xs text-[var(--text-muted)]">{r.notice.status}</span>
                {r.notice.status !== 'approved' && <button type="button" onClick={() => void send({ id: r.id, notice: 'approved' })} className="min-h-[44px] px-2 font-semibold">Approve</button>}
                {r.notice.status !== 'rejected' && <button type="button" onClick={() => void send({ id: r.id, notice: 'rejected' })} className="min-h-[44px] px-2 font-semibold">Reject</button>}
              </p>
            )}
          </div>
          <button type="button" onClick={() => void set(r)} className="min-h-[44px] text-sm font-semibold">{r.verified ? 'Verified ✓' : 'Verify'}</button>
        </div>
      ))}
    </div>
  );
}
