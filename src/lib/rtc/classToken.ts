/**
 * A short-lived pass for one person watching one class. The server hands it out after checking the class is open to them
 * (public class for guests; signed-in and joined for a private one). It names the person's media-server session, so the
 * database is not asked about every viewer on every request. Signed with a server secret, so it cannot be forged.
 */
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...Array.from(new Uint8Array(b instanceof Uint8Array ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export type ClassPass = { c: string; s: string; u: string | null; exp: number };

async function key() {
  const secret = process.env.NEXTAUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (secret.length < 16) throw new Error('no-secret');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signPass(p: Omit<ClassPass, 'exp'>, hours = 6): Promise<string> {
  const body = b64(enc.encode(JSON.stringify({ ...p, exp: Math.floor(Date.now() / 1000) + hours * 3600 })));
  const sig = await crypto.subtle.sign('HMAC', await key(), enc.encode(body));
  return `${body}.${b64(sig)}`;
}

export async function readPass(token: unknown): Promise<ClassPass | null> {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(), unb64(sig), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64(body))) as ClassPass;
    return p.exp > Date.now() / 1000 && typeof p.c === 'string' && typeof p.s === 'string' ? p : null;
  } catch { return null; }
}
