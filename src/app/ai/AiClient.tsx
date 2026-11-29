'use client';

import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { AiStudio, type Send } from '@/components/ai/AiStudio';
import type { DocSend } from '@/components/ai/LongDoc';

const send: Send = async ask => {
  const res = await fetch('/api/ai/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ask) })
    .catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data?.reply) throw new Error(data?.code || 'ai:failed');
  return data;
};

const sendDoc: DocSend = async body => {
  const res = await fetch('/api/ai/document', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data) throw new Error(data?.code || (body.step === 'section' ? 'ai:section-failed' : 'ai:failed'));
  return data;
};

export function AiClient() {
  const { user, loading } = useAuth();
  if (loading) return <p className="text-center py-10 text-[var(--text-muted)]">Loading…</p>;
  if (!user) {
    return (
      <div className="max-w-md mx-auto text-center py-8 space-y-3">
        <h1 className="text-2xl font-display font-bold text-[var(--text)]">✨ ANYFREEBOOK AI</h1>
        <p className="text-[var(--text-secondary)]">Summaries, quizzes, flashcards and writing help from your own notes.</p>
        <Link href="/login?redirect=/ai" className="inline-flex items-center min-h-[48px] px-6 rounded-xl bg-[var(--primary)] text-white text-sm font-bold">Sign in to use it</Link>
      </div>
    );
  }
  return <AiStudio key={user.id} send={send} sendDoc={sendDoc} storageKey={`afb-ai-${user.id}`} />;
}
