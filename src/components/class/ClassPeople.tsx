'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { createClient } from '@/lib/supabase/client';

type Viewer = {
  user_id: string; name: string; avatar: string | null; online: boolean; hand: boolean; invited: boolean;
  banned: boolean; on_stage: boolean; host_muted: boolean; last_seen: string;
};

/** The host's list of everyone who joined the class: who is here, who is on stage, and what to do about each person. */
export function ClassPeople({ classroomId, onClose }: { classroomId: string; onClose?: () => void }) {
  const [rows, setRows] = useState<Viewer[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [camOff, setCamOff] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('class_viewers', { p_classroom: classroomId });
    if (error) { setErr('Could not load the list. The latest database update may not be installed yet.'); return; }
    const locked = await createClient().rpc('class_camera_locked', { p_classroom: classroomId });
    setCamOff(new Set((Array.isArray(locked.data) ? locked.data : []).map((r: { user_id: string }) => r.user_id)));
    setErr(''); setRows(Array.isArray(data) ? (data as Viewer[]) : []);
  }, [classroomId]);
  useEffect(() => { void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const act = async (user: string, what: 'invite' | 'uninvite' | 'ban' | 'unban' | 'lower_hand') => {
    setBusy(true);
    await createClient().rpc('class_host_action', { p_classroom: classroomId, p_user: user, p_action: what });
    await load(); setBusy(false);
  };
  const mute = async (user: string, on: boolean) => {
    setBusy(true);
    await createClient().rpc('class_mute', { p_classroom: classroomId, p_user: user, p_muted: on });
    await load(); setBusy(false);
  };
  const camera = async (user: string, off: boolean) => {
    setBusy(true);
    const { error } = await createClient().rpc('class_camera', { p_classroom: classroomId, p_user: user, p_off: off });
    if (error) alert('Could not change the camera. The latest database update may not be installed yet.');
    await load(); setBusy(false);
  };
  const muteAll = async (on: boolean) => {
    setBusy(true);
    await createClient().rpc('class_mute_all', { p_classroom: classroomId, p_muted: on });
    await load(); setBusy(false);
  };

  const list = (rows ?? []).filter(r => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const here = (rows ?? []).filter(r => r.online && !r.banned).length;
  const speakers = (rows ?? []).filter(r => r.on_stage && r.online).length;
  const btn = 'min-h-[40px] rounded-lg px-3 text-xs font-semibold';

  return (
    <div className="text-white" aria-label="People in this class">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="flex-1 text-sm font-bold">People <span className="font-normal text-white/60">· {here} here</span></h3>
        {speakers > 0 && (
          <button type="button" disabled={busy} onClick={() => void muteAll(true)} className={`${btn} bg-white/10 hover:bg-white/20`}>Mute all speakers</button>
        )}
        {onClose && <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"><Icon name="close" size={18} /></button>}
      </div>
      {(rows?.length ?? 0) > 6 && (
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name" aria-label="Search people"
          className="mb-2 min-h-[40px] w-full rounded-lg bg-[#2C2C2E] px-3 text-sm outline-none placeholder:text-white/40" />
      )}
      {err && <p role="alert" className="py-2 text-xs text-[#FF6B6E]">{err}</p>}
      {!err && rows === null && <p className="py-3 text-center text-sm text-white/60">Loading…</p>}
      {!err && rows && list.length === 0 && <p className="py-3 text-center text-sm text-white/60">{rows.length ? 'No one by that name.' : 'No one has joined yet. People who sign in and join appear here.'}</p>}
      <ul className="space-y-1">
        {list.map(r => (
          <li key={r.user_id} className="flex flex-wrap items-center justify-end gap-1.5 border-b border-white/10 py-2 text-sm">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-[#d9bd76]/70 text-sm font-semibold" aria-hidden>{(r.name.trim()[0] || '?').toUpperCase()}</span>
            <span className={`h-2 w-2 flex-shrink-0 rounded-full ${r.banned ? 'bg-red-500' : r.online ? 'bg-emerald-400' : 'bg-white/25'}`} aria-label={r.banned ? 'Removed' : r.online ? 'Here now' : 'Left'} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{r.name}</span>
              <span className="block truncate text-[11px] text-white/55">
                {r.banned ? 'Removed from this class' : r.on_stage ? (r.host_muted ? 'On stage · muted by you' : 'On stage') : r.hand ? '✋ Hand raised' : r.invited ? 'Invited to speak' : r.online ? 'Watching' : 'Left'}
              </span>
            </span>
            {r.banned ? (
              <button type="button" disabled={busy} onClick={() => void act(r.user_id, 'unban')} className={`${btn} bg-white/10`}>Allow back</button>
            ) : (
              <>
                {r.on_stage
                  ? <>
                      <button type="button" disabled={busy} onClick={() => void mute(r.user_id, !r.host_muted)} className={`${btn} bg-white/10`}>{r.host_muted ? 'Unmute' : 'Mute'}</button>
                      <button type="button" disabled={busy} onClick={() => void camera(r.user_id, !camOff.has(r.user_id))} className={`${btn} bg-white/10`}>{camOff.has(r.user_id) ? 'Allow camera' : 'Camera off'}</button>
                      <button type="button" disabled={busy} onClick={() => void act(r.user_id, 'uninvite')} className={`${btn} bg-white/10`}>Stand down</button>
                    </>
                  : r.online && (r.invited
                    ? <button type="button" disabled={busy} onClick={() => void act(r.user_id, 'uninvite')} className={`${btn} bg-white/10`}>Cancel</button>
                    : <button type="button" disabled={busy} onClick={() => void act(r.user_id, 'invite')} className={`${btn} bg-[#c5a265] text-[#17130a]`}>Bring up</button>)}
                <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove ${r.name} from this class?`)) void act(r.user_id, 'ban'); }} className={`${btn} text-red-400`}>Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-white/45">Guests who are not signed in can watch a public class but are not listed.</p>
    </div>
  );
}
