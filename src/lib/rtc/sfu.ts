/**
 * Server-side client for Cloudflare Realtime (the media server that carries calls and live classes).
 * The app secret never leaves the server: every browser request goes through our own /api/rtc routes,
 * which first ask the database whether that person may do it.
 * Cloudflare answers 500 now and then, so every call retries; changes to one session are done one at a time.
 */
const BASE = 'https://rtc.live.cloudflare.com/v1';

export const sfuConfigured = () => !!process.env.REALTIME_SFU_APP_ID && !!process.env.REALTIME_SFU_APP_SECRET;

export type Body = Record<string, unknown>;
export type SfuResult<T = Body> = { ok: boolean; status: number; data: T };

// one change at a time per session (best effort on each server instance; the browser also sends them in order)
const queues = new Map<string, Promise<unknown>>();
function inOrder<T>(key: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  void tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return run;
}

async function call<T>(method: 'POST' | 'PUT' | 'GET', path: string, body?: object): Promise<SfuResult<T>> {
  const id = process.env.REALTIME_SFU_APP_ID, secret = process.env.REALTIME_SFU_APP_SECRET;
  if (!id || !secret) return { ok: false, status: 503, data: {} as T };
  let last: SfuResult<T> = { ok: false, status: 502, data: {} as T };
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 150 * attempt * attempt));
    try {
      const res = await fetch(`${BASE}/apps/${id}${path}`, {
        method,
        headers: { Authorization: `Bearer ${secret}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json().catch(() => ({}))) as T;
      last = { ok: res.ok, status: res.status, data };
      if (res.status < 500 && res.status !== 429) return last;
    } catch { /* timeout or network: try again */ }
  }
  return last;
}

export const newSession = () => call<{ sessionId?: string }>('POST', '/sessions/new');

export const publishTracks = (session: string, sdp: string, tracks: { mid: string; trackName: string }[]) =>
  inOrder(session, () => call<Body>('POST', `/sessions/${session}/tracks/new`, {
    sessionDescription: { type: 'offer', sdp },
    tracks: tracks.map(t => ({ location: 'local', mid: t.mid, trackName: t.trackName })),
  }));

/** Quality letters the sender offers: f (full), h (half), q (quarter). */
export type Rid = 'f' | 'h' | 'q';

export const pullTracks = (session: string, tracks: { session: string; track: string; rid?: Rid }[]) =>
  inOrder(session, () => call<Body>('POST', `/sessions/${session}/tracks/new`, {
    tracks: tracks.map(t => ({
      location: 'remote', sessionId: t.session, trackName: t.track,
      ...(t.rid ? { simulcast: { preferredRid: t.rid, priorityOrdering: 'asciibetical', ridNotAvailable: 'asciibetical' } } : {}),
    })),
  }));

/** Change the picture size an existing subscription receives. `mid` identifies the subscription on the receiving session. */
export const updateTracks = (session: string, items: { mid: string; rid: Rid }[]) =>
  inOrder(session, () => call<Body>('PUT', `/sessions/${session}/tracks/update`, {
    tracks: items.map(t => ({ location: 'remote', mid: t.mid, simulcast: { preferredRid: t.rid, priorityOrdering: 'asciibetical', ridNotAvailable: 'asciibetical' } })),
  }));

export const renegotiate = (session: string, sdp: string) =>
  inOrder(session, () => call<Body>('PUT', `/sessions/${session}/renegotiate`, { sessionDescription: { type: 'answer', sdp } }));

export const closeTracks = (session: string, mids: string[]) =>
  inOrder(session, () => call<Body>('PUT', `/sessions/${session}/tracks/close`, { tracks: mids.map(mid => ({ mid })), force: false }));
