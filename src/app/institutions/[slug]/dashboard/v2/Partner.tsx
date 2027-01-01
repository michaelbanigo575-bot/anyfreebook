'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Institution } from '@/lib/institutions/client';
import { Stats } from './ui';

/** Promotion for partner institutions: one announcement, and visits to the public page. */
export function Promotion({ institution }: { institution: Institution & { partner_until?: string | null } }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [views, setViews] = useState<{ week: number; month: number } | null>(null);
  const [note, setNote] = useState('');
  const partner = !!institution.partner_until && institution.partner_until >= new Date().toISOString().slice(0, 10);

  const load = useCallback(async () => {
    const sb = createClient();
    const from = (days: number) => new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const [n, v] = await Promise.all([
      sb.from('institution_notices').select('body, status').eq('institution_id', institution.id).maybeSingle(),
      sb.from('institution_page_views').select('day, views').eq('institution_id', institution.id).gte('day', from(30)),
    ]);
    if (n.data) { setText(n.data.body); setStatus(n.data.status); }
    const rows = (v.data || []) as { day: string; views: number }[];
    setViews({ week: rows.filter(r => r.day >= from(7)).reduce((a, r) => a + r.views, 0), month: rows.reduce((a, r) => a + r.views, 0) });
  }, [institution.id]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setNote('');
    const { error } = await createClient().rpc('set_institution_notice', { p_institution: institution.id, p_body: text });
    if (error) { setNote('Could not save. Only an institution admin of a partner can announce.'); return; }
    setNote(text.trim() ? 'Sent. It shows after review.' : 'Removed.');
    setStatus(text.trim() ? 'pending' : '');
  };

  return (
    <>
      {!institution.verified && <p className="text-sm">Your public page and marks appear once the institution is verified.</p>}
      {views && <Stats items={[{ value: views.week, label: 'page visits, 7 days' }, { value: views.month, label: 'page visits, 30 days' }]} />}
      <h2>Announcement</h2>
      {partner ? (
        <>
          <input value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder="Admission is open…" aria-label="Announcement" />
          <p className="text-xs text-[var(--text-muted)]">{text.length}/200{status && ` · ${status === 'approved' ? 'showing now' : status === 'pending' ? 'waiting for review' : 'not approved'}`}</p>
          <button type="button" onClick={() => void save()} className="min-h-[44px] font-bold text-[var(--primary)]">Send for review</button>
          {note && <p role="status" className="text-sm">{note}</p>}
        </>
      ) : <p className="text-sm text-[var(--text-muted)]">Partner institutions appear on Discover and in the feed, labelled Partner, and can post an announcement. Ask ANYFREEBOOK to become a partner.</p>}
    </>
  );
}
