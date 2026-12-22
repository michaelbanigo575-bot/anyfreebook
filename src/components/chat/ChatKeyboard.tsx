'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_MOODS, CLASSICS, EMOJIS, LOVE, STICKERS, recentEmojis, recentFirst, remember, rememberEmoji, stickerCode, type Mood, type Sticker } from '@/lib/chat/stickers';
import { SECTIONS, findEmojis } from '@/lib/chat/emojiSet';
import { BookFace, Toon } from './Stickers';
import { Alive, emojiEffect } from './Alive';
import { ActingEmoji } from './ActingEmoji';

const FONT_ID = 'noto-emoji-font';
export const EMOJI_FONT = "'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
/** Google's emoji font, fetched only when the keyboard or a large emoji is first shown. */
export function useEmojiFont() {
  useEffect(() => {
    if (document.getElementById(FONT_ID)) return;
    const link = document.createElement('link');
    link.id = FONT_ID; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&display=swap';
    document.head.appendChild(link);
  }, []);
}

/** One to three emojis sent on their own. */
export function BigEmoji({ text, play }: { text: string; play?: boolean }) {
  useEmojiFont();
  const parts = [...new Intl.Segmenter().segment(text.trim())].map(p => p.segment);
  return (
    <p className="leading-tight" style={{ fontSize: 46, fontFamily: EMOJI_FONT }}>
      {!play ? text : parts.map((e, i) => <ActingEmoji key={i} emoji={e} fallback={<Alive id={`${i}${text}`} effect={emojiEffect(e)} play>{e}</Alive>} />)}
    </p>
  );
}

const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
// a hand or a person on their own can take a skin tone; joined emojis are left as they are
const takesTone = (e: string) => /^\p{Emoji_Modifier_Base}\uFE0F?$/u.test(e);
type StickerSet = Mood | 'study' | 'booklove' | 'faces';
const CHIPS: { id: StickerSet; label: string }[] = [
  { id: 'study', label: '📚 Study' }, { id: 'booklove', label: '💕 Romance' }, { id: 'faces', label: '📖 Book faces' },
  { id: 'hi', label: '👋 Hi' }, { id: 'haha', label: '😂 Haha' }, { id: 'love', label: '❤️ Love' }, { id: 'sad', label: '😢 Sad' }, { id: 'wow', label: '😮 Wow' }, { id: 'hype', label: '💪 Hype' }, { id: 'pray', label: '🙏 Pray' }, { id: 'food', label: '🍲 Food' }, { id: 'party', label: '🎉 Party' }, { id: 'night', label: '🌙 Night' },
];
const TAB_ICONS = [{ id: 'recents', name: 'Recents', icon: '🕘' }, ...SECTIONS];

