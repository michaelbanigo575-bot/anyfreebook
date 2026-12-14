'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { siteCbtApi } from '@/lib/cbt/api';
import { messageFor, type Bank, type CbtApi, type Result } from '@/lib/cbt/shared';
import { Setup, type Choice } from './Setup';
import { Test, type Run } from './Test';
import { Results } from './Results';
import { clearNotes } from './Tools';

/** The unfinished test is kept on the device, so a refresh or a dropped network loses nothing. */
export function CbtClient({ api = siteCbtApi, demo = false }: { api?: CbtApi; demo?: boolean }) {
  const { user } = useAuth();
  const id = demo ? 'demo' : user?.id;
  const store = id ? `cbt:run:${id}` : '';
  const [bank, setBank] = useState<Bank | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { api.bank().then(setBank).catch(e => setError(messageFor(e))); }, [api]);
  useEffect(() => {
    if (!store) return;
    try { const saved = localStorage.getItem(store); if (saved) setRun(JSON.parse(saved)); } catch { /* start fresh */ }
  }, [store]);

  const keep = useCallback((next: Run | null) => {
    setRun(next);
    try { if (next) localStorage.setItem(store, JSON.stringify(next)); else localStorage.removeItem(store); } catch { /* storage blocked */ }
  }, [store]);

  const start = async (c: Choice) => {
    setBusy(true); setError('');
    try {
      const paper = await api.start(c);
      clearNotes();
      setResult(null);
      keep({ paper, endsAt: paper.seconds ? Date.now() + paper.seconds * 1000 : null, picks: {}, flags: [], at: 0, reported: [] });
    } catch (e) { setError(messageFor(e)); }
    setBusy(false);
  };
  const done = useCallback((r: Result) => { keep(null); setResult(r); window.scrollTo(0, 0); }, [keep]);

  return (
    <div className="content-wrapper py-5">
      {result
        ? <Results result={result} onAgain={() => setResult(null)} />
        : <Setup bank={bank} signedIn={demo || !!user} busy={busy} error={error} onStart={start} />}
      {run && <Test api={api} run={run} onChange={keep} onDone={done} onQuit={() => keep(null)} />}
    </div>
  );
}
