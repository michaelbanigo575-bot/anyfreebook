/**
 * The ANYFREEBOOK logo: a hardcover book with pages mid-flip, as one SVG string.
 *
 * Colours come from the user's theme. Pass `start` and `end` as CSS values
 * (default `var(--gradient-start)` / `var(--gradient-end)`) and the background,
 * glow, waves, pages and cover repaint when the theme changes. The paper, gold
 * foil and wine ribbon are fixed, so it is always the same book.
 * Pass hex values (or `preset: 'ocean'`) for pictures that cannot follow a theme.
 */
export interface BookLogoOptions {
  /** unique prefix for ids, so several logos can share one page */
  uid: string;
  /** theme gradient start / end, any CSS colour; hex values are mixed in JS */
  start?: string;
  end?: string;
  /** fixed default blue-ocean look, for installed icons */
  preset?: 'ocean';
  /** 0 = flipped all to the left, 1 = all to the right (0.5 = mid flip) */
  spread?: number;
  /** +1 flipping right, -1 flipping back, 0 at rest: bends the page tops */
  dir?: number;
  /** full = every detail; mark = small sizes (fewer pages, no text or waves) */
  detail?: 'full' | 'mark';
  /** adds the CSS hooks for floating, glow and the swaying ribbon */
  animated?: boolean;
  /** draw the rounded tile background */
  tile?: boolean;
  /** extra scale of the book inside the tile (1 = normal) */
  zoom?: number;
  /** icons for adaptive masks: full-bleed square instead of rounded tile */
  bleed?: boolean;
}

const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
const hx = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (p: number) => Math.min(Math.max(p, 0), 1);
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** t = 0 gives a, t = 1 gives b */
export function mix(a: string, b: string, t: number): string {
  if (isHex(a) && isHex(b)) {
    const A = hx(a), B = hx(b);
    return '#' + A.map((v, k) => Math.round(lerp(v, B[k], t)).toString(16).padStart(2, '0')).join('');
  }
  return `color-mix(in srgb, ${a} ${Math.round((1 - t) * 100)}%, ${b})`;
}
const dark = (c: string, k: number) => mix(c, '#000000', k);
const light = (c: string, k: number) => mix(c, '#ffffff', k);

interface Palette { pages: string[]; bg: string[]; cover: string[]; glow: string; wave: string }
function palette(o: BookLogoOptions): Palette {
  if (o.preset === 'ocean') {
    return { pages: ['#1A6DF5', '#4F7BFA', '#7B5CFA', '#14B8A6', '#5BB8E8'], bg: ['#2F86FF', '#1457D9', '#0A1F4A'], cover: ['#1D3F7C', '#0F2A5E', '#050F26'], glow: '#8AD0F2', wave: '#5BB8E8' };
  }
  const s = o.start ?? 'var(--gradient-start)', e = o.end ?? 'var(--gradient-end)';
  const m = (t: number) => mix(s, e, t);
  return {
    pages: [s, m(0.33), m(0.66), e, light(e, 0.4)],
    bg: [dark(s, 0.34), dark(m(0.5), 0.66), dark(e, 0.88)],
    cover: [dark(s, 0.62), dark(s, 0.78), dark(s, 0.92)],
    glow: light(s, 0.25),
    wave: s,
  };
}
function ramp(p: string[], t: number) {
  const x = clamp(t) * (p.length - 1), i = Math.min(Math.floor(x), p.length - 2);
  return mix(p[i], p[i + 1], x - i);
}

