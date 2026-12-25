'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Institution, InstitutionMember, InstitutionRole } from '@/lib/institutions/client';

interface Dept { id: string; name: string; head_id: string | null }
interface Course { id: string; department_id: string; code: string; title: string; lecturer_id: string | null; join_code: string }
interface Student { course_id: string; profile_id: string; full_name: string; matric: string; status: string }

const field = 'min-w-0 border-b border-[var(--border)] bg-transparent py-2.5 text-[16px] text-[var(--text)] outline-none focus:border-[#cbb27c]';
const link = 'min-h-[44px] text-sm font-semibold text-[#8a6d2f] dark:text-[#cbb27c]';
const gold = 'min-h-[52px] w-full rounded-2xl bg-[#cbb27c] px-4 text-base font-extrabold md:w-auto text-[#1c1608] disabled:opacity-50';
const row = 'border-b border-[var(--border-subtle)] py-3';

export function Departments({ institution, myRole, myId, members }: {
  institution: Institution; myRole: InstitutionRole; myId: string; members: InstitutionMember[];
}) {
  const admin = myRole === 'owner' || myRole === 'admin';
  const [depts, setDepts] = useState<Dept[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [lecturers, setLecturers] = useState<{ department_id: string; profile_id: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [names, setNames] = useState('');
  const [roster, setRoster] = useState('');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [shared, setShared] = useState('');

  const load = useCallback(async () => {
    const sb = createClient();
    const d = await sb.from('departments').select('id, name, head_id').eq('institution_id', institution.id).order('name');
    if (d.error) { setNote('Could not load departments.'); setDepts([]); return; }
    const list = (d.data || []) as Dept[];
    setDepts(list);
    const ids = list.map(x => x.id);
    if (!ids.length) return;
    const [c, l] = await Promise.all([
      sb.from('courses').select('id, department_id, code, title, lecturer_id, join_code').in('department_id', ids).order('code'),
      sb.from('department_lecturers').select('department_id, profile_id').in('department_id', ids),
    ]);
    const cs = (c.data || []) as Course[];
    setCourses(cs);
    setLecturers(l.data || []);
    if (cs.length) {
      const s = await sb.from('course_students').select('course_id, profile_id, full_name, matric, status').in('course_id', cs.map(x => x.id)).limit(2000);
      setStudents((s.data || []) as Student[]);
    }
  }, [institution.id]);
  useEffect(() => { void load(); }, [load]);

  const nameOf = (id: string | null) => {
    const m = members.find(x => x.profile_id === id);
    return m ? m.profile?.display_name || m.profile?.email?.split('@')[0] || 'Member' : 'Not assigned';
  };

  /** Runs one change, says what went wrong, then reloads. */
  const run = async (change: PromiseLike<{ error: { message: string } | null }>, ok = '') => {
    const { error } = await change;
    setNote(error ? (error.message.includes('duplicate') ? 'That name is already used.' : 'Could not save that.') : ok);
    await load();
    return !error;
  };

  const invite = async (role: 'head' | 'teacher', department: string) => {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    const { error } = await createClient().from('institution_invites')
      .insert({ institution_id: institution.id, department_id: department, role, token, created_by: myId });
    if (error) { setNote('Could not make the link.'); return; }
    send(`${window.location.origin}/institutions/join/${token}`, 'Invite link (works once, for 7 days)');
  };
  const invitePerson = async (role: 'head' | 'teacher', department: string) => {
    const email = prompt('Email of a person who already uses ANYFREEBOOK')?.trim();
    if (!email) return;
    const { data, error } = await createClient().rpc('invite_person', { p_department: department, p_role: role, p_email: email });
    setShared('');
    setNote(error ? error.message : data === 'sent' ? 'Invite sent to their inbox.' : 'No account uses that email. Send them a link instead.');
  };
  const send = (url: string, label: string) => {
    setShared(url);
    navigator.clipboard?.writeText(url).then(() => setNote(`${label} copied.`), () => setNote(`${label}:`));
  };

  if (depts === null) return <p className="text-sm text-[var(--text-muted)]">Loading…</p>;

  const dept = depts.find(d => d.id === open);
  const banner = (note || shared) && (
    <div className="mb-4 text-sm text-[var(--text)]" role="status">
      {note}
      {shared && (
        <div className="mt-1 break-all text-xs text-[var(--text-muted)]">
          {shared} <a className="ml-1 font-semibold underline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shared)}`}>WhatsApp</a>
        </div>
      )}
    </div>
  );

  if (dept) {
    const manage = admin || dept.head_id === myId;
    const team = lecturers.filter(l => l.department_id === dept.id);
    const mine = courses.filter(c => c.department_id === dept.id && (manage || c.lecturer_id === myId));
    return (
      <div>
        <button type="button" className={link} onClick={() => { setOpen(null); setNote(''); setShared(''); }}>‹ All departments</button>
        <h2 className="text-lg font-semibold text-[var(--text)]">{dept.name}</h2>
        <p className="mb-4 text-sm text-[var(--text-muted)]">Head: {nameOf(dept.head_id)}</p>
        {banner}

        <h3 className="mt-4 text-xs font-semibold text-[var(--text-muted)]">Courses</h3>
        {mine.length === 0 && <p className={`${row} text-sm text-[var(--text-muted)]`}>No courses yet.</p>}
        {mine.map(c => {
          const inClass = students.filter(s => s.course_id === c.id);
          const waiting = inClass.filter(s => s.status === 'pending');
          return (
            <div key={c.id} className={row}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm text-[var(--text)]">{c.code} · {c.title}</div>
                  <div className="text-xs text-[var(--text-muted)]">{inClass.length - waiting.length} {inClass.length - waiting.length === 1 ? 'student' : 'students'} · class code {c.join_code}</div>
                </div>
                <Link href={`/institutions/courses/${c.id}`} className={`${link} inline-flex items-center`}>Open class</Link>
                <button type="button" className={link} onClick={() => send(`${window.location.origin}/institutions/join-class?code=${c.join_code}`, 'Class link')}>Share with students</button>
              </div>
              {manage && (
                <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">Lecturer
                  <select className={field} value={c.lecturer_id || ''} onChange={e => void run(createClient().from('courses').update({ lecturer_id: e.target.value || null }).eq('id', c.id))}>
                    <option value="">Not assigned</option>
                    {/* the person already teaching it stays visible, even if they are not on the department's list */}
                    {c.lecturer_id && !team.some(l => l.profile_id === c.lecturer_id) && <option value={c.lecturer_id}>{nameOf(c.lecturer_id)}</option>}
                    {team.map(l => <option key={l.profile_id} value={l.profile_id}>{nameOf(l.profile_id)}</option>)}
                  </select>
                </label>
              )}
              {waiting.map(s => (
                <div key={s.profile_id} className="flex flex-wrap items-center gap-3 text-sm text-[var(--text)]">
                  <span className="flex-1">{s.full_name} · {s.matric}</span>
                  <button type="button" className={link} onClick={() => void run(createClient().from('course_students').update({ status: 'active' }).eq('course_id', c.id).eq('profile_id', s.profile_id))}>Approve</button>
                  <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={() => void run(createClient().from('course_students').delete().eq('course_id', c.id).eq('profile_id', s.profile_id))}>Decline</button>
                </div>
              ))}
            </div>
          );
        })}
        {manage && (
          <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={async e => {
            e.preventDefault();
            if (await run(createClient().from('courses').insert({ department_id: dept.id, code: code.trim().toUpperCase(), title: title.trim() }))) { setCode(''); setTitle(''); }
          }}>
            <input required minLength={2} maxLength={20} value={code} onChange={e => setCode(e.target.value)} placeholder="Code, e.g. CSC 201" aria-label="Course code" className={`${field} w-40`} />
            <input required minLength={2} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="Course title" aria-label="Course title" className={`${field} flex-1`} />
            <button type="submit" className={gold}>Add course</button>
          </form>
        )}

        <h3 className="mt-8 text-xs font-semibold text-[var(--text-muted)]">Lecturers</h3>
        {team.map(l => <div key={l.profile_id} className={`${row} text-sm text-[var(--text)]`}>{nameOf(l.profile_id)}</div>)}
        {manage && (
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <button type="button" className={link} onClick={() => void invitePerson('teacher', dept.id)}>Invite by email</button>
<button type="button" className={link} onClick={() => void invite('teacher', dept.id)}>Invite a lecturer by link</button>
            <select aria-label="Add a lecturer already in the school" className={field} value=""
              onChange={e => { if (e.target.value) void run(createClient().from('department_lecturers').insert({ department_id: dept.id, profile_id: e.target.value })); }}>
              <option value="">Add one already in the school…</option>
              {members.filter(m => m.role !== 'student' && !team.some(l => l.profile_id === m.profile_id)).map(m => <option key={m.profile_id} value={m.profile_id}>{nameOf(m.profile_id)}</option>)}
            </select>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      {banner}
      {!institution.verified && (
        <p className="mb-4 text-sm text-[var(--text)]">Waiting for ANYFREEBOOK to verify your institution. You can add departments once that is done.</p>
      )}
      {depts.length === 0 && institution.verified && <p className="text-sm text-[var(--text-muted)]">No departments yet.</p>}
      {depts.map(d => (
        <div key={d.id} className={`${row} flex flex-col gap-x-4 sm:flex-row sm:items-center sm:justify-between`}>
          <button type="button" className="min-h-[44px] min-w-0 text-left sm:flex-1" onClick={() => { setOpen(d.id); setNote(''); setShared(''); }}>
            <span className="block text-sm text-[var(--text)]">{d.name}</span>
            <span className="block text-xs text-[var(--text-muted)]">Head: {nameOf(d.head_id)} · {courses.filter(c => c.department_id === d.id).length} courses</span>
          </button>
          {admin && (
            <div className="flex gap-5">
              <button type="button" className={link} onClick={() => void invitePerson('head', d.id)}>{d.head_id ? 'Replace head by email' : 'Invite a head by email'}</button>
              <button type="button" className={link} onClick={() => void invite('head', d.id)}>Head link</button>
            </div>
          )}
        </div>
      ))}
      {admin && institution.verified && (
        <>
          <form className="mt-6" onSubmit={async e => {
            e.preventDefault();
            const rows = [...new Set(names.split('\n').map(n => n.trim()).filter(n => n.length >= 2))].map(name => ({ institution_id: institution.id, name: name.slice(0, 80) }));
            if (rows.length && await run(createClient().from('departments').insert(rows))) setNames('');
          }}>
            <textarea value={names} onChange={e => setNames(e.target.value)} rows={3} placeholder="Add departments, one per line" aria-label="Departments to add" className={`${field} w-full`} />
            <button type="submit" className={`${gold} mt-2`}>Add departments</button>
          </form>
          <form className="mt-8" onSubmit={async e => {
            e.preventDefault();
            const rows = new Map<string, { institution_id: string; matric: string; full_name: string | null }>();
            for (const line of roster.split('\n')) {
              const [matric, ...rest] = line.split(/[,\t]/);
              const m = matric.trim().toUpperCase();
              if (m.length >= 3) rows.set(m, { institution_id: institution.id, matric: m, full_name: rest.join(' ').trim() || null });
            }
            const all = [...rows.values()];
            for (let i = 0; i < all.length; i += 500) {
              if (!await run(createClient().from('institution_roster').upsert(all.slice(i, i + 500)), `${all.length} students on the list.`)) return;
            }
            setRoster('');
          }}>
            <h3 className="text-xs font-semibold text-[var(--text-muted)]">Student list</h3>
            <p className="text-xs text-[var(--text-muted)]">Paste from a spreadsheet: matric number, name. Students on this list get into classes without waiting.</p>
            <textarea value={roster} onChange={e => setRoster(e.target.value)} rows={3} placeholder="U2021/5570001, Amaka Okon" aria-label="Student list" className={`${field} w-full`} />
            <button type="submit" className={`${gold} mt-2`}>Save list</button>
          </form>
        </>
      )}
    </div>
  );
}
