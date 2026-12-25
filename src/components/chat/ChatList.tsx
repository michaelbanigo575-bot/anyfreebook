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
type Filter = 'all' | 'unread' | 'people' | 'classes' | 'creators' | 'requests' | 'archived';
type Tab = 'chats' | 'calls' | 'people';
interface Person { id: string; name: string; avatar: string | null; note: string }
interface Call { id: string; thread: string; name: string; avatar: string | null; words: string; at: string; missed: boolean }

const TAB_ICON = {
  chats: 'M21 12a8 8 0 0 1-11.5 7.2L4 20.5l1.4-4.6A8 8 0 1 1 21 12z',
  calls: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 0 0 0-6M19 15c2 .8 3 2.6 3 5',
};

function Face({ name, src }: { name: string; src?: string | null }) {
  const [broken, setBroken] = useState(false);
  const words = name.replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').trim().split(/\s+/);
  const letters = words.slice(0, 2).map(w => Array.from(w)[0] ?? '').join('').toUpperCase() || '?';
  const tone = TONES[Array.from(name).reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % TONES.length];
  return (
    <span aria-hidden className="flex h-[50px] w-[50px] flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-[17px] font-extrabold tracking-wide text-[#ecebe7]" style={{ background: tone }}>
      {src?.startsWith('https://') && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        : letters}
    </span>
  );
}

