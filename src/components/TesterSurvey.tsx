'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { primaryButtonClass } from '@/lib/ui';
import { storageGet, storageSet } from '@/lib/safeStorage';
import { PLAY_SURVEY_ON } from '@/lib/playTest';

const DONE_KEY = 'tester-survey-done';
const DEVICE_KEY = 'tester-device-key';
// Pages that must always stay reachable.
const OPEN_PAGES = ['/privacy', '/terms', '/delete-account', '/join-test', '/contact'];

function inApp() {
  return /Android/i.test(navigator.userAgent) && window.matchMedia('(display-mode: standalone)').matches;
}

function deviceKey() {
  let k = storageGet(DEVICE_KEY);
  if (!k) {
    k = crypto.randomUUID();
    storageSet(DEVICE_KEY, k);
  }
  return k;
}

// Asks people using the installed Android app for a short survey, once. Never shown on the website.
export function TesterSurvey() {
  const path = usePathname() || '/';
  const [show, setShow] = useState(false);
  const [rating, setRating] = useState(0);
  const [worked, setWorked] = useState('');
  const [broke, setBroke] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!PLAY_SURVEY_ON || storageGet(DONE_KEY) || !inApp()) return;
    setShow(true);
  }, []);

  if (!show || OPEN_PAGES.some(p => path === p || path.startsWith(p + '/'))) return null;

  const submit = async () => {
    if (!rating) { setErr('Tap a star rating first.'); return; }
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, worked, broke, device: navigator.userAgent.slice(0, 120), deviceKey: deviceKey() }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not save.');
      storageSet(DONE_KEY, '1');
      setShow(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const box = 'w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm text-[var(--text)]';

  return (
    <div role="dialog" aria-modal="true" aria-label="Tester survey" className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated,var(--bg))] border border-[var(--border)] p-5 shadow-2xl">
        <h2 className="text-lg font-bold text-[var(--text)]">Finish this survey to continue</h2>
        <p className="text-sm text-[var(--text-muted)] mt-1">You are testing the ANYFREEBOOK Android app. It takes one minute and helps us fix it before launch.</p>

        <p className="text-sm font-semibold text-[var(--text)] mt-4">How is the app so far?</p>
        <div className="flex gap-1 mt-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onClick={() => setRating(n)} className={`text-3xl leading-none p-1 ${n <= rating ? 'text-yellow-400' : 'text-[var(--text-muted)] opacity-50'}`}>★</button>
          ))}
        </div>

        <label className="block text-sm font-semibold text-[var(--text)] mt-4">What worked well?</label>
        <textarea value={worked} onChange={e => setWorked(e.target.value)} maxLength={1000} rows={2} className={box + ' mt-1'} />
        <label className="block text-sm font-semibold text-[var(--text)] mt-3">What was slow, broken or confusing?</label>
        <textarea value={broke} onChange={e => setBroke(e.target.value)} maxLength={1000} rows={2} className={box + ' mt-1'} />

        {err && <p className="text-sm text-red-500 mt-3" role="alert">{err}</p>}
        <button onClick={submit} disabled={busy} className={primaryButtonClass() + ' w-full mt-4'}>{busy ? 'Sending…' : 'Send and continue'}</button>
      </div>
    </div>
  );
}
