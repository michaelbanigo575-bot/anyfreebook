import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';

/** Comma-separated list of emails allowed to view /admin. Defaults to the site owner. */
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || 'michaelbanigo575@gmail.com')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
}

/** Signed in with an admin email. This alone does not open the admin area: the access code does too. */
export async function requireAdminIdentity(): Promise<{ email: string; id: string } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // the email must be confirmed, so nobody can pass as the owner with an address they only typed in
  if (!user?.email || !user.email_confirmed_at || !isAdminEmail(user.email)) return null;
  return { email: user.email, id: user.id };
}

/* ---- Access code -------------------------------------------------------------------------
 * A second lock after sign-in. The code lives only in the ADMIN_ACCESS_CODE secret on the server.
 * Entering it sets a signed, httpOnly cookie tied to this admin's id that lasts eight hours; the
 * cookie holds no code, only a keyed hash that cannot be made without it. With no code set the area
 * stays shut, because an unset secret must never mean "open".
 */
export const ADMIN_COOKIE = 'afb_admin_code';
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;

export function adminCodeConfigured(): boolean {
  return !!process.env.ADMIN_ACCESS_CODE;
}

async function sign(message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(process.env.ADMIN_ACCESS_CODE || ''),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(mac)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Compares without stopping at the first difference. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function codeMatches(attempt: string): Promise<boolean> {
  if (!adminCodeConfigured()) return false;
  // both sides go through the keyed hash, so the lengths always match
  return same(await sign(`attempt:${attempt}`), await sign(`attempt:${process.env.ADMIN_ACCESS_CODE}`));
}

export async function makeAdminCookieValue(userId: string): Promise<string> {
  const expires = Date.now() + ADMIN_SESSION_SECONDS * 1000;
  return `${expires}.${await sign(`session:${userId}:${expires}`)}`;
}

export async function adminCodeVerified(userId: string): Promise<boolean> {
  if (!adminCodeConfigured()) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!value) return false;
  const [expires, mac] = value.split('.');
  if (!expires || !mac || !(Number(expires) > Date.now())) return false;
  return same(mac, await sign(`session:${userId}:${expires}`));
}

/** The full check for admin pages and admin APIs: an admin email and the access code. */
export async function requireAdmin(): Promise<{ email: string; id: string } | null> {
  const admin = await requireAdminIdentity();
  if (!admin || !(await adminCodeVerified(admin.id))) return null;
  return admin;
}