function pages(o: BookLogoOptions, pal: Palette, text: boolean) {
  const n = o.detail === 'mark' ? 7 : 13, sp = o.spread ?? 0.5, dir = o.dir ?? 0, spread = 0.62;
  let defs = '', svg = '';
  for (let i = 0; i < n; i++) {
    const p = clamp(sp * (1 + spread) - (i / (n - 1)) * spread), t = ease(p);
    const x = lerp(176, 848, t), l = Math.sin(Math.PI * t);
    const tt = ease(clamp(p - 0.11 * dir)), xt = lerp(176, 848, tt), lt2 = Math.sin(Math.PI * tt);
    const mx = (512 + (x + xt) / 2) / 2;
    const top = [xt, 350 - 210 * lt2], bot = [x, 744 - 150 * l];
    const base = ramp(pal.pages, i / (n - 1));
    const cy0 = 210 - 150 * lt2, cy1 = 750 - 80 * l;
    defs += `<linearGradient id="${o.uid}f${i}" gradientUnits="userSpaceOnUse" x1="512" y1="0" x2="${x.toFixed(1)}" y2="0"><stop offset="0" style="stop-color:${dark(base, 0.28)}"/><stop offset=".35" style="stop-color:${base}"/><stop offset=".82" style="stop-color:${light(base, 0.5)}"/><stop offset="1" style="stop-color:${light(base, 0.7)}"/></linearGradient>`;
    const d = `M512 832L512 466Q${mx.toFixed(1)} ${cy0.toFixed(1)} ${top[0].toFixed(1)} ${top[1].toFixed(1)}L${bot[0].toFixed(1)} ${bot[1].toFixed(1)}Q${mx.toFixed(1)} ${cy1.toFixed(1)} 512 832Z`;
    svg += `<path d="${d}" fill="#041031" fill-opacity="${(0.1 + 0.2 * l).toFixed(2)}" transform="translate(${x > 512 ? -9 : 9} 6)" filter="url(#${o.uid}bs)"/><path d="${d}" fill="url(#${o.uid}f${i})" fill-opacity="${(0.95 + 0.05 * l).toFixed(2)}"/>`;
    if (text) for (let k = 1; k <= 6; k++) {
      const f = k / 7, y0 = lerp(466, 832, f), y1 = lerp(top[1], bot[1], f), cy = lerp(cy0, cy1, f);
      svg += `<path d="M${(512 + (x - 512) * 0.16).toFixed(1)} ${(y0 + (cy - y0) * 0.08).toFixed(1)}Q${mx.toFixed(1)} ${cy.toFixed(1)} ${(512 + (x - 512) * 0.86).toFixed(1)} ${y1.toFixed(1)}" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".32"/>`;
    }
    svg += `<path d="M${top[0].toFixed(1)} ${top[1].toFixed(1)}L${bot[0].toFixed(1)} ${bot[1].toFixed(1)}" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-opacity="${(0.55 + 0.45 * l).toFixed(2)}"/>`;
  }
  return { defs, svg };
}

/** Just the page group, for animation: swap this in place each frame. */
export function bookLogoPages(o: BookLogoOptions) {
  return pages(o, palette(o), o.detail !== 'mark');
}

