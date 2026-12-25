'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { gold, link, row, small } from './ui';

interface Exam { id: string; title: string; per_student: number; minutes: number; attempts: number; status: string }
interface Mine { attempt_id: string; exam_id: string; score: number | null; total: number; finished: boolean }
interface Current { done: boolean; position?: number; total?: number; seconds_left?: number; question?: string; options?: string[] }
interface Review {
  score: number; total: number;
  items: { position: number; question: string; topic: string; correct: boolean; right: string; explanation: string | null; source: string | null; reported: boolean }[];
}

export function StudentExams({ courseId }: { courseId: string }) {
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [attempt, setAttempt] = useState<string | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const endsAt = useRef(0);

  const load = useCallback(async () => {
    const sb = createClient();
    const [e, m] = await Promise.all([
      sb.from('mock_exams').select('id, title, per_student, minutes, attempts, status').eq('course_id', courseId).order('created_at', { ascending: false }),
      sb.rpc('my_exam_attempts', { p_course: courseId }),
    ]);
    setExams((e.data || []) as Exam[]);
    setMine((m.data || []) as Mine[]);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  const show = useCallback(async (id: string, data: Current) => {
    setChoice(null);
    if (data.done) {
      const r = await createClient().rpc('exam_review', { p_attempt: id });
      if (r.error) { setMessage('Could not load your result. Open the exam again.'); setCurrent(null); setAttempt(null); void load(); return; }
      setCurrent(null); setReview(r.data as Review); setAttempt(id);
      return;
    }
    endsAt.current = Date.now() + (data.seconds_left || 0) * 1000;
    setLeft(data.seconds_left || 0); setAttempt(id); setReview(null); setCurrent(data);
  }, [load]);

  const start = async (examId: string) => {
    setBusy(true); setMessage('');
    const sb = createClient();
    const s = await sb.rpc('start_exam', { p_exam: examId });
    if (s.error) { setBusy(false); setMessage(s.error.message); return; }
    const c = await sb.rpc('exam_current', { p_attempt: s.data });
    setBusy(false);
    if (c.error) { setMessage('Could not load the question. Try again.'); return; }
    await show(s.data as string, c.data as Current);
  };

  const answer = async (value: number) => {
    if (!attempt || !current?.position) return;
    setBusy(true); setMessage('');
    const r = await createClient().rpc('exam_answer', { p_attempt: attempt, p_position: current.position, p_choice: value });
    setBusy(false);
    // the answer is kept on screen so it can be sent again when the connection returns
    if (r.error) { setMessage('Not sent. Check your connection and press again.'); return; }
    await show(attempt, r.data as Current);
  };

  // The server holds the real clock; this only counts it down on screen
  useEffect(() => {
    if (!current || !attempt) return;
    const timer = setInterval(async () => {
      const seconds = Math.max(0, Math.round((endsAt.current - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds > 0) return;
      clearInterval(timer);
      const c = await createClient().rpc('exam_current', { p_attempt: attempt });
      if (!c.error) await show(attempt, c.data as Current);
    }, 1000);
    return () => clearInterval(timer);
  }, [current, attempt, show]);

  const openReview = async (id: string) => {
    const r = await createClient().rpc('exam_review', { p_attempt: id });
    if (r.error) { setMessage('Could not load that result.'); return; }
    setAttempt(id); setReview(r.data as Review);
  };

  const note = message && <p role="status" className="my-2 text-sm text-red-600">{message}</p>;

  if (current) return (
    <div>
      <div className={`${row} flex justify-between text-sm text-[var(--text-muted)]`}>
        <span>Question {current.position} of {current.total}</span>
        <span className="tabular-nums" aria-label="Time left">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
      </div>
      <p className="py-4 text-[23px] font-extrabold leading-tight tracking-tight text-[var(--text)]">{current.question}</p>
      {current.options?.map((o, i) => (
        <button key={i} type="button" aria-pressed={choice === i} onClick={() => setChoice(i)} className={`${row} flex min-h-[56px] w-full items-center justify-between gap-3 text-left text-[15px] ${choice === i ? 'font-semibold text-[#8a6d2f] dark:text-[#cbb27c]' : 'text-[var(--text)]'}`}>
          <span>{o}</span><span aria-hidden>{choice === i ? '●' : '○'}</span>
        </button>
      ))}
      {note}
      <div className="sticky bottom-16 z-10 bg-[var(--bg)] py-2 md:bottom-0 mt-3 flex justify-between gap-3">
        <button type="button" className={`${link} flex-1`} disabled={busy} onClick={() => void answer(-1)}>Skip</button>
        <button type="button" className={`${gold} flex-[2]`} disabled={busy || choice === null} onClick={() => void answer(choice!)}>{current.position === current.total ? 'Finish' : 'Next'}</button>
      </div>
      <p className={`${small} mt-3`}>You cannot go back to a question.</p>
    </div>
  );

  if (review) return (
    <div>
      <button type="button" className={link} onClick={() => { setReview(null); setAttempt(null); void load(); }}>‹ All exams</button>
      <p className="text-6xl font-extrabold tracking-tighter text-[#8a6d2f] dark:text-[#cbb27c]">{review.score}/{review.total}</p>
      <p className={small}>Practice only. It is not a school result.</p>
      {review.items.map(i => (
        <div key={i.position} className={row}>
          <p className="text-sm text-[var(--text)]">{i.correct ? '✓' : '✗'} {i.question}</p>
          {!i.correct && <p className="text-sm text-[var(--text)]">Answer: {i.right}</p>}
          <p className={small}>{[i.explanation, i.source && `Revise: ${i.source}`].filter(Boolean).join(' ')}</p>
          {i.reported ? <span className={small}>Reported</span> : (
            <button type="button" className={link} onClick={async () => {
              await createClient().rpc('exam_report_question', { p_attempt: attempt, p_position: i.position });
              setReview({ ...review, items: review.items.map(x => x.position === i.position ? { ...x, reported: true } : x) });
            }}>This question is wrong</button>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div>
      {note}
      <p className={`${small} mb-2`}>Practice for your real exams. Your lecturers see your scores.</p>
      {exams === null ? <p className={small}>Loading…</p> : exams.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No mock exams yet. If you have just joined, your lecturer may still need to approve you.</p> : exams.map(e => {
        const tries = mine.filter(m => m.exam_id === e.id);
        const running = tries.some(m => !m.finished);
        return (
          <div key={e.id} className={row}>
            <p className="text-lg font-extrabold text-[var(--text)]">{e.title}</p>
            <p className={small}>{e.per_student} questions · {e.minutes} minutes · {tries.length} of {e.attempts} attempts used</p>
            <div className="flex flex-wrap items-center gap-4">
              {e.status === 'open' && (running || tries.length < e.attempts) && <button type="button" className={gold} disabled={busy} onClick={() => void start(e.id)}>{running ? 'Carry on' : 'Start'}</button>}
              {tries.filter(m => m.finished && m.score !== null).map((m, n) => <button key={m.attempt_id} type="button" className={link} onClick={() => void openReview(m.attempt_id)}>Result {n + 1}: {m.score}/{m.total}</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
