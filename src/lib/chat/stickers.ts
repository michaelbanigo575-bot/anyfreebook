/**
 * ANYFREEBOOK's own stickers and emojis. A message carries only a short code such as
 * "[sticker:welldone]"; the art is drawn on the phone, so nothing extra is downloaded or stored.
 */
export type Face = 'smile' | 'joy' | 'sad' | 'wow' | 'calm' | 'think';
export type Sticker = { id: string; label: string; face: Face; color: string };
export type StickerKind = 'sticker' | 'emoji';

export const STICKERS: readonly Sticker[] = [
  { id: 'welldone', label: 'Well done', face: 'joy', color: '#FFE45C' },
  { id: 'igetam', label: 'I get am', face: 'smile', color: '#9BE7B4' },
  { id: 'helpme', label: 'Help me', face: 'sad', color: '#A9CBFF' },
  { id: 'thankyou', label: 'Thank you', face: 'calm', color: '#FFC2D1' },
  { id: 'nowahala', label: 'No wahala', face: 'calm', color: '#A8E9E9' },
  { id: 'exammode', label: 'Exam mode', face: 'think', color: '#D4C6FF' },
  { id: 'omo', label: 'Omo!', face: 'wow', color: '#FFB4A6' },
  { id: 'goodnight', label: 'Good night', face: 'calm', color: '#B9C2F5' },
];

export const stickerCode = (kind: StickerKind, id: string) => `[${kind}:${id}]`;

export function parseSticker(body: string | null | undefined): { kind: StickerKind; sticker: Sticker } | null {
  const m = /^\[(sticker|emoji):([a-z]+)\]$/.exec(body ?? '');
  const sticker = m && STICKERS.find(s => s.id === m[2]);
  return sticker ? { kind: m![1] as StickerKind, sticker } : null;
}

/** What lists, quotes and search show in place of the code. */
export function shownText(body: string): string {
  const s = parseSticker(body);
  return s ? `${s.kind === 'sticker' ? 'Sticker' : 'Emoji'} · ${s.sticker.label}` : body;
}

const RECENT = 'afb_recent_stickers';
/** The ones used last come first in the tray. */
export function recentFirst(): Sticker[] {
  let ids: string[] = [];
  try { ids = JSON.parse(localStorage.getItem(RECENT) || '[]') as string[]; } catch { /* private mode */ }
  const rank = (s: Sticker) => { const i = ids.indexOf(s.id); return i < 0 ? ids.length : i; };
  return [...STICKERS].sort((a, b) => rank(a) - rank(b));
}
export function remember(id: string): void {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT) || '[]') as string[];
    localStorage.setItem(RECENT, JSON.stringify([id, ...ids.filter(x => x !== id)].slice(0, 8)));
  } catch { /* private mode */ }
}
