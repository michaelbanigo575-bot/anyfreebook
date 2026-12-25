'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { small } from './ui';

interface Draft { id: string; question: string; options: string[]; answer: number; source: string | null; mock_exams: { title: string } }

/** One unchecked question at a time, with the two choices under the thumb. */
export function CheckQuestions({ courseId }: { courseId: string }) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('exam_questions')
      .select('id, question, options, answer, source, mock_exams!inner(title, course_id)')
      .eq('mock_exams.course_id', courseId).eq('status', 'draft').order('created_at').limit(100);
    if (error) setNote('Could not load. Try again.');
    setDrafts((data || []) as unknown as Draft[]);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  if (!drafts) return <p className={small}>Loading…</p>;
  const q = drafts[0];
  if (!q) return <p className="py-6 text-xl font-extrabold text-[var(--text)]">{note || 'Nothing to check.'}</p>;

  const mark = async (status: 'approved' | 'removed') => {
    setBusy(true); setNote('');
    const { error } = await createClient().from('exam_questions').update({ status }).eq('id', q.id);
    setBusy(false);
    if (error) { setNote('Not saved. Press again.'); return; }
    if (drafts.length === 1) void load(); else setDrafts(drafts.slice(1));
  };

  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{q.mock_exams.title} · {drafts.length} left</p>
      <p className="py-4 text-[23px] font-extrabold leading-tight tracking-tight text-[var(--text)]">{q.question}</p>
      {q.options.map((o, i) => <p key={i} className={`border-t border-[var(--border-subtle)] py-3.5 text-[15px] ${i === q.answer ? 'font-extrabold text-[#8a6d2f] dark:text-[#cbb27c]' : 'text-[var(--text)]'}`}>{i === q.answer ? '✓ ' : ''}{o}</p>)}
      {q.source && <p className={`${small} mt-2`}>From {q.source}</p>}
      {note && <p role="status" className="mt-2 text-sm text-red-600">{note}</p>}
      <div className="sticky bottom-16 z-10 bg-[var(--bg)] py-2 md:bottom-0 mt-3 flex gap-3">
        <button type="button" disabled={busy} onClick={() => void mark('removed')} className="min-h-[56px] flex-1 text-base font-bold text-[var(--text-muted)]">Remove</button>
        <button type="button" disabled={busy} onClick={() => void mark('approved')} className="min-h-[56px] flex-[2] rounded-2xl bg-[#cbb27c] text-base font-extrabold text-[#1c1608]">Approve</button>
      </div>
    </div>
  );
}
