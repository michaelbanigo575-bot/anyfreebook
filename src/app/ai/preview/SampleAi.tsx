'use client';

import { AiStudio, type Send } from '@/components/ai/AiStudio';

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
  return <AiStudio send={send} storageKey="afb-ai-preview" />;
}
