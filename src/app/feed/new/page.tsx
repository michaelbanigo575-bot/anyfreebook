'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createBrief } from '@/lib/briefs';
import { useAuth } from '@/components/AuthProvider';
import { createFeedPost } from '@/lib/creators/feed';
import { uploadPublicationFile, uploadTutorialVideo } from '@/lib/creators/client';
import { SignInGate } from '@/components/SignInGate';

const CATEGORIES = ['General', 'Announcement', 'Technology', 'Education', 'Mathematics', 'Science', 'Languages', 'Business', 'Health', 'Skills', 'Politics', 'Inspiration', 'Spiritual'];

export default function NewFeedPostPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [postType, setPostType] = useState<'article' | 'video' | 'file'>('article');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [category, setCategory] = useState('General');
  const [asBrief, setAsBrief] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  if (!loading && !user) {
    return (
      <SignInGate icon="✍️" title="Post to the feed" intro="Share updates and notes with readers. It takes a free account." redirect="/feed/new" />
    );
  }

  if (!loading && user && !profile?.is_creator) {
    return (
      <div className="content-wrapper py-10 text-center max-w-md mx-auto">
        <p className="text-5xl mb-4">🚀</p>
        <h1 className="text-xl font-bold text-[var(--text)] mb-2">Become an author to post</h1>
        <p className="text-sm text-[var(--text-muted)] mb-6">The feed is for ANYFREEBOOK authors to share updates with their readers.</p>
        <a href="/creators" className="inline-flex px-6 py-2.5 rounded-full accent-gradient text-sm font-semibold">Get started</a>
      </div>
    );
  }

  const handleFile = async (f: File | null) => {
    if (!f) return;
    setError(null);
    setUploading(true);
    const { error, url } = await uploadPublicationFile(f);
    setUploading(false);
    if (error) { setError(error); return; }
    if (url) setFileUrl(url);
  };

  const handleVideo = async (f: File | null) => {
    if (!f) return;
    setError(null);
    setUploadingVideo(true);
    const { error, url } = await uploadTutorialVideo(f);
    setUploadingVideo(false);
    if (error) { setError(error); return; }
    if (url) setVideoUrl(url);
  };

  const submit = async () => {
    setError(null);
    if (!title.trim()) { setError('Give your post a title.'); return; }
    if (postType === 'article' && !body.trim()) { setError('Write something for your article.'); return; }
    if (postType === 'video' && !videoUrl.trim()) { setError('Upload a video or paste a video link.'); return; }
    if (postType === 'file' && !fileUrl.trim()) { setError('Upload or link a file.'); return; }

    setSaving(true);
    const { error, id } = await createFeedPost({ postType, title, body, videoUrl, fileUrl, coverUrl, category });
    if (error) { setSaving(false); setError(error); return; }
    // a failure here never undoes the post
    if (asBrief) await createBrief({ body: title, mediaUrl: /^https:/.test(coverUrl) ? coverUrl : null, targetUrl: '/feed?tab=community' });
    setSaving(false);
    router.push('/feed');
    router.refresh();
    void id;
  };

  return (
    <div className="content-wrapper py-5 max-w-2xl mx-auto">
      <h1 className="text-2xl font-display font-bold text-[var(--text)] mb-6">New feed post</h1>

      <div className="flex gap-2 mb-5">
        {(['article', 'video', 'file'] as const).map(t => (
          <button
            key={t}
            onClick={() => setPostType(t)}
            className={`flex-1 py-2.5 rounded-full text-sm font-semibold capitalize transition-colors ${postType === t ? 'accent-gradient' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}
          >
            {t === 'article' ? '📝 Article' : t === 'video' ? '🎬 Video' : '📎 File'}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Title"
          className="w-full px-4 py-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] font-bold outline-none focus:border-[var(--primary)]"
        />

        <select value={category} onChange={e => setCategory(e.target.value)} className="w-full px-4 py-2.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]">
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        {postType === 'article' && (
          <textarea
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder="What's happening?"
            rows={8}
            className="w-full px-4 py-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]"
          />
        )}

        {postType === 'video' && (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4 space-y-3">
            <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" className="hidden" onChange={e => handleVideo(e.target.files?.[0] ?? null)} />
            <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo} className="min-h-[44px] px-4 rounded-full accent-gradient text-sm font-semibold disabled:opacity-60">
              {uploadingVideo ? 'Uploading video…' : videoUrl.includes('/tutorial-videos/') ? '✓ Video uploaded: replace' : '🎬 Upload a video (MP4, WebM or MOV, up to 50 MB)'}
            </button>
            <input
              value={videoUrl}
              onChange={e => setVideoUrl(e.target.value)}
              placeholder="…or paste a YouTube or Vimeo link"
              className="w-full px-4 py-2.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]"
            />
            <p className="text-xs text-[var(--text-muted)]">Pick a subject above so it shows in Learn.</p>
          </div>
        )}

        {postType === 'file' && (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={e => handleFile(e.target.files?.[0] ?? null)}
            />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="px-4 py-2 rounded-full accent-gradient text-sm font-semibold disabled:opacity-60">
              {uploading ? 'Uploading…' : fileUrl ? '✓ Uploaded — replace' : '📎 Upload PDF / Word doc'}
            </button>
            <input
              value={fileUrl}
              onChange={e => setFileUrl(e.target.value)}
              placeholder="…or paste a file link"
              className="mt-3 w-full px-4 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-xs outline-none focus:border-[var(--primary)]"
            />
          </div>
        )}

        <input
          value={coverUrl}
          onChange={e => setCoverUrl(e.target.value)}
          placeholder="Cover image URL (optional)"
          className="w-full px-4 py-2.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-xs outline-none focus:border-[var(--primary)]"
        />

        <label className="flex min-h-[44px] items-center gap-2 text-sm text-[var(--text)]"><input type="checkbox" checked={asBrief} onChange={e => setAsBrief(e.target.checked)} /> Also share as a Brief</label>

        {error && <p className="text-sm text-[var(--danger)] bg-[var(--bg-secondary)] px-3 py-2 rounded-lg">{error}</p>}

        <button
          onClick={submit}
          disabled={saving}
          className="w-full py-3 rounded-full accent-gradient font-semibold transition-all disabled:opacity-60"
        >
          {saving ?'Posting…' : 'Post to feed'}
        </button>
      </div>
    </div>
  );
}
