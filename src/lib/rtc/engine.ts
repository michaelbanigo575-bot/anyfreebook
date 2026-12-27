'use client';

import { createClient } from '@/lib/supabase/client';

/**
 * The browser side of a call. It talks to our own /api/rtc routes (never straight to Cloudflare), and to the database
 * for the roll call. Sound is always on; pictures are the optional, expensive part, so they are limited:
 *   - a phone sends three sizes of its camera, and others receive the smallest that is useful
 *   - at most MAX_VIDEOS pictures are received at once; everyone else shows as a name and picture
 *   - "data saver" (or a bad connection) drops all pictures and keeps only sound
 */

export type CallState = 'connecting' | 'live' | 'reconnecting' | 'ended' | 'removed' | 'error';

export type Person = {
  id: string; name: string; avatar: string | null; session: string | null; tracks: { name: string; kind: string }[];
  muted: boolean; camera: boolean; hand: boolean; hostMuted: boolean; hostCamOff?: boolean; isHost: boolean; isMe: boolean; blocked: boolean;
};

export type View = {
  state: CallState; error: string; people: Person[]; audio: Record<string, MediaStream>; video: Record<string, MediaStream>;
  speaking: string | null; host: boolean; group: boolean; max: number; mic: boolean; cam: boolean; hand: boolean; facing: 'user' | 'environment'; camRev?: number;
  dataSaver: boolean; autoSaver: boolean; micDenied: boolean; hostMutedMe: boolean; hostCamOffMe?: boolean; onStage: boolean; invited: boolean; recording: boolean;
  screen: Record<string, MediaStream>; sharing: boolean;
};

const MAX_VIDEOS = 6;
const ROSTER_MS = 3000;
const PING_MS = 10_000;

type Pulled = { mid: string; user: string; track: string; rid?: string };
type Json = Record<string, any>;

/** Everything that differs between a call and a live class: which routes and database functions are used. */
export type Adapter = {
  join(): Promise<{ ok: boolean; error?: string; session?: string; host?: boolean; group?: boolean; max?: number }>;
  post(path: 'publish' | 'pull' | 'renegotiate' | 'close' | 'update', body: object): Promise<{ ok: boolean; data: Json }>;
  roster(): Promise<{ ok: true; people: Person[]; invited?: boolean; recording?: boolean } | { ok: false; closed: boolean }>;
  ping(): Promise<boolean>;
  announce(tracks: { name: string; kind: string }[]): Promise<void>;
  state(muted: boolean, camera: boolean, hand: boolean): Promise<void>;
  leave(): Promise<void>;
  end(): Promise<void>;
  moderate(user: string, action: string): Promise<void>;
  /** Classes only: take the stage (the server registers this person's media session). */
  stage?(): Promise<boolean>;
  unstage?(): Promise<void>;
};

