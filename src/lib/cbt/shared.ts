/** Shared by the CBT page and its API. The pace and split rules are repeated in cbt_start (046_cbt.sql). */
export const SUBJECTS = ['English', 'Maths', 'Physics', 'Chemistry', 'Biology', 'Computer', 'Agriculture', 'Literature', 'Government', 'Commerce', 'Maritime', 'Further Maths', 'Economics', 'Geography', 'Fine Art'];
export const LEVELS = [{ id: 1, name: 'Easy', seconds: 60, full: 180 }, { id: 2, name: 'Medium', seconds: 40, full: 120 }, { id: 3, name: 'Hard', seconds: 30, full: 90 }] as const;
export const TIMES = Array.from({ length: 23 }, (_, i) => 10 + i * 5); // 10 minutes to 2 hours

// The API enforces these. A level with no questions yet still shows as "soon".
export const OPEN_LEVELS: readonly number[] = [1, 2, 3];
export const MAX_MINUTES = 120;

export const levelOf = (id: number) => LEVELS.find(l => l.id === id) ?? LEVELS[1];
export const questionCount = (minutes: number, level: number) => Math.min(180, Math.floor((minutes * 60) / levelOf(level).seconds));

export interface PaperQuestion { id: number; subject: string; question: string; options: string[] }
export interface Paper { id: string; timed: boolean; seconds: number | null; questions: PaperQuestion[] }
export interface Marked extends PaperQuestion { topic: string; picked: number | null; answer: number; explanation: string }
export interface Result { level: number; minutes: number; late: boolean; seconds_used: number; items: Marked[] }
export type Bank = { subject: string; level: number; n: number }[];

export interface CbtApi {
  bank(): Promise<Bank>;
  start(input: { subjects: string[]; level: number; minutes: number; timed: boolean }): Promise<Paper>;
  submit(id: string, answers: Record<number, number>): Promise<Result>;
  report(question: number): Promise<void>;
}

export const MESSAGES: Record<string, string> = {
  'cbt:sign-in': 'Sign in to take a test.',
  'cbt:daily-limit': 'You have reached 20 tests for today. Come back tomorrow.',
  'cbt:no-questions': 'There are no questions yet for one of these subjects at this level.',
  'cbt:slow-down': 'Too many tries. Wait a minute.',
  'cbt:not-ready': 'CBT is not ready yet. Try again later.',
};
export const messageFor = (e: unknown) => MESSAGES[e instanceof Error ? e.message : ''] ?? 'That did not work. Check your connection and try again.';

/** Score out of 100 for each subject, in the order they appear. */
export function scores(items: Marked[]) {
  const by = new Map<string, { right: number; total: number }>();
  for (const q of items) {
    const s = by.get(q.subject) ?? { right: 0, total: 0 };
    s.total += 1;
    if (q.picked === q.answer) s.right += 1;
    by.set(q.subject, s);
  }
  return Array.from(by, ([subject, s]) => ({ subject, ...s, score: Math.round((s.right * 100) / s.total) }));
}
