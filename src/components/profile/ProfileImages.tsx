'use client';

import { useRef, useState } from 'react';
import { ImageCropper, type ImageKind } from './ImageCropper';
import type { ImageStore } from '@/lib/profileImages';

const SOURCE_LIMIT = 15 * 1024 * 1024;
const chip = 'min-h-[40px] px-3 rounded-full bg-black/60 text-white text-xs font-semibold backdrop-blur-sm';

/** A banner and photo that their owner can change from their own device. */
export function ProfileImages({ store, initial, fallback, label = 'photo' }: {
  store: ImageStore; initial: { avatar: string | null; banner: string | null }; fallback: string;
  /** "photo" for a person, "logo" for an institution. */
  label?: 'photo' | 'logo';
}) {
  const [urls, setUrls] = useState(initial);
  const [picked, setPicked] = useState<{ file: File; kind: ImageKind } | null>(null);
  const [error, setError] = useState('');
  const banner = useRef<HTMLInputElement>(null);
  const avatar = useRef<HTMLInputElement>(null);

  const choose = (kind: ImageKind) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError('Choose a JPEG, PNG or WebP picture.'); return; }
    if (file.size > SOURCE_LIMIT) { setError('That picture is over 15MB. Choose a smaller one.'); return; }
    setError('');
    setPicked({ file, kind });
  };
  const remove = async (kind: ImageKind) => {
    setError('');
    try { await store.remove(kind, urls[kind]); setUrls(u => ({ ...u, [kind]: null })); }
    catch { setError('The picture couldn’t be removed. Try again.'); }
  };

  return (
    <section aria-label="Banner and picture" className="rounded-2xl overflow-hidden bg-[var(--surface)] border border-[var(--border-subtle)]">
      <div className="relative aspect-[3/1] bg-gradient-to-br from-[#050F26] via-[#00486B] to-[#00628C]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {urls.banner && <img src={urls.banner} alt="" className="absolute inset-0 w-full h-full object-cover" />}
        <button type="button" onClick={() => banner.current?.click()} className={`${chip} absolute right-2 bottom-2`}>📷 {urls.banner ? 'Change banner' : 'Add banner'}</button>
      </div>
      <div className="px-4 pb-3 flex flex-wrap items-end gap-3">
        <button type="button" onClick={() => avatar.current?.click()} aria-label={`Change ${label}`} className="-mt-8 relative w-20 h-20 rounded-full overflow-hidden ring-4 ring-[var(--surface)] border-2 border-[#6EC1EA] bg-[#050F26] flex items-center justify-center text-white text-3xl font-bold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {urls.avatar ? <img src={urls.avatar} alt="" className="w-full h-full object-cover" /> : fallback}
          <span aria-hidden className="absolute inset-x-0 bottom-0 bg-black/60 text-[11px] leading-5">📷</span>
        </button>
        <div className="flex flex-wrap gap-x-3">
          {urls.avatar && <button type="button" onClick={() => remove('avatar')} className="min-h-[40px] text-xs font-semibold text-[var(--text-muted)]">Remove {label}</button>}
          {urls.banner && <button type="button" onClick={() => remove('banner')} className="min-h-[40px] text-xs font-semibold text-[var(--text-muted)]">Remove banner</button>}
        </div>
      </div>
      <p className="px-4 pb-3 text-[11px] text-[var(--text-muted)]">Everyone can see these. Only use pictures you’re allowed to use.</p>
      {error && <p role="alert" className="px-4 pb-3 text-sm text-red-600">{error}</p>}
      <input ref={banner} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose a banner" onChange={choose('banner')} />
      <input ref={avatar} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={`Choose a ${label}`} onChange={choose('avatar')} />
      {picked && (
        <ImageCropper file={picked.file} kind={picked.kind} onCancel={() => setPicked(null)}
          onDone={async blob => { const url = await store.save(picked.kind, blob, urls[picked.kind]); setUrls(u => ({ ...u, [picked.kind]: url })); setPicked(null); }} />
      )}
    </section>
  );
}
