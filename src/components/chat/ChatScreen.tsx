'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FocusPopup } from '@/components/ShareSheet';
import {
  MESSAGE_LIMIT, REPORT_REASONS, REQUEST_LIMIT, chatErrorText,
  type ChatApi, type Message, type Person, type ReportReason, type Thread,
} from '@/lib/chat/types';
import { CHAT_CHANGED, watchChat } from '@/lib/chat/watch';
import { Badge, groupsUnread, useChatUnread } from './Unread';
import { MediaBubble, MediaShelf, useMediaTools } from './MediaParts';
import type { MediaTarget } from '@/lib/chat/media';
import { notifyMessage } from '@/lib/push/client';
import { warmIce } from '@/lib/rtc/engine';
import { useCalls } from './CallParts';
import { PushSettings } from '@/components/PushSettings';
import { Icon } from '@/components/icons';
import { lastSeenText, useTyping } from '@/lib/chat/typing';
import { createPortal } from 'react-dom';
import { parseSticker, shownText } from '@/lib/chat/stickers';
import { isBigEmoji } from '@/lib/chat/emojiSet';
import { BigEmoji, ChatKeyboard } from './ChatKeyboard';
import { useSwipeBack } from '@/lib/chat/swipeBack';
import { StickerArt } from './Stickers';
import { chatTime, dayLabel, exactTime, listTime, sameDay } from '@/lib/time';
import { ChatSearch, LinkCard, MessageSheet, ReactionPills, useBubbleGestures } from './MessageActions';

/** How chats look on this device: text size, wallpaper and bubble colour. Kept in this browser only. */
export type ChatLook = { size: 's' | 'm' | 'l'; wall: 'plain' | 'dots' | 'sky' | 'warm'; tone: 'blue' | 'purple' | 'teal' | 'pink' };
const LOOK_KEY = 'afb_chat_look';
const TONES: Record<ChatLook['tone'], string> = { blue: '#1A6DF5', purple: '#6D4AE0', teal: '#0F8F73', pink: '#D4407A' };
const SIZES: Record<ChatLook['size'], string> = { s: '14px', m: '15px', l: '18px' };
export function useChatLook(): [ChatLook, (l: ChatLook) => void] {
  const [look, setLook] = useState<ChatLook>({ size: 'm', wall: 'plain', tone: 'blue' });
  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem(LOOK_KEY) || 'null'); if (saved) setLook(l => ({ ...l, ...saved })); } catch { /* defaults */ }
    const sync = (e: StorageEvent) => { if (e.key === LOOK_KEY && e.newValue) setLook(JSON.parse(e.newValue)); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return [look, l => { setLook(l); try { localStorage.setItem(LOOK_KEY, JSON.stringify(l)); } catch { /* private mode */ } }];
}
export const lookStyle = (l: ChatLook) => ({ '--primary': TONES[l.tone], '--chat-text': SIZES[l.size] }) as React.CSSProperties;
const isMuted = (t: Thread) => !!t.mutedUntil && Date.parse(t.mutedUntil) > Date.now();

