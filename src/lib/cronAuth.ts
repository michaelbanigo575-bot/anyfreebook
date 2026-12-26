import type { NextRequest } from 'next/server';

/**
 * Compares two secrets in time that does not depend on how many leading
 * characters match, so an attacker cannot guess a secret one character at a time.
 */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Fails closed: if CRON_SECRET is unset, nobody is authorized. */
export function cronAuthorized(request: NextRequest | Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return safeEqual(request.headers.get('authorization') ?? '', `Bearer ${secret}`);
}
