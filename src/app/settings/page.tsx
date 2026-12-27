'use client';

import { useAuth } from '@/components/AuthProvider';
import { FeedPerSetting } from '@/components/FeedSnap';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { FestiveSetting } from '@/components/festive/FestiveTouches';
import { PushSettings } from '@/components/PushSettings';
import { LINK_GROUPS, SOCIAL_LINKS } from '@/lib/siteLinks';
import { CATALOGUE } from '@/lib/catalogueStats';
import { SETTINGS_STORAGE_KEY, applyAppearance } from '@/lib/preferences';

interface Settings {
  appearance: { animations: boolean; fontSize: 'small' | 'medium' | 'large' };
  reader: { defaultFont: string; lineSpacing: number; pageMode: 'scroll' | 'paginated'; keepScreenOn: boolean };
  audio: { defaultVoice: string; readingSpeed: number; autoPlayNext: boolean; backgroundPlay: boolean; sleepTimer: number | null };
  downloads: { wifiOnly: boolean; autoDownloadWishlist: boolean };
  notifications: { newBooks: boolean; weeklyDigest: boolean; trending: boolean; readingReminders: boolean };
  content: { language: string; enabledTypes: string[]; professions: string[] };
}

const DEFAULT_SETTINGS: Settings = {
  appearance: { animations: true, fontSize: 'medium' },
  reader: { defaultFont: 'serif', lineSpacing: 1.8, pageMode: 'scroll', keepScreenOn: false },
  audio: { defaultVoice: 'default', readingSpeed: 1, autoPlayNext: true, backgroundPlay: true, sleepTimer: null },
  downloads: { wifiOnly: false, autoDownloadWishlist: false },
  notifications: { newBooks: true, weeklyDigest: true, trending: false, readingReminders: false },
  content: { language: 'en', enabledTypes: ['BOOK', 'AUDIOBOOK', 'NOVEL', 'COMIC', 'MAGAZINE', 'RESEARCH_PAPER', 'MANUAL', 'NEWSLETTER'], professions: [] },
};

const STORAGE_KEY = SETTINGS_STORAGE_KEY;
const READER_PREFS_KEY = 'afb_reader_prefs';
const LANG_KEY = 'afb_lang';

/** Every localStorage key this app owns — "Clear local data" removes exactly these. */
const APP_LOCAL_KEYS = [
  STORAGE_KEY,
  'anyfreebook-theme',
  'anyfreebook-custom-gradient',
  'anyfreebook-interactions',
  READER_PREFS_KEY,
  LANG_KEY,
  'afb_study_plan',
  'afb_reader_ad_dismissed',
  'afb_savings',
  'afb_reading_challenge',
  'afb_session_key',
  'afb_referred_by',
  'pwa-dismissed',
  'afb_login_redirect',
];

/** The languages the site's own translator offers (src/components/LanguageSwitcher.tsx). */
const LANGUAGES = [
  { value: 'en', label: 'English (original)' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'pt', label: 'Português' },
  { value: 'de', label: 'Deutsch' },
  { value: 'zh-CN', label: '中文' },
  { value: 'ar', label: 'العربية' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'ja', label: '日本語' },
  { value: 'ru', label: 'Русский' },
];

/** The reader keeps its own preferences under a separate key — write ours into it. */
function saveReaderPrefs(patch: Record<string, unknown>) {
  try {
    const saved = JSON.parse(localStorage.getItem(READER_PREFS_KEY) || '{}');
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify({ ...saved, ...patch }));
  } catch { /* corrupted prefs — leave the reader's defaults alone */ }
}

