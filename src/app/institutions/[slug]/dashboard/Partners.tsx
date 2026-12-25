'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Institution } from '@/lib/institutions/client';

interface Side { id: string; name: string; slug: string }
interface Partnership { id: string; from_id: string; to_id: string; status: string; message: string | null; months: number; ends_at: string | null; from: Side; to: Side }
interface Item { id: string; institution_id: string; publications: { title: string; slug: string } | null; classrooms: { title: string; room_code: string } | null }

const field = 'min-w-0 border-b border-[var(--border)] bg-transparent py-2 text-[16px] text-[var(--text)] outline-none focus:border-[#cbb27c]';
const link = 'min-h-[44px] text-sm font-semibold text-[#8a6d2f] dark:text-[#cbb27c]';
const gold = 'min-h-[52px] w-full rounded-2xl bg-[#cbb27c] px-4 text-base font-extrabold md:w-auto text-[#1c1608] disabled:opacity-50';
const row = 'border-b border-[var(--border-subtle)] py-3';
const small = 'text-xs text-[var(--text-muted)]';

export function Partners({ institution }: { institution: Institution }) {
  const [list, setList] = useState<Partnership[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [schools, setSchools] = useState<Side[]>([]);
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');
  const [months, setMonths] = useState(12);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const sb = createClient();
    const [p, s] = await Promise.all([
      sb.from('institution_partnerships')
        .select('id, from_id, to_id, status, message, months, ends_at, from:institutions!institution_partnerships_from_id_fkey(id, name, slug), to:institutions!institution_partnerships_to_id_fkey(id, name, slug)')
        .or(`from_id.eq.${institution.id},to_id.eq.${institution.id}`).in('status', ['requested', 'active']).order('created_at', { ascending: false }),
      sb.from('institutions').select('id, name, slug').eq('verified', true).neq('id', institution.id).order('name').limit(500),
    ]);
    if (p.error) setNote('Could not load partners.');
    setList(((p.data || []) as unknown as Partnership[]).filter(x => x.status !== 'active' || new Date(x.ends_at!) > new Date()));
    setSchools(s.data || []);
  }, [institution.id]);
  useEffect(() => { void load(); }, [load]);

  const call = async (fn: string, args: object, ok: string) => {
    const { error } = await createClient().rpc(fn, args);
    setNote(error ? error.message : ok);
    await load();
    return !error;
  };

  if (list === null) return <p className={small}>Loading…</p>;
  const other = (p: Partnership) => (p.from_id === institution.id ? p.to : p.from);
  const current = list.find(p => p.id === open && p.status === 'active');

  if (current) return (
    <div>
      <button type="button" className={link} onClick={() => { setOpen(null); setNote(''); }}>‹ All partners</button>
      <h2 className="text-lg font-semibold text-[var(--text)]">{institution.name} and {other(current).name}</h2>
      <p className={small}>Until {new Date(current.ends_at!).toLocaleDateString()}</p>
      <Shared partnership={current} mine={institution} other={other(current)} />
      <button type="button" className="mt-8 min-h-[44px] text-sm text-red-600" onClick={async () => {
        if (confirm(`End the partnership with ${other(current).name}? Shared access closes.`) && await call('end_partnership', { p_id: current.id }, 'Partnership ended.')) setOpen(null);
      }}>End partnership</button>
    </div>
  );

  return (
    <div>
      {note && <p role="status" className="mb-3 text-sm text-[var(--text)]">{note}</p>}
      {list.length === 0 && <p className={small}>No partners yet.</p>}
      {list.map(p => {
        const incoming = p.status === 'requested' && p.to_id === institution.id;
        return (
          <div key={p.id} className={`${row} flex flex-wrap items-center gap-3`}>
            <div className="min-w-0 flex-1">
              <Link href={`/institutions/${other(p).slug}`} className="text-sm text-[var(--text)]">{other(p).name}</Link>
              <p className={small}>{p.status === 'active' ? 'Partner' : incoming ? `Wants to partner for ${p.months} months${p.message ? `: ${p.message}` : ''}` : 'Request sent'}</p>
            </div>
            {p.status === 'active' && <button type="button" className={link} onClick={() => { setOpen(p.id); setNote(''); }}>Open</button>}
            {incoming && <>
              <button type="button" className={gold} onClick={() => void call('answer_partnership', { p_id: p.id, p_accept: true }, 'You are now partners.')}>Accept</button>
              <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={() => void call('answer_partnership', { p_id: p.id, p_accept: false }, 'Declined.')}>Decline</button>
            </>}
            {p.status === 'requested' && !incoming && <button type="button" className={link} onClick={() => void call('end_partnership', { p_id: p.id }, 'Request withdrawn.')}>Withdraw</button>}
          </div>
        );
      })}
      {!institution.verified ? <p className="mt-4 text-sm text-[var(--text)]">You can invite partners once your institution is verified.</p> : (
        <form className="mt-8 flex flex-col gap-3" onSubmit={async e => {
          e.preventDefault();
          if (await call('request_partnership', { p_from: institution.id, p_to: to, p_message: message, p_months: months }, 'Request sent.')) { setTo(''); setMessage(''); }
        }}>
          <h3 className={`${small} font-semibold`}>Invite a partner</h3>
          <select required value={to} onChange={e => setTo(e.target.value)} aria-label="Institution" className={field}>
            <option value="">Choose a verified institution…</option>
            {schools.filter(s => !list.some(p => other(p).id === s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input value={message} onChange={e => setMessage(e.target.value)} maxLength={500} placeholder="What would you like to do together? (optional)" aria-label="Message" className={field} />
          <label className={small}>Lasts
            <select value={months} onChange={e => setMonths(Number(e.target.value))} className={`${field} ml-2`}>
              <option value={6}>6 months</option><option value={12}>1 year</option><option value={24}>2 years</option>
            </select>
          </label>
          <button type="submit" className={`${gold} self-start`}>Send request</button>
        </form>
      )}
    </div>
  );
}

function Shared({ partnership, mine, other }: { partnership: Partnership; mine: Institution; other: Side }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [books, setBooks] = useState<{ id: string; title: string }[]>([]);
  const [classes, setClasses] = useState<{ id: string; title: string }[]>([]);
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const sb = createClient();
    const [i, c] = await Promise.all([
      sb.from('partnership_items').select('id, institution_id, publications(title, slug), classrooms(title, room_code)').eq('partnership_id', partnership.id).order('created_at', { ascending: false }),
      sb.from('classrooms').select('id, title').eq('institution_id', mine.id).neq('status', 'ended').limit(100),
    ]);
    setItems((i.data || []) as unknown as Item[]);
    setClasses(c.data || []);
  }, [partnership.id, mine.id]);
  useEffect(() => { void load(); }, [load]);

  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data } = await createClient().from('publications').select('id, title').eq('status', 'published').ilike('title', `%${search.trim().replace(/[%_]/g, '')}%`).limit(8);
    setBooks(data || []);
    setNote(data?.length ? '' : 'No book found.');
  };
  const share = async (what: { publication_id?: string; classroom_id?: string }) => {
    const { error } = await createClient().from('partnership_items').insert({ partnership_id: partnership.id, institution_id: mine.id, ...what });
    setNote(error ? (error.message.includes('duplicate') ? 'Already shared.' : 'Could not share that.') : 'Shared.');
    await load();
  };

  const section = (title: string, owner: string) => (
    <>
      <h3 className={`${small} mt-6 font-semibold`}>{title}</h3>
      {items?.filter(x => x.institution_id === owner).map(x => (
        <div key={x.id} className={`${row} flex items-center gap-3`}>
          <Link className="min-w-0 flex-1 text-sm text-[var(--text)]" href={x.publications ? `/read/${x.publications.slug}` : `/class/${x.classrooms?.room_code}`}>
            {x.publications?.title || x.classrooms?.title || 'Unavailable'}<span className={`block ${small}`}>{x.publications ? 'Book' : 'Class'}</span>
          </Link>
          {owner === mine.id && <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={async () => { await createClient().from('partnership_items').delete().eq('id', x.id); void load(); }}>Withdraw</button>}
        </div>
      ))}
      {items && !items.some(x => x.institution_id === owner) && <p className={`${row} ${small}`}>Nothing yet.</p>}
    </>
  );

  return (
    <div>
      {section(`From ${other.name}`, other.id)}
      {section('What you share', mine.id)}
      {note && <p role="status" className="mt-2 text-sm text-[var(--text)]">{note}</p>}
      <form onSubmit={find} className="mt-3 flex items-end gap-3">
        <input required minLength={2} value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a book or note to share" aria-label="Find a book" className={`${field} flex-1`} />
        <button type="submit" className={link}>Search</button>
      </form>
      {books.map(b => <div key={b.id} className={`${row} flex items-center gap-3 text-sm text-[var(--text)]`}><span className="flex-1">{b.title}</span><button type="button" className={link} onClick={() => void share({ publication_id: b.id })}>Share</button></div>)}
      {classes.length > 0 && (
        <select aria-label="Share a class" value="" onChange={e => { if (e.target.value) void share({ classroom_id: e.target.value }); }} className={`${field} mt-3 w-full`}>
          <option value="">Share one of your classes…</option>
          {classes.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      )}
    </div>
  );
}
