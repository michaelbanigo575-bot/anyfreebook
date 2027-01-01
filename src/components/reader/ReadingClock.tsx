'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';

const EVENT = 'afb:page';
const WORDS_PER_PAGE = 300;

/** The PDF and book readers say which page is on screen. */
export function announcePage(page: number, total: number) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { page, total } }));
}

/**
 * Tells the server about every 10 seconds which page is on screen; the server does the timing.
 * Typed (non-file) works have no pages, so 300 words count as one, across all chapters.
 * Nothing is sent when the tab is hidden, nobody has touched the screen for 2 minutes, the reader
 * is signed out, or the switch is off.
 */
export function ReadingClock({ slug, paged, wordsBefore = 0, words, totalWords }: { slug: string; paged: boolean; wordsBefore?: number; words: number; totalWords: number }) {
  useEffect(() => {
    const sb = createClient();
    let shown: { page: number; total: number } | null = null;
    let touched = Date.now();
    let timer: ReturnType<typeof setInterval> | null = null;
    let off = false;

    const current = () => {
      if (paged) return shown;
      // a hidden copy of the page can stay behind after loading, so take the one on screen
      const box = [...document.querySelectorAll('#text')].find(el => el.getBoundingClientRect().height > 0);
      if (!box || !words) return null;
      const r = box.getBoundingClientRect();
      const middle = window.innerHeight / 2;
      if (r.top > middle || r.bottom < middle) return null;
      const word = wordsBefore + ((middle - r.top) / r.height) * words;
      const total = Math.max(1, Math.ceil(totalWords / WORDS_PER_PAGE));
      return { page: Math.min(total, Math.floor(word / WORDS_PER_PAGE) + 1), total };
    };

    const ping = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - touched > 120_000) return;
      const now = current();
      if (!now) return;
      const { error } = await sb.rpc('reading_ping', { p_slug: slug, p_page: now.page, p_pages: now.total });
      if (error && timer) clearInterval(timer);
    };

    const onPage = (e: Event) => { shown = (e as CustomEvent<{ page: number; total: number }>).detail; touched = Date.now(); };
    const onTouch = () => { touched = Date.now(); };
    const kinds = ['pointerdown', 'keydown', 'scroll', 'touchmove'] as const;
    window.addEventListener(EVENT, onPage);
    kinds.forEach(k => window.addEventListener(k, onTouch, { passive: true }));

    (async () => {
      const [{ data: sw }, { data: auth }] = await Promise.all([
        sb.from('feature_switches').select('is_on').eq('key', 'reading_clock').maybeSingle(),
        sb.auth.getSession(),
      ]);
      if (off || !sw?.is_on || !auth.session) return;
      void ping();
      timer = setInterval(ping, 10_000);
    })();

    return () => {
      off = true;
      if (timer) clearInterval(timer);
      window.removeEventListener(EVENT, onPage);
      kinds.forEach(k => window.removeEventListener(k, onTouch));
    };
  }, [slug, paged, wordsBefore, words, totalWords]);

  return null;
}