function Row({ name, src, sub, at, unread, muted, pinned, current, onClick, strong, tag, ring, action }: {
  name: string; src?: string | null; sub: string; at?: string; unread?: number; muted?: boolean; pinned?: boolean; current?: boolean; strong?: boolean; onClick: () => void;
  tag?: string; ring?: 'live' | 'creator'; action?: string;
}) {
  return (
    <li className="relative">
      {!!unread && <span aria-hidden className={`absolute left-0 top-3 h-8 w-[5px] ${goldBg} [clip-path:polygon(0_0,100%_0,100%_100%,50%_84%,0_100%)]`} />}
      <button type="button" onClick={onClick} aria-current={current || undefined}
        className={`flex min-h-[64px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--surface-hover)] ${current ? 'bg-[var(--surface-hover)]' : ''}`}>
        <span className={`flex flex-shrink-0 rounded-full p-[2px] ring-2 ${ring === 'live' ? 'animate-pulse ring-[#ff5d5d]' : ring === 'creator' ? 'ring-[#b8933f] dark:ring-[#d9bd7c]' : 'ring-transparent'}`}><Face name={name} src={src} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-[var(--text)]">{name}{tag && <span className={`ml-1.5 text-[9px] font-extrabold uppercase tracking-wider ${gold}`}>{tag}</span>}</span>
          <span className={`mt-0.5 block truncate text-[12.5px] ${strong ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{sub}</span>
        </span>
        <span className={`flex flex-shrink-0 flex-col items-end gap-1 text-[11px] ${unread ? gold : 'text-[var(--text-muted)]'}`}>
          {action ? <span className={`text-[13px] font-extrabold ${ring === 'live' ? 'text-[#e5484d]' : gold}`}>{action}</span> : at && <span>{listTime(at)}</span>}
          <span className="flex items-center gap-1 text-[var(--text-muted)]">
            {pinned && <span aria-label="Pinned">•&#xFE0E; pinned</span>}
            {muted && <span aria-label="Muted">muted</span>}
            {!!unread && <span aria-label={`${unread} unread`} className={`text-[13px] font-extrabold ${muted ? '' : gold}`}>{unread}</span>}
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
  const [filter, setFilter] = useState<Filter>(ownGroups !== undefined ? 'classes' : 'all');
  const [find, setFind] = useState('');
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

  const [marks, setMarks] = useState<{ lecturers: Set<string>; classes: Set<string>; live: { code: string; title: string; course: string }[] }>({ lecturers: new Set(), classes: new Set(), live: [] });
  const threadIds = threads.map(t => t.otherId).join(',');
  useEffect(() => {
    void (async () => {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      // group_id arrives with script 061; without courses there is simply nothing to mark
      const { data: courses } = await sb.from('courses').select('id, code, lecturer_id, group_id').limit(100);
      const ids = (courses || []).map(c => c.id as string);
      const { data: rooms } = ids.length
        ? await sb.from('classrooms').select('room_code, title, course_id').in('course_id', ids).eq('status', 'live').limit(5)
        : { data: [] };
      setMarks({
        lecturers: new Set((courses || []).filter(c => c.lecturer_id && c.lecturer_id !== user.id).map(c => c.lecturer_id as string)),
        classes: new Set((courses || []).map(c => c.group_id as string).filter(Boolean)),
        live: (rooms || []).map(r => ({ code: r.room_code as string, title: r.title as string, course: (courses || []).find(c => c.id === r.course_id)?.code as string || 'Class' })),
      });
    })().catch(() => {});
  }, []);
  useEffect(() => {
    if (!threadIds) return;
    createClient().from('profiles').select('id').in('id', threadIds.split(',').slice(0, 100)).eq('is_creator', true)
      .then(({ data }) => setCreators(c => new Set([...c, ...(data || []).map(p => p.id as string)])));
  }, [threadIds]);

  const requests = threads.filter(t => t.isRequest);
  const archivedCount = threads.filter(t => !t.isRequest && t.archived).length + groups.filter(g => g.archived).length;
  const q = find.trim().toLowerCase();
  const match = (...parts: string[]) => !q || parts.some(p => p.toLowerCase().includes(q));

  const items = [
    ...threads.filter(t => (filter === 'requests' ? t.isRequest : !t.isRequest && !!t.archived === (filter === 'archived')) && filter !== 'classes' && (filter !== 'unread' || t.unread > 0) && (filter !== 'creators' || creators.has(t.otherId)))
      .filter(t => match(t.name, t.lastBody || ''))
      .map(t => ({ key: t.id, pinned: !!t.pinned, at: t.lastAt, pending: false, row: (
        <Row key={t.id} name={t.name} src={t.avatar} sub={`${t.lastMine ? 'You: ' : ''}${shownText(t.lastBody ?? '')}`} at={t.lastAt} unread={t.unread} strong={t.unread > 0}
          muted={isMuted(t)} pinned={t.pinned} current={selected === t.id}
          tag={marks.lecturers.has(t.otherId) ? 'Lecturer' : creators.has(t.otherId) ? 'Creator' : undefined} ring={creators.has(t.otherId) ? 'creator' : undefined} onClick={() => toThread(t.id)} />) })),
    ...groups.filter(g => filter !== 'requests' && filter !== 'people' && filter !== 'creators' && !!g.archived === (filter === 'archived') && (filter !== 'unread' || g.unread + g.waiting > 0))
      .filter(g => match(g.name, g.lastBody))
      .map(g => ({ key: g.id, pinned: !!g.pinned, at: g.lastAt, pending: g.pending, row: g.pending ? (
        <li key={g.id} className="flex min-h-[52px] items-center gap-3 px-1">
          <Face name={g.name} />
          <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{g.name}</span><span className="block text-[12px] text-[var(--text-muted)]">Waiting for approval</span></span>
          {onCancel && <button type="button" onClick={() => onCancel(g.id)} className={`min-h-[44px] px-2 text-xs font-semibold ${gold}`}>Cancel</button>}
        </li>
      ) : (
        <Row key={g.id} name={g.name} sub={g.lastBody ? `${g.lastSender}: ${shownText(g.lastBody)}` : 'No messages yet'} at={g.lastAt} unread={g.unread + g.waiting} strong={g.unread > 0}
          muted={g.muted} pinned={g.pinned} current={selected === g.id} tag={marks.classes.has(g.id) ? 'Class' : undefined} onClick={() => toGroup(g.id)} />) })),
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

  const filters: [Filter, string][] = [['all', 'All'], ['unread', 'Unread'], ['people', 'People'], ['classes', 'Classes'], ['creators', 'Creators']];
  const icon = 'flex h-11 w-11 items-center justify-center text-[var(--text-muted)]';
  const line = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const };
  const empty = (text: string) => <p className="py-10 text-center text-sm text-[var(--text-muted)]">{text}</p>;

  return (
    <section aria-label="Chats" className="flex min-h-[calc(100dvh-240px)] flex-col md:min-h-0 md:flex-row md:gap-3">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)]">{tab === 'chats' ? 'Chats' : tab === 'calls' ? 'Calls' : 'People'}</h1>
          <span className="flex">
            {onSettings && <button type="button" aria-label="Chat settings" onClick={onSettings} className={`${icon} text-lg`}>⋮</button>}
          </span>
        </div>
        {menu && (
          <div className="absolute inset-x-0 bottom-12 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg)] py-2 text-right">
            <button type="button" onClick={() => { setMenu(false); setTab('people'); }} className="block min-h-[44px] w-full px-2 text-right text-[15px] font-bold">New chat</button>
            <Link href="/messages/groups?view=create" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center justify-end px-2 text-[15px] font-bold">New group or class</Link>
            <Link href="/messages/groups?view=discover" onClick={() => setMenu(false)} className="flex min-h-[44px] items-center justify-end px-2 text-[15px] font-bold">Find groups</Link>
          </div>
        )}
        <label className="flex items-center gap-2.5 text-[var(--text-muted)]">
          <svg {...line} aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search people, classes, books" aria-label="Search"
            className="h-11 min-w-0 flex-1 !border-0 !bg-transparent !p-0 text-[16px] text-[var(--text)] !shadow-none outline-none !ring-0 placeholder:text-[var(--text-muted)]" />
        </label>
        {suspended && <p role="status" className="my-2 text-xs text-amber-500">Your chat is suspended. You can read and report, but not send. <Link href="/contact" className="font-semibold">Contact us</Link></p>}

        {tab === 'chats' && (
          <div role="tablist" className="flex justify-between gap-2 overflow-x-auto">
            {filters.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
                className={`min-h-[40px] flex-shrink-0 text-[13px] ${filter === id ? `font-extrabold ${gold}` : 'font-semibold text-[var(--text-muted)]'}`}>{label}</button>
            ))}
          </div>
        )}

        <ul className="chat-list min-h-0 flex-1 overflow-y-auto">
          {tab === 'chats' && filter === 'all' && !find && marks.live.map(r => (
            <Row key={r.code} name={`${r.course} · ${r.title}`} sub="Live now" tag="Class" ring="live" action="Join" strong onClick={() => router.push(`/class/${r.code}`)} />
          ))}
          {tab === 'chats' && filter === 'all' && requests.length > 0 && <li><button type="button" onClick={() => setFilter('requests')} className={`min-h-[44px] w-full px-3 text-left text-[13px] font-bold ${gold}`}>Message requests · {requests.length}</button></li>}
          {tab === 'chats' && items.map(i => i.row)}
          {tab === 'chats' && filter === 'all' && archivedCount > 0 && <li><button type="button" onClick={() => setFilter('archived')} className="min-h-[44px] w-full px-3 text-left text-[13px] text-[var(--text-muted)]">Archived · {archivedCount}</button></li>}
          {tab === 'calls' && (calls || []).filter(c => match(c.name)).map(c => (
            <Row key={c.id} name={c.name} src={c.avatar} sub={`${c.words} · ${listTime(c.at)}`} action="Call" strong={c.missed} onClick={() => toThread(c.thread)} />
          ))}
          {tab === 'people' && groupsOfPeople.map(g => [
            <li key={g.title} className="pb-1 pt-4 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{g.title}</li>,
            ...g.list.map(p => (
              <Row key={p.id} name={p.name} src={p.avatar} sub={g.title !== 'Lecturers' && creators.has(p.id) ? `Creator · ${p.note}` : p.note} onClick={() => toNew(p.id)} />
            )),
          ])}
        </ul>
        <button type="button" aria-label="New" aria-expanded={menu} onClick={() => setMenu(m => !m)} className={`sticky bottom-32 z-20 mr-2 min-h-[44px] self-end text-lg font-extrabold [text-shadow:0_0_10px_var(--bg),0_0_6px_var(--bg)] md:bottom-3 ${gold}`}>New</button>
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
            className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold capitalize md:flex-none ${tab === t ? gold : 'text-[var(--text-muted)]'}`}>
            <svg {...line} width={21} height={21} aria-hidden><path d={TAB_ICON[t]} /></svg>{t}
          </button>
        ))}
      </nav>
    </section>
  );
}