export function bookLogoSvg(o: BookLogoOptions): string {
  const u = o.uid, pal = palette(o), full = o.detail !== 'mark', anim = !!o.animated;
  const z = o.zoom ?? 1.03;
  let defs = `<linearGradient id="${u}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:${pal.bg[0]}"/><stop offset=".5" style="stop-color:${pal.bg[1]}"/><stop offset="1" style="stop-color:${pal.bg[2]}"/></linearGradient>
<radialGradient id="${u}gw" cx=".5" cy=".55" r=".55"><stop offset="0" style="stop-color:${pal.glow};stop-opacity:.6"/><stop offset="1" style="stop-color:${pal.glow};stop-opacity:0"/></radialGradient>
<radialGradient id="${u}gl" cx=".25" cy=".1" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="${u}cv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:${pal.cover[0]}"/><stop offset=".5" style="stop-color:${pal.cover[1]}"/><stop offset="1" style="stop-color:${pal.cover[2]}"/></linearGradient>
<linearGradient id="${u}pl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".72" stop-color="#EEF5FF"/><stop offset="1" stop-color="#A9BEE8"/></linearGradient>
<linearGradient id="${u}pr" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".72" stop-color="#E8F1FF"/><stop offset="1" stop-color="#9FB6E4"/></linearGradient>
<linearGradient id="${u}rb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5c0f2a"/><stop offset=".45" stop-color="#8a1c3f"/><stop offset="1" stop-color="#5c0f2a"/></linearGradient>
<filter id="${u}bl"><feGaussianBlur stdDeviation="16"/></filter><filter id="${u}bs"><feGaussianBlur stdDeviation="5"/></filter>
<clipPath id="${u}k"><rect width="1024" height="1024" rx="${o.bleed ? 0 : 224}"/></clipPath>`;
  const pg = pages(o, pal, full);

  let book = `<ellipse cx="512" cy="912" rx="390" ry="40" fill="#000" fill-opacity=".5" filter="url(#${u}bl)"/>`;
  book += anim ? '<g class="afb-bob">' : '<g>';
  book += `<path d="M512 898L120 828V418L148 411V792L512 860 876 792V411L904 418V828Z" fill="url(#${u}cv)"/><path d="M148 411V792L512 860V898L120 828V418Z" fill="#000" fill-opacity=".18"/><path d="M512 898L120 828M512 898L904 828" stroke="#000" stroke-opacity=".4" stroke-width="3" fill="none"/>`;
  book += `<path d="M150 792L512 860 874 792" stroke="#f2d27d" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M134 424V815M890 424V815" stroke="#f2d27d" stroke-width="3" opacity=".75"/>`;
  if (full) book += `<path d="M162 780L512 845 862 780" stroke="#f2d27d" stroke-width="2" opacity=".55" fill="none"/>`;
  book += `<path d="M512 832Q340 826 170 768V404Q340 422 512 466Z" fill="url(#${u}pl)"/><path d="M512 832Q684 826 854 768V404Q684 422 512 466Z" fill="url(#${u}pr)"/>`;
  if (full) {
    for (let i = 1; i <= 6; i++) { const q = i * 6; book += `<path d="M512 ${832 + q}Q340 ${826 + q} 170 ${768 + q}M512 ${832 + q}Q684 ${826 + q} 854 ${768 + q}" stroke="${i % 2 ? '#93B2E8' : '#C7D8F5'}" stroke-width="2.6" fill="none"/>`; }
    const rows = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], len = [0.9, 0.95, 0.8, 0.92, 0.7, 0.95, 0.88, 0.8, 0.55];
    const sy = (sg: number, f: number, s: number) => [512 + sg * 342 * s, lerp(466 - 62 * s, 832 - 64 * s, f)];
    rows.forEach((f, i) => [-1, 1].forEach((sg, k) => {
      const a = sy(sg, f, 0.14), b = sy(sg, f, 0.14 + 0.78 * len[(i + k * 4) % 9]);
      book += `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}" stroke="#2A549B" stroke-width="5.5" stroke-linecap="round" opacity=".55"/>`;
    }));
  }
  book += `<g id="${u}fp">${pg.svg}</g>`;
  book += `<path d="M512 834L512 464" stroke="#fff" stroke-width="11" stroke-linecap="round"/><path d="M512 834L512 464" stroke="#000" stroke-opacity=".15" stroke-width="3" transform="translate(7 0)"/>`;
  let rib = `<path d="M484 828L540 828L548 936Q550 968 546 996L512 962L478 996Q474 968 476 936Z" fill="url(#${u}rb)"/>`;
  if (full) {
    for (let y = 842; y < 990; y += 6) rib += `<path d="M${478 + (y > 930 ? 0 : 4)} ${y}H${546 - (y > 930 ? 0 : 4)}" stroke="#000" stroke-opacity=".10" stroke-width="1.6"/>`;
    rib += `<path d="M492 834L489 940M532 834L535 940" stroke="#f2d27d" stroke-width="2.4" stroke-dasharray="7 6" opacity=".65" fill="none"/>`;
  }
  rib += `<path d="M484 828L540 828" stroke="#000" stroke-opacity=".3" stroke-width="5"/>`;
  book += anim ? `<g class="afb-rb">${rib}</g>` : rib;
  book += '</g>';

  const waves = full
    ? `<path d="M0 860Q170 810 340 860T680 860T1024 850V1024H0Z" style="fill:${pal.wave}" fill-opacity=".18"/><path d="M0 920Q200 880 400 925T800 915T1024 905V1024H0Z" style="fill:${pal.glow}" fill-opacity=".13"/>`
    : '';
  const tile = o.tile === false ? '' : `<rect width="1024" height="1024" fill="url(#${u}bg)"/><circle cx="512" cy="560" r="470" fill="url(#${u}gw)"${anim ? ' class="afb-glow"' : ''}/>${waves}`;
  const over = o.tile === false ? '' : `<rect width="1024" height="1024" fill="url(#${u}gl)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="100%" height="100%" role="img" aria-label="ANYFREEBOOK"><defs>${defs}</defs><defs id="${u}fd">${pg.defs}</defs><g clip-path="url(#${u}k)">${tile}<g transform="translate(512 580) scale(${z}) translate(-512 -580)">${book}</g>${over}</g></svg>`;
}

/** Position of the flip loop at time ms: [spread, direction]. 8 second loop. */
export function flipAt(ms: number, period = 8000): [number, number] {
  const ph = (ms % period) / period;
  if (ph < 0.12) return [0, 0];
  if (ph < 0.45) return [(ph - 0.12) / 0.33, 1];
  if (ph < 0.57) return [1, 0];
  if (ph < 0.9) return [1 - (ph - 0.57) / 0.33, -1];
  return [0, 0];
}
