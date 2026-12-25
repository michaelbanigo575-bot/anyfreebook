'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { field, link, row, small } from './ui';

interface Book { publication_id: string; publications: { title: string; slug: string; author_id: string } | null }

export function CourseBooks({ courseId, userId, teaches }: { courseId: string; userId: string; teaches: boolean }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [found, setFound] = useState<{ id: string; title: string }[]>([]);
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('course_books').select('publication_id, publications(title, slug, author_id)').eq('course_id', courseId).order('created_at');
    if (error) setNote('Could not load books.');
    setBooks((data || []) as unknown as Book[]);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      {books === null ? <p className={small}>Loading…</p> : books.length === 0 ? <p className="py-3 text-sm text-[var(--text-muted)]">No class books yet.</p> : books.map(b => (
        <div key={b.publication_id} className={row}>
          <Link className="text-lg font-extrabold text-[var(--text)]" href={`/read/${b.publications?.slug}`}>{b.publications?.title || 'Unavailable'}</Link>
          {teaches && (
            <div className="flex gap-5">
              {b.publications?.author_id === userId && <button type="button" className={link} disabled={busy} onClick={async () => {
                setBusy(true); setNote('Reading your book…');
                const res = await fetch('/api/institutions/book-material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courseId, publicationId: b.publication_id }) });
                const json = await res.json().catch(() => ({}));
                setBusy(false); setNote(res.ok ? 'Added to the exam materials.' : json.error || 'Could not add it.');
              }}>Use for exams</button>}
              <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={async () => { await createClient().from('course_books').delete().eq('course_id', courseId).eq('publication_id', b.publication_id); void load(); }}>Remove</button>
            </div>
          )}
        </div>
      ))}
      {note && <p role="status" className="mt-2 text-sm text-[var(--text)]">{note}</p>}
      {teaches && (
        <>
          <form className="mt-4 flex items-end gap-3" onSubmit={async e => {
            e.preventDefault();
            const { data } = await createClient().from('publications').select('id, title').eq('status', 'published').ilike('title', `%${search.trim().replace(/[%_]/g, '')}%`).limit(8);
            setFound(data || []); setNote(data?.length ? '' : 'No book found.');
          }}>
            <input required minLength={2} value={search} onChange={e => setSearch(e.target.value)} placeholder="Find your book or any other" aria-label="Find a book" className={`${field} flex-1`} />
            <button type="submit" className={link}>Search</button>
          </form>
          {found.map(f => (
            <div key={f.id} className={`${row} flex items-center gap-3 text-sm text-[var(--text)]`}>
              <span className="flex-1">{f.title}</span>
              <button type="button" className={link} onClick={async () => {
                const { error } = await createClient().from('course_books').insert({ course_id: courseId, publication_id: f.id, added_by: userId });
                setNote(error ? (error.message.includes('duplicate') ? 'Already a class book.' : 'Could not add it.') : 'Added.'); setFound([]); void load();
              }}>Add</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
