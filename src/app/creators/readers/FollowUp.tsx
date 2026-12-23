'use client';

import { useCallback, useEffect, useState } from 'react';
import { assignReading, assignments, dayLabel, sendToReaders, type Assignment } from '@/lib/creators/readers';

const field = 'w-full rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-3 py-2 text-sm';
const button = 'min-h-[44px] rounded-xl accent-gradient px-4 text-sm font-bold disabled:opacity-40';

/** Send a note, or set reading with a date, to the readers now listed. */
export function FollowUp({ readers, work }: { readers: string[]; work: string }) {
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [sets, setSets] = useState<Assignment[]>([]);
  const load = useCallback(() => { assignments().then(setSets).catch(() => {}); }, []);
  useEffect(load, [load]);

  const run = async (job: () => Promise<number>, after: () => void) => {
    setBusy(true); setNote('');
    try { const n = await job(); setNote(`Sent to ${n} reader${n === 1 ? '' : 's'}.`); after(); }
    catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className="mt-5 space-y-3">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3 space-y-2">
        <h2 className="font-bold text-sm">Follow up the {readers.length} listed</h2>
        <textarea value={text} onChange={e => setText(e.target.value)} maxLength={500} rows={2} placeholder="Write a short message" aria-label="Message" className={field} />
        <button disabled={busy || !readers.length || !text.trim()} onClick={() => run(() => sendToReaders(readers, text), () => setText(''))} className={button}>Send message</button>
        {work ? (
          <div className="flex gap-2 pt-1">
            <input type="date" value={due} min={new Date().toISOString().slice(0, 10)} onChange={e => setDue(e.target.value)} aria-label="Read by" className={field} />
            <button disabled={busy || !readers.length || !due} onClick={() => run(() => assignReading(work, readers, due), () => { setDue(''); load(); })} className={`${button} whitespace-nowrap`}>Set as reading</button>
          </div>
        ) : <p className="text-xs text-[var(--text-muted)]">Pick one work above to set it as reading with a date.</p>}
        {note && <p role="status" className="text-xs">{note}</p>}
      </div>
      {sets.length > 0 && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
          <h2 className="font-bold text-sm mb-1">Reading you have set</h2>
          {sets.map(a => (
            <div key={a.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
              <span className="min-w-0"><span className="block truncate">{a.title}</span><span className="text-xs text-[var(--text-muted)]">by {dayLabel(a.due_on)} · {a.done} of {a.readers} done</span></span>
              {a.waiting.length > 0 && (
                <button disabled={busy} onClick={() => run(() => sendToReaders(a.waiting, `Reminder: please read "${a.title}" by ${dayLabel(a.due_on)}.`.slice(0, 500)), () => {})}
                  className="min-h-[44px] whitespace-nowrap rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-semibold">Remind {a.waiting.length}</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
