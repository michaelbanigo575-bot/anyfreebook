import { createClient } from '@/lib/supabase/client';

export interface Reader {
  reader_id: string; name: string; avatar: string | null; seconds: number; week_seconds: number;
  furthest: number; days: number; last_read: string | null; liked: boolean; comments: number;
}
export interface ReaderWork {
  publication_id: string; title: string; seconds: number; week_seconds: number; furthest: number;
  days: number; last_read: string | null; liked: boolean; comments: number;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await createClient().rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export const readerList = (publication: string | null) => rpc<Reader>('author_reader_list', { p_publication: publication });
export const guestTotals = async (publication: string | null) =>
  (await rpc<{ readers: number; seconds: number }>('author_guest_totals', { p_publication: publication }))[0] ?? { readers: 0, seconds: 0 };
export const readerWorks = (reader: string) => rpc<ReaderWork>('author_reader_works', { p_reader: reader });
export const readerWeeks = (reader: string) => rpc<{ week: string; seconds: number }>('author_reader_weeks', { p_reader: reader });
export const readerClasses = (reader: string) => rpc<{ title: string; joined_at: string; seconds: number }>('author_reader_classes', { p_reader: reader });

/** 3725 → "1h 2m 5s". */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m ${s % 60}s` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

export const dayLabel = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'Not yet';
