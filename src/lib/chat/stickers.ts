/**
 * ANYFREEBOOK's own stickers and emojis. A message carries only a short code such as
 * "[sticker:welldone]"; the art is drawn on the phone, so nothing extra is downloaded or stored.
 */
export type Eyes = 'open' | 'shut' | 'sleep' | 'star' | 'wink' | 'love';
export type Mouth = 'smile' | 'joy' | 'o' | 'sad' | 'hm' | 'kiss';
export type Extra = 'cap' | 'glass' | 'pencil' | 'bulb' | 'aplus' | 'cup' | 'moon' | 'q' | 'stack' | 'heart' | 'hearts' | 'rose';
export type Tone = 'yellow' | 'green' | 'blue' | 'pink' | 'violet' | 'orange';
export type Shape = 'egg' | 'blob' | 'orange' | 'cup' | 'frog' | 'star' | 'cat' | 'cloud' | 'heart' | 'bulb';
export type Mood = 'hi' | 'haha' | 'love' | 'sad' | 'wow' | 'hype' | 'pray' | 'food' | 'party' | 'night';
/** A sticker with a `shape` is a mood cartoon with its word written across it; without one it is the little book. */
export type Sticker = { id: string; label: string; tone: Tone; eyes: Eyes; mouth: Mouth; extras?: readonly Extra[]; shape?: Shape; mood?: Mood };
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

const toon = (mood: Mood, id: string, label: string, shape: Shape, eyes: Eyes, mouth: Mouth): Sticker => ({ id, label, tone: 'yellow', eyes, mouth, shape, mood });

export const MOODS: readonly Sticker[] = [
  toon('hi', 'hello', 'Hello', 'egg', 'shut', 'joy'),
  toon('hi', 'hidear', 'Hi dear', 'blob', 'open', 'smile'),
  toon('hi', 'morning', 'Morning', 'cup', 'shut', 'smile'),
  toon('hi', 'howfar', 'How far?', 'frog', 'wink', 'smile'),
  toon('hi', 'welcome', 'Welcome', 'star', 'open', 'joy'),
  toon('hi', 'comeread', 'Come read', 'orange', 'open', 'joy'),
  toon('haha', 'haha', 'Haha', 'cup', 'shut', 'joy'),
  toon('haha', 'dey', 'I dey laugh', 'egg', 'shut', 'joy'),
  toon('haha', 'lol', 'LOL', 'blob', 'shut', 'joy'),
  toon('haha', 'omoo', 'Omo!', 'orange', 'open', 'o'),
  toon('haha', 'gotyou', 'Got you', 'frog', 'wink', 'joy'),
  toon('haha', 'toofunny', 'Too funny', 'star', 'shut', 'joy'),
  toon('love', 'myperson', 'My person', 'blob', 'love', 'smile'),
  toon('love', 'loveyou', 'Love you', 'egg', 'love', 'joy'),
  toon('love', 'sweet', 'Sweet', 'cup', 'shut', 'smile'),
  toon('love', 'kisses', 'Kisses', 'frog', 'wink', 'kiss'),
  toon('love', 'yours', 'All yours', 'orange', 'love', 'smile'),
  toon('love', 'mylove', 'My love', 'star', 'love', 'joy'),
  toon('sad', 'missu', 'Miss you', 'blob', 'open', 'sad'),
  toon('sad', 'sotired', 'So tired', 'cup', 'sleep', 'o'),
  toon('sad', 'sorry', 'Sorry', 'egg', 'open', 'sad'),
  toon('sad', 'helpo', 'Help o', 'frog', 'open', 'sad'),
  toon('sad', 'nothappy', 'Not happy', 'orange', 'open', 'hm'),
  toon('sad', 'goodnite', 'Good night', 'star', 'sleep', 'smile'),
  toon('wow', 'wowza', 'Wow!', 'star', 'star', 'o'),
  toon('wow', 'fullmarks', 'Full marks', 'egg', 'star', 'joy'),
  toon('wow', 'chai', 'Chai!', 'orange', 'open', 'o'),
  toon('wow', 'naso', 'Na so?', 'frog', 'open', 'hm'),
  toon('wow', 'sharp', 'Too sharp', 'blob', 'star', 'joy'),
  toon('wow', 'weldon', 'Weldone', 'cup', 'star', 'joy'),
];

