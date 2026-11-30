import { checkReply, buildPrompt, type Ask, type Reply } from './assistant';

// The cheaper model first; the second only if the first fails. Change the AI company here.
// A garbled reply is usually a one-off, so the cheap model gets a second go before the dearer one.
const MODELS = ['gemini-flash-lite-latest', 'gemini-flash-lite-latest', 'gemini-flash-latest'];


export async function askJson<T>(prompt: { system: string; user: string }, apiKey: string, check: (raw: unknown) => T | null): Promise<T | null> {
  const started = Date.now();
  for (const model of MODELS) {
    const left = 55_000 - (Date.now() - started);
    if (left < 8_000) break;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.system }] },
          contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
          generationConfig: { temperature: 0.4, responseMimeType: 'application/json', maxOutputTokens: 8192 },
        }),
        signal: AbortSignal.timeout(Math.min(left, 30_000)),
      });
      if (!res.ok) throw new Error(`Gemini ${res.status}`);
      const data = await res.json();
      const out = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('');
      const reply = out ? check(JSON.parse(out)) : null;
      if (reply) return reply;
      throw new Error('unusable reply');
    } catch (err) {
      // never log what the person typed
      console.error(`[ai] ${model} failed:`, err instanceof Error ? err.message.slice(0, 120) : 'error');
    }
  }
  return null;
}

export const askModel = (ask: Ask, apiKey: string): Promise<Reply | null> => askJson(buildPrompt(ask), apiKey, raw => checkReply(raw, ask));
