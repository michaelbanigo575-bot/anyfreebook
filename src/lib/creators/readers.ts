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

export interface Assignment { id: string; title: string; due_on: string; readers: number; done: number; waiting: string[] }
export interface FromAuthor { id: string; kind: 'message' | 'reading'; author_id: string; author: string; body: string; link: string | null; due_on: string | null; done: boolean | null; muted: boolean; at: string }
export interface QuizQuestion { question: string; options: string[]; answer: number; topic: string }

async function one<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await createClient().rpc(fn, args);
  if (error) throw new Error(error.message.includes('daily-limit') ? 'You have reached today’s limit.' : 'That didn’t work. Try again.');
  return data as T;
}
export const sendToReaders = (readers: string[], body: string) => one<number>('author_send', { p_readers: readers, p_body: body });
export const assignReading = (publication: string, readers: string[], due: string) => one<number>('author_assign', { p_publication: publication, p_readers: readers, p_due: due });
export const assignments = () => rpc<Assignment>('author_assignments', {});
export const fromAuthors = () => rpc<FromAuthor>('my_from_authors', {});
export const scores = (publication: string | null) => rpc<{ reader_id: string; first_pct: number; latest_pct: number }>('author_scores', { p_publication: publication });
export const readerTopics = (reader: string) => rpc<{ topic: string; correct: number; total: number }>('author_reader_topics', { p_reader: reader });
export const quizFor = (publication: string) => one<{ question: string; options: string[] }[] | null>('quiz_get', { p_publication: publication });
export const submitQuiz = (publication: string, answers: number[]) => one<{ score: number; total: number; marks: boolean[] }>('quiz_submit', { p_publication: publication, p_answers: answers });

export async function readNote(reader: string): Promise<string> {
  const { data } = await createClient().from('reader_notes').select('body').eq('reader_id', reader).maybeSingle();
  return data?.body ?? '';
}
export async function saveNote(reader: string, body: string): Promise<boolean> {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  const { error } = await sb.from('reader_notes').upsert({ author_id: user.id, reader_id: reader, body, updated_at: new Date().toISOString() });
  return !error;
}
export async function setMute(author: string, muted: boolean): Promise<boolean> {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  const { error } = muted
    ? await sb.from('reader_mutes').upsert({ reader_id: user.id, author_id: author })
    : await sb.from('reader_mutes').delete().eq('reader_id', user.id).eq('author_id', author);
  return !error;
}