// More of each mood: the same ten cartoons take turns, each with its own face and word.
const SHAPE_LIST: readonly Shape[] = ['cat', 'cloud', 'heart', 'bulb', 'egg', 'blob', 'orange', 'cup', 'frog', 'star'];
const MORE: Record<Mood, { eyes: readonly Eyes[]; mouth: readonly Mouth[]; words: readonly string[] }> = {
  hi: { eyes: ['shut', 'open', 'wink'], mouth: ['joy', 'smile'], words: ['Good day', 'How body?', 'Long time', 'Hey you', 'E kaaro', 'Sannu', 'Nnoo', 'Bawo ni', 'Wassup', 'Am here', 'Come online', 'Bye bye'] },
  haha: { eyes: ['shut', 'wink'], mouth: ['joy'], words: ['Lmao', 'I die', 'Stop am', 'You funny', 'Hehehe', 'Abeg stop', 'See gobe', 'Crying', 'Weak', 'No be small'] },
  love: { eyes: ['love', 'shut', 'wink'], mouth: ['smile', 'kiss', 'joy'], words: ['I dey for you', 'Ife mi', 'Nkem', 'Babe', 'Hug me', 'Only you', 'My heart', 'Cutie', 'Thinking of u', 'Be mine', 'Ololufe', 'Forever'] },
  sad: { eyes: ['open', 'sleep'], mouth: ['sad', 'hm'], words: ['I am tired', 'E pain me', 'Why na', 'No vex', 'Forgive me', 'Lonely', 'Sick o', 'Broke', 'Stressed', 'E no easy'] },
  wow: { eyes: ['star', 'open'], mouth: ['o', 'joy'], words: ['Ehen!', 'Big one', 'Serious?', 'Gbam!', 'Correct', 'Mad o', 'No way', 'Legend', 'Top class', 'Sweet one'] },
  hype: { eyes: ['star', 'open', 'wink'], mouth: ['joy', 'smile'], words: ['We move', 'You got this', 'Study time', 'No sleep', 'Focus', 'Read am', 'A1 loading', 'Exam ready', 'CBT king', 'Pass mark', 'Distinction', 'Go again', 'Carry on', 'I go pass', 'Scholar', 'First class'] },
  pray: { eyes: ['shut'], mouth: ['smile'], words: ['Amen', 'God abeg', 'Insha Allah', 'Praying', 'Blessings', 'Thank God', 'All the best', 'God dey', 'Success', 'By grace'] },
  food: { eyes: ['shut', 'love', 'open'], mouth: ['joy', 'o', 'smile'], words: ['Food time', 'Jollof', 'Am hungry', 'Chop first', 'Garri time', 'Suya', 'Send food', 'Indomie', 'Puff puff', 'Zobo'] },
  party: { eyes: ['star', 'shut', 'wink'], mouth: ['joy'], words: ['Congrats', 'Happy bday', 'Turn up', 'We outside', 'Cheers', 'Winner', 'Graduate', 'Owambe', 'TGIF', 'Weekend', 'Xmas time', 'New year'] },
  night: { eyes: ['sleep', 'shut'], mouth: ['smile', 'o'], words: ['Sleep well', 'Zzz', 'Nighty', 'Dream big', 'Odaro', 'Rest now', 'Tomorrow', 'Bed time'] },
};
const EXTRA_MOODS: Sticker[] = (Object.keys(MORE) as Mood[]).flatMap((mood, m) => MORE[mood].words.map((word, i) => {
  const set = MORE[mood];
  return toon(mood, 'm' + mood + word.toLowerCase().replace(/[^a-z]/g, ''), word, SHAPE_LIST[(i + m) % SHAPE_LIST.length], set.eyes[i % set.eyes.length], set.mouth[i % set.mouth.length]);
}));
export const ALL_MOODS: readonly Sticker[] = [...MOODS, ...EXTRA_MOODS];

/** The first book stickers, offered again with the Study set. */
export const CLASSICS: readonly Sticker[] = [
  art('nowahala', 'No wahala', 'green', 'shut', 'smile'),
  art('omo', 'Omo!', 'orange', 'open', 'o'),
  art('goodnight', 'Good night', 'violet', 'sleep', 'smile', 'moon'),
];

export const stickerCode = (kind: StickerKind, id: string) => `[${kind}:${id}]`;

export function parseSticker(body: string | null | undefined): { kind: StickerKind; sticker: Sticker } | null {
  const m = /^\[(sticker|emoji):([a-z]+)\]$/.exec(body ?? '');
  const own = m?.[1] === 'emoji' ? EMOJIS : STICKERS;
  const sticker = m && [...own, ...STICKERS, ...LOVE, ...ALL_MOODS, ...CLASSICS].find(s => s.id === m[2]);
  return sticker ? { kind: m![1] as StickerKind, sticker } : null;
}

/** What lists, quotes and search show in place of the code. */
export function shownText(body: string): string {
  const s = parseSticker(body);
  return s ? `${s.kind === 'sticker' ? 'Sticker' : 'Emoji'} · ${s.sticker.label}` : body;
}

const RECENT = 'afb_recent_stickers';
const RECENT_EMOJI = 'afb_recent_emoji';
export function recentEmojis(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_EMOJI) || '[]') as string[]; } catch { return []; }
}
export function rememberEmoji(e: string): void {
  try { localStorage.setItem(RECENT_EMOJI, JSON.stringify([e, ...recentEmojis().filter(x => x !== e)].slice(0, 32))); } catch { /* private mode */ }
}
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
