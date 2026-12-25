'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { field, gold, link, row, small } from './ui';

interface Room { id: string; room_code: string; title: string; scheduled_at: string; status: string }

export function CourseLive({ courseId, teaches }: { courseId: string; teaches: boolean }) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [email, setEmail] = useState('');
  const [days, setDays] = useState(30);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('classrooms').select('id, room_code, title, scheduled_at, status').eq('course_id', courseId).order('scheduled_at', { ascending: false }).limit(30);
    if (error) setNote('Could not load live classes.');
    setRooms(data || []);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      {teaches && <Link href={`/classrooms/new?course=${courseId}`} className={`${gold} flex items-center justify-center`}>Schedule live class</Link>}
      {rooms === null ? <p className={small}>Loading…</p> : rooms.length === 0 ? <p className="py-4 text-sm text-[var(--text-muted)]">No live classes yet.</p> : rooms.map(r => (
        <Link key={r.id} href={`/class/${r.room_code}`} className={`${row} block`}>
          <span className="block text-lg font-extrabold text-[var(--text)]">{r.title}</span>
          <span className={small}>{r.status === 'live' ? 'Live now · tap to join' : `${r.status === 'ended' ? 'Ended · ' : ''}${new Date(r.scheduled_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
        </Link>
      ))}
      {teaches && (
        <form className="mt-6" onSubmit={async e => {
          e.preventDefault();
          const { data, error } = await createClient().rpc('add_guest', { p_course: courseId, p_email: email.trim(), p_days: days });
          setNote(error ? 'Could not add the guest.' : data === 'added' ? 'Guest added and told. They can hold live classes for this course.' : 'No account uses that email.');
        }}>
          <p className="text-[15px] font-bold text-[var(--text)]">Guest lecturer</p>
          <div className="flex items-end gap-3">
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Their email" aria-label="Guest email" className={`${field} flex-1`} />
            <select value={days} onChange={e => setDays(+e.target.value)} aria-label="For how long" className={field}>{[7, 30, 90, 180].map(d => <option key={d} value={d}>{d} days</option>)}</select>
            <button type="submit" className={link}>Add</button>
          </div>
        </form>
      )}
      {note && <p role="status" className="mt-2 text-sm text-[var(--text)]">{note}</p>}
    </div>
  );
}