/** One private-chat bubble: tap for options, double-tap for a heart, swipe right to reply. */
function DmBubble({ m, name, quoted, first, last, fresh, burst, read, onTap, onHeart, onSwipe, onJump, onToggle }: {
  m: Message; name: string; quoted?: Message; first: boolean; last: boolean; fresh: boolean; burst: boolean; read?: boolean;
  onTap: () => void; onHeart: () => void; onSwipe: () => void; onJump: (id: number) => void; onToggle: (r: { emoji: string; mine: boolean }) => void;
}) {
  const g = useBubbleGestures({ tap: onTap, double: onHeart, swipe: onSwipe });
  const art = m.deleted || m.mediaId ? null : parseSticker(m.body);
  const big = !m.deleted && !m.mediaId && isBigEmoji(m.body);
  return (
    <div id={`msg-${m.id}`} className={`flex flex-col ${m.mine ? 'items-end text-right' : 'items-start'} ${first ? 'pt-2' : ''} ${fresh ? 'msg-in' : ''}`}>
      <div className="relative flex max-w-[80%] items-center">
        {g.dx > 0 && <span aria-hidden className="absolute -left-7 text-[var(--primary)]" style={{ opacity: g.dx / 55 }}>↩</span>}
        <div role="button" tabIndex={0} aria-label={`${m.mine ? 'You' : name}: ${shownText(m.body)}. Options`} {...g.handlers} style={g.style}
          className={`${art || big ? 'text-[var(--text-muted)]' : `bub ${m.mine ? 'bub-out' : 'bub-in'} ${last ? 'tail' : ''} ${first ? '' : 'joined'} px-3 py-1.5`} relative mt-0.5 select-none touch-pan-y text-left`}>
          {m.replyTo != null && (
            <button type="button" onPointerUp={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onJump(m.replyTo!); }}
              className={`mb-1 block w-full rounded-lg border-l-[3px] px-2 py-1 text-left text-xs line-clamp-2 ${m.mine && !art && !big ? 'border-white/80 bg-white/15 text-white/90' : 'border-[var(--primary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}>
              {quoted ? <><span className="font-semibold">{quoted.mine ? 'You' : name}</span><br />{shownText(quoted.body)}</> : 'An earlier message'}
            </button>
          )}
          {m.deleted ? <p className="text-[14px] italic opacity-75">Message deleted</p>
            : m.mediaId ? <div className="py-1"><MediaBubble id={m.mediaId} fallback={m.body} /></div>
            : art ? <StickerArt {...art} play={fresh} />
            : big ? <BigEmoji text={m.body} play={fresh} />
            : <p className="leading-relaxed whitespace-pre-wrap break-words" style={{ fontSize: 'var(--chat-text, 15px)' }}>{m.body}</p>}
          {!art && !m.mediaId && !(m as { deleted?: boolean }).deleted && <LinkCard body={m.body} mine={m.mine} />}
          <p className="bub-meta text-right text-[11px]"><span title={exactTime(m.at)}>{m.edited && !m.deleted ? 'edited · ' : ''}{chatTime(m.at)}</span>{m.mine && <span className={`tick ${read ? 'read' : ''}`} aria-label={read ? 'Read' : 'Sent'}>{read ? ' ✓✓' : ' ✓'}</span>}</p>
          {burst && <span aria-hidden className="heart-burst">❤️</span>}
        </div>
      </div>
      {!m.deleted && <ReactionPills reactions={m.reactions} mine={m.mine} onToggle={onToggle} />}
    </div>
  );
}

type CallLine = { call_id: string; video: boolean; mine: boolean; started_at: string; answered: boolean; reason: string | null; seconds: number };
const callWords = (c: CallLine) => {
  const kind = c.video ? 'Video call' : 'Voice call';
  const len = `${Math.floor(c.seconds / 60)}:${String(c.seconds % 60).padStart(2, '0')}`;
  if (c.answered) return `${kind} · ${len}`;
  if (c.reason === 'declined') return c.mine ? `${kind} · declined` : `Declined ${kind.toLowerCase()}`;
  return c.mine ? `${kind} · no answer` : `Missed ${kind.toLowerCase()}`;
};
import { createClient } from '@/lib/supabase/client';

/** What is open: nothing, a conversation, a first message to someone, or settings. */
export type ChatView = { kind: 'inbox' } | { kind: 'thread'; id: string } | { kind: 'new'; to: string } | { kind: 'settings' };

export const primary = 'min-h-[46px] px-5 rounded-xl accent-gradient text-sm font-semibold disabled:opacity-50';
export const outline = 'min-h-[46px] px-4 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)] disabled:opacity-50';
export const card = 'premium-card rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)]';

const initial = (name: string) => name.trim().slice(0, 1).toUpperCase() || '?';

export function Avatar({ name, src, size = 'w-11 h-11' }: { name: string; src?: string | null; size?: string }) {
  // the first letter shows when there is no photo or it fails to load
  const [broken, setBroken] = useState<string | null>(null);
  const photo = src && src.startsWith('https://') && broken !== src ? src : null;
  return (
    <span aria-hidden className={`${size} flex-shrink-0 overflow-hidden rounded-full bg-[var(--bg-secondary)] text-[var(--text)] font-bold flex items-center justify-center`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(photo)} className="w-full h-full object-cover" /> : initial(name)}
    </span>
  );
}

export function when(iso: string): string { return listTime(iso); }

/** The thin label between messages sent on different days. */
export function DayDivider({ iso }: { iso: string }) {
  return <div role="separator" className="my-3 flex justify-center"><span className="rounded-full bg-[var(--bg-secondary)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">{dayLabel(iso)}</span></div>;
}

/** Back arrow for phones, where an open chat covers the whole screen. */
export function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Back to messages" className="md:hidden w-11 h-11 -ml-2 flex items-center justify-center text-[var(--text)]">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
    </button>
  );
}

type Outgoing = { body: string; replyTo?: number | null };
/** Chats with a message on its way, so reopening one does not send it twice. */
const inFlight = new Set<string>();
const QUEUE_CHANGED = 'afb-queue';
/** Messages already fetched this visit, so a chat reopens at once. Kept in memory only. */
const recent = new Map<string, Message[]>();

export function Composer({ limit, label, placeholder, onSend, media, draftKey, onTyping, replyTo, onQueued, outlet }: { outlet?: HTMLElement | null; limit: number; label: string; placeholder: string; onSend: (body: string, replyTo?: number | null) => Promise<boolean>; replyTo?: number | null; /** The message is on screen; clear what belonged to it. */ onQueued?: () => void; /** Where files and voice notes go. Left out where the chat cannot carry them (a request). */ media?: { target: MediaTarget; onSent: () => void }; /** Keeps unsent words for this chat on this device. */ draftKey?: string; onTyping?: (stop?: boolean) => void }) {
  const tools = useMediaTools(media?.target, media?.onSent ?? (() => {}));
  const key = draftKey ? `afb_draft_${draftKey}` : '';
  const [text, setText] = useState('');
  // Every message joins this queue the moment it is sent, so it shows at once; the queue goes out in
  // order behind it, and survives being offline, leaving the chat or a reload.
  const [waiting, setWaiting] = useState<Outgoing[]>([]);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const [tray, setTray] = useState(false);
  const waitingNow = useRef<Outgoing[]>([]);
  const sending = useRef(false);
  const send = useRef(onSend);
  useEffect(() => { send.current = onSend; }, [onSend]);

  // written straight away, not after a render: the chat may be closed while a message is on its way
  const setQueue = useCallback((next: Outgoing[]) => {
    waitingNow.current = next;
    setWaiting(next);
    if (!key) return;
    try { if (next.length) localStorage.setItem(`${key}_out`, JSON.stringify(next)); else localStorage.removeItem(`${key}_out`); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGED, { detail: key }));
  }, [key]);
  // the saved list is the truth: an earlier copy of this chat may still be sending from it
  const queued = useCallback((): Outgoing[] => {
    if (!key) return waitingNow.current;
    try { return (JSON.parse(localStorage.getItem(`${key}_out`) || '[]') as (Outgoing | string)[]).map(x => (typeof x === 'string' ? { body: x } : x)); } catch { return waitingNow.current; }
  }, [key]);

  const flush = useCallback(async () => {
    const lock = key || 'new';
    if (sending.current || inFlight.has(lock) || !navigator.onLine) return;
    sending.current = true; inFlight.add(lock); setFailed(false);
    while (queued().length && navigator.onLine) {
      const next = queued()[0];
      if (!(await send.current(next.body, next.replyTo))) { setFailed(true); break; }
      setQueue(queued().slice(1));
    }
    sending.current = false; inFlight.delete(lock);
  }, [key, setQueue, queued]);

  useEffect(() => {
    if (!key) return;
    const sync = (e: Event) => { if ((e as CustomEvent).detail === key) { waitingNow.current = queued(); setWaiting(waitingNow.current); } };
    window.addEventListener(QUEUE_CHANGED, sync);
    return () => window.removeEventListener(QUEUE_CHANGED, sync);
  }, [key, queued]);

  useEffect(() => {
    if (!key) return;
    try {
      setText(localStorage.getItem(key) || '');
      setQueue(queued());
      void flush();
    } catch { /* nothing saved */ }
  }, [key, setQueue, queued, flush]);
  useEffect(() => {
    if (!key) return;
    try { if (text) localStorage.setItem(key, text); else localStorage.removeItem(key); } catch { /* private mode */ }
  }, [key, text]);
  // the box grows with the text, up to a few lines
  useEffect(() => {
    const el = box.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  useEffect(() => {
    const on = () => { void flush(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [flush]);

  const post = (body: string) => {
    setQueue([...queued(), { body, replyTo }]);
    onQueued?.();
    navigator.vibrate?.(8);
    if (!failed) void flush();
  };
  const submit = () => {
    if (!text.trim()) return;
    post(text);
    setText('');
    box.current?.focus();
  };
  // a message on its way shows in the chat itself, where it will stay
  useEffect(() => { if (outlet && waiting.length) outlet.scrollIntoView({ block: 'end' }); }, [outlet, waiting.length]);
  // opening the tray shrinks the chat: keep the newest message in view
  useEffect(() => { if (outlet && tray) outlet.scrollIntoView({ block: 'end' }); }, [outlet, tray]);
  const pending = waiting.length > 0 && (
    <div className="mt-1 flex flex-col items-end gap-1" role="status">
      {waiting.map((w, i) => {
        const art = parseSticker(w.body);
        return art ? <div key={i} className="msg-in"><StickerArt {...art} play /></div>
          : isBigEmoji(w.body) ? <div key={i} className="msg-in"><BigEmoji text={w.body} play /></div>
          : <p key={i} className="bub bub-out msg-in max-w-[80%] whitespace-pre-wrap break-words px-3 py-1.5 text-left" style={{ fontSize: 'var(--chat-text, 15px)' }}>{w.body}</p>;
      })}
      {!failed && <p className="text-[12px] text-[var(--text-muted)]">🕓 {typeof navigator !== 'undefined' && !navigator.onLine ? `You’re offline. ${waiting.length === 1 ? 'This sends' : 'These send'} when you’re back.` : 'Sending…'}</p>}
    </div>
  );
  // a message the server will not take can be brought back into the box
  const takeBack = () => {
    const [first, ...rest] = queued();
    if (!first) return;
    setQueue(rest); setFailed(false); setText(t => (t ? `${first.body}\n${t}` : first.body));
  };
  return (
    <form onSubmit={e => { e.preventDefault(); submit(); }} className="px-3 pt-2 bg-[var(--bg)]" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
      {outlet ? createPortal(pending, outlet) : pending}
      {failed && (
        <p role="alert" className="mb-2 flex items-center justify-end gap-2 text-[13px] text-red-600">
          Didn’t send.
          <button type="button" onClick={takeBack} className="min-h-[36px] px-2 font-semibold text-[var(--text-muted)]">Edit</button>
          <button type="button" onClick={() => void flush()} className="min-h-[36px] rounded-full border border-red-600/40 px-3 font-semibold">Retry</button>
        </p>
      )}
      {tools.panel}
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 items-end rounded-[22px] bg-[var(--bg-secondary)]">
          <textarea ref={box}
            value={text} onChange={e => { setText(e.target.value); onTyping?.(!e.target.value); }} onBlur={() => onTyping?.(true)} onFocus={() => setTray(false)} rows={1} maxLength={limit} aria-label={label} placeholder={placeholder}
            // Enter sends with a physical keyboard; Shift+Enter, and Enter on phones, make a new line
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); submit(); } }}
            className="min-h-[44px] max-h-32 min-w-0 flex-1 resize-none border-0 bg-transparent px-4 py-2.5 text-[16px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
          />
          {draftKey && (
            <button type="button" onClick={() => { if (tray) box.current?.focus(); else box.current?.blur(); setTray(t => !t); }} aria-expanded={tray} aria-label={tray ? 'Show typing keyboard' : 'Emojis and stickers'} className="flex h-11 w-11 shrink-0 items-center justify-center text-[24px]">
              {tray ? '⌨️' : '🙂'}
            </button>
          )}
        </div>
        {tools.button && (!text.trim() || tools.busy) ? tools.button : (
          <button type="submit" disabled={!text.trim()} aria-label="Send"
            className="send-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white disabled:opacity-40">
            <Icon name="send" size={18} />
          </button>
        )}
      </div>
      {tray && (
        <ChatKeyboard
          onEmoji={e => { setText(t => (t.length + e.length > limit ? t : t + e)); onTyping?.(false); }}
          onDelete={() => setText(t => [...new Intl.Segmenter().segment(t)].slice(0, -1).map(x => x.segment).join(''))}
          onSticker={code => { post(code); setTray(false); }}
        />
      )}
      {limit === REQUEST_LIMIT && <p className="mt-1 text-right text-[11px] text-[var(--text-muted)]">{text.length}/{limit}</p>}
    </form>
  );
}

export function SuspendedNotice() {
  return (
    <p role="note" className="p-4 text-center text-sm text-[var(--text-secondary)] border-t border-[var(--border-subtle)] bg-[var(--surface)]">
      Your chat is suspended. You can still read, block and report. If you think this is a mistake, <Link href="/contact" className="font-semibold text-[var(--primary)]">contact us</Link>.
    </p>
  );
}

/** Switches between one-to-one chats and groups. */
export function MessagesSwitch({ active }: { active: 'chats' | 'groups' }) {
  // the developer preview keeps its own pair of addresses
  const base = (usePathname() || '').startsWith('/messages/preview') ? '/messages/preview' : '/messages';
  const counts = useChatUnread();
  const waiting = { chats: counts.messages + counts.requests, groups: groupsUnread(counts) };
  return (
    <nav aria-label="Message type" className="flex gap-2 mb-3">
      {([['chats', 'Direct', base], ['groups', 'Groups', `${base}/groups`]] as const).map(([id, label, href]) => (
        <Link key={id} href={href} aria-current={active === id ? 'page' : undefined}
          className={`min-h-[36px] px-4 flex items-center justify-center rounded-full text-sm font-semibold ${active === id ? 'accent-gradient' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}>{label}<Badge count={waiting[id]} className="ml-1.5" /></Link>
      ))}
    </nav>
  );
}

