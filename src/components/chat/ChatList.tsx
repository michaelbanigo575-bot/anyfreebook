'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { REPORT_REASONS, type ChatApi, type Thread } from '@/lib/chat/types';
import type { GroupApi, GroupSummary } from '@/lib/chat/groups';
import { supabaseChatApi } from '@/lib/chat/supabaseApi';
import { supabaseGroupApi } from '@/lib/chat/supabaseGroupApi';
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

/** label, save it, which chat, what changes on screen */
type Choice = [string, () => Promise<unknown>, string, Partial<Thread> & Partial<GroupSummary>];

type PeekLine = { id: number; who: string; mine: boolean; text: string };

type Held = {
  id: string; title: string; src?: string | null; actions: Choice[]; peek: boolean; lines: PeekLine[] | null;
  person?: string; group?: string; step: null | 'report' | 'block' | 'leave';
};
const ITEM = 'block min-h-[44px] w-full text-left text-[15px] font-bold active:opacity-60';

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

function Row({ name, src, sub, at, unread, muted, pinned, current, onClick, strong, tag, ring, action, onHold, onPeek, swipe }: {
  name: string; src?: string | null; sub: string; at?: string; unread?: number; muted?: boolean; pinned?: boolean; current?: boolean; strong?: boolean; onClick: () => void;
  tag?: string; ring?: 'live' | 'creator'; action?: string; onHold?: () => void;
  /** Holding the picture itself shows the chat without opening it. */
  onPeek?: () => void;
  /** Swipe right runs the first choice, swipe left the second. */
  swipe?: [[string, () => void], [string, () => void]];
}) {
  // Tap and hold (or right-click) opens the row's choices; the tap that follows must not also open the chat.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const from = useRef({ x: 0, y: 0 });
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  const [dx, setDx] = useState(0);
  const dragging = useRef(false);
  const end = (run: boolean) => {
    stop();
    if (dragging.current && run && swipe && Math.abs(dx) >= 80) swipe[dx > 0 ? 0 : 1][1]();
    dragging.current = false; setDx(0);
  };
  const [pressing, setPressing] = useState(false);
  const onFace = useRef(false);
  const hold = () => { held.current = true; stop(); setPressing(false); navigator.vibrate?.(15); (onFace.current && onPeek ? onPeek : onHold)?.(); };
  return (
    <li className="relative">
      {dx !== 0 && swipe && (
        <span aria-hidden className={`absolute inset-y-0 flex items-center px-4 text-[13px] font-extrabold ${dx > 0 ? 'left-0' : 'right-0'} ${Math.abs(dx) >= 80 ? gold : 'text-[var(--text-muted)]'}`}>{swipe[dx > 0 ? 0 : 1][0]}</span>
      )}
      {!!unread && <span aria-hidden className={`absolute left-0 top-3 h-8 w-[5px] ${goldBg} [clip-path:polygon(0_0,100%_0,100%_100%,50%_84%,0_100%)]`} />}
      <button type="button" aria-current={current || undefined}
        onClick={() => { if (held.current) { held.current = false; return; } onClick(); }}
        onPointerDown={e => { held.current = false; dragging.current = false; if (!onHold || e.button !== 0) return; from.current = { x: e.clientX, y: e.clientY }; onFace.current = !!(e.target as HTMLElement).closest('[data-face]'); setPressing(onFace.current && !!onPeek); stop(); timer.current = setTimeout(hold, 420); }}
        onPointerMove={e => {
          const x = e.clientX - from.current.x, y = e.clientY - from.current.y;
          if (Math.hypot(x, y) > 10) { stop(); setPressing(false); }
          if (!swipe || (held.current && !dragging.current) || e.pointerType === 'mouse' || e.buttons === 0) return;
          if (!dragging.current && Math.abs(x) > 14 && Math.abs(x) > Math.abs(y) * 1.5) { dragging.current = true; held.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
          if (dragging.current) setDx(Math.max(-120, Math.min(120, x)));
        }}
        onPointerUp={() => { setPressing(false); end(true); }} onPointerCancel={() => { setPressing(false); end(false); }} onPointerLeave={() => { setPressing(false); if (!dragging.current) stop(); }}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onContextMenu={e => { if (!onHold) return; e.preventDefault(); if (held.current) return; onFace.current = !!(e.target as HTMLElement).closest('[data-face]'); hold(); }}
        className={`relative touch-pan-y select-none [-webkit-touch-callout:none] active:scale-[0.98] active:bg-[var(--surface-hover)] motion-safe:transition-transform flex min-h-[64px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--surface-hover)] ${current ? 'bg-[var(--surface-hover)]' : ''}`}>
        <span data-face className={`flex flex-shrink-0 rounded-full p-[2px] ring-2 transition-transform duration-150 ${pressing ? 'scale-[0.84]' : ''} ${ring === 'live' ? 'animate-pulse ring-[#ff5d5d]' : ring === 'creator' ? 'ring-[#b8933f] dark:ring-[#d9bd7c]' : 'ring-transparent'}`}><Face name={name} src={src} /></span>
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
  const [otherThreads, setOtherThreads] = useState<Thread[]>(() => chatApi?.cached?.() ?? []);
  const [otherGroups, setOtherGroups] = useState<GroupSummary[]>(() => groupApi?.cached?.() ?? []);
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

  // A swipe or hold shows its result at once; the server catches up behind it.
  const [patch, setPatch] = useState<Record<string, Partial<Thread> & Partial<GroupSummary>>>({});
  const threads = (ownThreads ?? otherThreads)?.map(t => ({ ...t, ...(patch[t.id] as Partial<Thread>) }));
  const groups = (ownGroups ?? otherGroups)?.map(g => ({ ...g, ...(patch[g.id] as Partial<GroupSummary>) }));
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

  const [held, setHeld] = useState<Held | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!held && !menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setHeld(null); setMenu(false); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [held, menu]);
  const run = async ([, action, id, change]: Choice) => {
    setHeld(null); setFailed('');
    const before = patch[id];
    setPatch(p => ({ ...p, [id]: { ...p[id], ...change } }));
    try { await action(); await load(); }
    catch { setPatch(p => ({ ...p, [id]: before ?? {} })); setFailed('That did not work. Try again.'); }
  };
  const chats = async () => chatApi ?? supabaseChatApi((await createClient().auth.getUser()).data.user!.id);
  const rooms = async () => groupApi ?? supabaseGroupApi((await createClient().auth.getUser()).data.user!.id);
  const threadActions = (t: Thread): Choice[] => [
    [t.pinned ? 'Unpin' : 'Pin to top', async () => (await chats()).setPrefs?.(t.id, { pinned: !t.pinned }), t.id, { pinned: !t.pinned }],
    [isMuted(t) ? 'Turn alerts on' : 'Mute', async () => (await chats()).setPrefs?.(t.id, { muted_until: isMuted(t) ? null : new Date(Date.now() + 365 * 864e5).toISOString() }), t.id, { mutedUntil: isMuted(t) ? null : '2999-01-01' }],
    [t.archived ? 'Unarchive' : 'Archive', async () => (await chats()).setPrefs?.(t.id, { archived: !t.archived }), t.id, { archived: !t.archived }],
  ];
  // Holding a chat shows its latest messages. Nothing is marked read, so the other side is not told.
  const peek = async (chat: Omit<Held, 'lines' | 'step' | 'peek'>, read: () => Promise<PeekLine[]>) => {
    setHeld({ ...chat, peek: true, step: null, lines: null });
    const lines = await read().catch(() => [] as PeekLine[]);
    setHeld(h => h && h.id === chat.id ? { ...h, lines } : h);
  };
  const threadChat = (t: Thread) => ({ id: t.id, title: t.name, src: t.avatar, actions: [...threadActions(t),
    ['Mark as read', async () => (await chats()).markRead(t.id), t.id, { unread: 0 }] as Choice], person: t.otherId });
  const holdThread = (t: Thread) => setHeld({ ...threadChat(t), peek: false, step: null, lines: null });
  const peekThread = (t: Thread) => void peek(threadChat(t), async () =>
    (await (await chats()).messages(t.id)).filter(m => m.id > (t.clearedBefore ?? 0)).slice(-40).map(m => ({
      id: m.id, who: m.mine ? 'You' : t.name, mine: m.mine, text: m.deleted ? 'Message deleted' : m.mediaId ? 'File or voice note' : shownText(m.body),
    })));
  const swipes = (a: Choice[]): [[string, () => void], [string, () => void]] => [[a[0][0], () => void run(a[0])], [a[2][0], () => void run(a[2])]];
  const groupActions = (g: GroupSummary): Choice[] => [
    [g.pinned ? 'Unpin' : 'Pin to top', async () => (await rooms()).setPrefs?.(g.id, { pinned: !g.pinned }), g.id, { pinned: !g.pinned }],
    [g.muted ? 'Turn alerts on' : 'Mute', async () => (await rooms()).mute(g.id, !g.muted), g.id, { muted: !g.muted }],
    [g.archived ? 'Unarchive' : 'Archive', async () => (await rooms()).setPrefs?.(g.id, { archived: !g.archived }), g.id, { archived: !g.archived }],
  ];
  const groupChat = (g: GroupSummary) => ({ id: g.id, title: g.name, src: null, group: g.id, actions: [...groupActions(g),
    ['Mark as read', async () => (await rooms()).markRead(g.id), g.id, { unread: 0 }] as Choice] });
  const holdGroup = (g: GroupSummary) => setHeld({ ...groupChat(g), peek: false, step: null, lines: null });
  const peekGroup = (g: GroupSummary) => void peek(groupChat(g), async () =>
    (await (await rooms()).messages(g.id, 40)).messages.filter(m => m.id > (g.clearedBefore ?? 0)).map(m => ({
      id: m.id, who: m.mine ? 'You' : m.sender, mine: m.mine, text: m.mediaId ? 'File or voice note' : shownText(m.body),
    })));

  const sure = async (done: string, action: () => Promise<unknown>, leftId?: string) => {
    setHeld(null); setFailed('');
    try { await action(); if (leftId) setGone(g => [...g, leftId]); setFailed(done); await load(); }
    catch { setFailed('That did not work. Try again.'); }
  };

  const requests = threads.filter(t => t.isRequest);
  const archivedCount = threads.filter(t => !t.isRequest && t.archived).length + groups.filter(g => g.archived).length;
  const q = find.trim().toLowerCase();
  const match = (...parts: string[]) => !q || parts.some(p => p.toLowerCase().includes(q));

  const items = [
    ...threads.filter(t => (filter === 'requests' ? t.isRequest : !t.isRequest && !!t.archived === (filter === 'archived')) && filter !== 'classes' && (filter !== 'unread' || t.unread > 0) && (filter !== 'creators' || creators.has(t.otherId)))
      .filter(t => match(t.name, t.lastBody || ''))
      .map(t => ({ key: t.id, pinned: !!t.pinned, at: t.lastAt, pending: false, row: (
        <Row key={t.id} onHold={t.isRequest ? undefined : () => holdThread(t)} onPeek={t.isRequest ? undefined : () => peekThread(t)} swipe={t.isRequest ? undefined : swipes(threadActions(t))} name={t.name} src={t.avatar} sub={`${t.lastMine ? 'You: ' : ''}${shownText(t.lastBody ?? '')}`} at={t.lastAt} unread={t.unread} strong={t.unread > 0}
          muted={isMuted(t)} pinned={t.pinned} current={selected === t.id}
          tag={marks.lecturers.has(t.otherId) ? 'Lecturer' : creators.has(t.otherId) ? 'Creator' : undefined} ring={creators.has(t.otherId) ? 'creator' : undefined} onClick={() => toThread(t.id)} />) })),
    ...groups.filter(g => !gone.includes(g.id) && filter !== 'requests' && filter !== 'people' && filter !== 'creators' && !!g.archived === (filter === 'archived') && (filter !== 'unread' || g.unread + g.waiting > 0))
      .filter(g => match(g.name, g.lastBody))
      .map(g => ({ key: g.id, pinned: !!g.pinned, at: g.lastAt, pending: g.pending, row: g.pending ? (
        <li key={g.id} className="flex min-h-[52px] items-center gap-3 px-1">
          <Face name={g.name} />
          <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{g.name}</span><span className="block text-[12px] text-[var(--text-muted)]">Waiting for approval</span></span>
          {onCancel && <button type="button" onClick={() => onCancel(g.id)} className={`min-h-[44px] px-2 text-xs font-semibold ${gold}`}>Cancel</button>}
        </li>
      ) : (
        <Row key={g.id} onHold={() => holdGroup(g)} onPeek={() => peekGroup(g)} swipe={swipes(groupActions(g))} name={g.name} sub={g.lastBody ? `${g.lastSender}: ${shownText(g.lastBody)}` : 'No messages yet'} at={g.lastAt} unread={g.unread + g.waiting} strong={g.unread > 0}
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
    <section aria-label="Chats" className="flex min-h-[calc(100dvh-180px)] flex-col md:min-h-0 md:flex-row md:gap-3">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)]">{tab === 'chats' ? 'Chats' : tab === 'calls' ? 'Calls' : 'People'}</h1>
          <span className="flex">
            {onSettings && <button type="button" aria-label="Chat settings" onClick={onSettings} className={`${icon} text-lg`}>⋮</button>}
          </span>
        </div>
        {menu && <button type="button" tabIndex={-1} aria-label="Close" onClick={() => setMenu(false)} className="fixed inset-0 z-20 cursor-default bg-black/50" />}
        {menu && (
          <div className="fixed inset-x-0 bottom-14 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg)] py-2 text-right">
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
        {held && (
          <div role="dialog" aria-modal="true" aria-label={held.title} className={`fixed inset-0 z-[80] flex flex-col px-3 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(12px+env(safe-area-inset-bottom))] ${held.peek ? 'backdrop-blur-md' : 'justify-end'} ${held.peek ? 'bg-black/40' : 'bg-black/60'}`}
            onClick={e => { if (e.target === e.currentTarget) setHeld(null); }}>
            {held.peek && (
              <div className="peek-pop mx-auto flex min-h-0 w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--surface)]">
                <div className="flex items-center gap-2.5 px-3 py-2.5">
                  <Face name={held.title} src={held.src} />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-extrabold">{held.title}</span>
                    <span className="block text-[11px] text-[var(--text-muted)]">Just looking. It stays unread.</span>
                  </span>
                </div>
                <div key={held.lines === null ? 'loading' : 'ready'} ref={el => { if (el) el.scrollTop = el.scrollHeight; }} className="h-[42dvh] min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">
                  {held.lines === null && <p className="py-3 text-center text-[13px] text-[var(--text-muted)]">Loading…</p>}
                  {held.lines?.length === 0 && <p className="py-3 text-center text-[13px] text-[var(--text-muted)]">Nothing to show.</p>}
                  {held.lines?.map(l => (
                    <div key={l.id} className={`mt-1.5 flex ${l.mine ? 'justify-end' : ''}`}>
                      <p className={`max-w-[80%] break-words rounded-2xl px-3 py-1.5 text-[14px] ${l.mine ? 'bg-[#b8933f]/25' : 'bg-[var(--bg-secondary)]'}`}>
                        {!l.mine && held.group && <span className={`block text-[10px] font-extrabold ${gold}`}>{l.who}</span>}{l.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className={`sheet-up mt-2 max-h-[46dvh] flex-shrink-0 overflow-y-auto rounded-2xl bg-[var(--surface)] px-4 py-1 ${held.peek ? 'mx-auto w-full max-w-md' : 'mx-auto w-full max-w-md pb-2'}`}>
              {held.step === null && <>
                {!held.peek && <p className="truncate pt-2 text-[13px] text-[var(--text-muted)]">{held.title}</p>}
                <div className={held.peek ? 'grid grid-cols-2' : ''}>
                  {held.actions.map(choice => <button key={choice[0]} type="button" onClick={() => void run(choice)} className={ITEM}>{choice[0]}</button>)}
                  {held.peek && held.person && <>
                    <button type="button" onClick={() => setHeld({ ...held, step: 'report' })} className={`${ITEM} text-[#e5484d]`}>Report</button>
                    <button type="button" onClick={() => setHeld({ ...held, step: 'block' })} className={`${ITEM} text-[#e5484d]`}>Block</button>
                  </>}
                  {held.peek && held.group && <button type="button" onClick={() => setHeld({ ...held, step: 'leave' })} className={`${ITEM} text-[#e5484d]`}>Leave group</button>}
                </div>
              </>}
              {held.step === 'report' && <>
                <p className="py-2 text-[13px] text-[var(--text-muted)]">Why are you reporting {held.title}?</p>
                {REPORT_REASONS.map(r => <button key={r.id} type="button" className={ITEM}
                  onClick={() => void sure('Report sent. Thank you.', async () => (await chats()).report(held.id, r.id, ''))}>{r.label}</button>)}
              </>}
              {(held.step === 'block' || held.step === 'leave') && <>
                <p className="py-2 text-[14px]">{held.step === 'block' ? `Block ${held.title}? They will not be able to message you.` : `Leave ${held.title}?`}</p>
                <button type="button" className={`${ITEM} text-[#e5484d]`} onClick={() => void (held.step === 'block'
                  ? sure(`${held.title} is blocked.`, async () => (await chats()).block(held.person!))
                  : sure('You left the group.', async () => (await rooms()).leave(held.group!), held.group))}>
                  {held.step === 'block' ? 'Block' : 'Leave group'}
                </button>
              </>}
              <button type="button" onClick={() => setHeld(null)} className={`${ITEM} ${gold}`}>Cancel</button>
            </div>
          </div>
        )}
        {failed && <p role="status" className="px-3 text-[13px] text-[var(--text-muted)]">{failed}</p>}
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
        <button type="button" aria-label="New" aria-expanded={menu} onClick={() => setMenu(m => !m)} className={`fixed bottom-20 right-4 z-20 min-h-[44px] self-end text-lg font-extrabold [text-shadow:0_0_10px_var(--bg),0_0_6px_var(--bg)] md:sticky md:bottom-3 md:right-0 ${gold}`}>New</button>
        {tab === 'chats' && !items.length && empty(filter === 'requests' ? 'No requests' : filter === 'unread' ? 'Nothing unread' : 'No chats yet')}
        {tab === 'calls' && !calls?.length && empty(calls ? 'No calls yet' : 'Loading…')}
        {tab === 'people' && (<>
          {!groupsOfPeople.length && empty('No one yet')}
          <Link href="/creators/discover" className={`py-3 text-center text-sm font-semibold ${gold}`}>Find authors</Link>
        </>)}
      </div>

      {/* bottom bar on phones, slim side menu on a computer */}
      <nav aria-label="Chats, calls and people" className="fixed inset-x-0 bottom-0 z-10 flex bg-[var(--bg)] pb-[env(safe-area-inset-bottom)] md:inset-auto md:static md:order-first md:w-14 md:flex-col md:justify-start">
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
