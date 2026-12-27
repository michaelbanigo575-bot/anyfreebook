import { NextRequest } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge, clientIp } from '@/lib/rateLimit';
import { reply, UUID, sdpOf } from '@/lib/rtc/guard';
import { closeTracks, newSession, publishTracks, pullTracks, renegotiate, sfuConfigured, updateTracks, type Rid } from '@/lib/rtc/sfu';
import { readPass, signPass } from '@/lib/rtc/classToken';

export const dynamic = 'force-dynamic';

type Json = Record<string, unknown>;
const NAMES = new Set(['audio', 'video', 'screen']);
const RIDS = new Set(['f', 'h', 'q']);
const MAX_PULL = 16;
const cache = new Map<string, { at: number; rows: unknown[] }>(); // guests' view of the stage, shared for 3 seconds
const recCache = new Map<string, { at: number; on: boolean }>();  // "is it being recorded", shared for 3 seconds

async function recordingOn(service: ReturnType<typeof createServiceClient>, classroom: string) {
  const hit = recCache.get(classroom);
  if (hit && Date.now() - hit.at < 3000) return hit.on;
  const on = (await service.rpc('class_recording_on', { p_classroom: classroom })).data === true;
  if (recCache.size > 200) recCache.clear();
  recCache.set(classroom, { at: Date.now(), on });
  return on;
}

/**
 * Everything a live class needs from the server, behind one door: /api/class/<action>.
 *   join       open a viewing pass (signed-in, or a guest in a public class)
 *   stage      take or leave the stage (host, or someone the host invited)
 *   state      who is on stage, plus my own status
 *   publish, pull, renegotiate, close   the media-server steps, like calls
 *   host       invite, uninvite, ban, unban, lower hand, mute, unmute
 *   hands      the raised hands list (host only)
 */