export function callAdapter(call: string): Adapter {
  const sb = createClient();
  const post = async (path: string, body: object) => {
    try {
      const res = await fetch(`/api/rtc/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ call, ...body }) });
      return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Json };
    } catch { return { ok: false, data: { error: 'network' } as Json }; }
  };
  return {
    async join() { const r = await post('join', {}); return r.ok ? { ok: true, session: r.data.session, host: !!r.data.host, group: !!r.data.group, max: Number(r.data.max) || 2 } : { ok: false, error: String(r.data.error || 'unavailable') }; },
    post,
    async roster() {
      const { data, error } = await sb.rpc('call_roster', { p_call: call });
      if (error || !Array.isArray(data)) return { ok: false, closed: !!error && /not-found/.test(error.message) };
      return { ok: true, people: data.map((r: Json) => ({
        id: r.user_id, name: r.name, avatar: r.avatar, session: r.sfu_session, tracks: Array.isArray(r.tracks) ? r.tracks : [],
        muted: !!r.muted, camera: !!r.camera, hand: !!r.hand, hostMuted: !!r.host_muted, isHost: !!r.is_host, isMe: !!r.is_me, blocked: !!r.blocked,
      })) };
    },
    async ping() { const { data } = await sb.rpc('call_ping', { p_call: call }); return data !== false; },
    async announce(tracks) { await sb.rpc('call_publish', { p_call: call, p_tracks: tracks }); },
    async state(muted, camera, hand) { await sb.rpc('call_state', { p_call: call, p_muted: muted, p_camera: camera, p_hand: hand }); },
    async leave() { await sb.rpc('call_leave', { p_call: call }); },
    async end() { await sb.rpc('call_end', { p_call: call }); },
    async moderate(user, action) { await post('moderate', { target: user, action }); },
  };
}

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

let ice: { at: number; servers: Promise<RTCIceServer[]> } | null = null;
/**
 * The connection details for a call. Asked for when a chat or class page opens, so they are
 * already there when someone taps Call; kept for half an hour.
 */
export function warmIce(): Promise<RTCIceServer[]> {
  if (ice && Date.now() - ice.at < 30 * 60_000) return ice.servers;
  const stunOnly: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  const servers = fetch('/api/rtc-ice', { cache: 'no-store' })
    .then(async r => { const j = r.ok ? await r.json() : null; if (Array.isArray(j?.iceServers)) return j.iceServers as RTCIceServer[]; ice = null; return stunOnly; })
    .catch(() => { ice = null; return stunOnly; });
  ice = { at: Date.now(), servers };
  return servers;
}

export class CallEngine {
  private sb = createClient();
  private pc: RTCPeerConnection | null = null;
  private session = '';
  private chain: Promise<unknown> = Promise.resolve();
  private stopped = false;
  private timers: ReturnType<typeof setInterval>[] = [];
  private pulled = new Map<string, Pulled>();      // "session:track" -> where it lives
  private pending = new Map<string, string>();     // mid -> key, until the browser hands over the track
  private streams = new Map<string, MediaStream>(); // key -> stream
  private audioTx: RTCRtpTransceiver | null = null;
  private videoTx: RTCRtpTransceiver | null = null;
  private screenTx: RTCRtpTransceiver | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private speakerSince = 0;
  private lastTune = 0;
  private micTrack: MediaStreamTrack | null = null;
  private camTrack: MediaStreamTrack | null = null;
  private lossStrikes = 0;
  private tick = 0;
  private retries = 0;
  private downSince = 0;
  private lastRosterOk = 0;
  private v: View = {
    state: 'connecting', error: '', people: [], audio: {}, video: {}, speaking: null, host: false, group: false, max: 2,
    mic: true, cam: false, hand: false, facing: 'user', dataSaver: false, autoSaver: false, micDenied: false, hostMutedMe: false, onStage: false, invited: false, recording: false, screen: {}, sharing: false,
  };

  constructor(private a: Adapter, private wantVideo: boolean, private listen: boolean, private onChange: (v: View) => void) {}

  get view() { return this.v; }
  /** My own microphone, for the class recording. */
  micStream(): MediaStream | null { return this.micTrack ? new MediaStream([this.micTrack]) : null; }
  /** My own shared screen, for the class recording. */
  screenStream(): MediaStream | null { return this.screenTrack ? new MediaStream([this.screenTrack]) : null; }
  /** The track of my own camera. */
  camTrackNow(): MediaStreamTrack | null { return this.camTrack; }
  /** My own camera, for the small picture of myself. */
  camStream(): MediaStream | null { return this.camTrack ? new MediaStream([this.camTrack]) : null; }
  private set(p: Partial<View>) { this.v = { ...this.v, ...p }; if (!this.stopped) this.onChange(this.v); }
  private queue<T>(job: () => Promise<T>): Promise<T> { const run = this.chain.then(job, job); this.chain = run.catch(() => undefined); return run; }

  private post(path: 'publish' | 'pull' | 'renegotiate' | 'close' | 'update', body: object) { return this.a.post(path, body); }

  // ------------------------------------------------------------ start and stop

  async start() {
    this.set({ state: 'connecting' });
    if (!(await this.connect())) return;
    this.timers.push(setInterval(() => void this.refresh(), ROSTER_MS));
    this.timers.push(setInterval(() => void this.ping(), PING_MS));
    this.timers.push(setInterval(() => void this.watch(), 1000));
    void this.refresh();
  }

  /** Joins (or re-joins) the call and sets up sound. Returns false when the call cannot be used. */
  private async connect(): Promise<boolean> {
    // the microphone, camera and connection details are fetched while joining, not one after another
    const servers = warmIce();
    this.micTrack?.stop(); this.camTrack?.stop(); this.micTrack = null; this.camTrack = null;
    const mic = this.listen ? null : this.earlyTrack({ audio: AUDIO }).then(t => {
      if (t) { this.micTrack = t; t.enabled = this.v.mic; }
      return t;
    });
    const cam = this.listen || !this.wantVideo || this.v.dataSaver ? null : this.earlyTrack({ video: this.videoWanted() }).then(t => {
      // my own picture shows at once, while the call is still connecting
      if (t) { this.camTrack = t; this.set({ cam: true }); }
      return t;
    });
    const joined = await this.a.join();
    if (this.stopped) return false;
    if (!joined.ok) {
      const code = joined.error || 'unavailable';
      void mic?.then(t => t?.stop()); void cam?.then(t => t?.stop());
      this.set({ state: code === 'call-removed' ? 'removed' : 'error', error: code });
      return false;
    }
    this.session = joined.session || '';
    this.set({ host: !!joined.host, group: !!joined.group, max: joined.max || 2 });

    const iceServers = await servers;

    this.pulled.clear(); this.pending.clear(); this.streams.clear(); this.audioTx = null; this.videoTx = null; this.screenTx = null; this.screenTrack?.stop(); this.screenTrack = null; this.set({ sharing: false });
    const pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
    this.pc = pc;
    pc.ontrack = e => {
      const key = this.pending.get(e.transceiver.mid || '');
      if (!key) return;
      this.pending.delete(e.transceiver.mid || '');
      this.streams.set(key, new MediaStream([e.track]));
      this.syncStreams();
    };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === 'connected') { this.downSince = 0; this.retries = 0; if (this.v.state !== 'live') this.set({ state: 'live' }); }
      else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') this.downSince = this.downSince || Date.now();
    };

    if (this.listen) { this.set({ mic: false }); return true; }
    await this.openMic(await mic);
    if (this.stopped) return false;
    const early = await cam;
    // not if it was switched off again while connecting
    if (early && this.camTrack === early) await this.setCamera(true, early);
    else if (!cam && this.wantVideo && !this.v.dataSaver) await this.setCamera(true);
    return true;
  }

  /** A microphone or camera opened ahead of the connection; null if refused or no longer wanted. */
  private async earlyTrack(want: MediaStreamConstraints): Promise<MediaStreamTrack | null> {
    try {
      const track = (await navigator.mediaDevices.getUserMedia(want)).getTracks()[0];
      if (this.stopped) { track.stop(); return null; }
      return track;
    } catch { return null; }
  }

  private videoWanted(): MediaTrackConstraints {
    return { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 }, facingMode: this.v.facing };
  }

  private async openMic(ready?: MediaStreamTrack | null) {
    const pc = this.pc!;
    try {
      if (ready === null) throw new Error('refused');
      this.micTrack = ready ?? (await navigator.mediaDevices.getUserMedia({ audio: AUDIO })).getAudioTracks()[0];
      this.micTrack.enabled = this.v.mic;
      this.audioTx = pc.addTransceiver(this.micTrack, { direction: 'sendonly' });
      await this.queue(() => this.publish([{ tx: this.audioTx!, name: 'audio' }]));
      this.set({ micDenied: false });
    } catch {
      // listen-only: the call still works for hearing others
      this.micTrack = null;
      this.set({ micDenied: true, mic: false });
      await this.queue(async () => { /* nothing to publish; pulling will set the connection up */ });
    }
    await this.announce();
  }

  private async publish(list: { tx: RTCRtpTransceiver; name: string }[]) {
    const pc = this.pc!;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const r = await this.post('publish', { sdp: offer.sdp, tracks: list.map(t => ({ mid: t.tx.mid, trackName: t.name })) });
    if (!r.ok || !r.data.sessionDescription) throw new Error('publish-failed');
    await pc.setRemoteDescription(r.data.sessionDescription);
  }

  /** Tells the roll call what this person is sharing right now. */
  private async announce() {
    const tracks: { name: string; kind: string }[] = [];
    if (this.audioTx && this.micTrack) tracks.push({ name: 'audio', kind: 'audio' });
    if (this.screenTx && this.screenTrack) tracks.push({ name: 'screen', kind: 'video' });
    if (this.videoTx && this.camTrack) tracks.push({ name: 'video', kind: 'video' });
    await this.a.announce(tracks);
    await this.pushState();
  }

  private async pushState() {
    await this.a.state(!this.v.mic, this.v.cam, this.v.hand);
  }

  async leave() {
    const wasStopped = this.stopped;
    this.shutdown();
    if (!wasStopped) await this.a.leave();
  }

  private shutdown() {
    this.stopped = true;
    this.timers.forEach(clearInterval); this.timers = [];
    this.micTrack?.stop(); this.camTrack?.stop(); this.screenTrack?.stop();
    this.pc?.close(); this.pc = null;
  }

  // ------------------------------------------------------------ what the person does

  setMic(on: boolean) {
    if (this.v.hostMutedMe) return;
    if (this.micTrack) this.micTrack.enabled = on;
    this.set({ mic: on });
    void this.pushState();
  }

  async setCamera(on: boolean, ready?: MediaStreamTrack) {
    if (!this.pc || this.stopped) return;
    if (on && (this.v.dataSaver || this.v.hostCamOffMe)) return;
    if (!on) {
      this.camTrack?.stop(); this.camTrack = null;
      try { await this.videoTx?.sender.replaceTrack(null); } catch { /* already gone */ }
      this.set({ cam: false });
      await this.announce();
      return;
    }
    try {
      this.camTrack = ready ?? (await navigator.mediaDevices.getUserMedia({ video: this.videoWanted() })).getVideoTracks()[0];
      if (this.videoTx) await this.videoTx.sender.replaceTrack(this.camTrack);
      else {
        const pc = this.pc;
        try {
          this.videoTx = pc.addTransceiver(this.camTrack, { direction: 'sendonly', sendEncodings: [
            { rid: 'q', scaleResolutionDownBy: 4, maxBitrate: 90_000 },
            { rid: 'h', scaleResolutionDownBy: 2, maxBitrate: 300_000 },
            { rid: 'f', maxBitrate: 700_000 },
          ] });
        } catch { this.videoTx = pc.addTransceiver(this.camTrack, { direction: 'sendonly' }); }
        await this.queue(() => this.publish([{ tx: this.videoTx!, name: 'video' }]));
      }
      this.set({ cam: true });
      await this.announce();
    } catch { this.set({ cam: false }); }
  }

  /** Share the screen (computers only). Others receive it as a separate, sharper picture. */
  async setScreen(on: boolean): Promise<boolean> {
    if (!this.pc || this.stopped) return false;
    if (!on) {
      this.screenTrack?.stop(); this.screenTrack = null;
      try { await this.screenTx?.sender.replaceTrack(null); } catch { /* gone */ }
      this.set({ sharing: false });
      await this.announce();
      return true;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 }, width: { max: 1920 } }, audio: false });
      const track = stream.getVideoTracks()[0];
      track.contentHint = 'detail';
      track.onended = () => { void this.setScreen(false); };
      this.screenTrack = track;
      if (this.screenTx) await this.screenTx.sender.replaceTrack(track);
      else {
        this.screenTx = this.pc.addTransceiver(track, { direction: 'sendonly' });
        await this.queue(() => this.publish([{ tx: this.screenTx!, name: 'screen' }]));
      }
      this.set({ sharing: true });
      await this.announce();
      return true;
    } catch { this.screenTrack?.stop(); this.screenTrack = null; this.set({ sharing: false }); return false; }
  }

  /** Phones: swaps between the front and back camera without dropping the call. */
  /**
   * Front camera to back and back again. Many phones refuse to open the second camera while the first
   * is still running, so the old one is stopped first, and brought back if the other cannot be opened.
   */
  async flipCamera() {
    if (!this.v.cam || !this.camTrack || this.stopped || this.flipping) return;
    this.flipping = true;
    const facing = this.v.facing === 'user' ? 'environment' : 'user';
    const size = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } };
    const oldId = this.camTrack.getSettings().deviceId;
    // some phones need a moment after the old camera is released, so one quick second try
    const open = async (video: MediaTrackConstraints) => {
      const get = async () => (await navigator.mediaDevices.getUserMedia({ video: { ...size, ...video } })).getVideoTracks()[0];
      try { return await get(); } catch (e) {
        if ((e as DOMException)?.name === 'NotReadableError' || (e as DOMException)?.name === 'AbortError') { await new Promise(r => setTimeout(r, 350)); return get(); }
        throw e;
      }
    };
    const isNew = (t: MediaStreamTrack) => { const st = t.getSettings(); return !!st.deviceId && st.deviceId !== oldId; };
    this.camTrack.stop();
    let next: MediaStreamTrack | null = null;
    const attempt = async (video: MediaTrackConstraints) => {
      if (next) return;
      try {
        const t = await open(video);
        if (isNew(t)) next = t; else t.stop();
      } catch { /* try the next way */ }
    };
    await attempt({ facingMode: { exact: facing } });
    await attempt({ facingMode: { ideal: facing } });
    if (!next) {
      try {
        // browsers that do not know front from back: pick by the camera's name, else the next one in the list
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId !== oldId);
        const named = cams.filter(d => (facing === 'user' ? /front|user|face/i : /back|rear|environment/i).test(d.label));
        for (const c of [...named, ...cams.filter(d => !named.includes(d))]) { await attempt({ deviceId: { exact: c.deviceId } }); if (next) break; }
      } catch { /* only one camera */ }
    }
    try {
      const flipped = !!next;
      if (!next) next = await open(oldId ? { deviceId: { ideal: oldId } } : { facingMode: this.v.facing });
      if (this.stopped || !this.v.cam) { next.stop(); return; }
      await this.videoTx?.sender.replaceTrack(next);
      this.camTrack = next;
      // a new object each time, so the small self-view picks up the new camera
      this.camRev++;
      this.set({ facing: flipped ? facing : this.v.facing, camRev: this.camRev });
    } catch { this.camTrack = null; this.set({ cam: false }); }
    finally { this.flipping = false; }
  }
  private flipping = false;
  private camRev = 0;

  /** Use a particular microphone. On Android phones this also moves the sound to that earpiece, speaker or headset. */
  async setMicDevice(deviceId: string) {
    if (!this.micTrack || this.stopped) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const next = stream.getAudioTracks()[0];
      next.enabled = this.micTrack.enabled;
      await this.audioTx?.sender.replaceTrack(next);
      this.micTrack.stop(); this.micTrack = next;
    } catch { /* the device went away; the current one stays */ }
  }

  setHand(up: boolean) { this.set({ hand: up }); void this.pushState(); }

  setDataSaver(on: boolean, auto = false) {
    this.set({ dataSaver: on, autoSaver: on && auto });
    if (on && this.v.cam) void this.setCamera(false);
    void this.sync();
  }

  async moderate(user: string, action: 'mute' | 'unmute' | 'remove' | 'lower_hand') {
    await this.a.moderate(user, action);
    void this.refresh();
  }

  async end() { await this.a.end(); this.shutdown(); this.set({ state: 'ended' }); }

  /** Classes: an audience member goes on stage (needs the host's invitation; the database decides). */
  async speak(video: boolean): Promise<boolean> {
    if (!this.pc || this.stopped || !this.a.stage) return false;
    if (!(await this.a.stage())) return false;
    this.listen = false; this.set({ onStage: true, mic: true });
    await this.openMic();
    if (video && !this.v.dataSaver) await this.setCamera(true);
    return true;
  }

  /** Classes: back to the audience. */
  async unspeak() {
    this.micTrack?.stop(); this.micTrack = null; this.camTrack?.stop(); this.camTrack = null;
    try { await this.audioTx?.sender.replaceTrack(null); await this.videoTx?.sender.replaceTrack(null); } catch { /* gone */ }
    if (this.screenTrack) await this.setScreen(false);
    this.listen = true; this.set({ onStage: false, mic: false, cam: false });
    await this.a.unstage?.();
  }

  // ------------------------------------------------------------ the roll call, and who we listen to

  private async refresh() {
    if (this.stopped) return;
    const got = await this.a.roster();
    if (this.stopped) return;
    if (!got.ok) {
      // the call is closed, or this person can no longer be in it
      const silent = !!this.lastRosterOk && Date.now() - this.lastRosterOk > 15_000;
      if (got.closed || silent) { this.shutdown(); this.set({ state: 'ended' }); }
      return;
    }
    this.lastRosterOk = Date.now();
    const people = got.people;
    const me = people.find(p => p.isMe);
    if (got.invited !== undefined && got.invited !== this.v.invited) this.set({ invited: got.invited });
    if (got.recording !== undefined && got.recording !== this.v.recording) this.set({ recording: got.recording });
    if (!me && this.listen) { this.set({ people, onStage: false }); void this.sync(); return; }
    if (!me && this.v.onStage) { await this.unspeak(); this.set({ people }); void this.sync(); return; }
    if (!me) { this.shutdown(); this.set({ state: 'removed' }); return; }
    // a host's mute switches my microphone off, and I cannot undo it
    if (me.hostMuted && this.v.mic) { if (this.micTrack) this.micTrack.enabled = false; this.set({ mic: false }); }
    if (me.hostCamOff && this.v.cam) void this.setCamera(false);
    this.set({ people, hostMutedMe: me.hostMuted, hostCamOffMe: !!me.hostCamOff, host: me.isHost, hand: me.hand, onStage: true });
    void this.sync();
  }

  private async ping() {
    if (this.stopped) return;
    const alive = await this.a.ping();
    if (!alive && !this.stopped) { this.shutdown(); this.set({ state: 'ended' }); }
  }

  /** Works out which sound and pictures to receive, and starts or stops them. */
  private async sync() {
    if (!this.pc || this.stopped) return;
    const want = new Map<string, { user: string; session: string; track: string }>();
    const others = this.v.people.filter(p => !p.isMe && !p.blocked && p.session);
    for (const p of others) {
      if (p.tracks.some(t => t.name === 'audio') && !p.hostMuted) want.set(`${p.session}:audio`, { user: p.id, session: p.session!, track: 'audio' });
    }
    // a shared screen is the content of the class or call, so it stays even in data saver
    for (const p of others) if (p.tracks.some(t => t.name === 'screen')) want.set(`${p.session}:screen`, { user: p.id, session: p.session!, track: 'screen' });
    if (!this.v.dataSaver) {
      // pictures: the loudest speaker first, then whoever has a camera on, up to the limit
      const withCam = others.filter(p => p.tracks.some(t => t.name === 'video'))
        .sort((a, b) => (b.id === this.v.speaking ? 1 : 0) - (a.id === this.v.speaking ? 1 : 0)).slice(0, MAX_VIDEOS);
      for (const p of withCam) want.set(`${p.session}:video`, { user: p.id, session: p.session!, track: 'video' });
    }
    const stale = Array.from(this.pulled.entries()).filter(([k]) => !want.has(k));
    const fresh = Array.from(want.entries()).filter(([k]) => !this.pulled.has(k));
    if (stale.length) await this.queue(() => this.drop(stale));
    if (fresh.length) await this.queue(() => this.take(fresh));
    this.syncStreams();
  }

  private async take(list: [string, { user: string; session: string; track: string }][]) {
    const pc = this.pc; if (!pc) return;
    const base = this.v.people.length <= 4 ? 'h' : 'q';
    for (let i = 0; i < list.length; i += 12) {
      const part = list.slice(i, i + 12);
      const r = await this.post('pull', { tracks: part.map(([, w]) => ({ session: w.session, track: w.track, rid: w.track === 'video' ? (w.user === this.v.speaking ? this.louder(base) : base) : undefined })) });
      if (!r.ok) continue;
      const got = Array.isArray(r.data.tracks) ? r.data.tracks : [];
      for (const t of got) {
        if (t.errorCode || !t.mid) continue;
        const entry = part.find(([, w]) => w.session === t.sessionId && w.track === t.trackName);
        if (!entry) continue;
        this.pulled.set(entry[0], { mid: String(t.mid), user: entry[1].user, track: entry[1].track, rid: entry[1].track === 'video' ? (entry[1].user === this.v.speaking ? this.louder(base) : base) : undefined });
        this.pending.set(String(t.mid), entry[0]);
      }
      await this.answer(r.data);
    }
  }

  private async drop(list: [string, Pulled][]) {
    for (const [key, p] of list) { this.pulled.delete(key); this.streams.delete(key); this.pending.delete(p.mid); }
    const r = await this.post('close', { mids: list.map(([, p]) => p.mid) });
    if (r.ok) await this.answer(r.data);
  }

  private louder(rid: string) { return rid === 'q' ? 'h' : 'f'; }

  /** Gives the active speaker a bigger picture and everyone else the base size. */
  private async retune() {
    const base = this.v.people.length <= 4 ? 'h' : 'q';
    const changes: { mid: string; rid: string; key: string }[] = [];
    for (const [key, p] of Array.from(this.pulled)) {
      if (p.track !== 'video') continue;
      const want = p.user === this.v.speaking ? this.louder(base) : base;
      if (p.rid !== want) changes.push({ mid: p.mid, rid: want, key });
    }
    if (!changes.length) return;
    this.lastTune = Date.now();
    const r = await this.post('update', { items: changes.map(c => ({ mid: c.mid, rid: c.rid })) });
    if (!r.ok) return;
    for (const c of changes) { const p = this.pulled.get(c.key); if (p) p.rid = c.rid; }
    await this.queue(() => this.answer(r.data));
  }

  /** The media server sometimes asks us to renegotiate; answer it. */
  private async answer(data: Record<string, any>) {
    const pc = this.pc;
    if (!pc || !data.requiresImmediateRenegotiation || !data.sessionDescription) return;
    await pc.setRemoteDescription(data.sessionDescription);
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await this.post('renegotiate', { sdp: ans.sdp });
  }

  private syncStreams() {
    const audio: Record<string, MediaStream> = {}, video: Record<string, MediaStream> = {}, screen: Record<string, MediaStream> = {};
    for (const [key, p] of Array.from(this.pulled)) {
      const s = this.streams.get(key);
      if (!s) continue;
      (p.track === 'audio' ? audio : p.track === 'screen' ? screen : video)[p.user] = s;
    }
    this.set({ audio, video, screen });
  }

  // ------------------------------------------------------------ keeping it healthy (once a second)

  private async watch() {
    const pc = this.pc;
    if (!pc || this.stopped) return;
    // who is talking: the loudest incoming sound
    let loud = 0, who: string | null = null;
    for (const r of pc.getReceivers()) {
      if (r.track.kind !== 'audio') continue;
      const level = r.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
      if (level > loud && level > 0.02) {
        loud = level;
        for (const [key, p] of Array.from(this.pulled)) if (p.track === 'audio' && this.streams.get(key)?.getTracks()[0] === r.track) who = p.user;
      }
    }
    if (who !== this.v.speaking) { this.set({ speaking: who }); this.speakerSince = Date.now(); }
    // the person talking gets a sharper picture; everyone else the small one (changes at most every 3 s, after 1.5 s of talking)
    if (this.v.speaking && Date.now() - this.speakerSince > 1500 && Date.now() - this.lastTune > 3000) void this.retune();
    // connection lost for a while: start again
    if (this.downSince && Date.now() - this.downSince > 6000 && this.retries < 8) {
      this.retries++; this.downSince = 0;
      this.set({ state: 'reconnecting' });
      await this.queue(async () => {
        this.micTrack?.stop(); this.camTrack?.stop(); this.pc?.close(); this.pc = null; this.camTrack = null; this.micTrack = null;
        await new Promise(r => setTimeout(r, Math.min(1000 * this.retries, 5000)));
        if (!this.stopped) await this.connect();
      });
    } else if (this.downSince && this.retries >= 8) { this.shutdown(); this.set({ state: 'error', error: 'connection-lost' }); }
    // a poor line: keep sound, drop pictures (every 5 s, twice in a row)
    if (++this.tick % 5 === 0 && !this.v.dataSaver) {
      let lost = 0, got = 0;
      (await pc.getStats()).forEach(s => { if (s.type === 'inbound-rtp') { lost += s.packetsLost || 0; got += s.packetsReceived || 0; } });
      const ratio = lost / Math.max(1, lost + got);
      this.lossStrikes = ratio > 0.12 && got > 200 ? this.lossStrikes + 1 : 0;
      if (this.lossStrikes >= 2) { this.lossStrikes = 0; this.setDataSaver(true, true); }
    }
  }
}
