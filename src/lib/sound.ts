/** Small, clean sounds made on the spot (no files to download). Quiet by design; every call is safe to ignore if sound is unavailable. */
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const C = W.AudioContext || W.webkitAudioContext;
    if (!C) return null;
    ctx = ctx || new C();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx.state === 'closed' ? null : ctx;
  } catch { return null; }
}
function tone(c: AudioContext, freq: number, at: number, len: number, peak: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(c.destination);
  o.start(at); o.stop(at + len + 0.05);
}
/** A soft pop for a heart. */
export function pop() {
  const c = audio(); if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.08);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.15);
}
/** A chime for an honour: more notes for higher tiers (1 to 4). */
export function chime(tier: number) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.02;
  const notes = [659.25, 830.61, 987.77, 1318.51].slice(0, Math.max(2, Math.min(4, tier + 1)));
  notes.forEach((f, i) => { tone(c, f, t + i * 0.13, 1.1 + i * 0.1, 0.09); tone(c, f * 2, t + i * 0.13, 0.7, 0.025); });
}
