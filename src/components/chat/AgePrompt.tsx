'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FocusPopup } from '@/components/ShareSheet';
import { chatErrorText } from '@/lib/chat/types';
import { CHAT_CHANGED } from '@/lib/chat/watch';

/** Never cover these: sign-in, the pages people are asked to read, the admin area and previews. */
const QUIET = ['/login', '/auth', '/terms', '/privacy', '/community-rules', '/copyright', '/welcome', '/admin', '/messages'];

export const quietPage = (path: string) => QUIET.some(p => path === p || path.startsWith(`${p}/`));

export function AgeQuestion({ onAnswer, onClose }: { onAnswer: (adult: boolean) => Promise<void>; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = async (adult: boolean) => {
    setBusy(true); setError('');
    try { await onAnswer(adult); }
    catch (e) { setError(chatErrorText(e)); setBusy(false); }
  };
  const link = 'text-[var(--primary)] underline';
  return (
    <FocusPopup label="Welcome: turn on messages" onClose={onClose}>
      <div className="max-h-[75vh] overflow-y-auto">
        <p className="font-serif-title text-xl font-bold text-[var(--text)]">👋 Welcome to ANYFREEBOOK</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Messages and study groups are for people aged 18 or over. We ask this once.</p>
        <ul className="mt-2 list-disc pl-5 space-y-1 text-xs text-[var(--text-muted)]">
          <li>Be kind. You can block or report anyone.</li>
          <li>Never share passwords, bank details or codes.</li>
          <li>Messages are not end-to-end encrypted. Our team can see reported content, and may access stored messages when safety or the law requires it.</li>
        </ul>
        <label className="mt-3 flex items-start gap-3 text-sm font-semibold text-[var(--text)]">
          <input type="checkbox" className="mt-1" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          <span>I am 18 or over, I agree to the <Link href="/community-rules" target="_blank" className={link}>Community Rules</Link> and <Link href="/terms" target="_blank" className={link}>Terms</Link>, and have read the <Link href="/privacy" target="_blank" className={link}>Privacy Policy</Link>.</span>
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <button type="button" disabled={!agreed || busy} onClick={() => answer(true)} className="w-full mt-3 min-h-[46px] rounded-xl bg-gradient-to-br from-[var(--gradient-start)] to-[var(--gradient-end)] text-white text-sm font-semibold disabled:opacity-50">Turn on messages</button>
        <button type="button" disabled={busy} onClick={() => answer(false)} className="w-full mt-2 min-h-[44px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)]">I’m under 18</button>
      </div>
    </FocusPopup>
  );
}

/** Asks a signed-in person once, right after they join. */
export function AgePrompt({ userId }: { userId: string }) {
  const path = usePathname() || '/';
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState('');

  useEffect(() => {
    let live = true;
    setAsk(false);
    // loaded only when needed; if the database isn't ready the question simply doesn't appear
    import('@/lib/supabase/client').then(async ({ createClient }) => {
      const { data, error } = await createClient().rpc('chat_should_ask_age');
      if (live && !error && data === true) setAsk(true);
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(''), 6000);
    return () => clearTimeout(timer);
  }, [done]);

  return (
    <>
      {ask && !quietPage(path) && (
        // closing without answering asks again on a later visit
        <AgeQuestion onClose={() => setAsk(false)} onAnswer={async adult => {
          const { createClient } = await import('@/lib/supabase/client');
          const { error } = await createClient().rpc('chat_answer_age', { p_is_adult: adult });
          if (error) throw new Error(error.message);
          setAsk(false);
          setDone(adult ? 'Messages are on. Check your Messages for our welcome.' : 'No problem. You can still read, learn and publish.');
          window.dispatchEvent(new Event(CHAT_CHANGED));
        }} />
      )}
      {done && <p role="status" className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[90] w-max max-w-[90vw] px-4 py-2.5 rounded-2xl bg-[#050F26] text-white text-sm text-center shadow-2xl">{done}</p>}
    </>
  );
}
