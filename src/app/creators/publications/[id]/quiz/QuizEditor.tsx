'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { QuizQuestion } from '@/lib/creators/readers';

const field = 'w-full rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-3 py-2 text-sm';
const outline = 'min-h-[44px] rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-bold disabled:opacity-40';
const blank = (): QuizQuestion => ({ question: '', options: ['', '', '', ''], answer: 0, topic: '' });
const four = (o: string[]) => [...o, '', '', '', ''].slice(0, Math.max(4, o.length));

export function QuizEditor({ id, userId, slug, title, published, saved }: { id: string; userId: string; slug: string; title: string; published: boolean; saved: QuizQuestion[] }) {
  const [list, setList] = useState<QuizQuestion[]>(saved.map(q => ({ ...q, options: four(q.options) })));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const change = (i: number, patch: Partial<QuizQuestion>) => setList(l => l.map((q, n) => n === i ? { ...q, ...patch } : q));

  const draft = async () => {
    setBusy(true); setStatus('Drafting…');
    try {
      const res = await fetch('/api/ai/publication', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, kind: 'quiz' }) });
      const data = await res.json() as { content?: { questions?: { question: string; options: string[]; answer: number }[] } };
      const made = data.content?.questions ?? [];
      if (!res.ok || !made.length) throw new Error();
      setList(l => [...l, ...made.map(q => ({ question: q.question, options: four(q.options), answer: q.answer, topic: '' }))].slice(0, 20));
      setStatus('Drafted. Check every question and answer before saving.');
    } catch { setStatus('The AI couldn’t draft a quiz. Write the questions yourself.'); }
    setBusy(false);
  };

  const save = async () => {
    // empty choices are dropped, and the right answer keeps pointing at the same choice
    const clean: QuizQuestion[] = [];
    for (const [i, q] of list.entries()) {
      const options = q.options.map(o => o.trim()).filter(Boolean);
      const answer = options.indexOf(q.options[q.answer]?.trim());
      if (!q.question.trim() || options.length < 2 || answer < 0) { setStatus(`Question ${i + 1} needs a question, two choices and a right answer.`); return; }
      clean.push({ question: q.question.trim(), options, answer, topic: q.topic.trim() });
    }
    setBusy(true);
    const sb = createClient();
    const { error } = clean.length
      ? await sb.from('author_quizzes').upsert({ publication_id: id, author_id: userId, questions: clean, updated_at: new Date().toISOString() })
      : await sb.from('author_quizzes').delete().eq('publication_id', id);
    setStatus(error ? 'Couldn’t save. Try again.' : clean.length ? 'Saved. Readers now see this quiz under your work.' : 'Quiz removed.');
    setBusy(false);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-3">
      <Link href="/creators/dashboard" className="text-sm text-[var(--primary)]">← Dashboard</Link>
      <h1 className="text-xl font-display font-bold">Quiz: {title}</h1>
      <p className="text-sm text-[var(--text-muted)]">Give questions a topic to see each reader&rsquo;s strengths and weak spots.</p>
      {published && <button onClick={draft} disabled={busy || list.length >= 20} className={outline}>✨ Draft with AI</button>}
      {list.map((q, i) => (
        <div key={i} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3 space-y-2">
          <textarea value={q.question} onChange={e => change(i, { question: e.target.value })} rows={2} aria-label={`Question ${i + 1}`} placeholder={`Question ${i + 1}`} className={field} />
          {q.options.map((o, n) => (
            <div key={n} className="flex items-center gap-2">
              <input type="radio" name={`a${i}`} checked={q.answer === n} onChange={() => change(i, { answer: n })} aria-label={`Choice ${n + 1} is right`} className="h-5 w-5" />
              <input value={o} onChange={e => change(i, { options: q.options.map((x, k) => k === n ? e.target.value : x) })} placeholder={`Choice ${n + 1}`} aria-label={`Choice ${n + 1}`} className={field} />
            </div>
          ))}
          <input value={q.topic} onChange={e => change(i, { topic: e.target.value })} maxLength={40} placeholder="Topic, e.g. Cells" aria-label="Topic" className={field} />
          <button onClick={() => setList(l => l.filter((_, n) => n !== i))} className="min-h-[44px] text-xs font-semibold text-rose-300">Remove question</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setList(l => [...l, blank()])} disabled={list.length >= 20} className={outline}>+ Question</button>
        <button onClick={save} disabled={busy} className="min-h-[44px] rounded-xl accent-gradient px-5 text-sm font-bold disabled:opacity-40">Save quiz</button>
      </div>
      {status && <p role="status" className="text-sm">{status}</p>}
    </div>
  );
}
