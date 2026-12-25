'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { createBrief, uploadBriefMedia, type Brief } from '@/lib/briefs';

/** New Brief: say it, add a picture or video, link it to your work, share. */
export default function NewBriefPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [body, setBody] = useState('');
  const [media, setMedia] = useState<{ url: string; kind: Brief['kind'] } | null>(null);
  const [target, setTarget] = useState('');
  const [works, setWorks] = useState<{ title: string; slug: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    createClient().from('publications').select('title, slug').eq('author_id', user.id).eq('status', 'published')
      .order('created_at', { ascending: false }).limit(30).then(({ data }) => setWorks(data || []));
  }, [user]);

  if (loading) return null;
  if (!user || !profile?.is_creator) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 text-center">
        <p className="mb-4 text-sm text-[var(--text-muted)]">Only creators can share a Brief.</p>
        <Link href="/creators" className="font-bold text-[var(--primary)]">Become a creator →</Link>
      </div>
    );
  }

  const pick = async (file?: File) => {
    if (!file) return;
    setError(''); setBusy('Uploading…');
    const up = await uploadBriefMedia(file);
    setBusy('');
    if (up.error || !up.url) setError(up.error || 'Could not upload.');
    else setMedia({ url: up.url, kind: up.kind });
  };
  const share = async () => {
    if (!body.trim() && !media) { setError('Write something or add a picture.'); return; }
    setBusy('Sharing…');
    const e = await createBrief({ body, mediaUrl: media?.url, kind: media?.kind, targetUrl: target });
    if (e) { setBusy(''); setError(e); return; }
    router.push('/feed'); router.refresh();
  };

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-display font-bold text-[var(--text)]">New Brief</h1>
        <button type="button" disabled={!!busy} onClick={share} className="min-h-[44px] text-base font-extrabold text-[var(--primary)] disabled:opacity-50">{busy || 'Share'}</button>
      </div>
      <textarea value={body} maxLength={500} rows={5} autoFocus onChange={e => setBody(e.target.value)} placeholder="Teach one thing" aria-label="Your Brief"
        className="w-full resize-none border-0 bg-transparent p-0 text-xl font-bold text-[var(--text)] shadow-none outline-none" />
      {media && (media.kind === 'video'
        ? <video src={media.url} controls playsInline className="max-h-72 w-full object-contain" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={media.url} alt="" className="max-h-72 w-full object-contain" />)}
      <label className="flex min-h-[44px] cursor-pointer items-center text-sm font-bold text-[var(--text)]">
        {media ? 'Change photo or video' : 'Add a photo or video'}
        <input type="file" className="sr-only" accept="image/*,video/mp4,video/webm,video/quicktime" onChange={e => pick(e.target.files?.[0])} />
      </label>
      {works.length > 0 && (
        <label className="block text-xs text-[var(--text-muted)]">Open when tapped
          <select value={target} onChange={e => setTarget(e.target.value)} className="mt-1 min-h-[44px] w-full border-0 border-b border-[var(--border-subtle)] bg-transparent text-sm text-[var(--text)]">
            <option value="">Nothing</option>
            {works.map(x => <option key={x.slug} value={`/read/${x.slug}`}>{x.title}</option>)}
          </select>
        </label>
      )}
      <p className="text-xs text-[var(--text-muted)]">Everyone can see it for 24 hours. Only you see who viewed it.</p>
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
    </div>
  );
}
