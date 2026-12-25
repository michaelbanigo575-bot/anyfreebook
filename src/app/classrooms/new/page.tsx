'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { createClassroom } from '@/lib/classrooms/client';
import { createClient } from '@/lib/supabase/client';
import { SignInGate } from '@/components/SignInGate';

interface PubOption { id: string; title: string }
interface ClassCourse { id: string; code: string; title: string; school: string; partners: { id: string; name: string }[] }
const choice = (on: boolean) => `block w-full border-t border-[var(--border-subtle)] py-3 text-left text-[15px] ${on ? 'font-extrabold text-[#8a6d2f] dark:text-[#cbb27c]' : 'text-[var(--text)]'}`;

export default function NewClassroomPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState('');
  const [duration, setDuration] = useState(60);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [publicationId, setPublicationId] = useState('');
  const [pubs, setPubs] = useState<PubOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ roomCode: string; inviteToken: string | null } | null>(null);
  const [courses, setCourses] = useState<ClassCourse[] | null>(null);
  const [courseId, setCourseId] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const course = courses?.find(c => c.id === courseId);

  useEffect(() => {
    if (!user) return;
    createClient().from('publications').select('id, title').eq('author_id', user.id).eq('status', 'published')
      .then(({ data }) => setPubs((data as PubOption[]) || []));
    const loadCourses = async () => {
      const sb = createClient();
      const { data } = await sb.rpc('my_class_courses');
      const list = (data || []) as ClassCourse[];
      const wanted = new URLSearchParams(window.location.search).get('course');
      // a head or school admin who is not the named lecturer must still get this course, never a public class by mistake
      if (wanted && !list.some(c => c.id === wanted)) {
        const { data: may } = await sb.rpc('course_may_host', { p_course: wanted });
        const { data: one } = may ? await sb.from('courses').select('id, code, title').eq('id', wanted).maybeSingle() : { data: null };
        if (one) list.unshift({ ...one, school: 'Your school', partners: [] });
      }
      setCourses(list);
      if (wanted && list.some(c => c.id === wanted)) setCourseId(wanted);
    };
    void loadCourses();
  }, [user]);

  if (!loading && !user) {
    return (
      <SignInGate icon="🎓" title="Host a live class" intro="Teach for free with video, screen share and chat. It takes a free account." redirect="/classrooms/new" />
    );
  }

  // lecturers and guest lecturers may host for their courses without an author account
  if (!loading && user && !profile?.is_creator && courses !== null && courses.length === 0) {
    return (
      <div className="content-wrapper py-10 text-center max-w-md mx-auto">
        <p className="text-5xl mb-4">🚀</p>
        <h1 className="text-xl font-bold text-[var(--text)] mb-2">Classrooms are for authors</h1>
        <p className="text-sm text-[var(--text-muted)] mb-6">Create your free author account first, then host live classes for your readers.</p>
        <a href="/creators/dashboard" className="inline-flex px-6 py-2.5 rounded-xl accent-gradient text-sm font-semibold">Become an author</a>
      </div>
    );
  }

  const submit = async () => {
    setError(null);
    if (!title.trim()) { setError('Give your class a title.'); return; }
    if (!when) { setError('Pick a date and time.'); return; }
    const scheduledAt = new Date(when);
    if (isNaN(scheduledAt.getTime())) { setError('That date looks invalid.'); return; }

    // Warn about overlapping classes the host already scheduled
    if (user) {
      const windowStart = new Date(scheduledAt.getTime() - 2 * 60 * 60 * 1000).toISOString();
      const windowEnd = new Date(scheduledAt.getTime() + duration * 60 * 1000).toISOString();
      const { data: clash } = await createClient()
        .from('classrooms')
        .select('title, scheduled_at, duration_min')
        .eq('host_id', user.id)
        .neq('status', 'ended')
        .gte('scheduled_at', windowStart)
        .lte('scheduled_at', windowEnd)
        .limit(3);
      const overlapping = (clash || []).find(c => {
        const start = new Date(c.scheduled_at).getTime();
        const end = start + (c.duration_min || 60) * 60000;
        return start < scheduledAt.getTime() + duration * 60000 && end > scheduledAt.getTime();
      });
      if (overlapping) {
        const ok = confirm(`⚠️ You already have "${overlapping.title}" scheduled at ${new Date(overlapping.scheduled_at).toLocaleString()} — it overlaps with this class.\n\nSchedule anyway?`);
        if (!ok) return;
      }
    }

    setSaving(true);
    const { error, roomCode, inviteToken } = await createClassroom({
      title, description, scheduledAt: scheduledAt.toISOString(),
      durationMin: duration, visibility, publicationId: publicationId || null,
      courseId: courseId || null, partnerId: partnerId || null,
    });
    setSaving(false);
    if (error) { setError(error); return; }
    setCreated({ roomCode: roomCode!, inviteToken: inviteToken ?? null });
  };

  if (created) {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://anyfreebook.com';
    const link = `${base}/class/${created.roomCode}${created.inviteToken ? `?t=${created.inviteToken}` : ''}`;
    return (
      <div className="content-wrapper py-8 max-w-lg mx-auto text-center">
        <p className="text-5xl mb-4">🎉</p>
        <h1 className="text-2xl font-display font-bold text-[var(--text)] mb-2">Class scheduled!</h1>
        <p className="text-sm text-[var(--text-muted)] mb-6">
          {course ? `${course.code} students have been told. Only they can enter.` : `Share this link with your students${visibility === 'private' ? ' — it contains the private invite token' : ''}:`}
        </p>
        <div className="flex items-center gap-2 mb-6">
          <code className="flex-1 px-4 py-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-xs text-[var(--text)] break-all text-left">{link}</code>
          <button
            onClick={() => navigator.clipboard.writeText(link)}
            className="px-4 py-3 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold flex-shrink-0"
          >
            Copy
          </button>
        </div>
        <div className="flex gap-3 justify-center">
          <button onClick={() => router.push(`/class/${created.roomCode}${created.inviteToken ? `?t=${created.inviteToken}` : ''}`)} className="px-5 py-2.5 rounded-xl accent-gradient text-sm font-semibold">
            Go to classroom
          </button>
          <button onClick={() => router.push('/classrooms')} className="px-5 py-2.5 rounded-xl border border-[var(--border)] text-sm font-medium text-[var(--text)]">
            All classes
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="content-wrapper py-5 max-w-xl mx-auto">
      <h1 className="text-2xl font-display font-bold text-[var(--text)] mb-1">🎓 Host a live class</h1>
      <p className="text-sm text-[var(--text-muted)] mb-6">Teach from your published work — live video, screen sharing, and chat, right on ANYFREEBOOK.</p>

      <div className="space-y-4">
        <div role="radiogroup" aria-label="Who is this class for?">
          <p className="text-lg font-extrabold text-[var(--text)]">Who is this class for?</p>
          {[{ on: !courseId && visibility === 'public', label: 'Everyone', hint: 'Public, under your name', pick: () => { setCourseId(''); setVisibility('public'); } },
            { on: !courseId && visibility === 'private', label: 'My own people', hint: 'Only people with your private link', pick: () => { setCourseId(''); setVisibility('private'); } },
            ...(courses || []).map(c => ({ on: courseId === c.id, label: `${c.code} · ${c.title}`, hint: `${c.school} · its students only`, pick: () => { setCourseId(c.id); setPartnerId(''); } })),
          ].map((o, i) => (
            <button key={i} type="button" role="radio" aria-checked={o.on} onClick={o.pick} className={choice(o.on)}>
              {o.on ? '● ' : '○ '}{o.label}<span className="block text-xs font-normal text-[var(--text-muted)]">{o.hint}</span>
            </button>
          ))}
          {course && course.partners.length > 0 && (
            <select value={partnerId} onChange={e => setPartnerId(e.target.value)} aria-label="Also open to a partner school" className="w-full border-b border-[var(--border)] bg-transparent py-2 text-[16px] text-[var(--text)]">
              <option value="">Only {course.school}</option>
              {course.partners.map(p => <option key={p.id} value={p.id}>Also students of {p.name}</option>)}
            </select>
          )}
          <p className="mt-2 text-xs text-[var(--text-muted)]">{course ? `${course.school} sees that the class was held, how long it ran and who attended. Not the chat. A held class cannot be deleted.` : 'No school sees this class.'}</p>
        </div>
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Class title (e.g. 'Chapter 3 walkthrough: Thermodynamics')"
          className="w-full px-4 py-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] font-semibold outline-none focus:border-[var(--primary)]"
        />
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="What will you cover? (optional)"
          rows={3}
          className="w-full px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)] resize-none"
        />

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5 block">Date & time</label>
            <input
              type="datetime-local"
              value={when}
              onChange={e => setWhen(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5 block">Duration</label>
            <select value={duration} onChange={e => setDuration(+e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]">
              {[30, 45, 60, 90, 120].map(d => <option key={d} value={d}>{d} minutes</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5 block">Linked publication (optional)</label>
          <select value={publicationId} onChange={e => setPublicationId(e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]">
            <option value="">None — standalone class</option>
            {pubs.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <p className="text-[11px] text-[var(--text-muted)] mt-1">Students get a link to read along while you teach.</p>
        </div>

        {error && <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{error}</p>}

        <button onClick={submit} disabled={saving} className="w-full py-3 rounded-xl accent-gradient font-semibold transition-all disabled:opacity-60">
          {saving ?'Scheduling…' : 'Schedule class'}
        </button>

        <p className="text-[11px] text-[var(--text-muted)] text-center">
          No downloads, no sign-ups — your class runs right in the browser with video, mic and screen share. Just hit &ldquo;Start class&rdquo; when it&apos;s time.
        </p>
      </div>
    </div>
  );
}
