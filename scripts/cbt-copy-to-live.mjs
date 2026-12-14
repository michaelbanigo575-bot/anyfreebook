// Copies the checked Easy and Medium questions from the TEST project to LIVE.
// Run once, only after 046_cbt.sql has run on live:  node scripts/cbt-copy-to-live.mjs <folder holding the live .env.local>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const env = f => Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_0-9]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]));
const folder = process.argv[2];
if (!folder) throw new Error('Give the folder that holds the live .env.local');

function project(file, ref) {
  const e = env(file);
  if (!e.NEXT_PUBLIC_SUPABASE_URL?.includes(ref)) throw new Error(`${file} is not the expected project`);
  const key = e.SUPABASE_SERVICE_ROLE_KEY;
  return (path, init) => fetch(`${e.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init?.headers } });
}
const test = project('.env.development.local', 'hrtspjkfnhygammhxlzo');
const live = project(join(folder, '.env.local'), 'ichmkzwjaftteyzrbwji');

let copied = 0, there = 0;
for (let from = 0; ; from += 500) {
  const res = await test(`cbt_questions?select=subject,level,topic,question,options,answer,explanation,status&status=eq.live&level=in.(1,2)&order=id&offset=${from}&limit=500`);
  if (!res.ok) throw new Error(`test read ${res.status}`);
  const rows = await res.json();
  for (const row of rows) {
    const put = await live('cbt_questions', { method: 'POST', body: JSON.stringify(row), headers: { Prefer: 'return=minimal' } });
    if (put.ok) copied++;
    else if (put.status === 409) there++;
    else throw new Error(`live write ${put.status}: ${(await put.text()).slice(0, 200)}`);
  }
  if (rows.length < 500) break;
}
console.log(`copied ${copied}, already there ${there}`);
