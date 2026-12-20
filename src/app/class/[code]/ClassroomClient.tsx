'use client';

import { ClassMaterials } from '@/components/class/ClassMaterials';
import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import {
  joinAttendance, sendClassroomMessage, listClassroomMessages, subscribeClassroom,
  setClassroomStatus, deleteClassroom, saveRecordingUrl, trackPresence, bumpPeakAttendance, setClassroomMaterial,
  startClassroomSession, endClassroomSession, recordSessionAttendance, recordSessionWatchTime,
  getGuestId,
  type ClassroomMessage,
} from '@/lib/classrooms/client';
import { createClient } from '@/lib/supabase/client';
import { warmIce } from '@/lib/rtc/engine';
import { ClassLive } from '@/components/ClassLive';
import { closeSession } from '@/lib/rtc/classSession';
import { ReadyCheck } from '@/components/class/ReadyCheck';
import { ClassroomHistory } from './ClassroomHistory';
import type { ClassroomWithHost } from '@/lib/classrooms/server';
import { getSessionKey } from '@/lib/creators/client';

function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Two taps, so a class is never removed by accident. */
function DeleteClass({ id, title }: { id: string; title: string }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    setBusy(true); setFailed(false);
    const { error } = await deleteClassroom(id);
    // a full load, so the list of classes is fresh
    if (!error) window.location.assign('/classrooms');
    else { setFailed(true); setBusy(false); }
  };
  const button = 'min-h-[44px] rounded-full px-4 text-sm font-semibold';
  return (
    <div className="mt-4 rounded-2xl border border-red-500/30 p-4">
      {sure ? (
        <>
          <p className="text-sm text-[var(--text)]">Delete “{title}” for good? Its chat, materials and replay go too. This cannot be undone.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={remove} disabled={busy} className={`${button} bg-red-600 text-white disabled:opacity-60`}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
            <button type="button" onClick={() => setSure(false)} disabled={busy} className={`${button} text-[var(--text-secondary)]`}>Keep it</button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => setSure(true)} className={`${button} text-red-500`}>Delete this class</button>
      )}
      {failed && <p role="alert" className="mt-2 text-xs text-red-500">The class was not deleted. Please try again.</p>}
    </div>
  );
}

