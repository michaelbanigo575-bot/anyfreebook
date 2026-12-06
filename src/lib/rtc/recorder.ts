'use client';

/**
 * Records the class in the host's browser: the host's camera (if on) plus everything heard, mixed into one track.
 * Pictures are 360p at a low rate, so an hour is about 200 MB; with the camera off it is about 25 MB.
 * Kept in memory until the class stops, so it is best done on a computer.
 */
export const MAX_RECORD_SECONDS = 3 * 3600;

export function recorderMime(video: boolean): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const list = video
    ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return list.find(t => MediaRecorder.isTypeSupported(t)) || null;
}

export class ClassRecorder {
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private sources = new Map<string, MediaStreamAudioSourceNode>();
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private started = 0;
  readonly mime: string;
  readonly hasVideo: boolean;

  constructor(video: MediaStreamTrack | null, mime: string) {
    this.mime = mime; this.hasVideo = !!video;
    this.ctx = new AudioContext();
    this.dest = this.ctx.createMediaStreamDestination();
    const tracks = [...this.dest.stream.getAudioTracks(), ...(video ? [video] : [])];
    this.rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 450_000, audioBitsPerSecond: 48_000 });
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
  }

  /** Keeps the mix in step with who can be heard right now (keys are people). */
  setAudio(streams: Record<string, MediaStream>) {
    if (!this.ctx || !this.dest) return;
    for (const [key, node] of Array.from(this.sources)) {
      if (!streams[key]) { node.disconnect(); this.sources.delete(key); }
    }
    for (const [key, s] of Object.entries(streams)) {
      if (this.sources.has(key) || !s.getAudioTracks().length) continue;
      const node = this.ctx.createMediaStreamSource(s);
      node.connect(this.dest);
      this.sources.set(key, node);
    }
  }

  start() { this.started = Date.now(); this.rec?.start(5000); }
  get seconds() { return this.started ? Math.round((Date.now() - this.started) / 1000) : 0; }

  stop(): Promise<{ blob: Blob; seconds: number }> {
    return new Promise(resolve => {
      const done = () => {
        const blob = new Blob(this.chunks, { type: this.mime.split(';')[0] });
        const seconds = this.seconds;
        this.sources.forEach(n => n.disconnect()); this.sources.clear();
        void this.ctx?.close().catch(() => undefined);
        this.chunks = [];
        resolve({ blob, seconds });
      };
      if (!this.rec || this.rec.state === 'inactive') { done(); return; }
      this.rec.onstop = done;
      this.rec.stop();
    });
  }
}