export async function POST(request: NextRequest, props: { params: Promise<{ action: string }> }) {
  const params = await props.params;
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* foreign */ }
    if (host !== request.headers.get('host')) return reply({ error: 'forbidden' }, 403);
  }
  if (!sfuConfigured()) return reply({ error: 'not-set-up' }, 503);
  const body = (await request.json().catch(() => null)) as Json | null;
  const classroom = typeof body?.classroom === 'string' && UUID.test(body.classroom) ? body.classroom : null;
  if (!body || !classroom) return reply({ error: 'bad-request' }, 400);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const service = createServiceClient();
  const who = user?.id ?? `ip:${clientIp(request.headers)}`;
  const action = params.action;

  const limit = async (name: string, n: number, ms = 60_000) => (await rateLimitEdge(`cls-${name}:${who}`, n, ms)).ok;

  if (action === 'join') {
    if (!(await limit('join', 20))) return reply({ error: 'slow-down' }, 429);
    let host = false, invited = false, stageMax = 8;
    // for someone signed in, the media session is opened while their place is checked
    const early = user ? newSession() : null;
    early?.catch(() => {});
    if (user) {
      const { data, error } = await supabase.rpc('class_join', { p_classroom: classroom });
      if (error || !Array.isArray(data) || !data[0]) return reply({ error: 'unavailable' }, 403);
      host = !!data[0].is_host; invited = !!data[0].invited; stageMax = Number(data[0].stage_max) || 8;
    } else {
      // a guest may only watch a public class that is live
      const { data } = await service.rpc('class_may_view', { p_classroom: classroom, p_user: null });
      if (data !== true) return reply({ error: 'sign-in' }, 401);
      if (!(await rateLimitEdge(`cls-guests:${classroom}`, 300, 10 * 60_000)).ok) return reply({ error: 'class-busy' }, 429);
    }
    const made = await (early ?? newSession());
    if (!made.ok || !made.data.sessionId) return reply({ error: 'media-busy' }, 503);
    const token = await signPass({ c: classroom, s: made.data.sessionId, u: user?.id ?? null });
    return reply({ token, session: made.data.sessionId, host, invited, stageMax, guest: !user });
  }

  const pass = await readPass(body.token);
  if (!pass || pass.c !== classroom || (pass.u && pass.u !== user?.id)) return reply({ error: 'sign-in' }, 401);

  if (action === 'stage') {
    if (!user || !(await limit('stage', 20))) return reply({ error: user ? 'slow-down' : 'sign-in' }, user ? 429 : 401);
    if (body.leave === true) { await supabase.rpc('class_stage_leave', { p_classroom: classroom }); return reply({ ok: true }); }
    const { data, error } = await supabase.rpc('class_stage_join', { p_classroom: classroom });
    if (error || !Array.isArray(data) || !data[0]) return reply({ error: error?.message.replace(/^.*class:/, '') || 'unavailable' }, 403);
    const reg = await service.rpc('class_register', { p_classroom: classroom, p_user: user.id, p_session: pass.s });
    return reg.error ? reply({ error: 'unavailable' }, 403) : reply({ role: data[0].role });
  }

  if (action === 'state') {
    if (!(await limit('state', 30))) return reply({ error: 'slow-down' }, 429);
    if (user) {
      const [ping, roster] = await Promise.all([supabase.rpc('class_ping', { p_classroom: classroom }), supabase.rpc('class_roster', { p_classroom: classroom })]);
      const p = Array.isArray(ping.data) ? ping.data[0] : null;
      if (roster.error || !p) return reply({ live: false });
      // absent until migration 070 is run: then nobody is shown as locked
      const locked = await supabase.rpc('class_camera_locked', { p_classroom: classroom });
      const off = new Set((Array.isArray(locked.data) ? locked.data : []).map((r: Json) => r.user_id));
      const people = (Array.isArray(roster.data) ? roster.data : []).map((r: Json) => ({ ...r, host_camera_off: off.has(r.user_id) }));
      return reply({ live: !!p.live, banned: !!p.banned, invited: !!p.invited, people, recording: await recordingOn(service, classroom) });
    }
    const hit = cache.get(classroom);
    if (hit && Date.now() - hit.at < 3000) return reply({ live: true, people: hit.rows, recording: await recordingOn(service, classroom) });
    const { data } = await service.rpc('class_guest_stage', { p_classroom: classroom });
    const rows = (Array.isArray(data) ? data : []).map((r: Json) => ({ user_id: r.user_id, name: r.name, avatar: null, role: r.role, sfu_session: r.sfu_session, tracks: r.tracks, muted: r.muted, camera: false, host_muted: r.host_muted, is_me: false }));
    if (cache.size > 200) cache.clear();
    cache.set(classroom, { at: Date.now(), rows });
    return reply({ live: rows.length > 0 || (await service.rpc('class_may_view', { p_classroom: classroom, p_user: null })).data === true, people: rows, recording: await recordingOn(service, classroom) });
  }

  if (action === 'publish') {
    if (!user || !(await limit('publish', 60))) return reply({ error: 'unavailable' }, 403);
    const acc = await service.rpc('class_access', { p_classroom: classroom, p_user: user.id });
    const row = Array.isArray(acc.data) ? acc.data[0] : null;
    if (!row || row.sfu_session !== pass.s) return reply({ error: 'unavailable' }, 403);
    const sdp = sdpOf(body.sdp);
    const tracks = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, 3).map(t => ({ mid: String((t as Json).mid ?? ''), trackName: String((t as Json).trackName ?? '') }));
    if (!sdp || !tracks.length || tracks.some(t => !/^[0-9]{1,3}$/.test(t.mid) || !NAMES.has(t.trackName))) return reply({ error: 'bad-request' }, 400);
    const r = await publishTracks(pass.s, sdp, tracks);
    return reply(r.data, r.ok ? 200 : 502);
  }

  if (action === 'pull') {
    if (!(await limit('pull', 90))) return reply({ error: 'slow-down' }, 429);
    const wanted = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, MAX_PULL) as Json[];
    const allowed: { session: string; track: string; rid?: Rid }[] = [];
    await Promise.all(wanted.map(async w => {
      const session = typeof w.session === 'string' && w.session.length < 100 ? w.session : '';
      const track = typeof w.track === 'string' && NAMES.has(w.track) ? w.track : '';
      if (!session || !track) return;
      const { data } = await service.rpc('class_may_pull', { p_classroom: classroom, p_user: pass.u, p_session: session, p_track: track });
      if (data === true) allowed.push({ session, track, rid: typeof w.rid === 'string' && RIDS.has(w.rid) ? (w.rid as Rid) : undefined });
    }));
    if (!allowed.length) return reply({ tracks: [], skipped: wanted.length });
    const r = await pullTracks(pass.s, allowed);
    return reply({ ...r.data, skipped: wanted.length - allowed.length }, r.ok ? 200 : 502);
  }

  if (action === 'renegotiate') {
    const sdp = sdpOf(body.sdp);
    if (!sdp || !(await limit('reneg', 90))) return reply({ error: 'bad-request' }, 400);
    const r = await renegotiate(pass.s, sdp);
    return reply(r.data, r.ok ? 200 : 502);
  }

  if (action === 'close') {
    const mids = (Array.isArray(body.mids) ? body.mids : []).slice(0, 16).map(String).filter(m => /^[0-9]{1,3}$/.test(m));
    if (!mids.length || !(await limit('close', 90))) return reply({ error: 'bad-request' }, 400);
    const r = await closeTracks(pass.s, mids);
    return reply(r.data, r.ok ? 200 : 502);
  }

  if (action === 'update') {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 8).map(t => ({ mid: String((t as Json).mid ?? ''), rid: String((t as Json).rid ?? '') }))
      .filter(t => /^[0-9]{1,3}$/.test(t.mid) && RIDS.has(t.rid)) as { mid: string; rid: Rid }[];
    if (!items.length || !(await limit('update', 40))) return reply({ error: 'bad-request' }, 400);
    const r = await updateTracks(pass.s, items);
    return reply(r.data, r.ok ? 200 : 502);
  }

  if (action === 'hands') {
    if (!user) return reply({ error: 'sign-in' }, 401);
    const { data, error } = await supabase.rpc('class_hands', { p_classroom: classroom });
    return error ? reply({ error: 'unavailable' }, 403) : reply({ hands: data });
  }

  if (action === 'host') {
    if (!user || !(await limit('host', 60))) return reply({ error: user ? 'slow-down' : 'sign-in' }, user ? 429 : 401);
    const target = typeof body.target === 'string' && UUID.test(body.target) ? body.target : null;
    const what = typeof body.what === 'string' ? body.what : '';
    if (!target) return reply({ error: 'bad-request' }, 400);
    const r = what === 'mute' || what === 'unmute'
      ? await supabase.rpc('class_mute', { p_classroom: classroom, p_user: target, p_muted: what === 'mute' })
      : ['invite', 'uninvite', 'lower_hand', 'ban', 'unban'].includes(what)
        ? await supabase.rpc('class_host_action', { p_classroom: classroom, p_user: target, p_action: what })
        : { error: { message: 'bad' } };
    return r.error ? reply({ error: 'unavailable' }, 403) : reply({ ok: true });
  }

  return reply({ error: 'not-found' }, 404);
}
