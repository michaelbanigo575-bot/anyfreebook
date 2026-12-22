/**
 * ANYFREEBOOK's own stickers and emojis. A message carries only a short code such as
 * "[sticker:welldone]"; the art is drawn on the phone, so nothing extra is downloaded or stored.
 */
export type Eyes = 'open' | 'shut' | 'sleep' | 'star' | 'wink' | 'love';
export type Mouth = 'smile' | 'joy' | 'o' | 'sad' | 'hm' | 'kiss';
export type Extra = 'cap' | 'glass' | 'pencil' | 'bulb' | 'aplus' | 'cup' | 'moon' | 'q' | 'stack' | 'heart' | 'hearts' | 'rose';
export type Tone = 'yellow' | 'green' | 'blue' | 'pink' | 'violet' | 'orange';
export type Sticker = { id: string; label: string; tone: Tone; eyes: Eyes; mouth: Mouth; extras?: readonly Extra[] };
export type StickerKind = 'sticker' | 'emoji';

const art = (id: string, label: string, tone: Tone, eyes: Eyes, mouth: Mouth, ...extras: Extra[]): Sticker => ({ id, label, tone, eyes, mouth, extras });

export const STICKERS: readonly Sticker[] = [
  art('welldone', 'Well done', 'yellow', 'shut', 'joy', 'aplus'),
  art('letsread', 'Let us read', 'green', 'open', 'smile', 'glass', 'stack'),
  art('igetam', 'I get am', 'blue', 'open', 'joy', 'bulb'),
  art('exammode', 'Exam mode', 'violet', 'open', 'hm', 'glass', 'pencil'),
  art('helpme', 'I need help', 'orange', 'open', 'sad', 'q'),
  art('studynight', 'Study night', 'blue', 'open', 'smile', 'moon', 'cup'),
  art('wemadeit', 'We made it', 'pink', 'star', 'joy', 'cap'),
  art('thankyou', 'Thank you', 'pink', 'shut', 'smile', 'heart'),
];

export const LOVE: readonly Sticker[] = [
  art('iloveyou', 'I love you', 'pink', 'love', 'joy', 'hearts'),
  art('missyou', 'I miss you', 'blue', 'open', 'sad', 'heart'),
  art('foryou', 'For you', 'violet', 'shut', 'smile', 'rose'),
  art('mwah', 'Mwah', 'orange', 'wink', 'kiss', 'heart'),
  art('studybae', 'My study partner', 'green', 'love', 'smile', 'stack'),
  art('morninglove', 'Morning, love', 'yellow', 'shut', 'smile', 'cup', 'heart'),
  art('sweetdreams', 'Sweet dreams', 'violet', 'sleep', 'smile', 'moon', 'heart'),
  art('proud', 'Proud of you', 'pink', 'star', 'joy', 'cap', 'heart'),
];

export const EMOJIS: readonly Sticker[] = [
  art('happy', 'Happy', 'yellow', 'shut', 'smile'),
  art('laugh', 'Laughing', 'yellow', 'shut', 'joy'),
  art('wink', 'Wink', 'green', 'wink', 'smile'),
  art('wow', 'Wow', 'orange', 'open', 'o'),
  art('sad', 'Sad', 'blue', 'open', 'sad'),
  art('think', 'Thinking', 'violet', 'open', 'hm'),
  art('nerd', 'Nerd', 'green', 'open', 'smile', 'glass'),
  art('grad', 'Graduate', 'pink', 'shut', 'joy', 'cap'),
  art('idea', 'Idea', 'blue', 'star', 'o', 'bulb'),
  art('topmark', 'Top mark', 'yellow', 'star', 'joy', 'aplus'),
  art('writing', 'Writing', 'violet', 'open', 'smile', 'pencil'),
  art('sleepy', 'Sleepy', 'blue', 'sleep', 'o', 'moon'),
  art('inlove', 'In love', 'pink', 'love', 'joy'),
  art('kiss', 'Kiss', 'orange', 'wink', 'kiss'),
  art('blush', 'Blushing', 'pink', 'shut', 'o'),
  art('love', 'Love', 'violet', 'shut', 'smile', 'heart'),
  art('rose', 'Rose', 'green', 'open', 'smile', 'rose'),
  art('hearts', 'Hearts', 'yellow', 'open', 'joy', 'hearts'),
];

/** Sent before the art changed: still shown, no longer offered. */
const RETIRED: readonly Sticker[] = [
  art('nowahala', 'No wahala', 'green', 'shut', 'smile'),
  art('omo', 'Omo!', 'orange', 'open', 'o'),
  art('goodnight', 'Good night', 'violet', 'sleep', 'smile', 'moon'),
];

export const stickerCode = (kind: StickerKind, id: string) => `[${kind}:${id}]`;

export function parseSticker(body: string | null | undefined): { kind: StickerKind; sticker: Sticker } | null {
  const m = /^\[(sticker|emoji):([a-z]+)\]$/.exec(body ?? '');
  const own = m?.[1] === 'emoji' ? EMOJIS : STICKERS;
  const sticker = m && [...own, ...STICKERS, ...LOVE, ...RETIRED].find(s => s.id === m[2]);
  return sticker ? { kind: m![1] as StickerKind, sticker } : null;
}

/** What lists, quotes and search show in place of the code. */
export function shownText(body: string): string {
  const s = parseSticker(body);
  return s ? `${s.kind === 'sticker' ? 'Sticker' : 'Emoji'} · ${s.sticker.label}` : body;
}

const RECENT = 'afb_recent_stickers';
/** The ones used last come first in the tray. */
export function recentFirst(list: readonly Sticker[]): Sticker[] {
  let ids: string[] = [];
  try { ids = JSON.parse(localStorage.getItem(RECENT) || '[]') as string[]; } catch { /* private mode */ }
  const rank = (s: Sticker) => { const i = ids.indexOf(s.id); return i < 0 ? ids.length : i; };
  return [...list].sort((a, b) => rank(a) - rank(b));
}
export function remember(id: string): void {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT) || '[]') as string[];
    localStorage.setItem(RECENT, JSON.stringify([id, ...ids.filter(x => x !== id)].slice(0, 20)));
  } catch { /* private mode */ }
}
