'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { currentSubscription, disablePush, enablePush, needsHomeScreen, pushSupported, type EnableResult } from '@/lib/push/client';

interface Prefs { messages: boolean; calls: boolean; classes: boolean; quiet_start: number | null; quiet_end: number | null }
const DEFAULTS: Prefs = { messages: true, calls: true, classes: true, quiet_start: null, quiet_end: null };

const WHY: Record<string, string> = {
  unsupported: 'This browser can’t show notifications. Try Chrome on Android or a computer.',
  'home-screen': 'On iPhone, add ANYFREEBOOK to your Home Screen first (Share, then Add to Home Screen), then open it from there and turn this on.',
  denied: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.',
  'not-set-up': 'Notifications aren’t switched on for the site yet. Please try again later.',
  failed: 'That didn’t work. Please try again.',
};

const hours = Array.from({ length: 24 }, (_, h) => h);
const label = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Settings > Notifications: turn push on for this device, pick what to hear about, and set quiet hours. */
export function PushSettings() {
  const { user } = useAuth();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [updates, setUpdates] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      const sub = await currentSubscription();
      const { data } = await createClient().rpc('push_my_settings');
      if (!alive) return;
      setOn(!!sub && Notification.permission === 'granted');
      const row = Array.isArray(data) ? data[0] : data;
      if (row) setPrefs({ messages: row.messages, calls: row.calls, classes: row.classes, quiet_start: row.quiet_start, quiet_end: row.quiet_end });
      setReady(true);
      const u = await createClient().rpc('push_get_updates');
      if (alive && !u.error) setUpdates(u.data !== false);
    })().catch(() => setReady(true));
    return () => { alive = false; };
  }, [user]);

  const save = useCallback(async (next: Prefs) => {
    setPrefs(next);
    await createClient().rpc('push_set', {
      p_messages: next.messages, p_calls: next.calls, p_classes: next.classes,
      p_quiet_start: next.quiet_start, p_quiet_end: next.quiet_end,
      p_offset: -new Date().getTimezoneOffset(),
    });
  }, []);

  if (!user) return <p className="text-sm text-[var(--text-secondary)]">Sign in to set up notifications. <Link href="/login?redirect=/settings" className="font-semibold text-[var(--primary)]">Sign in</Link></p>;
  if (typeof window !== 'undefined' && !pushSupported() && !needsHomeScreen()) return <p className="text-sm text-[var(--text-secondary)]">{WHY.unsupported}</p>;

  const turnOn = async () => {
    setBusy(true); setProblem('');
    const r: EnableResult = await enablePush();
    setBusy(false);
    if (r.ok) { setOn(true); await save(prefs); } else setProblem(WHY[r.reason]);
  };
  const turnOff = async () => { setBusy(true); await disablePush(); setOn(false); setBusy(false); };

  const row = 'flex min-h-[48px] cursor-pointer items-center justify-between gap-3';
  const select = 'min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 text-base text-[var(--text)]';
  const quiet = prefs.quiet_start !== null && prefs.quiet_end !== null;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-[var(--text)]">{on ? 'Notifications are on for this device' : 'Notifications are off for this device'}</p>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">A message notification says who wrote to you, never what they wrote.</p>
        <button type="button" disabled={busy} onClick={on ? turnOff : turnOn}
          className={`mt-2 min-h-[48px] w-full rounded-xl px-5 text-sm font-bold disabled:opacity-60 sm:w-auto ${on ? 'border border-[var(--border)] text-[var(--text)]' : 'bg-[var(--primary)] text-white'}`}>
          {busy ? 'One moment…' : on ? 'Turn off on this device' : 'Turn on notifications'}
        </button>
        {problem && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{problem}</p>}
      </div>

      {on && ready && (
        <>
          <div className="space-y-1">
            {([['messages', 'Messages', 'Private chats and groups'], ['classes', 'Live classes', 'When a class you follow goes live'], ['calls', 'Calls', 'When someone calls you']] as const).map(([key, name, hint]) => (
              <label key={key} className={row}>
                <span><span className="block text-sm font-semibold text-[var(--text)]">{name}</span><span className="block text-xs text-[var(--text-muted)]">{hint}</span></span>
                <input type="checkbox" role="switch" checked={prefs[key]} onChange={e => save({ ...prefs, [key]: e.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
              </label>
            ))}
            {updates !== null && (
              <label className={row}>
                <span><span className="block text-sm font-semibold text-[var(--text)]">Updates</span><span className="block text-xs text-[var(--text-muted)]">Invites, school notices, new books and follows</span></span>
                <input type="checkbox" role="switch" checked={updates} onChange={e => { setUpdates(e.target.checked); void createClient().rpc('push_set_updates', { p_on: e.target.checked }); }} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
              </label>
            )}
          </div>

          <div>
            <label className={row}>
              <span><span className="block text-sm font-semibold text-[var(--text)]">Quiet hours</span><span className="block text-xs text-[var(--text-muted)]">No notifications at night</span></span>
              <input type="checkbox" role="switch" checked={quiet} onChange={e => save({ ...prefs, quiet_start: e.target.checked ? 22 : null, quiet_end: e.target.checked ? 7 : null })} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
            </label>
            {quiet && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--text)]">
                <span>From</span>
                <select aria-label="Quiet hours start" className={select} value={prefs.quiet_start ?? 22} onChange={e => save({ ...prefs, quiet_start: Number(e.target.value) })}>{hours.map(h => <option key={h} value={h}>{label(h)}</option>)}</select>
                <span>to</span>
                <select aria-label="Quiet hours end" className={select} value={prefs.quiet_end ?? 7} onChange={e => save({ ...prefs, quiet_end: Number(e.target.value) })}>{hours.map(h => <option key={h} value={h}>{label(h)}</option>)}</select>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
