'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { ChatApi, Thread } from '@/lib/chat/types';
import type { GroupApi, GroupSummary } from '@/lib/chat/groups';
import { watchChat } from '@/lib/chat/watch';
import { shownText } from '@/lib/chat/stickers';
import { listTime } from '@/lib/time';

const gold = 'text-[#8a6d2f] dark:text-[#cbb27c]';
const goldBg = 'bg-[#8a6d2f] dark:bg-[#cbb27c]';
const isMuted = (t: Thread) => !!t.mutedUntil && Date.parse(t.mutedUntil) > Date.now();
const TONES = ['#24403c', '#38324d', '#4a3b2a', '#26364f', '#4a2b34', '#33383f'];
type Filter = 'all' | 'unread' | 'groups' | 'requests' | 'archived';
type Tab = 'chats' | 'calls' | 'people';
interface Person { id: string; name: string; avatar: string | null; note: string }
interface Call { id: string; thread: string; name: string; avatar: string | null; words: string; at: string; missed: boolean }

function Face({ name, src }: { name: string; src?: string | null }) {
  const [broken, setBroken] = useState(false);
  const words = name.replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').trim().split(/\s+/);
  const letters = words.slice(0, 2).map(w => Array.from(w)[0] ?? '').join('').toUpperCase() || '?';
  const tone = TONES[Array.from(name).reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % TONES.length];
  return (
    <span aria-hidden className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-[12px] font-medium tracking-wide text-[#ecebe7]" style={{ background: tone }}>
      {src?.startsWith('https://') && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        : letters}
    </span>
  );
}

function Row({ name, src, sub, at, unread, muted, pinned, current, onClick, strong }: {
  name: string; src?: string | null; sub: string; at?: string; unread?: number; muted?: boolean; pinned?: boolean; current?: boolean; strong?: boolean; onClick: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-current={current || undefined}
        className={`flex min-h-[52px] w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-[var(--surface-hover)] ${current ? 'bg-[var(--surface-hover)]' : ''}`}>
        <Face name={name} src={src} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-[var(--text)]">{name}</span>
          <span className={`block truncate text-[12px] ${strong ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{sub}</span>
        </span>
        <span className="flex flex-shrink-0 flex-col items-end gap-1 text-[11px] text-[var(--text-muted)]">
          {at && <span>{listTime(at)}</span>}
          <span className="flex items-center gap-1">
            {pinned && <span aria-label="Pinned">•&#xFE0E; pinned</span>}
            {muted && <span aria-label="Muted">muted</span>}
            {!!unread && <span aria-label={`${unread} unread`} className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white dark:text-black ${muted ? 'bg-[var(--text-muted)]' : goldBg}`}>{unread}</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

/**
 * The chats page's list: direct chats and groups together, with Calls and People.
 * The screen that is open passes its own list; the other kind is fetched here.
 */
export function ChatList({ threads: ownThreads, groups: ownGroups, chatApi, groupApi, selected, suspended, onThread, onGroup, onNewChat, onSettings, onCancel }: {
  threads?: Thread[] | null; groups?: GroupSummary[] | null; chatApi?: ChatApi; groupApi?: GroupApi; selected?: string; suspended: boolean;
  onThread?: (id: string) => void; onGroup?: (id: string) => void; onNewChat?: (to: string) => void; onSettings?: () => void; onCancel?: (group: string) => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('chats');
  const [filter, setFilter] = useState<Filter>(ownGroups !== undefined ? 'groups' : 'all');
  const [find, setFind] = useState('');
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState(false);
  const [otherThreads, setOtherThreads] = useState<Thread[]>([]);
  const [otherGroups, setOtherGroups] = useState<GroupSummary[]>([]);
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [follows, setFollows] = useState<Person[]>([]);

  const load = useCallback(async () => {
    if (chatApi && await chatApi.state() === 'ready') setOtherThreads(await chatApi.inbox());
    if (groupApi && await groupApi.state() === 'ready') setOtherGroups(await groupApi.mine());
  }, [chatApi, groupApi]);
  useEffect(() => {
    const api = chatApi ?? groupApi;
    if (!api) return;
    load().catch(() => {});
    return watchChat(api, () => { load().catch(() => {}); });
  }, [chatApi, groupApi, load]);

  const threads = ownThreads ?? otherThreads;
  const groups = ownGroups ?? otherGroups;
  const toThread = onThread ?? ((id: string) => router.push(`/messages?c=${encodeURIComponent(id)}`));
  const toGroup = onGroup ?? ((id: string) => router.push(`/messages/groups?g=${encodeURIComponent(id)}`));
  const toNew = onNewChat ?? ((id: string) => router.push(`/messages?to=${encodeURIComponent(id)}`));

  // calls are read chat by chat, from the most recent chats
  useEffect(() => {
    if (tab !== 'calls') return;
    let live = true;
    const sb = createClient();
    Promise.all(threads.filter(t => t.status === 'active').slice(0, 15).map(async t => {
      const { data } = await sb.rpc('call_history', { p_conversation: t.id });
      return ((data as { call_id: string; video: boolean; mine: boolean; started_at: string; answered: boolean }[]) || []).slice(0, 10).map(c => {
        const missed = !c.answered && !c.mine;
        return { id: c.call_id, thread: t.id, name: t.name, avatar: t.avatar ?? null, at: c.started_at, missed,
          words: `${missed ? 'Missed' : c.mine ? 'Outgoing' : 'Incoming'} ${c.video ? 'video' : 'voice'} call` };
      });
    })).then(all => { if (live) setCalls(all.flat().sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40)); })
      .catch(() => { if (live) setCalls([]); });
    return () => { live = false; };
  }, [tab, threads]);

  const [school, setSchool] = useState<{ group: string; person: Person }[]>([]);
  const [creators, setCreators] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (tab !== 'people') return;
    void (async () => {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      // courses you can see: the ones you attend and the ones you teach
      const [{ data: courses }, { data: depts }] = await Promise.all([
        sb.from('courses').select('id, code, lecturer_id').limit(100),
        sb.from('department_lecturers').select('department_id, profile_id').limit(200),
      ]);
      const taught = (courses || []).filter(c => c.lecturer_id === user.id);
      const { data: students } = taught.length
        ? await sb.from('course_students').select('course_id, profile_id').in('course_id', taught.map(c => c.id)).eq('status', 'active').limit(300)
        : { data: [] };
      const mine = new Set((depts || []).filter(d => d.profile_id === user.id).map(d => d.department_id));
      const found: { group: string; id: string; note: string }[] = [
        ...(courses || []).filter(c => c.lecturer_id && c.lecturer_id !== user.id).map(c => ({ group: 'Lecturers', id: c.lecturer_id as string, note: `Lecturer · ${c.code}` })),
        ...(students || []).map(s => ({ group: 'My students', id: s.profile_id as string, note: taught.find(c => c.id === s.course_id)?.code || 'Student' })),
        ...(depts || []).filter(d => mine.has(d.department_id) && d.profile_id !== user.id).map(d => ({ group: 'Colleagues', id: d.profile_id as string, note: 'Lecturer' })),
      ];
      if (!found.length) return;
      const { data: who } = await sb.from('profiles').select('id, display_name, avatar_url').in('id', [...new Set(found.map(f => f.id))]);
      const by = new Map((who || []).map(p => [p.id as string, p]));
      setSchool(found.filter(f => by.has(f.id)).map(f => ({ group: f.group, person: { id: f.id, name: (by.get(f.id)!.display_name as string) || 'Member', avatar: (by.get(f.id)!.avatar_url as string) ?? null, note: f.note } })));
    })().catch(() => {});
  }, [tab]);

  useEffect(() => {
    if (tab !== 'people') return;
    const sb = createClient();
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const { data } = await sb.from('author_follows').select('author_id').eq('follower_id', user.id).limit(100);
      const ids = (data || []).map(r => r.author_id as string);
      if (!ids.length) return;
      const { data: people } = await sb.from('profiles').select('id, display_name, avatar_url, is_creator').in('id', ids);
      setCreators(new Set((people || []).filter(p => p.is_creator).map(p => p.id as string)));
      setFollows((people || []).map(p => ({ id: p.id as string, name: (p.display_name as string) || 'Author', avatar: (p.avatar_url as string) ?? null, note: 'You follow' })));
    })().catch(() => {});
  }, [tab]);

  const requests = threads.filter(t => t.isRequest);
  const archivedCount = threads.filter(t => !t.isRequest && t.archived).length + groups.filter(g => g.archived).length;
  const q = find.trim().toLowerCase();
  const match = (...parts: string[]) => !q || parts.some(p => p.toLowerCase().includes(q));

  const items = [
    ...threads.filter(t => (filter === 'requests' ? t.isRequest : !t.isRequest && !!t.archived === (filter === 'archived')) && filter !== 'groups' && (filter !== 'unread' || t.unread > 0))
      .filter(t => match(t.name, t.lastBody || ''))
      .map(t => ({ key: t.id, pinned: !!t.pinned, at: t.lastAt, pending: false, row: (
        <Row key={t.id} name={t.name} src={t.avatar} sub={`${t.lastMine ? 'You: ' : ''}${shownText(t.lastBody ?? '')}`} at={t.lastAt} unread={t.unread} strong={t.unread > 0}
          muted={isMuted(t)} pinned={t.pinned} current={selected === t.id} onClick={() => toThread(t.id)} />) })),
    ...groups.filter(g => filter !== 'requests' && !!g.archived === (filter === 'archived') && (filter !== 'unread' || g.unread + g.waiting > 0))
      .filter(g => match(g.name, g.lastBody))
      .map(g => ({ key: g.id, pinned: !!g.pinned, at: g.lastAt, pending: g.pending, row: g.pending ? (
        <li key={g.id} className="flex min-h-[52px] items-center gap-3 px-1">
          <Face name={g.name} />
          <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{g.name}</span><span className="block text-[12px] text-[var(--text-muted)]">Waiting for approval</span></span>
          {onCancel && <button type="button" onClick={() => onCancel(g.id)} className={`min-h-[44px] px-2 text-xs font-semibold ${gold}`}>Cancel</button>}
        </li>
      ) : (
        <Row key={g.id} name={g.name} sub={g.lastBody ? `${g.lastSender}: ${shownText(g.lastBody)}` : 'No messages yet'} at={g.lastAt} unread={g.unread + g.waiting} strong={g.unread > 0}
          muted={g.muted} pinned={g.pinned} current={selected === g.id} onClick={() => toGroup(g.id)} />) })),
  ].sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.at) - Date.parse(a.at));

  const people: Person[] = [
    ...threads.filter(t => !t.isRequest).map(t => ({ id: t.otherId, name: t.name, avatar: t.avatar ?? null, note: 'In your chats' })),
    ...follows,
  ].filter((p, i, all) => all.findIndex(x => x.id === p.id) === i).filter(p => match(p.name));

  // each person once, in the first group that fits
  const seen = new Set<string>();
  const groupsOfPeople = ['Lecturers', 'My students', 'Colleagues', 'Creators you follow', 'In your chats'].map(title => ({
    title,
    list: (title === 'Creators you follow' ? follows.filter(f => creators.has(f.id))
      : title === 'In your chats' ? people.filter(p => p.note === 'In your chats')
      : school.filter(s => s.group === title).map(s => s.person))
      .filter(p => match(p.name, p.note) && !seen.has(p.id) && !!seen.add(p.id)),
  })).filter(g => g.list.length);

  const filters: [Filter, string][] = [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['requests', requests.length ? `Requests ${requests.length}` : 'Requests'],
    ...(archivedCount ? [['archived', 'Archived'] as [Filter, string]] : [])];
  const icon = 'flex h-11 w-11 items-center justify-center text-[var(--text-muted)]';
  const line = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const };
  const empty = (text: string) => <p className="py-10 text-center text-sm text-[var(--text-muted)]">{text}</p>;

  return (
    <section aria-label="Chats" className="flex min-h-[calc(100dvh-240px)] flex-col md:min-h-0 md:flex-row md:gap-3">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">{tab === 'chats' ? 'Chats' : tab === 'calls' ? 'Calls' : 'People'}</h1>
          <span className="flex">
            <button type="button" aria-label="Search" aria-expanded={searching} onClick={() => { setSearching(s => !s); setFind(''); }} className={icon}>
              <svg {...line}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            </button>
            <button type="button" aria-label="New" aria-expanded={menu} onClick={() => setMenu(m => !m)} className={icon}>
              <svg {...line}><path d="M12 5v14M5 12h14" /></svg>
            </button>
            {onSettings && <button type="button" aria-label="Chat settings" onClick={onSettings} className={`${icon} text-lg`}>⋮</button>}
          </span>
        </div>
        {menu && (
          <div className="absolute right-0 top-11 z-20 rounded-xl bg-[var(--surface)] py-1 text-right shadow-xl">
            <button type="button" onClick={() => { setMenu(false); setTab('people'); }} className="block min-h-[44px] w-full px-4 text-sm">New chat</button>
            <Link href="/messages/groups?view=create" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center justify-end px-4 text-sm">New group or class</Link>
            <Link href="/messages/groups?view=discover" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center justify-end px-4 text-sm">Find groups</Link>
          </div>
        )}
        {(searching || tab !== 'chats') && <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search" aria-label="Search"
          className="w-full bg-transparent py-1 text-base text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]" />}
        {suspended && <p role="status" className="my-2 text-xs text-amber-500">Your chat is suspended. You can read and report, but not send. <Link href="/contact" className="font-semibold">Contact us</Link></p>}

        {tab === 'chats' && (
          <div role="tablist" className="flex gap-1 overflow-x-auto">
            {filters.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
                className={`min-h-[40px] flex-shrink-0 px-2 text-[12px] font-medium ${filter === id ? gold : 'text-[var(--text-muted)]'}`}>{label}</button>
            ))}
          </div>
        )}

        <ul className="chat-list min-h-0 flex-1 overflow-y-auto">
          {tab === 'chats' && items.map(i => i.row)}
          {tab === 'calls' && (calls || []).filter(c => match(c.name)).map(c => (
            <Row key={c.id} name={c.name} src={c.avatar} sub={c.words} at={c.at} strong={c.missed} onClick={() => toThread(c.thread)} />
          ))}
          {tab === 'people' && groupsOfPeople.map(g => [
            <li key={g.title} className="pb-1 pt-4 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{g.title}</li>,
            ...g.list.map(p => (
              <Row key={p.id} name={p.name} src={p.avatar} sub={g.title !== 'Lecturers' && creators.has(p.id) ? `Creator · ${p.note}` : p.note} onClick={() => toNew(p.id)} />
            )),
          ])}
        </ul>
        {tab === 'chats' && !items.length && empty(filter === 'requests' ? 'No requests' : filter === 'unread' ? 'Nothing unread' : 'No chats yet')}
        {tab === 'calls' && !calls?.length && empty(calls ? 'No calls yet' : 'Loading…')}
        {tab === 'people' && (<>
          {!groupsOfPeople.length && empty('No one yet')}
          <Link href="/creators/discover" className={`py-3 text-center text-sm font-semibold ${gold}`}>Find authors</Link>
        </>)}
      </div>

      {/* bottom bar on phones, slim side menu on a computer */}
      <nav aria-label="Chats, calls and people" className="sticky bottom-16 z-10 flex bg-[var(--bg)] md:static md:order-first md:w-14 md:flex-col md:justify-start">
        {(['chats', 'calls', 'people'] as const).map(t => (
          <button key={t} type="button" aria-current={tab === t || undefined} onClick={() => setTab(t)}
            className={`min-h-[48px] flex-1 text-[11px] font-medium capitalize tracking-wide md:flex-none ${tab === t ? gold : 'text-[var(--text-muted)]'}`}>{t}</button>
        ))}
      </nav>
    </section>
  );
}
