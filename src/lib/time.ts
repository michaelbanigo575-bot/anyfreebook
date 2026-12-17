/**
 * One way to write a time, everywhere: chats, groups, posts, comments, classes, notifications.
 * Times are always shown in the reader's own time zone. The exact moment (with seconds and the
 * zone) is available on hover or long-press through the `title` of <Time>.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function valid(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysBetween = (d: Date, now: Date) => Math.round((startOfDay(now) - startOfDay(d)) / DAY);

export const sameDay = (a: string, b: string): boolean => {
  const x = valid(a), y = valid(b);
  return !!x && !!y && startOfDay(x) === startOfDay(y);
};

/** 14:32, in the reader's own style (12 or 24 hour). */
export function clock(iso: string): string {
  const d = valid(iso);
  return d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

/** "Thu 17 Dec, 14:32", or with the year when it isn't this year. */
export function dateAndClock(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const date = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return `${date}, ${clock(iso)}`;
}

/** The full moment: "Thursday 17 December 2026, 14:32:08 WAT". */
export function exactTime(iso: string): string {
  const d = valid(iso);
  return d ? d.toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }) : '';
}

/** Under each chat message: always has the time of day, plus the day once it isn't today. */
export function chatTime(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const days = daysBetween(d, now);
  if (days <= 0) return clock(iso);
  if (days === 1) return `Yesterday, ${clock(iso)}`;
  if (days < 7) return `${d.toLocaleDateString([], { weekday: 'short' })}, ${clock(iso)}`;
  return dateAndClock(iso, now);
}

/** The chat list's short label: the time today, then "Yesterday", a weekday, or a date. */
export function listTime(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const days = daysBetween(d, now);
  if (days <= 0) return clock(iso);
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** The line between days in a chat. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const days = daysBetween(d, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString([], { weekday: 'long' });
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** "just now", "5 min ago", "3 h ago", then "Yesterday, 14:32" or a date. */
export function ago(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const diff = now.getTime() - d.getTime();
  if (diff < 0) return dateAndClock(iso, now);
  if (diff < MIN) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MIN)} min ago`;
  if (diff < DAY && daysBetween(d, now) <= 0) return `${Math.floor(diff / HOUR)} h ago`;
  return chatTime(iso, now);
}

/** Posts: how long ago, with the clock time next to it, so it is never vague. */
export function postTime(iso: string, now = new Date()): string {
  const d = valid(iso);
  if (!d) return '';
  const diff = now.getTime() - d.getTime();
  if (diff >= 0 && diff < DAY && daysBetween(d, now) <= 0) return `${ago(iso, now)} · ${clock(iso)}`;
  return chatTime(iso, now);
}

/** Dates on records: "Thu 17 Dec 2026, 14:32". */
export function stamp(iso: string): string {
  const d = valid(iso);
  return d ? `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${clock(iso)}` : '';
}

/** The same moment written in UTC. Used for the first paint, so the server and the browser agree. */
export function utcStamp(iso: string): string {
  const d = valid(iso);
  return d ? `${d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' })} UTC` : '';
}
