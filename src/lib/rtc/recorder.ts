'use client';

/**
 * Records the class in the host's browser: whatever is on show (a shared screen if there is one, otherwise the host's
 * camera) drawn onto a small canvas, plus everything heard, mixed into one sound track.
 * 720p at a low rate keeps an hour to about 220 MB. It is kept in memory until the class stops, so it is best done on a computer.
 * The picture is drawn by a timer inside a Worker, because a normal timer slows to once a second when the host switches to another window.
 */
export const MAX_RECORD_SECONDS = 2 * 3600;
const W = 1280, H = 720, FPS = 15;

export function recorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || null;
}

export class ClassRecorder {
  private ctx: AudioContext;
  private dest: MediaStreamAudioDestinationNode;
  private sources = new Map<string, MediaStreamAudioSourceNode>();
  private rec: MediaRecorder;
  private chunks: Blob[] = [];
  private started = 0;
  private canvas = document.createElement('canvas');
  private video = document.createElement('video');
  private timer: Worker | null = null;
  readonly mime: string;

  constructor(mime: string) {
    this.mime = mime;
    this.canvas.width = W; this.canvas.height = H;
    this.video.muted = true; this.video.playsInline = true;
    this.ctx = new AudioContext();
    this.dest = this.ctx.createMediaStreamDestination();
    const stream = new MediaStream([...this.canvas.captureStream(FPS).getVideoTracks(), ...this.dest.stream.getAudioTracks()]);
    this.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 500_000, audioBitsPerSecond: 48_000 });
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.paint();
  }

  /** What is on show now: a shared screen, the host's camera, or nothing (a dark frame). */
  setVideo(stream: MediaStream | null) {
    this.video.srcObject = stream;
    if (stream) void this.video.play().catch(() => undefined);
  }

  private paint = () => {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.fillStyle = '#0b0f16'; g.fillRect(0, 0, W, H);
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    if (this.video.srcObject && vw && vh) {
      const k = Math.min(W / vw, H / vh);
      g.drawImage(this.video, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k);
    }
  };

  /** Keeps the mix in step with who can be heard right now (keys are people). */
  setAudio(streams: Record<string, MediaStream>) {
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

  start() {
    this.started = Date.now();
    try {
      const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.round(1000 / FPS)})`], { type: 'text/javascript' }));
      this.timer = new Worker(url);
      this.timer.onmessage = this.paint;
      URL.revokeObjectURL(url);
    } catch { this.timer = null; }
    if (!this.timer) setInterval(this.paint, Math.round(1000 / FPS));
    this.rec.start(5000);
  }

  get seconds() { return this.started ? Math.round((Date.now() - this.started) / 1000) : 0; }

  stop(): Promise<{ blob: Blob; seconds: number }> {
    return new Promise(resolve => {
      this.timer?.terminate(); this.timer = null;
      const done = () => {
        const blob = new Blob(this.chunks, { type: this.mime.split(';')[0] });
        const seconds = this.seconds;
        this.sources.forEach(n => n.disconnect()); this.sources.clear();
        void this.ctx.close().catch(() => undefined);
        this.video.srcObject = null;
        this.chunks = [];
        resolve({ blob, seconds });
      };
      if (this.rec.state === 'inactive') { done(); return; }
      this.rec.onstop = done;
      this.rec.stop();
    });
  }
}
