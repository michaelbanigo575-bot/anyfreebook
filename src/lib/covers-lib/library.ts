/** The cover library: original designs drawn from numbers and the book's own title, no AI and no downloads. */
export const COVER_SETS = [
  { name: '✨ Living', about: 'Moving art made from your title' },
  { name: '🎓 Academic', about: 'Textbooks, notes, past questions' },
  { name: '🪘 African patterns', about: 'Woven and geometric designs' },
  { name: '📖 Story', about: 'Novels and short stories' },
  { name: '🌸 Poetry', about: 'Soft and quiet' },
  { name: '💼 Business', about: 'Money, career, self-help' },
  { name: '🕊 Faith', about: 'Devotionals and reflections' },
  { name: '🧸 Children', about: 'Bright and playful' },
  { name: '🔬 Science', about: 'Health, tech, research' },
] as const;

export interface CoverPick { k: number; i: number }

/** The set that suits a book's category and kind. */
export function setFor(category: string, publicationType: string): number {
  if (publicationType === 'poetry' || category === 'Poetry') return 4;
  if (publicationType === 'story' || category === 'Fiction' || category === 'Biography') return 3;
  if (publicationType === 'lecture_note' || publicationType === 'journal' || category === 'Education') return 1;
  if (category === 'Business' || category === 'Self-Help') return 5;
  if (category === 'Sciences' || category === 'Medicine' || category === 'Technology') return 8;
  return 0;
}

const clean = (v: string) => v.replace(/[<>&"']/g, '');

function wrap(text: string, width: number, most: number): string[] {
  const lines = [''];
  for (const word of clean(text).split(/\s+/).filter(Boolean)) {
    const n = lines.length - 1;
    if (lines[n] && (lines[n] + ' ' + word).length > width) lines.push(word);
    else lines[n] = (lines[n] + ' ' + word).trim();
  }
  const cut = lines.slice(0, most).map(l => (l.length > width + 3 ? l.slice(0, width + 2) + '…' : l));
  if (lines.length > most) cut[most - 1] += '…';
  return cut;
}

export function coverSvg({ k, i }: CoverPick, title: string, author: string): string {
  let h = (k * 131 + i * 977 + 7) >>> 0;
  // the moving covers take their art from the title, so two books do not look alike
  if (k === 0) for (const ch of title) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const r = () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296;
  const hue = [r() * 360, 215 + r() * 30, 15 + r() * 35, r() * 360, 300 + r() * 60, 200 + r() * 25, 35 + r() * 20, r() * 360, 165 + r() * 50][k] ?? 200;
  const light = k === 4 || k === 7;
  const bg = `hsl(${hue} ${k === 7 ? 85 : 50}% ${light ? 88 : k === 6 ? 22 : 15}%)`;
  const a = `hsl(${(hue + [0, 200, 25, 160, 0, 190, 10, 150, 40][k]) % 360} 80% ${light ? 52 : 60}%)`;
  const ink = light ? '#1c1917' : '#ffffff';
  let s = '';
  if (k === 0) for (let n = 0; n < 7; n++) s += `<circle class="o" style="animation-delay:-${n}s" cx="${r() * 200}" cy="${95 + r() * 185}" r="${14 + r() * 50}" fill="hsl(${(hue + r() * 100) % 360} 75% ${42 + r() * 28}%)" opacity=".55"/>`;
  if (k === 1) { s = `<rect x="10" y="10" width="180" height="280" fill="none" stroke="${a}" stroke-width="3"/>`; for (let n = 0; n < 5; n++) s += `<rect x="28" y="${160 + n * 18}" width="${60 + r() * 80}" height="5" fill="${a}" opacity=".7"/>`; }
  if (k === 2) for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
    const X = x * 34, Y = 130 + y * 34, v = (x + y + i) % 3;
    s += v === 0 ? `<path d="M${X} ${Y + 34}l17-34 17 34z" fill="${a}"/>` : v === 1 ? `<rect x="${X + 6}" y="${Y + 6}" width="22" height="22" fill="#fbbf24" transform="rotate(45 ${X + 17} ${Y + 17})"/>` : `<path d="M${X} ${Y + 8}h34M${X} ${Y + 17}h34M${X} ${Y + 26}h34" stroke="#fff7ed" stroke-width="3"/>`;
  }
  if (k === 3) s = `<circle cx="${50 + r() * 100}" cy="${160 + r() * 30}" r="${28 + r() * 22}" fill="${a}"/><path d="M0 240q60-${30 + r() * 40} 110-10t90-20v90H0z" fill="#000" opacity=".55"/>`;
  if (k === 4) for (let n = 0; n < 7; n++) { const x = 40 + r() * 120, y = 160 + r() * 90; s += `<path d="M${x} ${y}q18-26 0-44-18 18 0 44z" fill="${a}" opacity=".55" transform="rotate(${r() * 360} ${x} ${y})"/>`; }
  if (k === 5) for (let n = 0; n < 5; n++) { const tall = 20 + n * (12 + i * 2); s += `<rect x="${22 + n * 33}" y="${255 - tall}" width="24" height="${tall}" fill="${a}" opacity="${0.4 + n * 0.15}"/>`; }
  if (k === 6) { for (let n = 0; n < 14; n++) { const g = Math.PI + (n * Math.PI) / 13; s += `<line x1="100" y1="240" x2="${100 + Math.cos(g) * 130}" y2="${240 + Math.sin(g) * 130}" stroke="${a}" stroke-width="${1 + (i % 3)}"/>`; } s += `<circle cx="100" cy="240" r="34" fill="${a}"/>`; }
  if (k === 7) for (let n = 0; n < 9; n++) { const x = 15 + r() * 150, y = 130 + r() * 110, c = `hsl(${r() * 360} 85% 55%)`; s += n % 2 ? `<circle cx="${x}" cy="${y}" r="${10 + r() * 18}" fill="${c}"/>` : `<rect x="${x}" y="${y}" width="28" height="28" rx="8" fill="${c}"/>`; }
  if (k === 8) {
    const p: number[][] = [];
    for (let n = 0; n < 7; n++) p.push([20 + r() * 160, 130 + r() * 120]);
    p.forEach((q, n) => { const z = p[(n + 1 + (i % 3)) % 7]; s += `<line x1="${q[0]}" y1="${q[1]}" x2="${z[0]}" y2="${z[1]}" stroke="${a}"/><circle cx="${q[0]}" cy="${q[1]}" r="${5 + r() * 7}" fill="${a}"/>`; });
  }
  const font = k === 5 || k === 7 ? 'sans-serif' : 'serif';
  const lines = wrap(title || 'Untitled', 13, 4).map((l, n) => `<text x="18" y="${44 + n * 27}">${l}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="600" height="900"><rect width="200" height="300" fill="${bg}"/>${s}<g fill="${ink}" font-family="${font}" font-weight="700" font-size="22">${lines}<text x="18" y="286" font-size="12">${clean(author).slice(0, 30)}</text></g></svg>`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('picture')); img.src = src; });
}

