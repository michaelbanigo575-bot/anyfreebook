'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/icons';
import { ReportMenu } from '@/components/ReportMenu';
import { pop } from '@/lib/sound';

interface C { id: string; user_id: string; body: string; created_at: string; profiles: { display_name: string | null } | null }

/** Heart and comment buttons for a feed post: stacked in the Learn video rail, or side by side under a post card (`row`). Tap the heart to like; tap the bubble to read and write comments. */
export function LearnActions({ postId, likes, comments, row, bar, onCount }: { postId: string; likes: number; comments: number; row?: boolean; bar?: boolean; onCount?: (n: number) => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const [liked, setLiked] = useState(false);
  const [likeN, setLikeN] = useState(likes);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<C[] | null>(null);
  const [count, setCount] = useState(comments);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const busy = useRef(false);
  const login = () => router.push('/login?redirect=' + encodeURIComponent(row || bar ? '/feed' : '/feed?tab=learn'));
  useEffect(() => { onCount?.(count); }, [count, onCount]);

  useEffect(() => {
    if (!user || bar) return;
    let live = true;
    createClient().from('feed_post_likes').select('post_id').eq('post_id', postId).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (live) setLiked(!!data); });
    return () => { live = false; };
  }, [user, postId, bar]);

  const like = async () => {
    if (!user) { login(); return; }
    if (busy.current) return;
    busy.current = true; setErr('');
    const was = liked;
    setLiked(!was); if (!was) pop(); setLikeN(n => Math.max(0, n + (was ? -1 : 1)));
    const q = createClient().from('feed_post_likes');
    const { error } = was ? await q.delete().eq('post_id', postId).eq('user_id', user.id) : await q.insert({ post_id: postId, user_id: user.id });
    if (error) { setLiked(was); setLikeN(n => Math.max(0, n + (was ? 1 : -1))); setErr('Could not save your like.'); }
    busy.current = false;
  };

  const load = async () => {
    const { data, error } = await createClient().from('feed_post_comments')
      .select('id, user_id, body, created_at, profiles!feed_post_comments_user_id_fkey(display_name)')
      .eq('post_id', postId).order('created_at', { ascending: false }).limit(100);
    if (error) { setErr('Could not load comments.'); setList([]); return; }
    setList((data as unknown as C[]) || []);
  };
  const show = () => { setOpen(true); setErr(''); if (!list) void load(); };

  const send = async () => {
    if (!user) { login(); return; }
    const body = text.trim(); if (!body || busy.current) return;
    busy.current = true; setErr('');
    const { error } = await createClient().from('feed_post_comments').insert({ post_id: postId, user_id: user.id, body });
    busy.current = false;
    if (error) { setErr('Could not post your comment.'); return; }
    setText(''); setCount(n => n + 1); await load();
  };
  const remove = async (c: C) => {
    const { error } = await createClient().from('feed_post_comments').delete().eq('id', c.id);
    if (error) { setErr('Could not delete.'); return; }
    setCount(n => Math.max(0, n - 1)); setList(l => (l || []).filter(x => x.id !== c.id));
  };

  const btn = row
    ? 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2 font-semibold text-[var(--text-secondary)]'
    : 'flex h-12 min-w-[44px] flex-col items-center justify-center drop-shadow';
  const size = row ? 19 : 26;
  return (
    <>
      {!bar && <button type="button" onClick={like} aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} className={btn}>
        <span key={String(liked)} className={liked ? 'beat' : ''}><Icon name="heart" size={size} filled={liked} /></span>
        <span className={liked ? 'text-[#FE2C55]' : ''}>{likeN}</span>
      </button>}
      <button type="button" onClick={show} aria-label="Comments" className={bar ? 'flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-[52px] rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]' : btn}><Icon name="comment" size={bar ? undefined : size} />{bar ? 'Comment' : count}</button>
      {err && !open && <span role="alert" className="absolute right-14 bottom-2 rounded bg-black/80 px-2 py-1 text-[11px] font-normal">{err}</span>}
      {open && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end bg-black/50" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Comments" onClick={e => e.stopPropagation()}
            className="flex max-h-[75dvh] w-full flex-col rounded-t-2xl bg-[#161618] text-left font-normal text-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <div className="flex items-center px-4 pt-3">
              <h3 className="flex-1 text-sm font-bold">{count} {count === 1 ? 'comment' : 'comments'}</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close comments" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"><Icon name="close" size={18} /></button>
            </div>
            <div className="min-h-[120px] flex-1 space-y-3 overflow-y-auto px-4 py-2">
              {list === null && <p className="py-6 text-center text-sm text-white/60">Loading…</p>}
              {list?.length === 0 && <p className="py-6 text-center text-sm text-white/60">No comments yet. Be the first.</p>}
              {list?.map(c => (
                <div key={c.id} className="flex items-start gap-2">
                  <span className="accent-gradient flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold">{(c.profiles?.display_name || 'A').slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white/70">{c.profiles?.display_name || 'Reader'}</p>
                    <p className="break-words text-sm">{c.body}</p>
                  </div>
                  {user?.id === c.user_id
                    ? <button type="button" onClick={() => void remove(c)} className="min-h-[44px] px-2 text-xs text-red-400">Delete</button>
                    : <ReportMenu kind="comment" id={c.id} ownerId={c.user_id} ownerName={c.profiles?.display_name || 'this reader'} onHidden={() => setList(l => (l || []).filter(x => x.user_id !== c.user_id))} />}
                </div>
              ))}
            </div>
            {err && <p role="alert" className="px-4 pb-1 text-xs text-red-400">{err}</p>}
            <div className="flex items-center gap-2 border-t border-white/10 p-2">
              {user ? (
                <>
                  <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send(); }} maxLength={500} placeholder="Add a comment…" aria-label="Add a comment"
                    className="min-h-[44px] min-w-0 flex-1 rounded-full bg-[#1F1F22] px-4 text-[16px] outline-none placeholder:text-white/45" />
                  <button type="button" onClick={() => void send()} disabled={!text.trim()} className="min-h-[44px] rounded-full bg-[#FFE600] px-4 text-sm font-semibold text-black disabled:opacity-40">Post</button>
                </>
              ) : <button type="button" onClick={login} className="min-h-[44px] flex-1 rounded-full bg-[#1F1F22] text-sm font-semibold text-[var(--primary)]">Sign in to comment</button>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