function loadSettings(): Settings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const settings: Settings = {
      appearance: { ...DEFAULT_SETTINGS.appearance, ...saved.appearance },
      reader: { ...DEFAULT_SETTINGS.reader, ...saved.reader },
      audio: { ...DEFAULT_SETTINGS.audio, ...saved.audio },
      downloads: { ...DEFAULT_SETTINGS.downloads, ...saved.downloads },
      notifications: { ...DEFAULT_SETTINGS.notifications, ...saved.notifications },
      content: { ...DEFAULT_SETTINGS.content, ...saved.content },
    };
    // The interface language lives in its own key — show the one actually in use.
    const lang = localStorage.getItem(LANG_KEY);
    if (lang) settings.content.language = lang;
    return settings;
  } catch { return DEFAULT_SETTINGS; }
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [activeSection, setActiveSection] = useState('appearance');
  const [notice, setNotice] = useState<string | null>(null);
  // phones: the list of groups first, then one section at a time
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { user, signOut } = useAuth();

  useEffect(() => { setSettings(loadSettings()); }, []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'links') { setActiveSection('links'); setOpen(true); }
  }, []);

  // Appearance preferences are applied to the page as soon as they change.
  useEffect(() => { applyAppearance(settings.appearance); }, [settings.appearance]);

  const update = <S extends keyof Settings, K extends keyof Settings[S]>(section: S, key: K, value: Settings[S][K]) => {
    setSettings(prev => {
      const next = { ...prev, [section]: { ...prev[section], [key]: value } };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage blocked: applies for this visit only */ }
      return next;
    });
  };

  /** The site translator applies its choice when the page loads, so reload after saving. */
  const setLanguage = (code: string) => {
    const next = { ...settings, content: { ...settings.content, language: code } };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    setSettings(next);
    try { localStorage.setItem(LANG_KEY, code === 'en' ? '' : code); } catch {}
    window.location.reload();
  };

  /** A JSON copy of everything this site stores on this device. */
  const exportData = () => {
    const payload: Record<string, unknown> = {
      app: 'ANYFREEBOOK',
      exported_at: new Date().toISOString(),
      settings,
    };
    for (const key of APP_LOCAL_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      try { payload[key] = JSON.parse(raw); } catch { payload[key] = raw; }
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anyfreebook-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice('Downloaded a JSON copy of the data this site stores on this device.');
  };

  /** Removes this app's own local keys — the account and its saved library are untouched. */
  const clearLocalData = () => {
    if (!confirm('Remove the settings and preferences this site stores on this device? Your account and saved library are not affected.')) return;
    for (const key of APP_LOCAL_KEYS) {
      try { localStorage.removeItem(key); } catch {}
    }
    setSettings(DEFAULT_SETTINGS);
    setNotice('Local data cleared — reloading to reset everything on this device.');
    setTimeout(() => window.location.reload(), 400);
  };

  const sections = [
    { id: 'links', label: 'Help & links', icon: '🔗' },
    { id: 'notifications', label: 'Notifications', icon: '🔔' },
    { id: 'appearance', label: 'Appearance', icon: '🎨' },
    { id: 'reader', label: 'Reader', icon: '📖' },
    { id: 'audio', label: 'Audio & TTS', icon: '🎧' },
    { id: 'downloads', label: 'Downloads', icon: '📥' },
    { id: 'content', label: 'Content', icon: '📚' },
    { id: 'account', label: 'Account', icon: '👤' },
    { id: 'about', label: 'About', icon: 'ℹ️' },
  ];

  const GROUPS = [
    { title: 'Look and reading', ids: ['appearance', 'reader', 'audio'] },
    { title: 'Account', ids: ['account', 'notifications', 'downloads', 'content'] },
    { title: 'Help', ids: ['links', 'about'] },
  ];
  // words people might search for, per section
  const KEYWORDS: Record<string, string> = {
    appearance: 'theme dark light colours colors books per screen feed layout font motion',
    reader: 'font size text line spacing page turn paper sepia reading',
    audio: 'listen read aloud voice speed tts',
    account: 'sign out delete data export email password',
    notifications: 'alerts push email reminders',
    downloads: 'offline save storage',
    content: 'language types books audiobooks comics research',
    links: 'help support contact faq',
    about: 'version privacy terms',
  };
  const q = query.trim().toLowerCase();
  const matches = q ? sections.filter(x => `${x.label} ${KEYWORDS[x.id] || ''}`.toLowerCase().includes(q)) : [];
  const choose = (id: string) => { setActiveSection(id); setOpen(true); window.scrollTo({ top: 0 }); };

  const CONTENT_TYPES = [
    { id: 'BOOK', label: 'Books' }, { id: 'AUDIOBOOK', label: 'Audiobooks' },
    { id: 'NOVEL', label: 'Novels' }, { id: 'COMIC', label: 'Comics' },
    { id: 'MAGAZINE', label: 'Magazines' }, { id: 'NEWSLETTER', label: 'Newsletters' },
    { id: 'RESEARCH_PAPER', label: 'Research Papers' }, { id: 'MANUAL', label: 'Manuals' },
  ];

  return (
    <div className="content-wrapper py-5">
      <h1 className={`text-xl md:text-3xl font-display font-bold text-[var(--text)] mb-5 md:mb-8 ${open ? 'hidden md:block' : ''}`}>Settings</h1>

      {/* Phones: grouped rows, each opens its own page */}
      {!open && (
        <div className="md:hidden space-y-5">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search settings"
            aria-label="Search settings" className="w-full min-h-[44px] rounded-full bg-[var(--bg-secondary)] px-4 text-[16px] text-[var(--text)] outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          {q && (
            <div className="flat-m rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {matches.length ? matches.map(x => (
                <button key={x.id} type="button" onClick={() => choose(x.id)} className="flex w-full items-center gap-3 px-4 min-h-[52px] text-left">
                  <span aria-hidden className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center">{x.icon}</span>
                  <span className="flex-1 text-[15px] font-medium text-[var(--text)]">{x.label}</span>
                  <span aria-hidden className="text-[var(--text-muted)]">›</span>
                </button>
              )) : <p className="px-4 py-3 text-sm text-[var(--text-muted)]">No settings match “{query}”.</p>}
            </div>
          )}
          {!q && GROUPS.map(g => (
            <div key={g.title}>
              <p className="px-1 mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">{g.title}</p>
              <div className="flat-m rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                {g.ids.map(id => sections.find(x => x.id === id)!).map(x => (
                  <button key={x.id} type="button" onClick={() => choose(x.id)} className="flex w-full items-center gap-3 px-4 min-h-[52px] text-left active:bg-[var(--surface-hover)]">
                    <span aria-hidden className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center">{x.icon}</span>
                    <span className="flex-1 text-[15px] font-medium text-[var(--text)]">{x.label}</span>
                    <span aria-hidden className="text-[var(--text-muted)]">›</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={`flex-col md:flex-row gap-8 ${open ? 'flex' : 'hidden md:flex'}`}>
        <button type="button" onClick={() => setOpen(false)} className="md:hidden -mb-4 self-start min-h-[40px] text-sm font-semibold text-[var(--primary)]">‹ Settings</button>
        {/* Sidebar */}
        <nav className="hidden md:block md:w-48 flex-shrink-0">
          <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible scrollbar-none">
            {sections.map(s => (
              <button
                key={s.id}
                onClick={() => setActiveSection(s.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  activeSection === s.id
                    ? 'bg-[var(--primary-light)] text-[var(--primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span>{s.icon}</span> {s.label}
              </button>
            ))}
          </div>
        </nav>

        {/* Content */}
        <div className="flex-1 max-w-2xl">
          {activeSection === 'links' && (
            <SettingsSection title="Help & links">
              {LINK_GROUPS.map(group => (
                <div key={group.title}>
                  <h3 className="text-sm font-bold text-[var(--text)] mb-1">{group.title}</h3>
                  <ul className="grid grid-cols-2 gap-x-3">
                    {group.links.map(l => <li key={l.href}><Link href={l.href} className="flex items-center min-h-[42px] text-sm text-[var(--text-secondary)] hover:text-[var(--primary)]">{l.label}</Link></li>)}
                  </ul>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {SOCIAL_LINKS.map(x => <a key={x.name} href={x.url} target="_blank" rel="noopener noreferrer me" className="inline-flex items-center min-h-[40px] px-3 rounded-full border border-[var(--border)] text-sm text-[var(--text-secondary)]">{x.name}</a>)}
              </div>
              <Note>A free book aggregator. {CATALOGUE.liveBooks} free books and papers from {CATALOGUE.fields} fields, searched live across {CATALOGUE.sources} open-access sources. All books come from legal, open-access repositories.</Note>
            </SettingsSection>
          )}

          {activeSection === 'notifications' && (
            <SettingsSection title="Notifications">
              <PushSettings />
            </SettingsSection>
          )}

          {activeSection === 'appearance' && (
            <SettingsSection title="Appearance">
              <ThemeSwitcher />
              <FeedPerSetting />
              <FestiveSetting />
              <ToggleSetting label="Enable animations" value={settings.appearance.animations}
                onChange={v => update('appearance', 'animations', v)} />
              <SelectSetting label="Font size" value={settings.appearance.fontSize}
                options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }]}
                onChange={v => update('appearance', 'fontSize', v as 'small' | 'medium' | 'large')} />
              <Note>Animations and font size are applied to this page straight away and saved on this device.</Note>
            </SettingsSection>
          )}

          {activeSection === 'reader' && (
            <SettingsSection title="Reader">
              <SelectSetting label="Default font" value={settings.reader.defaultFont}
                options={[
                  { value: 'serif', label: 'Serif (Georgia)' }, { value: 'sans', label: 'Sans-Serif (Inter)' },
                  { value: 'mono', label: 'Monospace' },
                ]}
                onChange={v => { update('reader', 'defaultFont', v); saveReaderPrefs({ font: v }); }} />
              <RangeSetting label="Line spacing" value={settings.reader.lineSpacing} min={1.4} max={2.2} step={0.1}
                display={v => v.toFixed(1)}
                onChange={v => { update('reader', 'lineSpacing', v); saveReaderPrefs({ lineHeight: v }); }} />
              <SelectSetting label="Page mode" value={settings.reader.pageMode}
                options={[{ value: 'scroll', label: 'Continuous scroll' }, { value: 'paginated', label: 'Paginated' }]}
                onChange={v => update('reader', 'pageMode', v as 'scroll' | 'paginated')} disabled />
              <ToggleSetting label="Keep screen on while reading" value={settings.reader.keepScreenOn}
                onChange={v => update('reader', 'keepScreenOn', v)} disabled />
              <Note>Font and line spacing are used by the ANYFREEBOOK Reader when it opens. It also has its own Aa panel for theme, text size and page width.</Note>
            </SettingsSection>
          )}

          {activeSection === 'audio' && (
            <SettingsSection title="Audio & TTS">
              <RangeSetting label="Reading speed" value={settings.audio.readingSpeed} min={0.5} max={2} step={0.25}
                display={v => `${v}x`} onChange={v => update('audio', 'readingSpeed', v)} disabled />
              <ToggleSetting label="Auto-play next chapter" value={settings.audio.autoPlayNext}
                onChange={v => update('audio', 'autoPlayNext', v)} disabled />
              <ToggleSetting label="Background playback" value={settings.audio.backgroundPlay}
                onChange={v => update('audio', 'backgroundPlay', v)} disabled />
              <Note>The audiobook player keeps its own speed and sleep timer — it does not read these settings yet, so they are shown as unavailable rather than pretending to work.</Note>
            </SettingsSection>
          )}

          {activeSection === 'downloads' && (
            <SettingsSection title="Downloads">
              <ToggleSetting label="Download on Wi-Fi only" value={settings.downloads.wifiOnly}
                onChange={v => update('downloads', 'wifiOnly', v)} disabled />
              <ToggleSetting label="Auto-download wishlist items" value={settings.downloads.autoDownloadWishlist}
                onChange={v => update('downloads', 'autoDownloadWishlist', v)} disabled />
              <Note>Books are downloaded straight from the source repository, so there is no download manager to configure yet.</Note>
            </SettingsSection>
          )}

          {activeSection === 'notifications' && (
            <SettingsSection title="Notifications">
              <ToggleSetting label="New books in your categories" value={settings.notifications.newBooks}
                onChange={v => update('notifications', 'newBooks', v)} disabled />
              <ToggleSetting label="Weekly reading digest" value={settings.notifications.weeklyDigest}
                onChange={v => update('notifications', 'weeklyDigest', v)} disabled />
              <ToggleSetting label="Trending books" value={settings.notifications.trending}
                onChange={v => update('notifications', 'trending', v)} disabled />
              <ToggleSetting label="Reading reminders" value={settings.notifications.readingReminders}
                onChange={v => update('notifications', 'readingReminders', v)} disabled />
              <Note>Notification preferences are not stored anywhere yet — reading reminders are set on the study plan page instead.</Note>
            </SettingsSection>
          )}

          {activeSection === 'content' && (
            <SettingsSection title="Content Preferences">
              <SelectSetting label="Interface language" value={settings.content.language}
                options={LANGUAGES}
                onChange={v => setLanguage(v)} />
              <Note>The page is translated by the site&apos;s own translator and reloads when you pick a language.</Note>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text)]">Enabled content types <ComingSoon /></label>
                {CONTENT_TYPES.map(ct => (
                  <ToggleSetting key={ct.id} label={ct.label}
                    value={settings.content.enabledTypes.includes(ct.id)}
                    onChange={v => {
                      const types = v
                        ? [...settings.content.enabledTypes, ct.id]
                        : settings.content.enabledTypes.filter(t => t !== ct.id);
                      update('content', 'enabledTypes', types);
                    }}
                    disabled
                  />
                ))}
              </div>
              <Note>Filtering the catalogue by content type is not implemented yet, so these switches are unavailable.</Note>
            </SettingsSection>
          )}

          {activeSection === 'account' && (
            <SettingsSection title="Account">
              {user ? (
                <div className="space-y-2">
                  <p className="truncate text-sm text-[var(--text-secondary)]">Signed in as {user.email}</p>
                  <button type="button" onClick={() => void signOut()} className="w-full rounded-xl bg-red-600/10 py-3.5 text-[15px] font-bold text-red-600 dark:text-red-400">Sign out</button>
                </div>
              ) : (
              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-center">
                <p className="text-sm text-[var(--text-secondary)] mb-3">Sign in to sync your library and reading progress across devices. The preferences on this page are stored on this device only.</p>
                <a href="/login" className="inline-flex px-6 py-2.5 rounded-xl accent-gradient text-sm font-semibold shadow-md transition-all">
                  Sign in
                </a>
              </div>
              )}
              <div className="mt-4 space-y-2">
                <button onClick={exportData} className="w-full text-left px-4 py-3 rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
                  Export my data
                </button>
                <button onClick={clearLocalData} className="w-full text-left px-4 py-3 rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
                  Clear local data
                </button>
                <a href="/delete-account" className="block w-full text-left px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors">
                  Delete account
                </a>
              </div>
              {notice && <p className="text-xs text-[var(--text-muted)]">{notice}</p>}
            </SettingsSection>
          )}

          {activeSection === 'about' && (
            <SettingsSection title="About">
              <div className="space-y-3">
                <InfoRow label="Version" value="1.0.0" />
                <InfoRow label="Build" value="2026.07" />
                <a href="/about" className="block px-4 py-3 rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
                  About ANYFREEBOOK
                </a>
                <a href="/privacy" className="block px-4 py-3 rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
                  Privacy Policy
                </a>
                <a href="/terms" className="block px-4 py-3 rounded-xl border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
                  Terms of Service
                </a>
              </div>
            </SettingsSection>
          )}
        </div>
      </div>
    </div>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-lg font-display font-bold text-[var(--text)] mb-3">{title}</h2>
      <div className="flat-m space-y-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">{children}</div>
    </div>
  );
}

function ComingSoon() {
  return (
    <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-muted)]">
      Coming soon
    </span>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-[var(--text-muted)] leading-relaxed">{children}</p>;
}

