'use client';

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { ChatScreen, type ChatView } from '@/components/chat/ChatScreen';
import { supabaseChatApi } from '@/lib/chat/supabaseApi';
import { supabaseGroupApi } from '@/lib/chat/supabaseGroupApi';
import { SignInGate } from '@/components/SignInGate';

/** Keeps what is open in the address, so the phone's back button closes a chat. */
function Live({ userId }: { userId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const api = useMemo(() => supabaseChatApi(userId), [userId]);
  const groupApi = useMemo(() => supabaseGroupApi(userId), [userId]);
  const c = params.get('c');
  const to = params.get('to');
  const view: ChatView = c ? { kind: 'thread', id: c } : to ? { kind: 'new', to } : params.get('settings') ? { kind: 'settings' } : { kind: 'inbox' };

  return (
    <ChatScreen api={api} groupApi={groupApi} view={view} onView={v => {
      const next = v.kind === 'thread' ? `/messages?c=${encodeURIComponent(v.id)}` : v.kind === 'new' ? `/messages?to=${encodeURIComponent(v.to)}` : v.kind === 'settings' ? '/messages?settings=1' : '/messages';
      if (v.kind === 'inbox') router.replace(next, { scroll: false }); else router.push(next, { scroll: false });
    }} />
  );
}

export function MessagesClient() {
  const { user, loading } = useAuth();
  if (loading) return <p className="py-8 text-center text-[var(--text-muted)]">Loading…</p>;
  if (!user) {
    return (
      <SignInGate icon="💬" title="Chat with authors and readers" intro="Messages are private and need a free account." redirect="/messages" />
    );
  }
  return (
    <Suspense fallback={<p className="py-8 text-center text-[var(--text-muted)]">Loading…</p>}>
      <Live userId={user.id} />
    </Suspense>
  );
}
