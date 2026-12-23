'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dayLabel, duration, readerClasses, readerList, readerWeeks, readerWorks, readNote, readerTopics, saveNote, sendToReaders, type Reader, type ReaderWork } from '@/lib/creators/readers';

interface Data {
  reader: Reader | undefined;
  works: ReaderWork[];
  weeks: { week: string; seconds: number }[];
  classes: { title: string; joined_at: string; seconds: number }[];
}

const card = 'rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3';

export function ReaderClient({ id }: { id: string }) {
  const [data, setData] = useState<Data | 'loading' | 'error'>('loading');
  const [topics, setTopics] = useState<{ topic: string; correct: number; total: number }[]>([]);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let live = true;
    readerTopics(id).then(t => { if (live) setTopics(t); }).catch(() => {});
    readNote(id).then(n => { if (live) setNote(n); }).catch(() => {});
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    let live = true;
    Promise.all([readerList(null), readerWorks(id), readerWeeks(id), readerClasses(id)])
      .then(([readers, works, weeks, classes]) => { if (live) setData({ reader: readers.find(r => r.reader_id === id), works, weeks, classes }); })
      .catch(() => { if (live) setData('error'); });
    return () => { live = false; };
  }, [id]);

  const most = typeof data === 'object' ? Math.max(1, ...data.weeks.map(w => w.seconds)) : 1;

  return (
    <div className="max-w-2xl mx-auto px-4 py-5">
      <Link href="/creators/readers" className="text-sm text-[var(--primary)]">← All readers</Link>
      {data === 'loading' && <p className="mt-6 text-sm text-[var(--text-muted)]">Loading…</p>}
      {data === 'error' && <p role="alert" className="mt-6 text-sm">Couldn&rsquo;t load this reader. Try again shortly.</p>}
      {typeof data === 'object' && !data.reader && <p className="mt-6 text-sm">This person has no activity on your works.</p>}
      {typeof data === 'object' && data.reader && (
        <>
          <h1 className="text-2xl font-display font-bold mt-2">{data.reader.name}</h1>
          <div className="grid grid-cols-3 gap-2 mt-4">
            {[['Total time', duration(data.reader.seconds)], ['This week', duration(data.reader.week_seconds)], ['Last read', dayLabel(data.reader.last_read)]].map(([k, v]) => (
              <div key={k} className={card}><div className="text-xs text-[var(--text-muted)]">{k}</div><div className="font-bold mt-1">{v}</div></div>
            ))}
          </div>

          <div className={`${card} mt-4 space-y-2`}>
            <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={500} rows={2} placeholder="Write a short message" aria-label="Message"
              className="w-full rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-3 py-2 text-sm" />
            <button disabled={!message.trim()} className="min-h-[44px] rounded-xl accent-gradient px-4 text-sm font-bold disabled:opacity-40"
              onClick={() => sendToReaders([id], message).then(n => { setStatus(n ? 'Message sent.' : 'Not sent: this reader has muted you.'); if (n) setMessage(''); }).catch(e => setStatus(e.message))}>
              Send message
            </button>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={2} placeholder="Private note, only you see it" aria-label="Private note"
              className="w-full rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-3 py-2 text-sm" />
            <button className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-bold"
              onClick={() => saveNote(id, note).then(ok => setStatus(ok ? 'Note saved.' : 'Couldn’t save the note.'))}>Save note</button>
            {status && <p role="status" className="text-xs">{status}</p>}
          </div>

          {topics.length > 0 && (
            <>
              <h2 className="font-bold mt-5 mb-2">Quiz topics, strongest first</h2>
              <div className={`${card} space-y-2`}>
                {topics.map(t => (
                  <div key={t.topic} className="flex items-center gap-2 text-xs">
                    <span className="w-28 truncate">{t.topic}</span>
                    <span className="flex-1"><span className="block h-2 rounded-full accent-gradient" style={{ width: `${(t.correct / t.total) * 100}%` }} /></span>
                    <span className="w-12 text-right">{t.correct}/{t.total}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 className="font-bold mt-5 mb-2">By work, most read first</h2>
          <ul className="space-y-2">
            {data.works.map(w => (
              <li key={w.publication_id} className={card}>
                <div className="font-semibold">{w.title}</div>
                <div className="text-xs text-[var(--text-muted)] mt-1">
                  {duration(w.seconds)} · got to {w.furthest}% · {w.days} day{w.days === 1 ? '' : 's'} · last {dayLabel(w.last_read)}
                  {w.liked ? ' · ❤️ liked' : ''}{w.comments ? ` · 💬 ${w.comments}` : ''}
                </div>
                <div className="h-1.5 mt-2 rounded-full bg-[var(--bg-secondary)]"><div className="h-full rounded-full accent-gradient" style={{ width: `${w.furthest}%` }} /></div>
              </li>
            ))}
          </ul>

          {data.weeks.length > 0 && (
            <>
              <h2 className="font-bold mt-5 mb-2">Time each week</h2>
              <div className={`${card} space-y-2`}>
                {data.weeks.map(w => (
                  <div key={w.week} className="flex items-center gap-2 text-xs">
                    <span className="w-16 text-[var(--text-muted)]">{dayLabel(w.week)}</span>
                    <span className="flex-1"><span className="block h-2 rounded-full accent-gradient" style={{ width: `${(w.seconds / most) * 100}%` }} /></span>
                    <span className="w-20 text-right">{duration(w.seconds)}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 className="font-bold mt-5 mb-2">Your classes they attended</h2>
          {data.classes.length === 0 ? <p className="text-sm text-[var(--text-muted)]">None yet.</p> : (
            <ul className="space-y-2">
              {data.classes.map((c, i) => (
                <li key={i} className={`${card} flex justify-between gap-3 text-sm`}>
                  <span>{c.title}<span className="block text-xs text-[var(--text-muted)]">{dayLabel(c.joined_at)}</span></span>
                  <span className="font-bold whitespace-nowrap">{duration(c.seconds)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
