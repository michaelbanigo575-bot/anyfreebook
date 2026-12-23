'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { quizFor, submitQuiz } from '@/lib/creators/readers';
import { useAuth } from '@/components/AuthProvider';

/** The author's own quiz under a work. Marked by the database, so the answers never reach the page first. */
export function AuthorQuiz({ publicationId, slug }: { publicationId: string; slug: string }) {
  const { user } = useAuth();
  const [questions, setQuestions] = useState<{ question: string; options: string[] }[]>([]);
  const [picks, setPicks] = useState<number[]>([]);
  const [result, setResult] = useState<{ score: number; total: number; marks: boolean[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { quizFor(publicationId).then(q => setQuestions(q ?? [])).catch(() => {}); }, [publicationId]);
  if (!questions.length) return null;

  return (
    <section className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
      <h2 className="font-bold">Author&rsquo;s quiz</h2>
      {!user ? <p className="text-sm mt-2"><Link href={`/login?redirect=/read/${slug}`} className="underline">Sign in</Link> to take it.</p> : (
        <>
          <p className="text-xs text-[var(--text-muted)] mt-1">The author can see your score.</p>
          {questions.map((q, i) => (
            <fieldset key={i} className="mt-4">
              <legend className="text-sm font-semibold">{i + 1}. {q.question} {result && (result.marks[i] ? '✅' : '❌')}</legend>
              {q.options.map((o, n) => (
                <label key={n} className="flex min-h-[44px] items-center gap-2 text-sm">
                  <input type="radio" name={`quiz${i}`} disabled={!!result} checked={picks[i] === n} onChange={() => setPicks(p => { const next = [...p]; next[i] = n; return next; })} />
                  {o}
                </label>
              ))}
            </fieldset>
          ))}
          {result ? (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <span className="font-bold">{result.score} of {result.total}</span>
              <button onClick={() => { setResult(null); setPicks([]); }} className="min-h-[44px] underline">Try again</button>
            </div>
          ) : (
            <button disabled={questions.some((_, i) => picks[i] === undefined)} className="mt-3 min-h-[44px] rounded-xl accent-gradient px-5 text-sm font-bold disabled:opacity-40"
              onClick={() => { setError(''); submitQuiz(publicationId, questions.map((_, i) => picks[i])).then(setResult).catch(e => setError(e.message)); }}>Check my answers</button>
          )}
          {error && <p role="alert" className="text-xs mt-2">{error}</p>}
        </>
      )}
    </section>
  );
}
