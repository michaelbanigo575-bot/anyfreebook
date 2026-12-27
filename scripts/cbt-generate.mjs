// Writes CBT practice questions, checks each by solving it blind, and adds them to the TEST project.
// Uses fal (FAL_KEY in .env.development.local) when there is one, otherwise Gemini.
// Run by hand:  node scripts/cbt-generate.mjs [--subjects=Maths,Physics] [--per-level=100] [--dry]
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';

const TEST_REF = 'hrtspjkfnhygammhxlzo';
const env = f => (existsSync(f) ? Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_0-9]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim().replace(/^["']|["']$/g, '')])) : {});
const dev = env('.env.development.local');
const gemini = process.env.GEMINI_API_KEY || dev.GEMINI_API_KEY || env('.env.local').GEMINI_API_KEY;
const url = dev.NEXT_PUBLIC_SUPABASE_URL, key = dev.SUPABASE_SERVICE_ROLE_KEY;
const arg = n => process.argv.find(a => a.startsWith(`--${n}=`))?.split('=')[1];
const dry = process.argv.includes('--dry');
const fal = process.argv.includes('--gemini') ? undefined : process.env.FAL_KEY || dev.FAL_KEY; // --gemini: use Google AI even when a fal key exists
if (!fal && !gemini) throw new Error('No FAL_KEY or GEMINI_API_KEY');
if (!dry && !(url?.includes(TEST_REF) && key)) throw new Error('.env.development.local must point at the TEST project');

const TOPICS = {
  English: ['concord', 'tenses', 'synonyms', 'antonyms', 'idioms and phrasal verbs', 'prepositions', 'sentence interpretation', 'spelling and word choice', 'stress and sounds'],
  Maths: ['number bases and fractions', 'indices, logarithms and surds', 'algebra and equations', 'geometry and mensuration', 'trigonometry', 'statistics', 'probability', 'sequences', 'sets'],
  Physics: ['motion', 'forces', 'work, energy and power', 'heat', 'waves and sound', 'light', 'electricity', 'magnetism', 'atomic physics'],
  Biology: ['cells', 'nutrition', 'transport', 'respiration and excretion', 'reproduction', 'genetics', 'ecology', 'evolution', 'classification'],
  Economics: ['basic concepts', 'demand and supply', 'elasticity', 'production and costs', 'market structures', 'money and banking', 'national income', 'public finance', 'international trade'],
  Chemistry: ['particles and atomic structure', 'bonding', 'gas laws', 'moles and stoichiometry', 'acids, bases and salts', 'redox and electrolysis', 'rates and equilibrium', 'organic chemistry', 'metals and non-metals'],
  Computer: ['hardware', 'software', 'number systems', 'algorithms and programming', 'networks', 'databases', 'security', 'internet', 'history of computing'],
  Agriculture: ['soil', 'crop production', 'animal husbandry', 'farm tools and machinery', 'pests and diseases', 'agricultural economics', 'forestry', 'fisheries', 'genetics and breeding'],
  Literature: ['literary terms', 'figures of speech', 'poetry forms', 'drama', 'prose', 'African oral literature', 'public-domain classics', 'narrative technique', 'tone and theme'],
  Government: ['basic concepts', 'constitutions', 'arms of government', 'electoral systems', 'political parties', 'public administration', 'Nigerian political history', 'federalism', 'international organisations'],
  Commerce: ['trade', 'aids to trade', 'business organisations', 'banking and finance', 'insurance', 'transport', 'marketing', 'stock exchange', 'consumer protection'],
  'Further Maths': ['polynomials', 'matrices', 'differentiation', 'integration', 'vectors', 'mechanics', 'permutations and combinations', 'coordinate geometry', 'complex numbers'],
  Geography: ['the earth and maps', 'rocks and landforms', 'weather and climate', 'vegetation', 'population', 'settlement', 'economic activities', 'Nigeria', 'Africa'],
  'Fine Art': ['elements of art', 'principles of design', 'drawing and painting', 'sculpture', 'ceramics', 'textiles', 'Nigerian traditional art', 'art history', 'graphics'],
  Maritime: ['parts and types of ships', 'seamanship', 'navigation basics', 'safety at sea', 'marine engines', 'international maritime law', 'weather and tides', 'ports and shipping'],
};
const PILOT = ['English', 'Maths', 'Physics', 'Biology', 'Economics'];
const LEVEL = { 1: 'easy: recall and one-step questions', 2: 'medium: the standard of a Nigerian university entrance exam', 3: 'hard: multi-step reasoning and application, still within the senior secondary syllabus' };

const WRITERS = ['gemini-flash-lite-latest', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const CHECKERS = ['gemini-flash-latest', 'gemini-flash-latest'];
const pause = ms => new Promise(r => setTimeout(r, ms));
// through fal: a cheap model writes, a stronger one from another company checks (USD per million tokens)
const PRICE = { 'anthropic/claude-haiku-5.5': [0.1, 0.5], 'google/gemini-3.8-flash': [0.83, 4.13], 'deepseek/deepseek-v4-flash': [0.09, 0.18] };
const [FAL_WRITER, STRONG, CHEAP] = Object.keys(PRICE);
let checker = STRONG; // set per subject
const cap = Number(process.argv.find(a => a.startsWith('--max-spend='))?.split('=')[1] || 0.5); // dollars, per run
let spent = 0;
async function askFal(system, user, model, timeout) {
  for (let turn = 0; turn < 3; turn++) {
    if (spent >= cap) { console.log(`Stopped: spending limit $${cap} reached`); process.exit(0); }
    try {
      const res = await fetch('https://fal.run/openrouter/router/openai/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Key ${fal}` }, signal: AbortSignal.timeout(timeout),
        body: JSON.stringify({ model, temperature: model === FAL_WRITER ? 0.7 : 0, max_tokens: 16000, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      });
      if ([401, 402, 403].includes(res.status)) { console.log(`Stopped: fal refused (${res.status}): ${(await res.text()).slice(0, 200)}`); process.exit(1); }
      if (!res.ok) throw new Error(`fal ${res.status} ${(await res.text()).slice(0, 120)}`);
      const data = await res.json();
      const u = data.usage ?? {};
      spent += u.cost ?? ((u.prompt_tokens ?? 0) * PRICE[model][0] + (u.completion_tokens ?? 0) * PRICE[model][1]) / 1e6;
      const text = data.choices[0].message.content;
      return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    } catch (e) { console.warn(' ', model, e.message.slice(0, 160)); await pause(5_000); }
  }
  return null;
}
let limited = 0; // usage-limit replies in a row
async function ask(system, user, models = WRITERS, timeout = 90_000) {
  if (fal) return askFal(system, user, models === CHECKERS ? checker : FAL_WRITER, timeout);
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemini }, signal: AbortSignal.timeout(timeout),
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.7, responseMimeType: 'application/json', maxOutputTokens: 16384 } }),
      });
      if (!res.ok) { if (res.status === 429) {
          // the live site's AI uses the same key: stop rather than keep knocking
          if (++limited >= 3) { console.log('Stopped: the AI usage limit was reached. Run again later; full levels are skipped.'); process.exit(0); }
          await pause(60_000);
        } throw new Error(`Gemini ${res.status}`); }
      limited = 0;
      const data = await res.json();
      return JSON.parse(data.candidates[0].content.parts.map(p => p.text || '').join(''));
    } catch (e) { console.warn(' ', model, e.message.slice(0, 80)); await pause(5_000); }
  }
  return null;
}

