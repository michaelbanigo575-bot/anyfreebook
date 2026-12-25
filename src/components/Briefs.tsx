'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { REPORT_REASONS } from '@/lib/reportTypes';
import { BRIEF_REACTIONS, briefNumbers, deleteBrief, liveBriefs, markBrief, type Brief } from '@/lib/briefs';

const GOLD = '#e7c77a';
const nameOf = (b: Brief) => b.author?.display_name || b.author?.creator_handle || 'Author';
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - +new Date(iso)) / 60000)); return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`; };

/** The Scholar's Ring: one gold piece per unread Brief, grey once seen. */
function ring(list: Brief[], seen: Set<string>) {
  const step = 360 / list.length, gap = list.length > 1 ? 9 : 0;
  return `conic-gradient(${list.map((b, i) => `${seen.has(b.id) ? '#6f6a5e' : GOLD} ${i * step}deg ${(i + 1) * step - gap}deg, transparent ${(i + 1) * step - gap}deg ${(i + 1) * step}deg`).join(', ')})`;
}

function Face({ url, name }: { url: string | null | undefined; name: string }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" className="h-full w-full rounded-full object-cover" />
    : <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--bg-secondary)] text-sm font-bold text-[var(--text)]">{name.slice(0, 2).toUpperCase()}</span>;
}

export function Briefs() {
  const { user, profile } = useAuth();
  const [data, setData] = useState<Awaited<ReturnType<typeof liveBriefs>> | null>(null);
  const [open, setOpen] = useState<{ author: string; at: number } | null>(null);
  const load = useCallback(() => { liveBriefs(user?.id).then(setData); }, [user?.id]);
  useEffect(() => { load(); }, [load]);

  if (!data) return null;
  const groups = new Map<string, Brief[]>();
  for (const b of data.briefs) groups.set(b.author_id, [...(groups.get(b.author_id) || []), b]);
  const rank = (id: string) => (id === user?.id ? 0 : (groups.get(id)!.every(b => data.seen.has(b.id)) ? 3 : 1) + (data.followed.has(id) ? 0 : 1));
  const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
  if (!order.length && !profile?.is_creator) return null;

  const start = (id: string) => {
    const at = groups.get(id)!.findIndex(b => !data.seen.has(b.id));
    setOpen({ author: id, at: Math.max(0, at) });
  };

  return (
    <div className="scrollbar-none mb-4 flex gap-4 overflow-x-auto pb-1">
      {profile?.is_creator && (
        <Link href="/creators/brief" className="flex w-16 flex-shrink-0 flex-col items-center gap-1 text-center">
          <span className="flex h-16 w-16 items-center justify-center text-3xl text-[var(--primary)]">+</span>
          <span className="w-full truncate text-xs text-[var(--text-secondary)]">New Brief</span>
        </Link>
      )}
      {order.map(id => {
        const list = groups.get(id)!, first = list[0], label = id === user?.id ? 'You' : nameOf(first);
        return (
          <button key={id} type="button" onClick={() => start(id)} className="flex w-16 flex-shrink-0 flex-col items-center gap-1" aria-label={`Briefs from ${label}`}>
            <span className="relative block h-16 w-16">
              <span aria-hidden className="absolute inset-0 rounded-full" style={{ background: ring(list, data.seen), WebkitMask: 'radial-gradient(circle, transparent 28.5px, #000 29.5px)', mask: 'radial-gradient(circle, transparent 28.5px, #000 29.5px)' }} />
              <span className="absolute inset-[6px]"><Face url={first.author?.avatar_url} name={nameOf(first)} /></span>
            </span>
            <span className="w-full truncate text-xs text-[var(--text-secondary)]">{label}</span>
          </button>
        );
      })}
      {open && groups.get(open.author) && (
        <Viewer
          key={open.author} list={groups.get(open.author)!} at={open.at} mine={data.mine} userId={user?.id}
          onSeen={id => data.seen.add(id)}
          onClose={() => { setOpen(null); load(); }}
          onDone={() => { const next = order[order.indexOf(open.author) + 1]; if (next) start(next); else { setOpen(null); load(); } }}
        />
      )}
    </div>
  );
}

const PLAIN = 'bg-transparent border-0 shadow-none p-0 text-white';
const icon = (d: string) => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

function Viewer({ list, at, mine, userId, onSeen, onClose, onDone }: {
  list: Brief[]; at: number; mine: Map<string, string>; userId?: string;
  onSeen: (id: string) => void; onClose: () => void; onDone: () => void;
}) {
  const [i, setI] = useState(Math.min(at, list.length - 1));
  const [panel, setPanel] = useState<'' | 'menu' | 'react' | 'views' | 'report'>('');
  const [note, setNote] = useState('');
  const [, redraw] = useState(0);
  const [numbers, setNumbers] = useState<Awaited<ReturnType<typeof briefNumbers>> | null>(null);
  const b = list[i];
  const own = userId === b.author_id;

  const move = useCallback((by: number) => {
    setPanel(''); setNote('');
    if (i + by >= list.length) onDone();
    else setI(Math.max(0, i + by));
  }, [i, list.length, onDone]);

  useEffect(() => {
    onSeen(b.id);
    if (userId && !own) markBrief(b.id, userId);
    if (own) { setNumbers(null); briefNumbers(b.id).then(setNumbers); }
  }, [b.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [move, onClose]);

  // photos and words move on by themselves; a video moves on when it ends
  useEffect(() => {
    if (b.kind === 'video' || panel) return;
    const t = setTimeout(() => move(1), 7000);
    return () => clearTimeout(t);
  }, [b.id, b.kind, panel, move]);

  const login = () => window.location.assign('/login?redirect=/feed');
  const react = (id: string) => {
    if (!userId) return login();
    mine.set(b.id, id); markBrief(b.id, userId, { reaction: id }); setPanel(''); redraw(n => n + 1);
  };
  const share = async () => {
    const url = window.location.origin + (b.target_url || (b.author?.creator_handle ? `/a/${b.author.creator_handle}` : '/feed'));
    try { if (navigator.share) await navigator.share({ url, text: b.body }); else { await navigator.clipboard.writeText(url); setNote('Link copied'); } } catch { /* sheet closed */ }
  };
  const report = async (reason: string) => {
    const res = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'brief', id: b.id, reason }) }).catch(() => null);
    setPanel(''); setNote(res?.ok ? 'Reported. You will not see it again.' : 'Could not report. Try again.');
  };
  const remove = async () => {
    const error = await deleteBrief(b.id);
    if (error) { setNote(error); setPanel(''); } else onClose();
  };
  const reaction = BRIEF_REACTIONS.find(r => r[0] === mine.get(b.id));
  const row = `${PLAIN} block w-full py-2.5 text-right text-sm font-bold`;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Brief from ${nameOf(b)}`} className="fixed inset-0 z-[90] flex justify-center bg-black text-white" style={{ textShadow: '0 1px 8px #000' }}>
      <div className="relative h-full w-full max-w-md overflow-hidden">
        <div className={`absolute inset-0 ${panel && panel !== 'react' ? 'opacity-20' : ''}`}>
          {b.media_url && b.kind === 'video' && <video key={b.id} src={b.media_url} autoPlay playsInline controls={false} onEnded={() => move(1)} className="h-full w-full object-contain" />}
          {b.media_url && b.kind === 'photo' && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.media_url} alt="" className="h-full w-full object-contain" />
          )}
          {!b.media_url && <p className="flex h-full items-center px-7 text-3xl font-extrabold leading-tight" style={{ background: 'radial-gradient(circle at 60% 34%, #5a4a24, #1a160c 50%, #060504)' }}>{b.body}</p>}
        </div>
        <div className="absolute inset-0 flex">
          <button type="button" aria-label="Previous Brief" className={`${PLAIN} h-full w-1/3`} onClick={() => (panel ? setPanel('') : move(-1))} />
          <button type="button" aria-label="Next Brief" className={`${PLAIN} h-full w-2/3`} onClick={() => (panel ? setPanel('') : move(1))} />
        </div>

        <div className="absolute inset-x-3.5 top-3" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex gap-1">{list.map((x, n) => <span key={x.id} className="h-0.5 flex-1" style={{ background: n <= i ? GOLD : '#ffffff40' }} />)}</div>
          <div className="mt-2.5 flex items-center gap-2.5">
            <button type="button" aria-label="Close" onClick={onClose} className={`${PLAIN} flex h-10 w-8 items-center`}>{icon('M15 5l-7 7 7 7')}</button>
            <span className="h-8 w-8 rounded-full border p-px" style={{ borderColor: GOLD }}><Face url={b.author?.avatar_url} name={nameOf(b)} /></span>
            <p className="min-w-0 flex-1 truncate text-sm font-bold">{nameOf(b)} <span className="text-xs font-normal text-white/60">{ago(b.created_at)}</span></p>
            <button type="button" aria-label="More options" onClick={() => setPanel(panel === 'menu' ? '' : 'menu')} className={`${PLAIN} h-10 w-8 text-xl`}>⋮</button>
          </div>
        </div>

        {panel === 'menu' && (
          <div className="absolute right-5 top-20 w-52">
            {!own && CHAT_ENABLED && <Link className={row} href={`/messages?to=${b.author_id}`}>Message</Link>}
            {b.author?.creator_handle && <Link className={row} href={`/a/${b.author.creator_handle}`}>View profile</Link>}
            <button type="button" className={row} onClick={() => { setPanel(''); share(); }}>Share</button>
            {own
              ? <button type="button" className={`${row} !text-red-400`} onClick={remove}>Delete</button>
              : <button type="button" className={`${row} !text-red-400`} onClick={() => (userId ? setPanel('report') : login())}>Report</button>}
          </div>
        )}
        {panel === 'report' && (
          <div className="absolute right-5 top-20 w-64">{REPORT_REASONS.map(r => <button key={r.id} type="button" className={row} onClick={() => report(r.id)}>{r.label}</button>)}</div>
        )}
        {panel === 'views' && numbers && (
          <div className="pointer-events-none absolute inset-x-6 top-1/3 space-y-2 text-center">
            <p className="text-5xl font-extrabold">{numbers.views}</p>
            <p className="text-xs text-white/70">{numbers.views === 1 ? 'view' : 'views'} · only you see this</p>
            {numbers.reactions.length > 0 && <p className="text-sm font-bold">{numbers.reactions.map(([e, n]) => `${e} ${n}`).join('   ')}</p>}
            {b.target_url && <p className="text-sm font-bold">{numbers.opened} opened it</p>}
          </div>
        )}
        {panel === 'react' && (
          <div className="absolute inset-x-6 flex justify-between text-2xl" style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }}>
            {BRIEF_REACTIONS.map(([id, emoji, label]) => <button key={id} type="button" aria-label={label} onClick={() => react(id)} className={`${PLAIN} h-11 w-11`}>{emoji}</button>)}
          </div>
        )}

        <div className="absolute inset-x-4 bottom-2" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {note && <p role="status" className="pb-1 text-center text-xs" style={{ color: GOLD }}>{note}</p>}
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-xs">{b.media_url ? b.body : ''}</p>
            {b.target_url && (
              <Link href={b.target_url} onClick={() => { if (userId && !own) markBrief(b.id, userId, { opened: true }); }} className="flex-shrink-0 py-2 text-xs font-extrabold" style={{ color: GOLD }}>
                {b.kind === 'video' ? 'Watch' : b.target_url.startsWith('/read/') ? 'Read now' : 'Open'} →
              </Link>
            )}
          </div>
          <div className="flex h-11 items-center gap-4">
            <span className="min-w-0 flex-1">
              {!own && CHAT_ENABLED && <Link href={userId ? `/messages?to=${b.author_id}` : '/login?redirect=/feed'} className="block py-2.5 text-sm text-white/60">Reply privately</Link>}
            </span>
            {own && <button type="button" aria-label="Views" onClick={() => setPanel(panel === 'views' ? '' : 'views')} className={`${PLAIN} flex h-11 items-center gap-1.5 text-xs font-bold`}>{icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z')}{numbers?.views ?? ''}</button>}
            <button type="button" aria-label="Share" onClick={share} className={`${PLAIN} flex h-11 w-9 items-center justify-center`}>{icon('M14 5l7 7-7 7v-4c-6 0-9 1.5-11 4 1-6 4-10 11-10z')}</button>
            {!own && <button type="button" aria-label="React" onClick={() => setPanel(panel === 'react' ? '' : 'react')} className={`${PLAIN} flex h-11 w-9 items-center justify-center text-xl`}>{reaction ? reaction[1] : icon('M12 20s-8-4.7-8-11a4.4 4.4 0 0 1 8-2.5A4.4 4.4 0 0 1 20 9c0 6.3-8 11-8 11z')}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
