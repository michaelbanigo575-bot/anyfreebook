'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { field, gold, link, row, small } from './ui';

interface Post { id: string; kind: 'notice' | 'assignment'; title: string; body: string; due_at: string | null; created_at: string }
interface Work { post_id: string; student_id: string; body: string; submitted_at: string; feedback: string | null }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function CourseWork({ courseId, userId, teaches }: { courseId: string; userId: string; teaches: boolean }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [work, setWork] = useState<Work[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<'notice' | 'assignment'>('notice');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [due, setDue] = useState('');
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState(false);

  const load = useCallback(async () => {
    const sb = createClient();
    const p = await sb.from('course_posts').select('id, kind, title, body, due_at, created_at').eq('course_id', courseId).order('created_at', { ascending: false });
    if (p.error) { setNote('Could not load. Try again.'); setPosts([]); return; }
    const list = (p.data || []) as Post[];
    setPosts(list);
    const ids = list.filter(x => x.kind === 'assignment').map(x => x.id);
    if (ids.length) {
      const w = await sb.from('course_submissions').select('post_id, student_id, body, submitted_at, feedback').in('post_id', ids).limit(2000);
      setWork((w.data || []) as Work[]);
    }
    if (teaches) {
      const s = await sb.from('course_students').select('profile_id, full_name, matric').eq('course_id', courseId);
      setNames(Object.fromEntries((s.data || []).map(x => [x.profile_id, `${x.full_name} · ${x.matric}`])));
    }
  }, [courseId, teaches]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      {note && <p role="status" className="mb-3 text-sm text-[var(--text)]">{note}</p>}
      {teaches && !writing && <button type="button" className={`${gold} mb-4 w-full`} onClick={() => { setWriting(true); setNote(''); }}>Post to class</button>}
      {teaches && writing && (
        <form className="mb-6" onSubmit={async e => {
          e.preventDefault();
          const { error } = await createClient().from('course_posts').insert({
            course_id: courseId, kind, title: title.trim(), body: body.trim(), created_by: userId,
            due_at: kind === 'assignment' && due ? new Date(due).toISOString() : null,
          });
          if (error) { setNote('Could not post.'); return; }
          setTitle(''); setBody(''); setDue(''); setWriting(false); setNote('Posted.'); void load();
        }}>
          <div className="flex gap-5">
            {(['notice', 'assignment'] as const).map(k => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-[44px] text-sm ${kind === k ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{k === 'notice' ? 'Notice' : 'Assignment'}</button>
            ))}
          </div>
          <input required minLength={2} maxLength={160} value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" aria-label="Title" className={`${field} w-full`} />
          <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={5000} rows={3} placeholder={kind === 'notice' ? 'What should the class know?' : 'What should they do?'} aria-label="Details" className={`${field} w-full`} />
          {kind === 'assignment' && <label className={small}>Due<input type="datetime-local" required value={due} onChange={e => setDue(e.target.value)} className={`${field} ml-2`} /></label>}
          <button type="submit" className={`${gold} mt-3 w-full`}>Post</button>
          <button type="button" className="min-h-[44px] w-full text-sm text-[var(--text-muted)]" onClick={() => setWriting(false)}>Cancel</button>
        </form>
      )}
      {posts === null ? <p className={small}>Loading…</p> : posts.length === 0 ? <p className="text-sm text-[var(--text-muted)]">Nothing posted yet.</p> : posts.map(p => (
        <article key={p.id} className={row}>
          <p className="text-lg font-extrabold tracking-tight text-[var(--text)]">{p.title}</p>
          <p className={small}>{p.kind === 'notice' ? `Notice · ${when(p.created_at)}` : `Assignment${p.due_at ? ` · due ${when(p.due_at)}` : ''}`}</p>
          {p.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text)]">{p.body}</p>}
          {p.kind === 'assignment' && (teaches
            ? (
              <details>
                <summary className={`${link} flex cursor-pointer items-center`}>Handed in ({work.filter(w => w.post_id === p.id).length})</summary>
                {work.filter(w => w.post_id === p.id).map(w => <Reply key={w.student_id} work={w} name={names[w.student_id] || 'Student'} done={load} />)}
              </details>
            )
            : <HandIn post={p} work={work.find(w => w.post_id === p.id && w.student_id === userId)} done={load} />)}
          {teaches && <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={async () => {
            if (!confirm(`Remove "${p.title}"${p.kind === 'assignment' ? ' and everything handed in for it' : ''}?`)) return;
            await createClient().from('course_posts').delete().eq('id', p.id); void load();
          }}>Remove</button>}
        </article>
      ))}
    </div>
  );
}

/** The draft is kept on the phone until it has been sent. */
function HandIn({ post, work, done }: { post: Post; work?: Work; done: () => void }) {
  const key = `draft:${post.id}`;
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(localStorage.getItem(key) ?? work?.body ?? ''); }, [key, work?.body]);

  if (work?.feedback) return (
    <div className="mt-2">
      <p className="whitespace-pre-wrap break-words text-sm text-[var(--text-muted)]">{work.body}</p>
      <p className="mt-1 text-sm text-[var(--text)]">Your lecturer: {work.feedback}</p>
    </div>
  );
  return (
    <form className="mt-2" onSubmit={async e => {
      e.preventDefault(); setBusy(true);
      const { error } = await createClient().rpc('submit_work', { p_post: post.id, p_body: text });
      setBusy(false);
      if (error) { setNote(error.message.startsWith('Your lecturer') ? error.message : 'Not sent. Your draft is saved on this phone; try again.'); return; }
      localStorage.removeItem(key); setNote('Handed in.'); done();
    }}>
      <textarea required maxLength={10000} rows={3} value={text} onChange={e => { setText(e.target.value); localStorage.setItem(key, e.target.value); }} placeholder="Your answer, or a link to it" aria-label="Your answer" className={`${field} w-full`} />
      <button type="submit" disabled={busy} className={gold}>{work ? 'Send again' : 'Hand in'}</button>
      {work && <span className={`${small} ml-3`}>Handed in {when(work.submitted_at)}</span>}
      {note && <p role="status" className="mt-1 text-sm text-[var(--text)]">{note}</p>}
    </form>
  );
}

function Reply({ work, name, done }: { work: Work; name: string; done: () => void }) {
  const [text, setText] = useState(work.feedback || '');
  const [note, setNote] = useState('');
  return (
    <div className={row}>
      <p className="text-sm text-[var(--text)]"><Link className="font-bold underline" href={`/messages?to=${work.student_id}`}>{name}</Link><span className={`ml-2 ${small}`}>{when(work.submitted_at)}</span></p>
      <p className="whitespace-pre-wrap break-words text-sm text-[var(--text)]">{work.body}</p>
      <form className="flex items-end gap-3" onSubmit={async e => {
        e.preventDefault();
        const { error } = await createClient().from('course_submissions').update({ feedback: text.trim() || null }).eq('post_id', work.post_id).eq('student_id', work.student_id);
        setNote(error ? 'Not saved.' : 'Saved.'); if (!error) done();
      }}>
        <input value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="Reply to the student" aria-label={`Reply to ${name}`} className={`${field} flex-1`} />
        <button type="submit" className={link}>Send</button>
      </form>
      {note && <p role="status" className={small}>{note}</p>}
    </div>
  );
}