function ToggleSetting({ label, value, onChange, disabled }: {
  label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className={`text-sm ${disabled ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}`}>
        {label}{disabled && <ComingSoon />}
      </span>
      <button
        onClick={() => onChange(!value)}
        disabled={disabled}
        aria-disabled={disabled}
        className={`w-11 h-6 rounded-full transition-colors relative ${value ? 'accent-gradient' : 'bg-[var(--border)]'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}

function SelectSetting({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className={`text-sm ${disabled ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}`}>
        {label}{disabled && <ComingSoon />}
      </span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={disabled}
        className="text-sm px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--primary)] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function RangeSetting({ label, value, min, max, step, display, onChange, disabled }: {
  label: string; value: number; min: number; max: number; step?: number;
  display: (v: number) => string; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <div className="py-2">
      <div className="flex items-center justify-between mb-1">
        <span className={`text-sm ${disabled ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}`}>
          {label}{disabled && <ComingSoon />}
        </span>
        <span className="text-sm font-mono text-[var(--text)]">{display(value)}</span>
      </div>
      <input
        type="range"
        min={min} max={max} step={step || 1}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        disabled={disabled}
        className="w-full accent-[var(--primary)] disabled:opacity-50"
      />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
      <span className="text-sm text-[var(--text-secondary)]">{label}</span>
      <span className="text-sm font-mono text-[var(--text)]">{value}</span>
    </div>
  );
}
