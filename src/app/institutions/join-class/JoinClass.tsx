'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';

const field = 'mt-3 w-full border-b border-[var(--border)] bg-transparent py-3 text-[16px] text-[var(--text)] outline-none focus:border-[#cbb27c]';
const gold = 'mt-8 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#cbb27c] px-6 text-sm font-semibold text-[#1c1608] disabled:opacity-60';

const deptName = (c: object) => (c as { departments?: { name?: string } | null }).departments?.name;

export function JoinClass({ initialCode }: { initialCode: string }) {
  const { user, loading } = useAuth();
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [matric, setMatric] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ course: string; institution: string; status: string } | null>(null);
  const [mine, setMine] = useState<{ course_id: string; status: string; courses: { code: string; title: string } | null }[]>([]);

  const [due, setDue] = useState<{ id: string; course_id: string; title: string; due_at: string; courses: { code: string } | null }[]>([]);

  const [teach, setTeach] = useState<{ id: string; code: string; title: string }[]>([]);

  useEffect(() => {
    if (!user) return;
    createClient().from('courses').select('id, code, title, departments(name)').eq('lecturer_id', user.id).order('code')
      .then(({ data }) => setTeach(data || []));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const sb = createClient();
    // handed-in work is left out
    sb.from('course_posts').select('id, course_id, title, due_at, courses(code)').eq('kind', 'assignment')
      .gt('due_at', new Date().toISOString()).order('due_at').limit(20)
      .then(async ({ data }) => {
        const list = (data || []) as unknown as typeof due;
        const { data: sent } = await sb.from('course_submissions').select('post_id').eq('student_id', user.id);
        setDue(list.filter(x => !sent?.some(s => s.post_id === x.id)));
      });
    createClient().from('course_students').select('course_id, status, courses(code, title)').eq('profile_id', user.id)
      .then(({ data }) => setMine((data || []) as unknown as typeof mine));
  }, [user, done]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { data, error: failed } = await createClient().rpc('join_course', { p_code: code, p_name: name, p_matric: matric });
    setBusy(false);
    if (failed) { setError(failed.message); return; }
    setDone((data as { course: string; institution: string; status: string }[])[0]);
  };

  return (
    <div className="content-wrapper mx-auto max-w-sm py-8">
      <h1 className="text-2xl font-semibold text-[var(--text)]">My classes</h1>
      {!loading && !user ? (
        <Link href={`/login?redirect=${encodeURIComponent(`/institutions/join-class?code=${initialCode}`)}`} className={gold}>Sign in to join</Link>
      ) : done ? (
        <div className="mt-6">
          <p className="text-lg text-[var(--text)]">{done.course}</p>
          <p className="text-sm text-[var(--text-muted)]">{done.institution}</p>
          <p className="mt-4 text-sm text-[var(--text)]">{done.status === 'active' ? 'You are in.' : 'Waiting for your lecturer to approve you.'}</p>
        </div>
      ) : (
        <form onSubmit={join}>
          <input required value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Class code" aria-label="Class code" className={field} autoCapitalize="characters" />
          <input required value={name} onChange={e => setName(e.target.value)} placeholder="Full name" aria-label="Full name" className={field} autoComplete="name" />
          <input required value={matric} onChange={e => setMatric(e.target.value)} placeholder="Matric number" aria-label="Matric number" className={field} />
          <p className="mt-4 text-xs text-[var(--text-muted)]">Your lecturers and school will see your name, matric number, class work and how much of your course books you read. Not your other reading or your chats. <Link href="/privacy" className="underline">Privacy</Link></p>
          {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={gold}>{busy ? 'Joining…' : 'I agree, join'}</button>
        </form>
      )}
      {due.some(d => mine.some(m => m.course_id === d.course_id)) && (
        <div className="mt-10">
          <h2 className="text-xs font-semibold text-[var(--text-muted)]">Due</h2>
          {due.filter(d => mine.some(m => m.course_id === d.course_id)).map(d => (
            <Link key={d.id} href={`/institutions/courses/${d.course_id}`} className="flex min-h-[48px] items-center justify-between gap-3 border-b border-[var(--border-subtle)] text-sm text-[var(--text)]">
              <span>{d.courses?.code} · {d.title}</span>
              <span className="text-xs text-[var(--text-muted)]">{new Date(d.due_at).toLocaleDateString()}</span>
            </Link>
          ))}
        </div>
      )}
      {teach.length > 0 && (
        <div className="mt-10">
          <h2 className="text-xs font-semibold text-[var(--text-muted)]">I teach</h2>
          {teach.map(c => (
            <Link key={c.id} href={`/institutions/courses/${c.id}`} className="flex min-h-[52px] items-center border-b border-[var(--border-subtle)] text-[15px] font-bold text-[var(--text)]"><span className="py-2">{c.code} · {c.title}{deptName(c) && <span className="block text-xs font-normal text-[var(--text-muted)]">{deptName(c)}</span>}</span></Link>
          ))}
        </div>
      )}
      <Link href="/classrooms" className="mt-6 flex min-h-[48px] items-center text-sm font-bold text-[#8a6d2f] dark:text-[#cbb27c]">Live classes ›</Link>
      {mine.length > 0 && (
        <div className="mt-10">
          <h2 className="text-xs font-semibold text-[var(--text-muted)]">My classes</h2>
          {mine.map(c => (
            <Link key={c.course_id} href={`/institutions/courses/${c.course_id}`} className="flex min-h-[48px] items-center justify-between gap-3 border-b border-[var(--border-subtle)] text-sm text-[var(--text)]">
              <span>{c.courses?.code} · {c.courses?.title}</span>
              <span className="text-xs text-[var(--text-muted)]">{c.status === 'active' ? 'Open' : 'Waiting'}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
