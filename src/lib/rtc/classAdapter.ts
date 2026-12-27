'use client';

import { createClient } from '@/lib/supabase/client';
import type { Adapter, Person } from './engine';

type Json = Record<string, any>;

/** The live class version of a call: same media engine, different doors (/api/class/*, class_* database functions). */
export function classAdapter(classroom: string): Adapter & { invited: () => boolean } {
  const sb = createClient();
  let token = '', invited = false;
  const post = async (action: string, body: object) => {
    try {
      const res = await fetch(`/api/class/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classroom, token, ...body }) });
      return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Json };
    } catch { return { ok: false, data: { error: 'network' } as Json }; }
  };
  return {
    invited: () => invited,
    async join() {
      const r = await post('join', {});
      if (!r.ok) return { ok: false, error: String(r.data.error || 'unavailable') };
      token = r.data.token; invited = !!r.data.invited;
      return { ok: true, session: r.data.session, host: !!r.data.host, group: true, max: Number(r.data.stageMax) || 8 };
    },
    post: (path, body) => post(path, body),
    async roster() {
      const r = await post('state', {});
      if (!r.ok) return { ok: false, closed: r.data.error === 'sign-in' };
      if (!r.data.live || r.data.banned) return { ok: false, closed: true };
      invited = !!r.data.invited;
      const rows: Json[] = Array.isArray(r.data.people) ? r.data.people : [];
      const people: Person[] = rows.map(x => ({
        id: x.user_id, name: x.name, avatar: x.avatar ?? null, session: x.sfu_session, tracks: Array.isArray(x.tracks) ? x.tracks : [],
        muted: !!x.muted, camera: !!x.camera, hand: false, hostMuted: !!x.host_muted, hostCamOff: !!x.host_camera_off, isHost: x.role === 'host', isMe: !!x.is_me, blocked: false,
      }));
      return { ok: true, people, invited, recording: !!r.data.recording };
    },
    async ping() { return true; }, // the state request above already says "still here"
    async announce(tracks) { await sb.rpc('class_publish', { p_classroom: classroom, p_tracks: tracks }); },
    async state(muted, camera) { await sb.rpc('class_stage_state', { p_classroom: classroom, p_muted: muted, p_camera: camera }); },
    async leave() { await post('stage', { leave: true }); },
    async end() { /* ending a class is done from the class page itself */ },
    async moderate(user, action) { await post('host', { target: user, what: action === 'remove' ? 'uninvite' : action }); },
    async stage() { const r = await post('stage', {}); return r.ok; },
    async unstage() { await post('stage', { leave: true }); },
  };
}
