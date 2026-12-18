'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { fetchComments, postComment, deleteComment, type Comment } from '@/lib/creators/social';
import { Time } from '@/components/Time';
import { ReportMenu } from '@/components/ReportMenu';
import { createClient } from '@/lib/supabase/client';

export function CommentsSection({ publicationId }: { publicationId: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const c = await fetchComments(publicationId);
      // Leave out people this reader blocked and comments they reported
      let hide = c;
      try {
        const sb = createClient();
        const { data: { user: me } } = await sb.auth.getUser();
        if (me) {
          const [b, r] = await Promise.all([
            sb.from('chat_blocks').select('blocked_id').eq('blocker_id', me.id),
            sb.from('content_reports').select('ref_id').eq('reporter_id', me.id).eq('kind', 'comment'),
          ]);
          const blocked = new Set((b.data || []).map((x: { blocked_id: string }) => x.blocked_id));
          const reported = new Set((r.data || []).map((x: { ref_id: string }) => x.ref_id));
          hide = c.filter(x => !blocked.has(x.user_id) && !reported.has(x.id));
        }
      } catch { /* show everything if the lookup fails */ }
      setComments(hide);
    } catch {
      setLoadError('Could not load comments.');
    } finally {
      setLoading(false);
    }
  }, [publicationId]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (!user) { router.push('/login?redirect=' + encodeURIComponent(window.location.pathname)); return; }
    if (!text.trim() || posting) return;
    setPosting(true);
    setPostError(null);
    try {
      const { error, comment } = await postComment(publicationId, text);
      if (!error && comment) {
        setComments(c => [comment, ...c]);
        setText('');
      } else {
        // Keep the typed text so the user can retry without retyping it.
        setPostError('Your comment could not be posted. Please try again.');
      }
    } catch {
      setPostError('Your comment could not be posted. Please try again.');
    } finally {
      setPosting(false);
    }
  };

  const remove = async (id: string) => {
    setConfirmDeleteId(null);
    setActionError(null);
    try {
      const { error } = await deleteComment(id);
      if (error) { setActionError('That comment could not be deleted.'); return; }
      setComments(c => c.filter(x => x.id !== id));
    } catch {
      setActionError('That comment could not be deleted.');
    }
  };

  return (
    <section id="comments" className="mt-6 scroll-mt-20">
      <h2 className="text-lg font-bold text-[var(--text)] mb-4">
        Comments {comments.length > 0 && <span className="text-[var(--text-muted)] font-normal">({comments.length})</span>}
      </h2>

      {actionError && (
        <p role="alert" className="mb-3 text-xs text-red-500">{actionError}</p>
      )}

      {/* Composer */}
      <div className="flex gap-3 mb-6">
        <div className="w-9 h-9 rounded-full accent-gradient flex items-center justify-center text-sm font-bold flex-shrink-0">
          {(user?.email ||'?').slice(0, 1).toUpperCase()}
        </div>
        <div className="flex-1">
          <label htmlFor="comment-body" className="sr-only">Your comment</label>
          <textarea
            id="comment-body"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={user ? 'Share your thoughts…' : 'Sign in to comment'}
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)] resize-none"
          />
          {postError && (
            <p role="alert" className="mt-1 text-xs text-red-500">{postError}</p>
          )}
          <div className="flex justify-end mt-2">
            <button
              onClick={submit}
              disabled={posting || !text.trim()}
              className="px-4 py-1.5 rounded-lg accent-gradient text-sm font-semibold disabled:opacity-50"
            >
              {posting ?'Posting…' : user ? 'Comment' : 'Sign in'}
            </button>
          </div>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <p className="text-sm text-[var(--text-muted)]">Loading comments…</p>
      ) : loadError ? (
        <div className="flex items-center gap-2 text-sm text-red-500">
          <span>{loadError}</span>
          <button onClick={load} className="text-xs font-semibold underline">Retry</button>
        </div>
      ) : comments.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No comments yet. Be the first to respond.</p>
      ) : (
        <div className="space-y-4">
          {comments.map(c => (
            <div key={c.id} className="flex gap-3">
              <div className="w-9 h-9 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-secondary)] text-sm font-bold flex-shrink-0">
                {c.authorName.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text)]">{c.authorName}</span>
                  <span className="text-[11px] text-[var(--text-muted)]"><Time iso={c.created_at} mode="post" /></span>
                  {user && user.id !== c.user_id && (
                    <span className="ml-auto"><ReportMenu kind="comment" id={c.id} ownerId={c.user_id} ownerName={c.authorName} onHidden={() => setComments(list => list.filter(x => x.id !== c.id))} /></span>
                  )}
                  {user?.id === c.user_id && (
                    confirmDeleteId === c.id ? (
                      <span className="ml-auto flex items-center gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">Delete this comment?</span>
                        <button onClick={() => remove(c.id)} className="text-[11px] font-semibold text-red-500 hover:underline">Yes, delete</button>
                        <button onClick={() => setConfirmDeleteId(null)} className="text-[11px] text-[var(--text-muted)] hover:underline">Cancel</button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirmDeleteId(c.id)} className="text-[11px] text-red-500 hover:underline ml-auto">Delete</button>
                    )
                  )}
                </div>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5 whitespace-pre-line">{c.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
