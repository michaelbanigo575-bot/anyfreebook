// Turns the unpacked Open English WordNet JSON release into small files in public/dict.
// Run by hand:  node scripts/build-dictionary.mjs <folder with entries-*.json and the synset files>
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('Give the folder of the unpacked release');
const load = f => JSON.parse(readFileSync(join(src, f), 'utf8'));
const files = readdirSync(src).filter(f => f.endsWith('.json'));
const synsets = {};
for (const f of files.filter(f => /^(noun|verb|adj|adv)\./.test(f))) Object.assign(synsets, load(f));
const KIND = { n: 'noun', v: 'verb', a: 'adjective', s: 'adjective', r: 'adverb' };
const out = new Map();
for (const f of files.filter(f => f.startsWith('entries-'))) {
  for (const [word, kinds] of Object.entries(load(f))) {
    const w = word.toLowerCase();
    if (!/^[a-z]/.test(w)) continue;
    const id = w.slice(0, 2).replace(/[^a-z]/g, '_');
    for (const [k, v] of Object.entries(kinds)) {
      for (const sense of (v.sense ?? []).slice(0, 3)) {
        const meaning = synsets[sense.synset]?.definition?.[0];
        if (meaning) out.set(id, [...(out.get(id) ?? []), [w, KIND[k[0]] ?? k, meaning]]);
      }
    }
  }
}
if (!out.size) throw new Error('Nothing found: is this the JSON release?');
mkdirSync('public/dict', { recursive: true });
for (const [id, list] of out) writeFileSync(`public/dict/${id}.json`, JSON.stringify(list));
writeFileSync('public/dict/index.json', JSON.stringify({ source: 'Open English WordNet', licence: 'CC BY 4.0', files: out.size }));
console.log(out.size, 'files written');
