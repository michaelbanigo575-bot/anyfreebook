'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

interface Held {
  id: string; title: string; code: string; host: string | null; scheduled_at: string;
  state: 'coming' | 'live' | 'held' | 'missed'; minutes: number | null; enrolled: number | null;
  attended: { name: string; matric: string | null; minutes: number }[];
}
const small = 'text-xs text-[var(--text-muted)]';

/** Live classes held for this school's courses: what was held or missed, and who came. */
export function LiveRecords({ institutionId }: { institutionId: string }) {
  const [list, setList] = useState<Held[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');

  useEffect(() => {
    createClient().rpc('institution_live_classes', { p_institution: institutionId }).then(({ data, error }) => {
      if (error) setError('Could not load live classes.'); else setList(data as Held[]);
    });
  }, [institutionId]);

  const csv = () => {
    const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"`; };
    const lines = [['Course', 'Class', 'Lecturer', 'Date', 'State', 'Minutes', 'Student', 'Matric', 'Minutes attended'],
      ...list!.flatMap(c => (c.attended.length ? c.attended : [{ name: '', matric: '', minutes: '' }]).map(a => [c.code, c.title, c.host, new Date(c.scheduled_at).toLocaleString(), c.state, c.minutes, a.name, a.matric, a.minutes]))];
    const url = URL.createObjectURL(new Blob([lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    const link = document.createElement('a'); link.href = url; link.download = 'live-classes.csv'; link.click(); URL.revokeObjectURL(url);
  };

  const held = list?.filter(c => c.state === 'held' || c.state === 'live').length || 0;
  const missed = list?.filter(c => c.state === 'missed').length || 0;
  return (
    <section className="mb-8">
      <h2 className="text-base font-bold text-[var(--text)]">Live classes</h2>
      {error && <p className={small}>{error}</p>}
      {list && <p className="my-1 text-[var(--text)]"><b className="text-4xl font-extrabold text-[#8a6d2f] dark:text-[#cbb27c]">{held}</b> <span className={small}>held</span> <b className="ml-4 text-4xl font-extrabold">{missed}</b> <span className={small}>missed</span></p>}
      {list?.length === 0 && <p className={small}>A class appears here when a lecturer schedules it for a course.</p>}
      {list?.slice(0, 40).map(c => (
        <div key={c.id} className="border-b border-[var(--border-subtle)] py-2">
          <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? '' : c.id)} className="block min-h-[44px] w-full text-left">
            <span className="block text-[15px] font-bold text-[var(--text)]">{c.code} · {c.title}</span>
            <span className={small}>{[c.host, new Date(c.scheduled_at).toLocaleDateString(), c.state, c.minutes != null && `${c.minutes} min`, c.state !== 'coming' && c.state !== 'missed' && `${c.attended.length}${c.enrolled != null ? ` of ${c.enrolled}` : ''} attended`].filter(Boolean).join(' · ')}</span>
          </button>
          {open === c.id && c.attended.map((a, i) => <p key={i} className="flex justify-between text-sm text-[var(--text)]"><span>{a.name} <span className={small}>{a.matric}</span></span><span>{a.minutes} min</span></p>)}
        </div>
      ))}
      {list && list.length > 0 && <button type="button" onClick={csv} className="min-h-[44px] text-sm font-semibold text-[#8a6d2f] dark:text-[#cbb27c]">Download CSV</button>}
    </section>
  );
}