const words = s => new Set(s.toLowerCase().match(/[\p{L}\p{N}²³√π]+/gu) ?? []);
const near = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1) > 0.8; };
const rest = (path, init) => fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init?.headers } });

// Solved again without the key, by the stronger model, five at a time (bigger batches time out).
// true = agreed, false = disagreed or doubtful, null = the checker never answered.
async function check(list) {
  const out = [];
  for (let at = 0; at < list.length; at += 5) {
    const part = list.slice(at, at + 5);
    let solved = null;
    for (let turn = 0; turn < 3 && solved?.solutions?.length !== part.length; turn++) {
      if (turn) await pause(20_000 * turn);
      solved = await ask(
        'Solve each question yourself, step by step, and check the result. Do not assume a question is sound: if it is ambiguous, wrongly written, or none or more than one option is correct, answer -1. Reply with strict JSON, one entry per question in order: {"solutions":[{"working":"","answer":0}]}',
        JSON.stringify(part.map(q => ({ question: q.question, options: q.options }))), CHECKERS, 180_000);
    }
    out.push(...part.map((q, i) => (solved?.solutions?.length === part.length ? solved.solutions[i].answer === q.answer : null)));
  }
  return out;
}

// --recheck: gives every held (draft) question another turn
async function recheck() {
  const res = await rest('cbt_questions?select=id,question,options,answer&status=eq.draft&order=id&limit=1000');
  const drafts = await res.json();
  let passed = 0, failed = 0, unchecked = 0;
  for (let at = 0; at < drafts.length; at += 5) {
    const part = drafts.slice(at, at + 5), verdicts = await check(part);
    for (const [i, q] of part.entries()) {
      if (verdicts[i] === null) unchecked++;
      else if (!verdicts[i]) failed++;
      else if ((await rest(`cbt_questions?id=eq.${q.id}&status=eq.draft`, { method: 'PATCH', body: JSON.stringify({ status: 'live' }) })).ok) passed++;
    }
    console.log(`recheck ${Math.min(at + 5, drafts.length)}/${drafts.length}: ${passed} passed, ${failed} rejected, ${unchecked} not checked`);
  }
}