export function ChatKeyboard({ onEmoji, onSticker, onDelete }: { onEmoji: (e: string) => void; onSticker: (code: string) => void; onDelete: () => void }) {
  useEmojiFont();
  const [mode, setMode] = useState<'emoji' | 'sticker'>('emoji');
  const [search, setSearch] = useState<string | null>(null);
  const [mood, setMood] = useState<StickerSet>('study');
  const [recents] = useState(recentEmojis);
  const [books] = useState(() => ({ study: recentFirst([...STICKERS, ...CLASSICS]), booklove: recentFirst(LOVE), faces: recentFirst(EMOJIS) }));
  const [active, setActive] = useState('recents');
  const [toneFor, setToneFor] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(hold.current), []);

  const pick = (e: string) => { rememberEmoji(e); setToneFor(null); onEmoji(e); };
  const grid = (list: readonly string[]) => (
    <div className="grid grid-cols-8">
      {list.map(e => (
        <button key={e} type="button" aria-label={e}
          onPointerDown={() => { held.current = false; if (takesTone(e)) hold.current = setTimeout(() => { held.current = true; setToneFor(e); }, 400); }}
          onPointerUp={() => clearTimeout(hold.current)} onPointerLeave={() => clearTimeout(hold.current)} onPointerCancel={() => clearTimeout(hold.current)}
          onContextMenu={ev => ev.preventDefault()}
          onClick={() => { if (!held.current) pick(e); held.current = false; }}
          className="flex h-11 select-none items-center justify-center leading-none transition-transform active:scale-75"
          style={{ fontSize: 'clamp(32px, 9.6vw, 38px)', fontFamily: EMOJI_FONT }}>{e}</button>
      ))}
    </div>
  );
  const sections = useMemo(() => [{ id: 'recents', name: 'Recents', list: recents }, ...SECTIONS].filter(s => s.list.length), [recents]);
  const found = search ? findEmojis(search) : null;
  const stickers: readonly Sticker[] = mood === 'study' || mood === 'booklove' || mood === 'faces' ? books[mood] : ALL_MOODS.filter(s => s.mood === mood);

  const jump = (id: string) => {
    setSearch(null); setActive(id);
    requestAnimationFrame(() => { const el = scroller.current?.querySelector<HTMLElement>(`[data-section="${id}"]`); if (scroller.current) scroller.current.scrollTop = el ? el.offsetTop : 0; });
  };
  const onScroll = () => {
    const box = scroller.current; if (!box || mode !== 'emoji') return;
    let now = sections[0]?.id ?? 'recents';
    box.querySelectorAll<HTMLElement>('[data-section]').forEach(el => { if (el.offsetTop <= box.scrollTop + 24) now = el.dataset.section!; });
    setActive(now);
  };
  const icon = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]';
  return (
    <div className="sheet-pop -mx-3 mt-2 flex flex-col rounded-t-2xl bg-[var(--surface)]" style={{ height: 'min(46vh, 420px)' }}>
      <div className="flex items-center justify-between px-2 pt-2">
        <button type="button" aria-label="Search emojis" aria-pressed={search !== null} onClick={() => { setMode('emoji'); setSearch(s => (s === null ? '' : null)); }} className={`${icon} text-[20px]`}>🔍</button>
        <div className="flex overflow-hidden rounded-full border border-[var(--border)]">
          {(['emoji', 'sticker'] as const).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} aria-label={m === 'emoji' ? 'Emojis' : 'Stickers'} onClick={() => { setMode(m); setSearch(null); setToneFor(null); if (scroller.current) scroller.current.scrollTop = 0; }}
              className={`min-h-[36px] w-20 text-[13px] font-semibold ${mode === m ? 'bg-[var(--bg-secondary)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
              {m === 'emoji' ? 'Emojis' : 'Stickers'}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Delete" onClick={onDelete} className={`${icon} text-[22px]`}>⌫</button>
      </div>
      {search !== null && (
        <input autoFocus value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
          aria-label="Search emojis" placeholder="Search: love, book, party" className="mx-3 mt-2 rounded-full border-0 bg-[var(--bg-secondary)] px-4 py-2 text-[16px] text-[var(--text)]" />
      )}
      {mode === 'sticker' && (
        <div className="flex shrink-0 gap-2 overflow-x-auto px-3 pt-2">
          {CHIPS.map(c => (
            <button key={c.id} type="button" aria-pressed={mood === c.id} onClick={() => setMood(c.id)}
              className={`min-h-[36px] shrink-0 rounded-full border border-[var(--border)] px-3 text-[13px] font-semibold ${mood === c.id ? 'bg-[var(--bg-secondary)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{c.label}</button>
          ))}
        </div>
      )}
      {toneFor && (
        <div role="group" aria-label="Skin tone" className="mx-3 mt-2 flex justify-between rounded-full bg-[var(--bg-secondary)] px-2">
          {TONES.map(t => { const e = t ? toneFor.replace('\uFE0F', '') + t : toneFor; return <button key={t} type="button" aria-label={e} onClick={() => pick(e)} className="h-11 w-11 text-[30px]" style={{ fontFamily: EMOJI_FONT }}>{e}</button>; })}
        </div>
      )}
      <div ref={scroller} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-1">
        {mode === 'sticker' ? (
          <div className="grid grid-cols-4 justify-items-center gap-y-2 pt-2 sm:grid-cols-5">
            {stickers.map(s => (
              <button key={s.id} type="button" aria-label={s.label} onClick={() => { remember(s.id); onSticker(stickerCode(mood === 'faces' ? 'emoji' : 'sticker', s.id)); }} className="flex flex-col items-center transition-transform active:scale-90">
                {s.shape ? <Toon sticker={s} size={80} /> : <BookFace sticker={s} size={76} />}
                {!s.shape && mood !== 'faces' && <span className="text-[11px] text-[var(--text-muted)]">{s.label}</span>}
              </button>
            ))}
          </div>
        ) : found ? (
          found.length ? grid(found) : <p className="p-4 text-center text-sm text-[var(--text-muted)]">No match. Try “love” or “book”.</p>
        ) : (
          sections.map(s => (
            // sections off the screen are not drawn until scrolled to, which keeps cheap phones smooth
            <section key={s.id} data-section={s.id} style={{ contentVisibility: 'auto', containIntrinsicSize: `auto ${Math.ceil(s.list.length / 8) * 44 + 32}px` }}>
              <h3 className="px-2 py-2 text-[13px] font-semibold text-[var(--text-muted)]">{s.name}</h3>
              {grid(s.list)}
            </section>
          ))
        )}
      </div>
      {mode === 'emoji' && (
        <div className="flex shrink-0 justify-between px-1 py-1">
          {TAB_ICONS.map(t => (
            <button key={t.id} type="button" aria-label={t.name} aria-pressed={active === t.id} onClick={() => jump(t.id)}
              className={`flex h-9 w-9 items-center justify-center rounded-full text-[18px] ${active === t.id ? 'bg-[var(--bg-secondary)]' : 'opacity-60 grayscale'}`}>{t.icon}</button>
          ))}
        </div>
      )}
    </div>
  );
}
