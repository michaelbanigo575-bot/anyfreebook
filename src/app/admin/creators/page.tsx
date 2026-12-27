'use client';

import { useCallback, useEffect, useState } from 'react';

interface Row { user_id: string; name: string; about: string; link: string | null; email: string; created_at: string }

export default function AdminCreatorsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [held, setHeld] = useState<{ kind: string; id: string; text: string }[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const res = await fetch('/api/admin/creators');
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(json.error || 'Could not load.'); return; }
    setError(''); setRows(json.requests); setHeld(json.held || []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const decide = async (r: Row, approve: boolean) => {
    const reason = approve ? '' : prompt('Why not? The person will see this.');
    if (reason === null) return;
    const res = await fetch('/api/admin/creators', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.user_id, approve, reason }) });
    if (!res.ok) { setError('Could not save.'); return; }
    await load();
  };

  const review = async (h: { kind: string; id: string }, restore: boolean) => {
    const res = await fetch('/api/admin/creators', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id, kind: h.kind, approve: restore }) });
    if (!res.ok) { setError('Could not save.'); return; }
    await load();
  };

  return (
    <div>
      {held.map(h => (
        <div key={h.id} className="border-b border-[var(--border-subtle)] py-3">
          <p className="text-xs font-bold text-red-600">Held after reports · {h.kind}</p>
          <p className="my-1 break-words text-sm text-[var(--text)]">{h.text}</p>
          <button type="button" onClick={() => void review(h, true)} className="mr-5 min-h-[44px] text-sm font-bold">Restore</button>
          <button type="button" onClick={() => void review(h, false)} className="min-h-[44px] text-sm text-red-600">Remove</button>
        </div>
      ))}
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      {rows === null ? !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p> : rows.length === 0 ? <p className="text-sm">No requests waiting.</p> : rows.map(r => (
        <div key={r.user_id} className="border-b border-[var(--border-subtle)] py-3">
          <p className="text-sm font-bold text-[var(--text)]">{r.name}</p>
          <p className="break-all text-xs text-[var(--text-muted)]">{r.email} · {new Date(r.created_at).toLocaleDateString()}</p>
          <p className="my-1 whitespace-pre-wrap break-words text-sm text-[var(--text)]">{r.about}</p>
          {r.link && <p className="break-all text-xs text-[var(--text-muted)]">{r.link}</p>}
          <button type="button" onClick={() => void decide(r, true)} className="mr-5 min-h-[44px] text-sm font-bold">Approve</button>
          <button type="button" onClick={() => void decide(r, false)} className="min-h-[44px] text-sm text-red-600">Decline</button>
        </div>
      ))}
    </div>
  );
}
