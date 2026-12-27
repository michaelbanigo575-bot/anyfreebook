'use client';

import { useState, useEffect } from 'react';
import {
  getStudyPlan,
  saveStudyPlan,
  requestReminderPermission,
  type StudyPlan,
} from '@/components/ReadingReminderProvider';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';

const DAYS = [
  { id: 0, label: 'Sun' },
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
];

const CATEGORIES = [
  'Technology', 'Engineering', 'Medicine', 'Business', 'Law',
  'Sciences', 'Mathematics', 'Arts & Humanities', 'Psychology', 'Education',
];

const DEFAULT_PLAN: StudyPlan = {
  enabled: false,
  goalBooksPerWeek: 2,
  reminderTime: '19:00',
  reminderDays: [1, 3, 5],
  focusCategory: '',
  lastNotifiedDate: null,
};

export default function StudyPlanPage() {
  const { user } = useAuth();
  const [plan, setPlan] = useState<StudyPlan>(DEFAULT_PLAN);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [saved, setSaved] = useState(false);
  const [weekDone, setWeekDone] = useState<number | null>(null);
  useEffect(() => {
    if (!user) return;
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    createClient().from('book_interactions').select('book_id').eq('user_id', user.id).eq('action', 'read').gte('created_at', since)
      .then(({ data }) => setWeekDone(new Set((data || []).map(r => r.book_id)).size));
  }, [user]);

  useEffect(() => {
    getStudyPlan(user?.id).then(existing => { if (existing) setPlan(existing); });
    if (typeof Notification !== 'undefined') setPermission(Notification.permission);
  }, [user]);

  const toggleDay = (day: number) => {
    setPlan(p => ({
      ...p,
      reminderDays: p.reminderDays.includes(day)
        ? p.reminderDays.filter(d => d !== day)
        : [...p.reminderDays, day].sort(),
    }));
  };

  const handleEnableNotifications = async () => {
    const result = await requestReminderPermission();
    setPermission(result);
    if (result === 'granted') {
      new Notification('📚 Reading reminders enabled!', {
        body: "You'll get a notification at your scheduled reading time.",
        icon: '/icon-192.png',
      });
    }
  };

  const handleSave = async () => {
    const updated = { ...plan, enabled: true };
    await saveStudyPlan(updated, user?.id);
    setPlan(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleDisable = async () => {
    const updated = { ...plan, enabled: false };
    await saveStudyPlan(updated, user?.id);
    setPlan(updated);
  };

  const nextReminder = () => {
    if (!plan.enabled || plan.reminderDays.length === 0) return null;
    const dayNames = plan.reminderDays.map(d => DAYS[d].label).join(', ');
    return `${plan.reminderTime} on ${dayNames}`;
  };

  return (
    <div className="content-wrapper py-5 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-xl md:text-3xl font-display font-bold text-[var(--text)]">
          📅 Study Plan & Reading Reminders
        </h1>
        <p className="text-[var(--text-muted)] mt-2">
          Set a reading goal and get notified — like an alarm, but for books.
        </p>
      </div>

      {weekDone !== null && (
        <div className="flat-m mb-5 rounded-2xl bg-[var(--bg-secondary)] p-4">
          <p className="text-sm font-bold text-[var(--text)]">This week: {Math.min(weekDone, plan.goalBooksPerWeek)} of {plan.goalBooksPerWeek} books</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border-subtle)]">
            <div className="h-full rounded-full accent-gradient" style={{ width: `${Math.min(100, (weekDone / Math.max(1, plan.goalBooksPerWeek)) * 100)}%` }} />
          </div>
        </div>
      )}

      {/* Notification permission */}
      {permission !== 'granted' && (
        <div className="flat-m mb-6 p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <span className="text-2xl">🔔</span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-[var(--text)]">
                {permission === 'denied' ? 'Notifications are blocked' : 'Enable notifications to get reminders'}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {permission === 'denied'
                  ? 'Please enable notifications for this site in your browser settings.'
                  : 'Reminders only fire while ANYFREEBOOK is open in a browser tab, at your scheduled time.'}
              </p>
              {permission !== 'denied' && (
                <button
                  onClick={handleEnableNotifications}
                  className="mt-3 px-4 py-2 rounded-full accent-gradient text-sm font-semibold"
                >
                  Enable Notifications
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {permission === 'granted' && plan.enabled && (
        <div className="mb-6 p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center gap-2">
          <span className="text-lg">✅</span>
          <span className="text-sm font-medium text-[var(--success)]">
            Active — next reminder: {nextReminder()}
          </span>
        </div>
      )}

      <div className="flat-m rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 md:p-6 space-y-6">
        {/* Weekly goal */}
        <div>
          <label className="text-sm font-semibold text-[var(--text)] mb-2 block">
            Weekly reading goal
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={1}
              max={10}
              value={plan.goalBooksPerWeek}
              onChange={e => setPlan(p => ({ ...p, goalBooksPerWeek: parseInt(e.target.value) }))}
              className="flex-1 accent-[var(--primary)]"
            />
            <span className="text-lg font-bold text-[var(--primary)] w-24 text-right">
              {plan.goalBooksPerWeek} book{plan.goalBooksPerWeek !== 1 ? 's' : ''}/week
            </span>
          </div>
        </div>

        {/* Reminder time */}
        <div>
          <label className="text-sm font-semibold text-[var(--text)] mb-2 block">
            Reminder time
          </label>
          <input
            type="time"
            value={plan.reminderTime}
            onChange={e => setPlan(p => ({ ...p, reminderTime: e.target.value }))}
            className="px-4 py-2.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]"
          />
        </div>

        {/* Reminder days */}
        <div>
          <label className="text-sm font-semibold text-[var(--text)] mb-2 block">
            Reminder days
          </label>
          <div className="flex flex-wrap gap-2">
            {DAYS.map(d => (
              <button
                key={d.id}
                onClick={() => toggleDay(d.id)}
                className={`w-11 h-11 rounded-full text-xs font-semibold transition-colors ${
                  plan.reminderDays.includes(d.id)
                    ? 'accent-gradient'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Focus category */}
        <div>
          <label className="text-sm font-semibold text-[var(--text)] mb-2 block">
            Focus area (optional)
          </label>
          <select
            value={plan.focusCategory}
            onChange={e => setPlan(p => ({ ...p, focusCategory: e.target.value }))}
            className="w-full px-4 py-2.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]"
          >
            <option value="">No specific focus</option>
            {CATEGORIES.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={handleSave}
            className="flex-1 py-3 rounded-full accent-gradient text-sm font-semibold transition-all"
          >
            {saved ?'✓ Saved!' : plan.enabled ? 'Update Study Plan' : 'Activate Study Plan'}
          </button>
          {plan.enabled && (
            <button
              onClick={handleDisable}
              className="px-6 py-3 rounded-xl bg-[var(--bg-secondary)] text-[var(--text)] text-sm font-medium border border-[var(--border)] hover:bg-[var(--surface-hover)] transition-colors"
            >
              Pause
            </button>
          )}
        </div>
      </div>

      {/* How it works */}
      <div className="flat-m mt-8 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 md:p-6">
        <h2 className="text-sm font-bold text-[var(--text)] mb-3">How reading reminders work</h2>
        <ul className="space-y-2 text-xs text-[var(--text-muted)]">
          <li>• Set your weekly book goal, preferred days, and a reminder time</li>
          <li>• Enable browser notifications so ANYFREEBOOK can alert you — like an alarm</li>
          <li>• Keep a tab open in the background; the reminder fires automatically at the scheduled time</li>
          <li>• Click the notification to jump straight back to your study plan</li>
          <li>• Pause anytime — your plan is saved {user ? 'to your account and syncs across devices' : 'locally in this browser'}</li>
          {!user && (
            <li>• <a href="/login" className="text-[var(--primary)] hover:underline">Sign in</a> to sync this plan across all your devices</li>
          )}
        </ul>
      </div>

      <div className="mt-6 text-center">
        <a href="/search" className="text-sm font-medium text-[var(--primary)] hover:underline">
          Find books to add to your plan →
        </a>
      </div>
    </div>
  );
}
