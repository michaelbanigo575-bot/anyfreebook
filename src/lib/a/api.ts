import { createClient } from '@/lib/supabase/client';

/** "A" is counted in whole thousandths: 1 unit = 0.001 A. */
export interface Honour { id: string; title: string; units: number; tier: number }
export interface Wallet { balance: number; given: number; received: number; weeklyGrant: number; ngnPerUnit: number; ngnPerUsd: number }
export interface Entry { id: string; incoming: boolean; name: string; units: number; title: string | null; note: string | null; at: string }

/** A is announced but not open on the live site yet. It still works in local testing. */
export const A_OPEN = process.env.NODE_ENV !== 'production';

export const TIERS = ['Notes', 'Citations', 'Distinctions', 'Laureate'];
export const STANDINGS: [string, number][] = [['Reader', 0], ['Scholar', 100], ['Fellow', 1000], ['Senior Fellow', 5000], ['Laureate', 20000], ['Luminary', 100000]];
export const standing = (given: number) => STANDINGS.reduce((m, s, i) => (given >= s[1] ? i : m), 0);

export const fmtA = (units: number) => `${(units / 1000).toFixed(3)} A`;
export const worth = (units: number, w: Pick<Wallet, 'ngnPerUnit' | 'ngnPerUsd'>) => {
  const ngn = units * w.ngnPerUnit, usd = ngn / w.ngnPerUsd;
  return `₦${ngn.toLocaleString()} · about $${usd.toLocaleString('en-US', { minimumFractionDigits: usd < 0.1 ? 3 : 2, maximumFractionDigits: usd < 0.1 ? 3 : 2 })}`;
};

const ERRORS: Record<string, string> = {
  'sign-in': 'Sign in first.', 'not-enough': 'You do not have enough A for this. Your weekly grant returns on Monday.',
  'no-one': 'No one has that handle.', self: 'You cannot give A to yourself.', amount: 'Enter an amount of at least 0.001 A.',
  'slow-down': 'That is a lot at once. Wait a minute.', class: 'This class is not open for honours right now.',
};
export const aError = (e: unknown) => {
  const t = String((e as { message?: string })?.message ?? e);
  return ERRORS[t.match(/a:([a-z-]+)/)?.[1] || ''] || 'Something went wrong. Try again.';
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export async function myWallet(): Promise<Wallet> {
  const r = (await rpc<Record<string, number>[]>('a_me'))[0];
  return { balance: +r.balance, given: +r.given, received: +r.received, weeklyGrant: +r.weekly_grant, ngnPerUnit: +r.ngn_per_unit, ngnPerUsd: +r.ngn_per_usd };
}
export const honourList = () => rpc<Honour[]>('a_honour_list');
export const shareA = (handle: string, units: number, note: string) => rpc<void>('a_share', { p_handle: handle, p_units: units, p_note: note });
export const honourHost = (classroom: string, honour: string) => rpc<void>('a_honour_host', { p_classroom: classroom, p_honour: honour });
export const setClassMode = (classroom: string, mode: string) => rpc<void>('a_class_mode', { p_classroom: classroom, p_mode: mode });
export async function history(): Promise<Entry[]> {
  const rows = await rpc<Record<string, unknown>[]>('a_history');
  return rows.map(r => ({ id: r.id as string, incoming: r.incoming as boolean, name: r.other_name as string, units: r.units as number, title: r.title as string | null, note: r.note as string | null, at: r.sent_at as string }));
}