function ReportDialog({ name, onClose, onSubmit }: { name: string; onClose: () => void; onSubmit: (r: ReportReason, details: string, alsoBlock: boolean) => Promise<void> }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <FocusPopup label={`Report ${name}`} onClose={onClose}>
      <div className="max-h-[75vh] overflow-y-auto">
        <p className="font-serif-title text-lg font-bold text-[var(--text)]">Report {name}</p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">Our team receives a copy of the last 20 messages in this chat. {name} isn’t told who reported them.</p>
        <fieldset className="mt-3">
          <legend className="sr-only">Reason</legend>
          {REPORT_REASONS.map(r => (
            <label key={r.id} className="flex items-center gap-3 min-h-[40px] text-sm text-[var(--text)]">
              <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} />{r.label}
            </label>
          ))}
        </fieldset>
        <textarea value={details} onChange={e => setDetails(e.target.value)} maxLength={1000} rows={2} aria-label="More details" placeholder="More details (optional)" className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-[16px] text-[var(--text)]" />
        <label className="flex items-center gap-3 min-h-[40px] text-sm text-[var(--text)]"><input type="checkbox" checked={alsoBlock} onChange={e => setAlsoBlock(e.target.checked)} />Also block {name}</label>
        <button type="button" disabled={!reason || busy} onClick={async () => { setBusy(true); await onSubmit(reason!, details, alsoBlock); setBusy(false); }} className={`${primary} w-full mt-2`}>{busy ? 'Sending…' : 'Send report'}</button>
      </div>
    </FocusPopup>
  );
}