export function ClassroomClient({ room: initialRoom, inviteToken }: { room: ClassroomWithHost; inviteToken: string | null }) {
  const { user, profile } = useAuth();
  const [room, setRoom] = useState(initialRoom);
  const [messages, setMessages] = useState<ClassroomMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [attendance, setAttendance] = useState<number>(0);
  const [watching, setWatching] = useState<number>(0);
  const [countdown, setCountdown] = useState('');
  const [recordingDraft, setRecordingDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);   // user explicitly entered the video room
  // on phones the live class fills the screen, and the chat slides up over it
  const [chatOpen, setChatOpen] = useState(false);
  const [immersive, setImmersive] = useState(false);   // phones: bars hidden, the book or board gets the whole page
  useEffect(() => { if (!joined) setImmersive(false); }, [joined]);
  const [chatSeen, setChatSeen] = useState(0);
  const roomMode = joined && room.status === 'live';
  // leaving the room on purpose (or the class ending) closes the small window too; just changing page does not
  const wasInRoom = useRef(false);
  useEffect(() => { if (roomMode) wasInRoom.current = true; else if (wasInRoom.current) { wasInRoom.current = false; closeSession(); } }, [roomMode]);
  // a refresh, or coming back to the tab after the phone dropped it, puts you straight back in the class
  const seatKey = `afb_class_${initialRoom.id}`;
  const restored = useRef(false);
  useEffect(() => {
    try {
      if (!restored.current) { restored.current = true; if (initialRoom.status === 'live' && sessionStorage.getItem(seatKey)) setJoined(true); return; }
      if (joined && room.status === 'live') sessionStorage.setItem(seatKey, '1'); else sessionStorage.removeItem(seatKey);
    } catch { /* private mode */ }
  }, [joined, room.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!roomMode || !window.matchMedia('(max-width: 1023px)').matches) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [roomMode]);
  const [myPubs, setMyPubs] = useState<{ id: string; title: string; slug: string; external_url: string | null }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isHost = user?.id === room.host_id;
  useEffect(() => { if (user && room.status !== 'ended') void warmIce(); }, [user, room.status]);

  // Host's published works — one tap shows the book/PDF they teach from
  useEffect(() => {
    if (!isHost || !user) return;
    const sb = createClient();
    sb.from('publications')
      .select('id, title, slug, external_url')
      .eq('author_id', user.id)
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(10)
      .then(({ data }) => setMyPubs(data || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, user?.id]);
  const displayName = profile?.display_name || user?.email?.split('@')[0] || null;

  // Attendance + chat history + live subscriptions + realtime presence
  useEffect(() => {
    // Chat history is loaded AFTER joining: in private classes only attendees can read it.
    joinAttendance(room.id, getSessionKey(), displayName)
      .then(n => { setAttendance(n); return listClassroomMessages(room.id); })
      .then(setMessages);
    const unsubscribe = subscribeClassroom(
      room.id,
      m => setMessages(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m]),
      patch => setRoom(prev => ({ ...prev, ...patch }))
    );
    const stopPresence = trackPresence(room.id, getSessionKey(), setWatching);
    return () => { unsubscribe(); stopPresence(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  // The host's browser persists the concurrent-viewers high-water mark (RLS: hosts only)
  useEffect(() => {
    if (isHost && watching > 0) bumpPeakAttendance(room.id, watching);
  }, [isHost, watching, room.id]);

  // Session history. The host opens a session when the class goes live; every
  // attendee is recorded against it, so the host can later see who was there
  // and for how long. Signed-in attendees are recorded by profile id,
  // anonymous ones by a stable guest id.
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (room.status !== 'live') return;
    let cancelled = false;
    (async () => {
      // The host starts the session; for everyone else it is started on
      // demand, and the unique "one open session per classroom" rule means
      // everybody converges on the same session id.
      const { sessionId: id } = await startClassroomSession(room.id, room.title);
      if (cancelled || !id) return;
      setSessionId(id);
      await recordSessionAttendance(id, room.id, displayName);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.status]);

  // Close the session when the class ends, so its duration is recorded.
  useEffect(() => {
    if (room.status === 'ended' && sessionId) {
      void endClassroomSession(sessionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.status, sessionId]);

  // How long this attendee stayed. The seconds are counted here and flushed to
  // the server periodically, so a browser closed mid-class does not lose the
  // last few minutes.
  useEffect(() => {
    if (!sessionId) return;
    const startedAt = Date.now();
    const flush = () => {
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      void recordSessionWatchTime(sessionId, getGuestId(), user?.id ?? null, seconds);
    };
    const timer = setInterval(flush, 30_000);
    window.addEventListener('beforeunload', flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, user?.id]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Countdown for scheduled classes
  useEffect(() => {
    if (room.status !== 'scheduled') return;
    const tick = () => {
      const ms = new Date(room.scheduled_at).getTime() - Date.now();
      if (ms <= 0) { setCountdown('starting soon'); return; }
      const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
      setCountdown(h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`);
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [room.status, room.scheduled_at]);

  const send = async () => {
    if (!draft.trim()) return;
    const body = draft;
    setDraft('');
    const { error } = await sendClassroomMessage(room.id, body);
    if (error) setDraft(body);
  };

  const [ready, setReady] = useState(false);   // the host's camera and microphone check before going live
  const startClass = async () => {
    setReady(false);
    setBusy(true);
    const { error } = await setClassroomStatus(room.id, 'live', room.room_code);
    setBusy(false);
    if (error) { alert(`Could not start the class: ${error}`); return; }
    setRoom(r => ({ ...r, status: 'live' }));
    setJoined(true); // host goes straight into the room
  };
  const endClass = async () => {
    if (!confirm('End this class for everyone?')) return;
    setBusy(true); await setClassroomStatus(room.id, 'ended'); setRoom(r => ({ ...r, status: 'ended' })); setBusy(false);
  };
  const attachRecording = async () => {
    if (!recordingDraft.trim()) return;
    setBusy(true);
    await saveRecordingUrl(room.id, recordingDraft.trim());
    setRoom(r => ({ ...r, recording_url: recordingDraft.trim() }));
    setBusy(false);
  };

  // what the host shows to everyone; the reader keeps students on the host's page
  const shareMaterial = async (item: { url: string; title: string | null } | null) => {
    const { error } = await setClassroomMaterial(room.id, item?.url ?? null, item?.title ?? null);
    if (error) throw new Error(error);
    setRoom(r => ({ ...r, material_url: item?.url ?? null, material_title: item?.title ?? null }));
  };
  const shelf = {
    shared: room.material_url ? { url: room.material_url, title: room.material_title } : null,
    onShare: shareMaterial,
    books: myPubs.map(p => ({ id: p.id, title: p.title })),
  };

  const shareLink = typeof window !== 'undefined'
    ? `${window.location.origin}/class/${room.room_code}${inviteToken ? `?t=${inviteToken}` : ''}`
    : '';


  return (
    <div className="content-wrapper py-6 max-w-6xl mx-auto">
      {ready && isHost && <ReadyCheck title={room.title} busy={busy} onGo={() => void startClass()} onCancel={() => setReady(false)} />}
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {room.status === 'live' && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> Live
              </span>
            )}
            {room.status === 'scheduled' && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-bold uppercase">Scheduled</span>
            )}
            {room.status === 'ended' && (
              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300 text-[10px] font-bold uppercase">Replay</span>
            )}
            <span className="text-xs text-[var(--text-muted)]">
              {room.status === 'live'
                ? <>👥 <strong className="text-[var(--text)]">{watching}</strong> watching now · {attendance} joined</>
                : <>👥 {attendance} joined</>}
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-display font-bold text-[var(--text)] mt-1">{room.title}</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Hosted by{' '}
            {room.host?.creator_handle ? (
              <Link href={`/author/${room.host.creator_handle}`} className="text-[var(--primary)] hover:underline">{room.host.display_name || 'Author'}</Link>
            ) : (room.host?.display_name || 'Author')}
            {' '}· {fmtWhen(room.scheduled_at)} · {room.duration_min} min
          </p>
        </div>
        <div className="flex items-center gap-2">
          {room.publication && (
            <Link href={`/read/${room.publication.slug}`} target="_blank" className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]">
              📖 Read along: {room.publication.title.slice(0, 24)}{room.publication.title.length > 24 ? '…' : ''}
            </Link>
          )}
          <button onClick={() => navigator.clipboard.writeText(shareLink)} className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]">
            🔗 Copy link
          </button>
          {isHost && room.status === 'scheduled' && (
            <button onClick={() => setReady(true)} disabled={busy} className="px-4 py-2 rounded-xl bg-red-500 text-white text-xs font-bold hover:bg-red-600 disabled:opacity-60">
              ● Start class
            </button>
          )}
          {isHost && room.status === 'live' && (
            <button onClick={endClass} disabled={busy} className="px-4 py-2 rounded-xl border-2 border-red-500 text-red-500 text-xs font-bold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-60">
              End class
            </button>
          )}
        </div>
      </div>

      {/* Materials before and after class: the host prepares them, students revise from them */}
      {!(room.status === 'live' && joined) && (
        <div className="mb-4 rounded-2xl bg-black pt-2 pb-1 text-white">
          <ClassMaterials classroomId={room.id} isHost={isHost} shared={shelf.shared} onShare={shelf.onShare} books={shelf.books} video={null} live={false} />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        {/* Main area: video / countdown / replay */}
        <div className="lg:col-span-2">
          {room.status === 'live' && (
            joined ? (
              <div className={`max-lg:fixed max-lg:inset-0 max-lg:z-[85] max-lg:flex max-lg:flex-col max-lg:bg-black ${immersive ? 'max-lg:[--class-stage:calc(100dvh_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))]' : 'max-lg:[--class-stage:calc(100dvh_-_44px_-_56px_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))]'}`} style={{ height: undefined }}>
                {!immersive && (
                <div className="flex items-center gap-2 bg-black px-2 text-white lg:hidden" style={{ height: 'calc(44px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }}>
                  <span className="flex items-center gap-1 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />Live</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{room.title}</p>
                    <p className="text-[11px] text-white/60">{watching} watching</p>
                  </div>
                  {isHost
                    ? <button type="button" onClick={endClass} disabled={busy} className="min-h-[44px] rounded-full bg-red-600 px-3 text-sm font-semibold">End</button>
                    : <button type="button" onClick={() => { closeSession(); setJoined(false); setChatOpen(false); }} className="min-h-[44px] rounded-full bg-red-600 px-3 text-sm font-semibold">Leave</button>}
                </div>
                )}
                <div className="max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-hidden" style={immersive ? { paddingTop: 'env(safe-area-inset-top)' } : undefined}>
                  <ClassLive classroomId={room.id} isHost={isHost} signedIn={!!user} materials={shelf} session={{ code: room.room_code, title: room.title, href: `/class/${room.room_code}${inviteToken ? `?t=${inviteToken}` : ''}` }}
                    phone={{
                      openChat: () => { setChatOpen(true); setChatSeen(messages.length); },
                      unread: !chatOpen && messages.length > chatSeen,
                      shareLink,
                      canChat: !!user,
                      loginHref: `/login?redirect=/class/${room.room_code}${inviteToken ? `%3Ft%3D${inviteToken}` : ''}`,
                      draft, setDraft, send, immersive, setImmersive,
                      recent: messages.slice(-3).map(m => ({ id: m.id, name: m.display_name, body: m.body })),
                      backupUrl: `https://meet.jit.si/anyfreebook-${room.room_code}#userInfo.displayName="${encodeURIComponent(displayName || 'Student')}"`,
                    }} />
                </div>
                <p className="hidden lg:block text-[10px] text-[var(--text-muted)] text-right mt-1">
                  Video trouble?{' '}
                  <a
                    href={`https://meet.jit.si/anyfreebook-${room.room_code}#userInfo.displayName="${encodeURIComponent(displayName || 'Student')}"`}
                    target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--primary)]"
                  >
                    open the backup room
                  </a>
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-red-500/40 bg-[var(--surface)] flex flex-col items-center justify-center text-center p-10" style={{ minHeight: 380 }}>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500 text-white text-[11px] font-bold uppercase mb-4">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> Live now
                </span>
                <p className="text-5xl mb-4">🎓</p>
                <p className="font-bold text-lg text-[var(--text)]">The class is in session</p>
                <p className="text-sm text-[var(--text-muted)] mt-1 mb-6">👥 {watching > 0 ? `${watching} watching now` : 'Be the first in the room'}</p>
                <button
                  onClick={() => setJoined(true)}
                  className="px-8 py-3.5 rounded-xl bg-red-500 text-white text-base font-bold hover:bg-red-600 hover:shadow-lg transition-all"
                >
                  ▶ Join classroom
                </button>
                <p className="text-[11px] text-[var(--text-muted)] mt-4">
                  {isHost ? 'Your browser will ask for camera & microphone access.' : 'Just watch and chat — no camera or microphone needed.'}
                </p>
              </div>
            )
          )}

          {room.status === 'scheduled' && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col items-center justify-center text-center p-10" style={{ minHeight: 380 }}>
              <p className="text-5xl mb-4">⏳</p>
              <p className="text-sm text-[var(--text-muted)]">Class starts in</p>
              <p className="text-4xl font-bold font-mono text-[var(--text)] mt-1">{countdown}</p>
              {isHost ? (
                <>
                  <button
                    onClick={() => setReady(true)}
                    disabled={busy}
                    className="mt-6 px-8 py-3.5 rounded-xl bg-red-500 text-white text-base font-bold hover:bg-red-600 hover:shadow-lg transition-all disabled:opacity-60"
                  >
                    {busy ? 'Starting…' : '● Start class now'}
                  </button>
                  <p className="text-xs text-[var(--text-muted)] mt-3 max-w-sm">
                    You can start early — everyone on this page joins the moment you do.
                  </p>
                </>
              ) : (
                <p className="text-xs text-[var(--text-muted)] mt-4 max-w-sm">
                  {user
                    ? 'Keep this page open — a "Join classroom" button appears the moment the host starts. Say hi in the chat meanwhile!'
                    : 'A "Join classroom" button appears here the moment the host starts. Hosting this class yourself? Sign in to see your Start button.'}
                </p>
              )}
              {room.description && <p className="text-sm text-[var(--text-secondary)] mt-5 max-w-md">{room.description}</p>}
            </div>
          )}

          {room.status === 'ended' && (
            <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
              {room.recording_url ? (
                <video src={room.recording_url} controls className="w-full bg-black" style={{ maxHeight: '65vh' }} />
              ) : (
                <div className="flex flex-col items-center justify-center text-center p-10" style={{ minHeight: 320 }}>
                  <p className="text-5xl mb-3">🎬</p>
                  <p className="font-semibold text-[var(--text)]">This class has ended</p>
                  <p className="text-sm text-[var(--text-muted)] mt-1">
                    {isHost ? 'Attach the recording below so students can replay it.' : 'The host hasn\'t posted a recording yet — check back soon.'}
                  </p>
                </div>
              )}
              {isHost && (
                <div className="p-4 border-t border-[var(--border-subtle)] flex gap-2">
                  <input
                    value={recordingDraft}
                    onChange={e => setRecordingDraft(e.target.value)}
                    placeholder="Paste recording URL (upload the file in your studio, or a YouTube/Drive link)"
                    className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-xs text-[var(--text)] outline-none focus:border-[var(--primary)]"
                  />
                  <button onClick={attachRecording} disabled={busy} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold disabled:opacity-60">
                    Attach
                  </button>
                </div>
              )}
            </div>
          )}

          {isHost && room.status !== 'live' && <DeleteClass id={room.id} title={room.title} />}

          {/* Session history — the host's record of who attended, and for how long */}
          {isHost && (
            <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
              <h2 className="text-sm font-bold text-[var(--text)] mb-3">📊 Class history</h2>
              <ClassroomHistory classroomId={room.id} roomCode={room.room_code} />
            </div>
          )}
        </div>

        {/* Chat */}
        <div className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col h-[65vh] min-h-[420px] ${!roomMode ? '' : chatOpen ? 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[90] max-lg:h-[60dvh] max-lg:min-h-0 max-lg:rounded-b-none max-lg:shadow-2xl' : 'max-lg:hidden'}`}>
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text)]">💬 Class chat</h2>
            <span className="text-[10px] text-[var(--text-muted)]">{messages.length} messages</span>
            {roomMode && <button type="button" onClick={() => { setChatOpen(false); setChatSeen(messages.length); }} aria-label="Close chat" className="lg:hidden h-9 w-9 rounded-full text-lg text-[var(--text)] hover:bg-[var(--surface-hover)]">✕</button>}
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 && (
              <p className="text-xs text-[var(--text-muted)] text-center py-8">No messages yet — be the first to say hello 👋</p>
            )}
            {messages.map(m => (
              <div key={m.id} className="text-sm">
                <span className={`font-semibold ${m.user_id === room.host_id ? 'text-[var(--primary)]' : 'text-[var(--text)]'}`}>
                  {m.display_name}{m.user_id === room.host_id ? ' (host)' : ''}:
                </span>{' '}
                <span className="text-[var(--text-secondary)]">{m.body}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="p-3 border-t border-[var(--border-subtle)]">
            {user ? (
              <div className="flex gap-2">
                <input
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') send(); }}
                  placeholder="Say something…"
                  maxLength={500}
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
                />
                <button onClick={send} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-semibold">Send</button>
              </div>
            ) : (
              <a href={`/login?redirect=/class/${room.room_code}${inviteToken ? `%3Ft%3D${inviteToken}` : ''}`} className="block text-center text-xs font-semibold text-[var(--primary)] hover:underline py-1.5">
                Sign in to join the chat →
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
