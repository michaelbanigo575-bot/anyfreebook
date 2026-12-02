'use client';

import { createClient } from '@/lib/supabase/client';

/**
 * Sending and showing files and voice notes in chats and groups.
 * The database decides everything (who may send, how big, how many); this file only walks the three steps:
 * ask, upload to the one place the database named, then tell the server to finish.
 */

export const VOICE_SECONDS = 600;
export const VOICE_BYTES = 12 * 1024 * 1024;
const BUCKET = 'chat-media';

export type MediaTarget = { conversation: string; group?: undefined } | { group: string; conversation?: undefined };

const RECORDER_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
/** The best voice format this browser can record, or null if it cannot record at all. */
export function recorderType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return RECORDER_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || null;
}

export async function sendMedia(target: MediaTarget, blob: Blob, meta: { kind: 'file' | 'voice'; name: string; mime: string; seconds?: number }): Promise<void> {
  const sb = createClient();
  const mime = meta.mime.split(';')[0];
  const asked = await sb.rpc('chat_media_prepare', {
    p_conversation: target.conversation ?? null, p_group: target.group ?? null,
    p_kind: meta.kind, p_name: meta.name, p_mime: mime, p_size: blob.size, p_duration: meta.seconds ?? null,
  });
  if (asked.error) throw new Error(asked.error.message);
  const place = (Array.isArray(asked.data) ? asked.data[0] : asked.data) as { media_id: string; path: string } | undefined;
  if (!place) throw new Error('chat:upload-failed');
  const sent = await sb.storage.from(BUCKET).upload(place.path, blob, { contentType: mime, upsert: false });
  if (sent.error) throw new Error('chat:upload-failed');
  const done = await fetch('/api/chat-media/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaId: place.media_id }) });
  if (!done.ok) throw new Error((await done.json().catch(() => ({}))).code || 'chat:upload-failed');
}

export async function removeMedia(id: string): Promise<void> {
  const { error } = await createClient().rpc('chat_media_remove', { p_media: id });
  if (error) throw new Error(error.message);
  cache.delete(id);
}

export interface MediaInfo {
  id: string; kind: 'file' | 'voice'; name: string; mime: string; size: number; seconds: number | null;
  /** A link that works for an hour; null when the file is gone. */
  url: string | null; gone: boolean; mine: boolean; canRemove: boolean;
}

/** Several messages ask for their media at the same moment; they are answered with one call. */
const cache = new Map<string, { at: number; value: Promise<MediaInfo | null> }>();
let queue: { id: string; done: (m: MediaInfo | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  const batch = queue; queue = []; timer = null;
  const ids = Array.from(new Set(batch.map(b => b.id)));
  const found = new Map<string, MediaInfo>();
  try {
    const sb = createClient();
    const { data } = await sb.rpc('chat_media_for', { p_ids: ids });
    const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
    const paths = rows.map(r => r.path).filter((p): p is string => typeof p === 'string');
    const urls = new Map<string, string>();
    if (paths.length) {
      const signed = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      for (const s of signed.data || []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    for (const r of rows) {
      const path = typeof r.path === 'string' ? r.path : null;
      found.set(String(r.media_id), {
        id: String(r.media_id), kind: r.kind === 'voice' ? 'voice' : 'file', name: String(r.name), mime: String(r.mime),
        size: Number(r.size_bytes), seconds: r.duration_s == null ? null : Number(r.duration_s),
        url: path ? urls.get(path) ?? null : null, gone: !!r.gone, mine: !!r.mine, canRemove: !!r.can_remove,
      });
    }
  } catch { /* each message below shows "unavailable" */ }
  for (const b of batch) b.done(found.get(b.id) ?? null);
}

export function loadMedia(id: string): Promise<MediaInfo | null> {
  const hit = cache.get(id);
  // a link lasts an hour, so ask again after 45 minutes
  if (hit && Date.now() - hit.at < 45 * 60_000) return hit.value;
  const value = new Promise<MediaInfo | null>(resolve => {
    queue.push({ id, done: resolve });
    if (!timer) timer = setTimeout(flush, 30);
  });
  cache.set(id, { at: Date.now(), value });
  value.then(v => { if (!v) cache.delete(id); });
  return value;
}
