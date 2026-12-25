'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Institution } from '@/lib/institutions/client';

interface Line { title: string; detail: string; value: string; go: string }

/** Only what needs action, biggest first. */
export function Today({ institution, canManage, pick }: { institution: Institution; canManage: boolean; pick: (tab: string) => void }) {
  const [data, setData] = useState<{ help: number; lines: Line[] } | null>(null);

  useEffect(() => {
    let off = false;
    (async () => {
      const sb = createClient();
      const [r, d, p] = await Promise.all([
        sb.rpc('institution_report', { p_institution: institution.id }),
        sb.from('departments').select('id, head_id').eq('institution_id', institution.id),
        canManage ? sb.from('institution_partnerships').select('id').eq('to_id', institution.id).eq('status', 'requested') : null,
      ]);
      const report = r.data as null | { courses: { waiting: number; materials: number }[]; students: { average: number | null; exams_missed: number; work_missed: number }[]; topics: { code: string; topic: string; percent: number }[] };
      const help = report?.students.filter(s => (s.average !== null && s.average < 50) || s.exams_missed || s.work_missed).length || 0;
      const lines: Line[] = [];
      const waiting = report?.courses.reduce((n, c) => n + c.waiting, 0) || 0;
      const quiet = report?.courses.filter(c => !c.materials).length || 0;
      const headless = d.data?.filter(x => !x.head_id).length || 0;
      if (!d.data?.length) lines.push({ title: 'Add your departments', detail: 'Start here', value: '›', go: 'departments' });
      if (p?.data?.length) lines.push({ title: 'Partner request', detail: 'Waiting for your answer', value: String(p.data.length), go: 'partners' });
      if (headless && canManage) lines.push({ title: 'No head yet', detail: 'Departments to invite a head for', value: String(headless), go: 'departments' });
      if (waiting) lines.push({ title: 'Questions to check', detail: 'Students cannot see them yet', value: String(waiting), go: 'departments' });
      if (quiet) lines.push({ title: 'Quiet courses', detail: 'No materials added yet', value: String(quiet), go: 'reports' });
      const weak = report?.topics[0];
      if (weak) lines.push({ title: weak.topic, detail: `Weakest topic · ${weak.code}`, value: `${weak.percent}%`, go: 'reports' });
      if (!off) setData({ help, lines });
    })();
    return () => { off = true; };
  }, [institution.id, canManage]);

  if (!data) return <p className="text-xs text-[var(--text-muted)]">Loading…</p>;
  return (
    <div>
      <button type="button" className="block w-full py-4 text-left" onClick={() => pick('reports')}>
        <span className="block text-6xl font-extrabold leading-none tracking-tighter text-[#8a6d2f] dark:text-[#cbb27c]">{data.help}</span>
        <span className="block text-base font-bold text-[var(--text)]">{data.help === 1 ? 'student needs help' : 'students need help'}</span>
        <span className="block text-[11px] text-[var(--text-muted)]">Low mock score, missed exam or missed work</span>
      </button>
      {data.lines.map(l => (
        <button key={l.title + l.detail} type="button" onClick={() => pick(l.go)} className="flex min-h-[60px] w-full items-center justify-between gap-3 border-t border-[var(--border-subtle)] text-left">
          <span><span className="block text-[15px] font-bold text-[var(--text)]">{l.title}</span><span className="block text-[11px] text-[var(--text-muted)]">{l.detail}</span></span>
          <span className="text-lg font-extrabold text-[var(--text)]">{l.value}</span>
        </button>
      ))}
    </div>
  );
}
