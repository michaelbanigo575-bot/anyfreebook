'use client';

import { AiStudio, type Send } from '@/components/ai/AiStudio';
import type { DocSend } from '@/components/ai/LongDoc';
import type { Visual } from '@/lib/ai/longDoc';

const VISUALS: Visual[] = [
  { kind: 'flow', title: 'How it spreads', steps: ['Mosquito bites an infected person', 'Parasite grows in the mosquito', 'It bites someone else'] },
  { kind: 'bar', title: 'Cases by ward (example)', labels: ['North', 'South', 'East'], values: [40, 25, 10], unit: '', fromMaterial: false },
  { kind: 'pie', title: 'Net use', labels: ['Uses a net', 'No net'], values: [60, 40], unit: '%', fromMaterial: true },
  { kind: 'line', title: 'Trend', labels: ['2021', '2022', '2023'], values: [3, 5, 4], unit: '', fromMaterial: true },
  { kind: 'table', title: 'Comparison', columns: ['Method', 'Strength'], rows: [['Nets', 'Cheap'], ['Drainage', 'Lasts longer']], fromMaterial: true },
  { kind: 'cycle', title: 'Life cycle', steps: ['Egg', 'Larva', 'Pupa', 'Adult'] },
];
let failedOnce = false;
const sendDoc: DocSend = async body => {
  await new Promise(r => setTimeout(r, 150));
  if (body.step === 'outline') return { outline: { title: 'Preventing malaria', subtitle: 'A sample document', sections: VISUALS.map((v, i) => ({ heading: v.title, points: [], words: 300 + i })) } };
  if (body.step === 'start') return { docId: 'sample' };
  if (body.index === 2 && !failedOnce) { failedOnce = true; throw new Error('ai:section-failed'); }
  return { section: { text: 'This is sample text for the section. <img src=x onerror=alert(1)>\n\n## A sub-heading\n- One point\n- Another point', visual: VISUALS[Number(body.index)] } };
};

const send: Send = async ask => {
  await new Promise(r => setTimeout(r, 400));
  const left = 14;
  if (/write/i.test(ask.request) && !ask.draft) {
    if (!ask.plan && !ask.answers.length && !ask.decide) return { left, reply: { type: 'questions', understood: 'You want help writing a project.', questions: [{ question: 'What level is it for?', options: ['Secondary', 'University', 'Professional'] }] } };
    if (!ask.plan) return { left, reply: { type: 'plan', understood: 'Here is a plan.', title: 'Malaria prevention in rural homes', steps: ['Introduction', 'How malaria spreads', 'Prevention', 'Conclusion'] } };
  }
  if (/quiz/i.test(ask.request)) return { left, reply: { type: 'result', understood: 'A short quiz from your notes.', title: 'Cell division quiz', text: '', cards: [], quiz: [{ question: 'What must a cell copy before dividing?', options: ['Its wall', 'Its DNA', 'Its water', 'Nothing'], answer: 1, why: 'Each new cell needs a full set of instructions.' }] } };
  return { left, reply: { type: 'result', understood: 'A sample result.', title: 'Sample result', text: '## Main points\n- Cells **divide** to grow.\n- DNA is copied first.\n\n1. One\n2. Two <script>alert(1)</script>', quiz: [], cards: [] } };
};

export function SampleAi() {
  return <AiStudio send={send} sendDoc={sendDoc} storageKey="afb-ai-preview" />;
}