async function save(rows) {
  for (const row of rows) {
    const res = await rest('cbt_questions', { method: 'POST', body: JSON.stringify(row), headers: { Prefer: 'return=minimal' } });
    if (!res.ok && res.status !== 409) console.warn('  not saved:', res.status);
  }
}

async function fill(subject, level, want) {
  let have = [];
  if (!dry) {
    const res = await rest(`cbt_questions?select=question,options&subject=eq.${encodeURIComponent(subject)}&limit=5000`);
    if (!res.ok) throw new Error(`Cannot read the test table (${res.status}). Has add-cbt-to-test.sql been run?`);
    have = await res.json();
  }
  if (!dry) {
    const res = await rest(`cbt_questions?select=id&status=eq.live&level=eq.${level}&subject=eq.${encodeURIComponent(subject)}`);
    want -= (await res.json()).length;
    if (want <= 0) return { kept: [], held: [] };
  }
  const seen = have.map(q => words(q.question + ' ' + q.options.join(' ')));
  const kept = [], held = [];
  for (let round = 0; kept.length < want && round < Math.ceil(want / 8) + 4; round++) {
    const topic = TOPICS[subject][round % TOPICS[subject].length];
    const made = await ask(
      'You write original multiple-choice practice questions. Never copy or paraphrase WAEC, JAMB, NECO or textbook questions, and never quote copyrighted works. Plain text only: write powers and roots with symbols such as x², √. No diagrams, no "see the figure". Write a number base in words, as in "34 in base five", never with subscripts. Reply with strict JSON.',
      `Write 15 ${subject} questions on "${topic}". Difficulty: ${LEVEL[level]}. Mix recall, understanding and calculation or application. Each has 4 different options with exactly one correct. "answer" is its 0-based index, spread across positions. "explanation": 1-2 sentences.\nJSON: {"questions":[{"question":"","options":["","","",""],"answer":0,"explanation":""}]}`);
    const shaped = (made?.questions ?? []).filter(q => typeof q.question === 'string' && q.question.length >= 8 && Array.isArray(q.options) && q.options.length === 4 && new Set(q.options.map(o => String(o).trim().toLowerCase())).size === 4 && [0, 1, 2, 3].includes(q.answer) && q.explanation);
    if (!shaped.length) continue;
    const verdicts = await check(shaped);
    const from = [kept.length, held.length];
    shaped.forEach((q, i) => {
      const w = words(q.question + ' ' + q.options.join(' '));
      if (kept.length >= want || seen.some(s => near(s, w))) return;
      seen.push(w);
      const row = { subject, level, topic, question: q.question.trim(), options: q.options.map(o => String(o).trim()), answer: q.answer, explanation: String(q.explanation).trim() };
      if (verdicts[i]) kept.push(row);
      else held.push({ ...row, status: 'draft' });
    });
    if (!dry) await save([...kept.slice(from[0]).map(q => ({ ...q, status: 'live' })), ...held.slice(from[1])]);
    await pause(fal ? 500 : 20_000);
  }
  return { kept, held };
}

if (process.argv.includes('--recheck')) { await recheck(); process.exit(0); }
const subjects = arg('subjects')?.split(',') ?? PILOT;
const perLevel = Number(arg('per-level') || 34);
mkdirSync('.cbt', { recursive: true });
for (const subject of subjects) {
  if (!TOPICS[subject]) { console.log(subject, ': no topic list'); continue; }
  // wrong keys are likeliest in maths, so only maths pays for the strong checker
  checker = /Maths/.test(subject) ? STRONG : CHEAP;
  for (const level of (arg('levels') || '1,2').split(',').map(Number)) {
    const { kept, held } = await fill(subject, level, perLevel);
    writeFileSync(`.cbt/${subject.replace(/ /g, '-')}-${level}.json`, JSON.stringify({ kept, held }, null, 1)); // for your sample check
    console.log(`${subject} level ${level}: ${kept.length} passed, ${held.length} held back${fal ? ` (spent so far $${spent.toFixed(3)})` : ''}`);
  }
}
