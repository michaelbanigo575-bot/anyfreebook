import { CallEngine, type View } from './engine';
import { classAdapter } from './classAdapter';

/**
 * The class you are in lives here, not inside the class page, so it keeps running when you
 * go to another page (a small window shows it) and stops only when you leave or the class ends.
 */
export interface ClassSession {
  classroomId: string; code: string; title: string; isHost: boolean; href: string;
  engine: CallEngine; view: View | null;
  /** The class page is on screen (so no small window is needed). */
  attached: boolean;
}
type Meta = Pick<ClassSession, 'classroomId' | 'code' | 'title' | 'isHost' | 'href'>;

let live: ClassSession | null = null;
let snap: ClassSession | null = null;
const subs = new Set<() => void>();
const publish = () => { snap = live ? { ...live } : null; subs.forEach(f => f()); };

export const getSession = () => snap;
export function subscribeSession(cb: () => void) { subs.add(cb); return () => { subs.delete(cb); }; }

/** Enter a class, or pick up the one already running. */
export function openSession(meta: Meta): ClassSession {
  if (live && live.classroomId === meta.classroomId) { live.attached = true; Object.assign(live, meta); publish(); return snap!; }
  closeSession();
  const s: ClassSession = { ...meta, engine: undefined as unknown as CallEngine, view: null, attached: true };
  s.engine = new CallEngine(classAdapter(meta.classroomId), false, true, v => { if (live === s) { s.view = v; publish(); } });
  live = s;
  void s.engine.start().then(() => { if (live === s && meta.isHost && !s.engine.view.state.match(/error|ended|removed/)) void s.engine.speak(true); });
  publish();
  return snap!;
}
/** The class page went away: keep the class running in the small window. */
export function detachSession() { if (live) { live.attached = false; publish(); } }
/** Really leave. */
export function closeSession() {
  if (!live) return;
  const e = live.engine; live = null; publish();
  void e.leave();
}
export const sessionFor = (classroomId: string) => (live && live.classroomId === classroomId ? live : null);