function Conversation({ api, thread, suspended, onBack, onChanged, say }: { api: ChatApi; suspended: boolean; thread: Thread; onBack: () => void; onChanged: (closed?: boolean) => Promise<void>; say: (text: string) => void }) {
  const [log, setLog] = useState<Message[] | null>(() => recent.get(thread.id) ?? null);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<'block' | 'report' | null>(null);
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastSeen = useRef(0);
  // only messages that arrive after the chat opens slide in
  const shownAtOpen = useRef(Infinity);
  const latest = useRef(0);
  const [newBelow, setNewBelow] = useState(false);
  const [picked, setPicked] = useState<Message | null>(null);
  const [replying, setReplying] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');
  const [burst, setBurst] = useState<number | null>(null);
  const [shelf, setShelf] = useState(false);
  const [searching, setSearching] = useState(false);
  const [peer, setPeer] = useState<{ online: boolean | null; lastSeen: string | null; readId: number | null } | null>(null);
  useEffect(() => {
    if (!api.peerStatus || thread.status !== 'active') return;
    let alive = true;
    const look = () => { if (document.visibilityState === 'visible') void api.peerStatus!(thread.id).then(p => { if (alive) setPeer(p); }); };
    look();
    const t = setInterval(look, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [api, thread.id, thread.status, log?.length]);
  const fetchNew = useRef<() => void>(() => {});
  const { typing, ping, announce } = useTyping(thread.status === 'active' ? thread.id : null, 'x', () => fetchNew.current());
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const swipe = useSwipeBack(onBack);
  // screen readers hear each new message from the other person, once
  const [heard, setHeard] = useState('');
  useEffect(() => {
    const n = log?.[log.length - 1];
    if (n && !n.mine && lastSeen.current !== 0 && n.id > shownAtOpen.current) setHeard(`${thread.name}: ${n.deleted ? 'deleted a message' : n.mediaId ? 'sent a file or voice note' : n.body}`);
  }, [log, thread.name]);
  const [look] = useChatLook();
  const [ask, setAsk] = useState<'mute' | 'clear' | null>(null);
  // Esc leaves the chat when nothing is open on top of it
  const calm = !picked && !editing && !ask && !dialog && !shelf && !menu && !searching;
  useEffect(() => {
    if (!calm) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"], [role="dialog"]')) onBack(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [calm, onBack]);
  const setPrefs = (p: Parameters<NonNullable<ChatApi['setPrefs']>>[1], done: string) =>
    api.setPrefs ? act(() => api.setPrefs!(thread.id, p), done) : Promise.resolve(false);
  const jump = (id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    el.classList.remove('msg-flash'); void el.offsetWidth; el.classList.add('msg-flash');
  };
  const react = (m: Message, emoji: string | null) => {
    if (!api.react) return;
    if (emoji === '❤️') { setBurst(m.id); setTimeout(() => setBurst(null), 700); }
    // shown before the server answers; the reload that follows puts it right if it was refused
    setLog(current => current && current.map(x => {
      if (x.id !== m.id) return x;
      const rest = (x.reactions || []).map(r => (r.mine ? { ...r, mine: false, total: r.total - 1 } : r)).filter(r => r.total > 0);
      const same = rest.find(r => r.emoji === emoji);
      return { ...x, reactions: !emoji ? rest : same ? rest.map(r => (r === same ? { ...r, mine: true, total: r.total + 1 } : r)) : [...rest, { emoji, mine: true, total: 1 }] };
    }));
    void api.react(m.id, emoji).then(load).catch(e => { setError(chatErrorText(e)); void load(); });
  };

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await api.messages(thread.id);
      if (mine === latest.current) { setLog(next); recent.set(thread.id, next); }
    } catch (e) {
      // a failed refresh keeps the messages already on screen
      if (mine === latest.current) { setError(chatErrorText(e)); setLog(current => current ?? []); }
    }
  }, [api, thread.id]);

  const toBottom = () => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
    atBottom.current = true;
    setNewBelow(false);
  };

  useEffect(() => {
    setLog(recent.get(thread.id) ?? null); setError(''); lastSeen.current = 0; shownAtOpen.current = Infinity;
    load();
  }, [thread.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Looking at a request does not mark it. An open, accepted chat counts as read only while the page
  // is actually in view, so a message arriving in a background tab stays unread until someone looks.
  useEffect(() => {
    if (thread.isRequest || thread.unread < 1) return;
    let done = false;
    const mark = () => {
      if (done || document.visibilityState !== 'visible') return;
      done = true;
      api.markRead(thread.id).then(() => onChanged()).catch(() => { done = false; });
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [thread.id, thread.isRequest, thread.unread]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchNew.current = () => { void load(); }; }, [load]);

  // a new message is fetched as soon as it is announced, without waiting for the chat list
  useEffect(() => api.subscribe(() => { if (document.visibilityState === 'visible') void load(); }, () => {}), [api, load]);

  // New messages found by the inbox check are loaded into the open chat
  useEffect(() => {
    if (log !== null) load();
  }, [thread.lastAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow new messages only if the reader is at the bottom, or the newest one is their own.
  // Someone reading older messages is not pulled away from them.
  useEffect(() => {
    const newest = log?.[log.length - 1];
    if (!newest || newest.id === lastSeen.current) return;
    const first = lastSeen.current === 0;
    if (first) shownAtOpen.current = newest.id;
    lastSeen.current = newest.id;
    if (first || atBottom.current || newest.mine) toBottom();
    else setNewBelow(true);
  }, [log]);

  const act = async (work: () => Promise<unknown>, done?: string, closes = false) => {
    setError('');
    try { await work(); if (done) say(done); await onChanged(closes); return true; }
    catch (e) { setError(chatErrorText(e)); return false; }
  };

  const waiting = thread.status === 'pending' && !thread.isRequest;
  const calls = useCalls(thread.status === 'active' ? { conversation: thread.id } : undefined, thread.name);
  useEffect(() => { if (thread.status === 'active') void warmIce(); }, [thread.status]);
  const [callLines, setCallLines] = useState<CallLine[]>([]);
  useEffect(() => {
    let live = true;
    void createClient().rpc('call_history', { p_conversation: thread.id }).then(({ data }) => {
      if (live && Array.isArray(data)) setCallLines((data as CallLine[]).slice().reverse());
    });
    return () => { live = false; };
  }, [thread.id, calls.ended]);
  const callLine = (c: CallLine) => {
    const missed = !c.answered && !c.mine;
    return (
      <div key={`call-${c.call_id}`} className={`flex ${c.mine ? 'justify-end' : 'justify-start'} pt-2`}>
        <button type="button" disabled={!calls.start} onClick={() => void calls.start?.(c.video)} aria-label={`${callWords(c)}. Call back`}
          className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-sm shadow-sm ${c.mine ? 'rounded-br-md bg-[var(--primary-light)]' : 'rounded-bl-md bg-[var(--surface)] border border-[var(--border-subtle)]'} ${missed ? 'text-[var(--danger)]' : 'text-[var(--text)]'}`}>
          <span aria-hidden>{c.video ? '📹' : '📞'}</span>
          <span className="font-medium">{callWords(c)}</span>
          <span className="text-[10px] text-[var(--text-muted)]">{when(c.started_at)}</span>
        </button>
      </div>
    );
  };

  return (
    <section aria-label={`Chat with ${thread.name}`} className="flex flex-col h-full min-h-0 touch-pan-y" style={lookStyle(look)} {...swipe}>
      <header className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface)]">
        <Back onClick={onBack} />
        <Avatar name={thread.name} src={thread.avatar} size="w-10 h-10" />
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-[var(--text)] truncate">{thread.name}</h2>
          {typing.length ? <p className="text-xs font-semibold text-[var(--primary)]" aria-live="polite">typing…</p>
            : peer?.online ? <p className="text-xs text-[var(--success,#16a34a)]">online</p>
            : peer?.lastSeen ? <p className="truncate text-xs text-[var(--text-muted)]">{lastSeenText(peer.lastSeen)}</p>
            : thread.handle && <Link href={`/author/${thread.handle}`} className="text-xs text-[var(--primary)]">View profile</Link>}
        </div>
        {calls.buttons}
        <div className="relative">
          <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label="Chat options" className="w-11 h-11 rounded-xl text-xl text-[var(--text)] hover:bg-[var(--surface-hover)]">⋯</button>
          {menu && (
            <div className="absolute right-0 top-full z-10 w-44 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl">
              {api.setPrefs && <>
                <button type="button" onClick={() => { setMenu(false); void setPrefs({ pinned: !thread.pinned }, thread.pinned ? 'Unpinned' : 'Pinned'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">{thread.pinned ? 'Unpin chat' : 'Pin chat'}</button>
                <button type="button" onClick={() => { setMenu(false); if (isMuted(thread)) void setPrefs({ muted_until: null }, 'Alerts on'); else setAsk('mute'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">{isMuted(thread) ? 'Unmute' : 'Mute'}</button>
                <button type="button" onClick={() => { setMenu(false); void setPrefs({ archived: !thread.archived }, thread.archived ? 'Moved back to chats' : 'Archived'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">{thread.archived ? 'Unarchive' : 'Archive'}</button>
                <button type="button" onClick={() => { setMenu(false); setAsk('clear'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">Clear chat</button>
              </>}
              <button type="button" onClick={() => { setMenu(false); setSearching(true); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">Search</button>
              <button type="button" onClick={() => { setMenu(false); setShelf(true); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">Media and files</button>
              <button type="button" onClick={() => { setMenu(false); setDialog('report'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">Report</button>
              <button type="button" onClick={() => { setMenu(false); setDialog('block'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-red-600 rounded-lg hover:bg-[var(--surface-hover)]">Block</button>
            </div>
          )}
        </div>
      </header>
      {searching && <ChatSearch prefix="msg-" items={(log || []).filter(m => !m.deleted && !m.mediaId && m.id > (thread.clearedBefore || 0))} onClose={() => setSearching(false)} />}
      {calls.banner}
      {calls.screen}

      <div ref={scroller} className={`chat-wall-${look.wall} flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 py-3`} role="log" aria-label={`Messages with ${thread.name}`}
        onScroll={e => {
          const box = e.currentTarget;
          atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
          if (atBottom.current) setNewBelow(false);
        }}>
        {log === null && <p className="text-center text-sm text-[var(--text-muted)] py-8">Loading messages…</p>}
        {log?.filter(m => m.id > (thread.clearedBefore || 0)).map((m, i, log) => {
          const T = (x: string) => Date.parse(x);
          const before = callLines.filter(c => T(c.started_at) <= T(m.at) && (i === 0 || T(c.started_at) > T(log[i - 1].at)));
          // Snapchat-style: no bubbles. A coloured name starts each run of messages from one person,
          // and a thin line in the same colour runs beside them.
          const first = i === 0 || log[i - 1].mine !== m.mine;
          const last = i === log.length - 1 || log[i + 1].mine !== m.mine;
          const fresh = m.id > shownAtOpen.current;
          return (
            <Fragment key={m.id}>
            {before.map(callLine)}
            {(i === 0 || !sameDay(log[i - 1].at, m.at)) && <DayDivider iso={m.at} />}
            <DmBubble m={m} name={thread.name} quoted={m.replyTo != null ? log.find(x => x.id === m.replyTo) : undefined}
              first={first} last={last} fresh={fresh} burst={burst === m.id} read={peer?.readId != null && peer.readId >= m.id}
              onTap={() => setPicked(m)} onSwipe={() => !m.deleted && setReplying(m)} onJump={jump}
              onHeart={() => !m.deleted && thread.status === 'active' && react(m, m.reactions?.find(x => x.mine)?.emoji === '❤️' ? null : '❤️')}
              onToggle={r => react(m, r.mine ? null : r.emoji)} />
            </Fragment>
          );
        })}
        {log && callLines.filter(c => !log.length || Date.parse(c.started_at) > Date.parse(log[log.length - 1].at)).map(callLine)}
        <div ref={setOutlet} />
      </div>
      {typing.length > 0 && <div className="typing-dots ml-4 mb-1 self-start" aria-hidden><i /><i /><i /></div>}
      <p className="sr-only" aria-live="polite">{heard}</p>
      {newBelow && (
        <div className="relative h-0">
          <button type="button" onClick={toBottom} className="absolute left-1/2 -translate-x-1/2 -top-12 min-h-[40px] px-4 rounded-full bg-[var(--text)] text-[var(--bg)] text-xs font-semibold shadow-2xl whitespace-nowrap">New messages ↓</button>
        </div>
      )}

      {error && <p role="alert" className="px-4 py-2 text-sm text-red-600">{error}</p>}

      {thread.isRequest ? (
        <div className="px-3 pt-2 bg-[var(--bg)]" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
          <p className="text-sm text-[var(--text-secondary)] mb-2">{thread.name} wants to message you. They can send more only if you accept, and aren’t told if you delete it.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={suspended} onClick={() => act(() => api.respond(thread.id, true))} className={primary}>Accept</button>
            <button type="button" onClick={() => act(() => api.respond(thread.id, false), 'Request deleted', true)} className={outline}>Delete</button>
          </div>
        </div>
      ) : suspended ? null : waiting ? (
        <p className="p-4 text-center text-sm text-[var(--text-muted)] border-t border-[var(--border-subtle)] bg-[var(--surface)]">Request sent. You can write more once it’s accepted.</p>
      ) : (
        <>
        {replying && (
          <div className="sheet-pop flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
            <div className="min-w-0 flex-1 border-l-[3px] border-[var(--primary)] pl-2">
              <p className="text-xs font-semibold text-[var(--primary)]">Replying to {replying.mine ? 'yourself' : thread.name}</p>
              <p className="truncate text-sm text-[var(--text-secondary)]">{shownText(replying.body)}</p>
            </div>
            <button type="button" onClick={() => setReplying(null)} aria-label="Cancel reply" className="h-10 w-10 rounded-full text-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)]">✕</button>
          </div>
        )}
        <Composer draftKey={thread.id} outlet={outlet} onTyping={ping} limit={MESSAGE_LIMIT} label={`Message ${thread.name}`} placeholder="Write a message"
          media={thread.status === 'active' ? { target: { conversation: thread.id }, onSent: () => { void load(); notifyMessage('message', thread.id); } } : undefined}
          replyTo={replying?.id ?? null} onQueued={() => { setReplying(null); requestAnimationFrame(toBottom); }}
          onSend={async (body, replyTo) => {
            setError('');
            try { await api.send(thread.id, body, replyTo ?? null); } catch (e) { setError(chatErrorText(e)); return false; }
            announce();
            await load();
            notifyMessage('message', thread.id);
            void onChanged();
            return true;
          }} />
        </>
      )}

      {suspended && <SuspendedNotice />}

      {ask === 'mute' && (
        <FocusPopup label={`Mute ${thread.name}`} onClose={() => setAsk(null)}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">Mute alerts from {thread.name}</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">You still get the messages, just no alerts. They aren’t told.</p>
          <div className="mt-3 grid gap-2">
            {([['8 hours', 8 * 3600e3], ['1 week', 7 * 86400e3], ['Always', 100 * 365 * 86400e3]] as const).map(([label, ms]) => (
              <button key={label} type="button" className={outline} onClick={() => { setAsk(null); void setPrefs({ muted_until: new Date(Date.now() + ms).toISOString() }, `Muted ${label === 'Always' ? '' : `for ${label}`}`.trim()); }}>{label}</button>
            ))}
          </div>
        </FocusPopup>
      )}
      {ask === 'clear' && (
        <FocusPopup label="Clear chat" onClose={() => setAsk(null)}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">Clear this chat?</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">The messages so far disappear for you only. {thread.name} still has them.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsk(null)} className={outline}>Cancel</button>
            <button type="button" className="min-h-[46px] rounded-xl bg-red-600 text-sm font-semibold text-white"
              onClick={() => { setAsk(null); const last = log?.[log.length - 1]?.id || 0; void setPrefs({ cleared_before: last }, 'Chat cleared'); }}>Clear</button>
          </div>
        </FocusPopup>
      )}
      {shelf && <MediaShelf ids={(log || []).filter(m => m.mediaId && !m.deleted).map(m => m.mediaId!)} onClose={() => setShelf(false)} />}
      {picked && (
        <MessageSheet preview={picked.deleted ? 'Message deleted' : shownText(picked.body)}
          canReact={!!api.react && !picked.deleted && thread.status === 'active' && !suspended}
          canEdit={!parseSticker(picked.body) && !!api.edit && picked.mine && !picked.deleted && !picked.mediaId && Date.now() - Date.parse(picked.at) < 15 * 60_000}
          canDelete={!!api.remove && picked.mine && !picked.deleted}
          onClose={() => setPicked(null)}
          onReact={e => { const m = picked; setPicked(null); react(m, m.reactions?.find(x => x.mine)?.emoji === e ? null : e); }}
          onReply={() => { setReplying(picked); setPicked(null); }}
          onCopy={() => { void navigator.clipboard?.writeText(shownText(picked.body)); setPicked(null); say('Copied'); }}
          onEdit={() => { setEditing(picked); setEditText(picked.body); setPicked(null); }}
          onDelete={() => { const m = picked; setPicked(null); void act(() => api.remove!(m.id), 'Message deleted').then(load); }} />
      )}
      {editing && (
        <FocusPopup label="Edit message" onClose={() => setEditing(null)}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">Edit message</p>
          <textarea value={editText} onChange={e => setEditText(e.target.value)} maxLength={MESSAGE_LIMIT} rows={4} aria-label="Message text"
            className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-[15px] text-[var(--text)]" />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setEditing(null)} className={outline}>Cancel</button>
            <button type="button" disabled={!editText.trim()} className={primary}
              onClick={() => { const m = editing; setEditing(null); void act(() => api.edit!(m.id, editText)).then(load); }}>Save</button>
          </div>
        </FocusPopup>
      )}

      {dialog === 'block' && (
        <FocusPopup label={`Block ${thread.name}`} onClose={() => setDialog(null)}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">Block {thread.name}?</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Neither of you will be able to send messages. They aren’t told. You can unblock them in message settings.</p>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button type="button" onClick={() => setDialog(null)} className={outline}>Cancel</button>
            <button type="button" onClick={() => { setDialog(null); act(() => api.block(thread.otherId), `${thread.name} is blocked`, true); }} className="min-h-[46px] rounded-xl bg-red-600 text-white text-sm font-semibold">Block</button>
          </div>
        </FocusPopup>
      )}
      {dialog === 'report' && (
        <ReportDialog name={thread.name} onClose={() => setDialog(null)} onSubmit={async (reason, details, alsoBlock) => {
          await act(async () => {
            await api.report(thread.id, reason, details);
            if (alsoBlock) await api.block(thread.otherId);
          }, alsoBlock ? 'Report sent and person blocked' : 'Report sent', alsoBlock);
          setDialog(null);
        }} />
      )}
    </section>
  );
}

function NewMessage({ api, to, suspended, onBack, onStarted }: { api: ChatApi; to: string; suspended: boolean; onBack: () => void; onStarted: (id: string) => Promise<void> }) {
  const [person, setPerson] = useState<(Person & { mutual: boolean }) | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.person(to).then(p => { if (live) setPerson(p); }).catch(e => { if (live) { setError(chatErrorText(e)); setPerson(null); } });
    return () => { live = false; };
  }, [api, to]);

  if (person === undefined) return <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading…</p>;
  if (!person) return <div className="p-8 text-center"><Back onClick={onBack} /><p className="text-[var(--text-secondary)]">{error || 'This person could not be found.'}</p></div>;

  return (
    <section aria-label={`New message to ${person.name}`} className="flex flex-col h-full min-h-0">
      <header className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface)]">
        <Back onClick={onBack} />
        <Avatar name={person.name} src={person.avatar} size="w-10 h-10" />
        <h2 className="font-semibold text-[var(--text)] truncate">{person.name}</h2>
      </header>
      <div className="flex-1 p-5 text-center text-sm text-[var(--text-secondary)]">
        {person.mutual ? 'You follow each other, so your message goes straight to their chats.' : 'This is a message request. You can send one short message, without links. You can write more if they accept.'}
        {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
      </div>
      {suspended ? <SuspendedNotice /> : <Composer limit={person.mutual ? MESSAGE_LIMIT : REQUEST_LIMIT} label={`Message ${person.name}`} placeholder="Write your message"
        onSend={async body => {
          setError('');
          try { await onStarted(await api.start(to, body)); return true; }
          catch (e) { setError(chatErrorText(e)); return false; }
        }} />}
    </section>
  );
}

function SettingsPanel({ api, onBack, onChanged }: { api: ChatApi; onBack: () => void; onChanged: () => Promise<void> }) {
  const [allow, setAllow] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [error, setError] = useState('');
  const [look, setLook] = useChatLook();
  const [priv, setPriv] = useState<{ presence: boolean; receipts: boolean } | null>(null);
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.allowsRequests(), api.blocked()]);
      setAllow(a); setBlocked(b);
      if (api.privacy) setPriv(await api.privacy().catch(() => null));
    } catch (e) { setError(chatErrorText(e)); }
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const head = 'mt-6 mb-2 px-1 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]';
  const choice = (on: boolean) => `min-h-[40px] rounded-full px-4 text-sm font-semibold transition ${on ? 'bg-[var(--primary)] text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`;
  return (
    <section aria-label="Chat settings" className="h-full overflow-y-auto p-4" style={lookStyle(look)}>
      <div className="flex items-center gap-2"><Back onClick={onBack} /><h2 className="text-lg font-bold text-[var(--text)]">Chat settings</h2></div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}

      <h3 className={head}>Preview</h3>
      <div className={`chat-wall-${look.wall} rounded-2xl border border-[var(--border-subtle)] p-3`} aria-hidden>
        <div className="flex flex-col gap-1">
          <div className="bub bub-in tail max-w-[75%] self-start px-3 py-1.5" style={{ fontSize: 'var(--chat-text)' }}>Did you finish chapter 4?</div>
          <div className="bub bub-out tail max-w-[75%] self-end px-3 py-1.5" style={{ fontSize: 'var(--chat-text)' }}>Yes! Sending my notes now</div>
        </div>
      </div>

      <h3 className={head}>Look</h3>
      <div className={`${card} space-y-4 p-4`}>
        <div role="radiogroup" aria-label="Text size">
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Text size</p>
          <div className="flex gap-2">{(['s', 'm', 'l'] as const).map(v => (
            <button key={v} type="button" role="radio" aria-checked={look.size === v} onClick={() => setLook({ ...look, size: v })} className={choice(look.size === v)}>{v === 's' ? 'Small' : v === 'm' ? 'Normal' : 'Large'}</button>))}</div>
        </div>
        <div role="radiogroup" aria-label="Bubble colour">
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Your bubble colour</p>
          <div className="flex gap-3">{(Object.keys(TONES) as ChatLook['tone'][]).map(v => (
            <button key={v} type="button" role="radio" aria-checked={look.tone === v} aria-label={v} onClick={() => setLook({ ...look, tone: v })}
              className={`h-10 w-10 rounded-full transition ${look.tone === v ? 'ring-2 ring-offset-2 ring-[var(--text)] scale-110' : ''}`} style={{ background: TONES[v] }} />))}</div>
        </div>
        <div role="radiogroup" aria-label="Wallpaper">
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Wallpaper</p>
          <div className="grid grid-cols-4 gap-2">{(['plain', 'dots', 'sky', 'warm'] as const).map(v => (
            <button key={v} type="button" role="radio" aria-checked={look.wall === v} onClick={() => setLook({ ...look, wall: v })}
              className={`chat-wall-${v} h-16 rounded-xl border text-xs font-semibold capitalize text-[var(--text-secondary)] ${look.wall === v ? 'border-2 border-[var(--primary)]' : 'border-[var(--border-subtle)]'}`}>{v}</button>))}</div>
        </div>
      </div>

      <h3 className={head}>Privacy</h3>
      <label className={`${card} flex items-start gap-3 p-4`}>
        <input type="checkbox" className="mt-1" disabled={allow === null} checked={allow ?? true}
          onChange={async e => { const next = e.target.checked; setAllow(next); try { await api.setAllowsRequests(next); } catch (err) { setAllow(!next); setError(chatErrorText(err)); } }} />
        <span><span className="block text-sm font-semibold text-[var(--text)]">Allow message requests</span><span className="block text-xs text-[var(--text-muted)]">When off, only people you follow who also follow you can start a chat.</span></span>
      </label>

      {priv && api.setPrivacy && ([
        ['receipts', 'Read receipts', 'Show ✓✓ when you’ve read a message. Turn off and you won’t see other people’s either.'],
        ['presence', 'Online and last seen', 'Show when you’re online or were last here. Turn off and you won’t see other people’s either.'],
      ] as const).map(([k, title, text]) => (
        <label key={k} className={`${card} mt-2 flex items-start gap-3 p-4`}>
          <input type="checkbox" className="mt-1" checked={priv[k]}
            onChange={async e => {
              const next = { ...priv, [k]: e.target.checked }; setPriv(next);
              try { await api.setPrivacy!(k === 'presence' ? next.presence : null, k === 'receipts' ? next.receipts : null); }
              catch (err) { setPriv(priv); setError(chatErrorText(err)); }
            }} />
          <span><span className="block text-sm font-semibold text-[var(--text)]">{title}</span><span className="block text-xs text-[var(--text-muted)]">{text}</span></span>
        </label>
      ))}

      <h3 className={head}>Alerts</h3>
      <div className={`${card} p-4`}><PushSettings /></div>
      <p className="mt-2 px-1 text-xs text-[var(--text-muted)]">To silence one chat, open it and choose ⋯ → Mute.</p>

      <h3 className={head}>Blocked people</h3>
      {blocked.length === 0 && <p className="px-1 text-sm text-[var(--text-muted)]">You haven’t blocked anyone.</p>}
      <ul className="space-y-2">
        {blocked.map(p => (
          <li key={p.id} className={`${card} flex items-center gap-3 p-3`}>
            <Avatar name={p.name} src={p.avatar} size="w-9 h-9" />
            <span className="flex-1 min-w-0 truncate text-sm text-[var(--text)]">{p.name}</span>
            <button type="button" onClick={async () => { try { await api.unblock(p.id); await load(); await onChanged(); } catch (e) { setError(chatErrorText(e)); } }} className={outline}>Unblock</button>
          </li>
        ))}
      </ul>
      <p className="mt-6 px-1 text-xs text-[var(--text-muted)]">Look settings are saved on this device. Messages aren’t end-to-end encrypted.</p>
    </section>
  );
}

function TurnOn({ onEnable }: { onEnable: () => Promise<void> }) {
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="content-wrapper py-5 max-w-md mx-auto">
      <div className={`${card} p-5`}>
        <h1 className="text-2xl font-display font-bold text-[var(--text)]">Turn on messages</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">Chat with authors and readers. People can find you only after you turn this on.</p>
        <ul className="mt-3 space-y-2 text-sm text-[var(--text-secondary)] list-disc pl-5">
          <li>People you follow who follow you back can chat with you straight away.</li>
          <li>Anyone else sends one short request, which you can accept or delete.</li>
          <li>You can block or report anyone. Never share passwords, bank details or codes.</li>
          <li>Messages are not end-to-end encrypted. Our team can see a reported chat’s recent messages, and may access stored messages when safety or the law requires it.</li>
        </ul>
        <label className="mt-4 flex items-start gap-3 text-sm font-semibold text-[var(--text)]">
          <input type="checkbox" className="mt-1" checked={adult} onChange={e => setAdult(e.target.checked)} />I am 18 years old or older.
        </label>
        <label className="mt-3 flex items-start gap-3 text-sm font-semibold text-[var(--text)]">
          <input type="checkbox" className="mt-1" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          <span>I agree to the <Link href="/community-rules" target="_blank" className="text-[var(--primary)] underline">Community Rules</Link> and <Link href="/terms" target="_blank" className="text-[var(--primary)] underline">Terms</Link>, and have read the <Link href="/privacy" target="_blank" className="text-[var(--primary)] underline">Privacy Policy</Link>.</span>
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <button type="button" disabled={!adult || !agreed || busy} onClick={async () => { setBusy(true); setError(''); try { await onEnable(); } catch (e) { setError(chatErrorText(e)); } setBusy(false); }} className={`${primary} w-full mt-4`}>Turn on messages</button>
      </div>
    </div>
  );
}

export function ChatScreen({ api, view, onView }: { api: ChatApi; view: ChatView; onView: (v: ChatView) => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'needs-setup' | 'unavailable' | 'error'>('loading');
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [tab, setTab] = useState<'chats' | 'requests' | 'archived'>('chats');
  const [find, setFind] = useState('');
  const [note, setNote] = useState('');
  const [suspended, setSuspended] = useState(false);

  const latest = useRef(0);
  // the suspension is checked with the inbox, so being suspended or restored shows without a reload
  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    const [list, held] = await Promise.all([api.inbox(), api.suspended()]);
    // an older answer arriving late must not undo a newer one
    if (mine !== latest.current) return;
    setThreads(list); setSuspended(held);
  }, [api]);

  // tells the unread badge to count again after something done on this screen
  const changedHere = useCallback(async () => {
    window.dispatchEvent(new Event(CHAT_CHANGED));
    await refresh();
  }, [refresh]);

  const boot = useCallback(async () => {
    setState('loading');
    try {
      const s = await api.state();
      if (s === 'ready') await refresh();
      setState(s);
    } catch { setState('error'); }
  }, [api, refresh]);

  useEffect(() => { boot(); }, [boot]);

  // Live updates, with a slower check behind them in case the connection drops
  useEffect(() => {
    if (state !== 'ready') return;
    return watchChat(api, () => { refresh().catch(() => {}); });
  }, [api, state, refresh]);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 3500);
    return () => clearTimeout(timer);
  }, [note]);

  // An open chat covers the phone screen, so the page behind must not scroll
  const open = view.kind !== 'inbox';
  useEffect(() => {
    if (!open || !window.matchMedia('(max-width: 767px)').matches) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [open]);

  const message = (title: string, text: string, retry = false) => (
    <div className="content-wrapper py-8 max-w-md mx-auto text-center">
      <h1 className="text-2xl font-display font-bold text-[var(--text)]">{title}</h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">{text}</p>
      {retry && <button type="button" onClick={boot} className={`${primary} mt-4`}>Try again</button>}
    </div>
  );

  if (state === 'loading') return message('Messages', 'Loading…');
  if (state === 'unavailable') return message('Messages are coming soon', 'Chat isn’t switched on yet.');
  if (state === 'error') return message('Messages didn’t load', 'Check your connection and try again.', true);
  if (state === 'needs-setup') return <TurnOn onEnable={async () => { await api.enable(); await boot(); }} />;

  const chats = (threads || []).filter(t => !t.isRequest && !t.archived).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const archived = (threads || []).filter(t => !t.isRequest && t.archived);
  const requests = (threads || []).filter(t => t.isRequest);
  const q = find.trim().toLowerCase();
  const shown = (tab === 'chats' ? chats : tab === 'archived' ? archived : requests).filter(t => !q || t.name.toLowerCase().includes(q) || (t.lastBody || '').toLowerCase().includes(q));
  const current = view.kind === 'thread' ? (threads || []).find(t => t.id === view.id) : undefined;
  const back = () => onView({ kind: 'inbox' });

  return (
    <div className="content-wrapper py-3 max-w-5xl mx-auto">
      <div className="md:grid md:grid-cols-[320px_minmax(0,1fr)] md:gap-4 md:h-[calc(100vh-215px)] md:min-h-[460px]">
        {/* Inbox */}
        <section aria-label="Inbox" className="flex flex-col min-h-0">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-2xl font-display font-bold text-[var(--text)]">Chats</h1>
            <button type="button" onClick={() => onView({ kind: 'settings' })} aria-label="Chat settings" className="min-h-[44px] px-3 text-xl text-[var(--text-secondary)]">⋮</button>
          </div>
          <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search chats" aria-label="Search chats"
            className="mb-3 w-full rounded-full bg-[var(--bg-secondary)] px-4 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]" />
          <MessagesSwitch active="chats" />
          {suspended && <p role="status" className="mb-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-[var(--text)]">Your chat is suspended. You can read, block and report, but not send. <Link href="/contact" className="font-semibold text-[var(--primary)]">Contact us</Link></p>}
          <div role="tablist" className="flex gap-2 mb-2">
            {(['chats', 'requests', ...(archived.length ? ['archived' as const] : [])] as const).map(id => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-[40px] px-4 rounded-full text-sm font-semibold capitalize ${tab === id ? 'bg-[var(--primary-light)] text-[var(--primary)]' : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'}`}>
                {id}{id === 'requests' && requests.length > 0 && <span className="ml-1.5 inline-block min-w-[20px] px-1.5 rounded-full bg-[var(--primary-light)] text-[var(--primary)] text-xs">{requests.length}</span>}
              </button>
            ))}
          </div>
          <ul className="md:overflow-y-auto md:min-h-0 md:pr-1" aria-label={tab === 'requests' ? 'Message requests' : tab === 'archived' ? 'Archived chats' : 'Chats'}
            onKeyDown={e => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > li > button'));
              const i = items.indexOf(document.activeElement as HTMLButtonElement);
              const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
              if (next) { e.preventDefault(); next.focus(); }
            }}>
            {shown.map(t => (
              <li key={t.id}>
                <button type="button" onClick={() => onView({ kind: 'thread', id: t.id })} aria-current={current?.id === t.id || undefined}
                  aria-label={`${t.name}${t.pinned ? ', pinned' : ''}${isMuted(t) ? ', muted' : ''}${t.unread ? `, ${t.unread} unread` : ''}. ${t.lastMine ? 'You: ' : ''}${t.lastBody}. ${when(t.lastAt)}`}
                  className={`w-full flex items-center gap-3 px-1 py-3 text-left hover:bg-[var(--surface-hover)] ${current?.id === t.id ? 'bg-[var(--surface-hover)]' : ''}`}>
                  <Avatar name={t.name} src={t.avatar} />
                  <span className="flex-1 min-w-0 self-stretch flex flex-col justify-center border-b border-[var(--border-subtle)] pb-3 -mb-3">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold text-[var(--text)]">{t.name}</span>
                      <span className={`flex-shrink-0 text-[11px] ${t.unread ? 'font-semibold text-[var(--primary)]' : 'text-[var(--text-muted)]'}`}>{when(t.lastAt)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`flex-1 min-w-0 text-[13px] flex items-center gap-1.5 ${t.unread ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
                        <span className="truncate">{t.lastMine ? '✓ ' : ''}{shownText(t.lastBody ?? '')}</span>
                      </span>
                      {isMuted(t) && <span aria-label="Muted" className="text-xs">🔕</span>}
                      {t.pinned && <span aria-label="Pinned" className="text-xs">📌</span>}
                      {t.unread > 0 && <span className={`flex-shrink-0 min-w-[20px] h-5 px-1.5 rounded-full ${isMuted(t) ? 'bg-[var(--text-muted)] text-white' : 'accent-gradient'} text-[11px] font-bold flex items-center justify-center`} aria-label={`${t.unread} unread`}>{t.unread}</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <div className="py-8 text-center text-sm text-[var(--text-muted)]">
              {tab === 'chats' ? <>No chats yet. <Link href="/creators/discover" className="font-semibold text-[var(--primary)]">Find authors</Link></> : 'No message requests.'}
            </div>
          )}
        </section>

        {/* Open chat: full screen on phones, beside the inbox on desktop */}
        <div className={open
          ? 'fixed inset-0 z-[75] bg-[var(--bg)] md:static md:z-auto md:min-h-0 md:rounded-2xl md:overflow-hidden md:border md:border-[var(--border-subtle)]'
          : 'hidden md:flex md:items-center md:justify-center md:rounded-2xl md:border md:border-dashed md:border-[var(--border)]'}>
          {view.kind === 'inbox' && <p className="text-sm text-[var(--text-muted)]">Choose a chat to read it here.</p>}
          {view.kind === 'thread' && (current
            ? <Conversation key={current.id} api={api} suspended={suspended} thread={current} onBack={back} say={setNote} onChanged={async closed => { await changedHere(); if (closed) back(); }} />
            : <div className="p-8 text-center"><Back onClick={back} /><p className="text-sm text-[var(--text-secondary)]">{threads ? 'This chat is no longer available.' : 'Loading…'}</p></div>)}
          {view.kind === 'new' && (() => {
            const existing = (threads || []).find(t => t.otherId === view.to);
            return existing
              ? <Conversation key={existing.id} api={api} suspended={suspended} thread={existing} onBack={back} say={setNote} onChanged={async closed => { await changedHere(); if (closed) back(); }} />
              : <NewMessage api={api} suspended={suspended} to={view.to} onBack={back} onStarted={async id => { await changedHere(); onView({ kind: 'thread', id }); }} />;
          })()}
          {view.kind === 'settings' && <SettingsPanel api={api} onBack={back} onChanged={changedHere} />}
        </div>
      </div>
      {note && <p role="status" className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[90] px-4 py-2.5 rounded-full bg-[#050F26] text-white text-sm shadow-2xl">{note}</p>}
    </div>
  );
}