async function toJpeg(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.86));
  if (!blob) throw new Error('picture');
  return new File([blob], name, { type: 'image/jpeg' });
}

/** A library design as a picture that can be uploaded like any cover. */
export async function coverFile(pick: CoverPick, title: string, author: string): Promise<File> {
  const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(coverSvg(pick, title, author)));
  const canvas = document.createElement('canvas');
  canvas.width = 600; canvas.height = 900;
  canvas.getContext('2d')!.drawImage(img, 0, 0, 600, 900);
  return toJpeg(canvas, 'cover.jpg');
}

/** The part of someone's own picture that shows in the book shape. x and y run from 0 to 1. */
export async function fitFile(src: string, zoom: number, x: number, y: number): Promise<File> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = 600; canvas.height = 900;
  const scale = Math.max(600 / img.width, 900 / img.height) * zoom;
  const w = img.width * scale, hgt = img.height * scale;
  canvas.getContext('2d')!.drawImage(img, -(w - 600) * x, -(hgt - 900) * y, w, hgt);
  return toJpeg(canvas, 'cover.jpg');
}

/** A tall picture for a WhatsApp status: "I just published a book". */
export async function launchCard(cover: File, title: string, link: string): Promise<File> {
  const url = URL.createObjectURL(cover);
  const img = await loadImage(url).finally(() => setTimeout(() => URL.revokeObjectURL(url), 1000));
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1920;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#111827'; c.fillRect(0, 0, 1080, 1920);
  c.fillStyle = '#ffffff'; c.textAlign = 'center';
  c.font = '600 64px sans-serif'; c.fillText('I just published a book 🎉', 540, 240);
  c.drawImage(img, 240, 360, 600, 900);
  c.font = '700 56px serif'; c.fillText(title.slice(0, 32), 540, 1400, 960);
  c.font = '500 46px sans-serif'; c.fillText('Read it free on ANYFREEBOOK', 540, 1500);
  c.fillStyle = '#fbbf24'; c.font = '400 34px sans-serif'; c.fillText(link.replace('https://', ''), 540, 1600, 1000);
  return toJpeg(canvas, 'my-book.jpg');
}
