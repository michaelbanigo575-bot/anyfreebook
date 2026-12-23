'use client';

import { useEffect } from 'react';
import { useTheme } from './ThemeProvider';
import { bookLogoSvg } from '@/lib/brand/bookLogo';

/** Redraws the browser tab icon in the user's theme colours. The static icon stays as the fallback. */
export default function ThemeFavicon() {
  const { currentTheme, customGradient } = useTheme();
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const cs = getComputedStyle(document.documentElement);
      const start = cs.getPropertyValue('--gradient-start').trim();
      const end = cs.getPropertyValue('--gradient-end').trim();
      const hex = /^#[0-9a-f]{6}$/i;
      if (!hex.test(start) || !hex.test(end)) return;
      const svg = bookLogoSvg({ uid: 'fv', start, end, detail: 'mark', zoom: 1.12 });
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-themed]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        link.type = 'image/svg+xml';
        link.setAttribute('sizes', 'any');
        link.setAttribute('data-themed', '1');
        document.head.appendChild(link);
      }
      link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
    });
    return () => cancelAnimationFrame(id);
  }, [currentTheme, customGradient]);
  return null;
}
