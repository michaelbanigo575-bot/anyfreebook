import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { MATERIAL_LIMIT, REQUEST_LIMIT } from '@/lib/ai/assistant';
import { MAX_PAGES, checkOutline, checkSection, outlinePrompt, readOutline, sectionPrompt } from '@/lib/ai/longDoc';
import { askJson } from '@/lib/ai/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const codeOf = (message: string) => message.match(/ai:[a-z-]+/)?.[0];

/**
 * step "outline": plans the document (one ordinary turn).
 * step "start": after approval, opens today's document.
 * step "section": writes one section of an open document.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ code: 'ai:failed' }, 403);
  }
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ code: 'ai:sign-in' }, 401);
  if (!(await rateLimitEdge(`ai-document:${user.id}`, 30, 60_000)).ok) return reply({ code: 'ai:slow-down' }, 429);
  if (Number(request.headers.get('content-length') || 0) > 400_000) return reply({ code: 'ai:too-long' }, 413);

  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const ask = typeof b?.request === 'string' ? b.request.trim() : '';
  const notes = typeof b?.material === 'string' ? b.material.trim() : '';
  const pages = Math.min(MAX_PAGES, Math.max(1, Math.round(Number(b?.pages) || MAX_PAGES)));
  if (ask.length < 3) return reply({ code: 'ai:empty' }, 400);
  if (ask.length > REQUEST_LIMIT || notes.length > MATERIAL_LIMIT) return reply({ code: 'ai:too-long' }, 400);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return reply({ code: 'ai:not-ready' }, 503);
  const sb = createServiceClient();
  const refuse = (message: string) => { const code = codeOf(message); return reply({ code: code || 'ai:not-ready' }, code ? 429 : 503); };

  if (b?.step === 'outline') {
    const turn = await sb.rpc('ai_take', { p_user: user.id });
    if (turn.error) return refuse(turn.error.message);
    const outline = await askJson(outlinePrompt(ask, notes, pages), apiKey, raw => checkOutline(raw, pages)).catch(() => null);
    if (!outline) { await sb.rpc('ai_give_back', { p_user: user.id }); return reply({ code: 'ai:failed' }, 502); }
    return reply({ outline });
  }

  const outline = readOutline(b?.outline, pages);
  if (!outline) return reply({ code: 'ai:failed' }, 400);

  if (b?.step === 'start') {
    const started = await sb.rpc('ai_doc_start', { p_user: user.id, p_sections: outline.sections.length });
    if (started.error) return refuse(started.error.message);
    return reply({ docId: started.data as string });
  }

  const index = Number(b?.index);
  const docId = String(b?.docId || '');
  if (b?.step !== 'section' || !UUID.test(docId) || !Number.isInteger(index) || index < 0 || index >= outline.sections.length) return reply({ code: 'ai:failed' }, 400);
  const earlier = (Array.isArray(b.earlier) ? b.earlier.slice(0, 10) : []).map(w => ({ text: String((w as { text?: unknown })?.text || '').slice(0, 600), visual: null }));
  const call = await sb.rpc('ai_doc_call', { p_user: user.id, p_doc: docId, p_index: index });
  if (call.error) return refuse(call.error.message);
  const written = await askJson(sectionPrompt(ask, notes, outline, index, earlier), apiKey, raw => checkSection(raw, notes)).catch(() => null);
  if (!written) return reply({ code: 'ai:section-failed' }, 502);
  await sb.rpc('ai_doc_written', { p_user: user.id, p_doc: docId });
  return reply({ section: written });
}
