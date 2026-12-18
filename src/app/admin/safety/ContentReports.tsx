'use client';

import { useCallback, useEffect, useState } from 'react';

interface Row {
  id: string; kind: string; ref_id: string; reason: string; snapshot: string; status: string; created_at: string;
  reporter_name: string; reported_name: string; admin_note: string;
}
/** Reports of posts, comments, works and classes. */
export function ContentReports() {
  const [status, setStatus] = useState('open');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError(''); setRows(null);
    const res = await fetch(`/api/admin/content-reports?status=${status}`, { cache: 'no-store' }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) { setError(data?.error || 'Check your connection.'); return; }
    setRows(data.reports);
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const set = async (id: string, next: string) => {
    const note = next === 'closed' ? (window.prompt('Note (what you decided):') ?? '') : '';
    await fetch('/api/admin/content-reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status: next, note }) });
    load();
  };

  return (
    <div>
      <div className="mb-3 flex gap-2">
        {['open', 'reviewed', 'closed'].map(s => (
          <button key={s} onClick={() => setStatus(s)} className={`min-h-[36px] rounded-full px-3 text-xs ${status === s ? 'bg-[var(--primary)] text-white' : 'border border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}>{s}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      {!rows && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
      {rows && rows.length === 0 && <p className="text-sm text-[var(--text-muted)]">Nothing here.</p>}
      <div className="space-y-3">
        {rows?.map(r => (
          <div key={r.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-sm">
            <div className="flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">
              <b className="text-[var(--text)]">{r.kind}</b><span>reason: {r.reason}</span>
              <span>by {r.reporter_name}</span><span>about {r.reported_name}</span>
              <span>{new Date(r.created_at).toLocaleString()}</span>
            </div>
            <p className="mt-2 whitespace-pre-line break-words text-[var(--text-secondary)]">{r.snapshot.slice(0, 600) || '(no copy)'}</p>
            {r.admin_note && <p className="mt-1 text-xs text-[var(--text-muted)]">Note: {r.admin_note}</p>}
            <div className="mt-2 flex gap-2">
              {r.status !== 'reviewed' && <button onClick={() => set(r.id, 'reviewed')} className="min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-xs">Mark reviewed</button>}
              {r.status !== 'closed' && <button onClick={() => set(r.id, 'closed')} className="min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-xs">Close</button>}
              {r.status !== 'open' && <button onClick={() => set(r.id, 'open')} className="min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-xs">Reopen</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
