/**
 * Writes the SVG masters in design/ from the logo generator (default blue-ocean look).
 *   node scripts/make-logo-masters.mjs && node scripts/generate-icons.mjs
 * Needs Node 22.6+ (it imports the TypeScript logo file directly).
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bookLogoSvg } from '../src/lib/brand/bookLogo.ts';

const design = join(dirname(fileURLToPath(import.meta.url)), '..', 'design');
const px = (svg) => svg.replace('width="100%" height="100%"', 'width="1024" height="1024"');
writeFileSync(join(design, 'icon.svg'), px(bookLogoSvg({ uid: 'i', preset: 'ocean', zoom: 0.95 })));
// maskable: full-bleed, book kept inside the central 80% safe circle
writeFileSync(join(design, 'icon-maskable.svg'), px(bookLogoSvg({ uid: 'm', preset: 'ocean', bleed: true, zoom: 0.8 })));
// favicon: simplified, bigger book so it reads at 16px
writeFileSync(join(design, 'favicon.svg'), px(bookLogoSvg({ uid: 'f', preset: 'ocean', detail: 'mark', zoom: 1.05 })));
console.log('masters written');
