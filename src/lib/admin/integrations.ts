/** Optional services whose keys are missing on this server. */
export function getNotSetUp(): { name: string; detail: string }[] {
  const e = process.env;
  return [
    { name: 'Google AdSense', ok: e.NEXT_PUBLIC_ADSENSE_CLIENT_ID, detail: 'Set NEXT_PUBLIC_ADSENSE_CLIENT_ID' },
    { name: 'Google Books API', ok: e.GOOGLE_BOOKS_API_KEY, detail: 'Set GOOGLE_BOOKS_API_KEY' },
    { name: 'Email (Resend)', ok: e.RESEND_API_KEY, detail: 'Set RESEND_API_KEY to send notifications' },
    { name: 'TURN relay', ok: e.TURN_URLS && e.TURN_USERNAME && e.TURN_CREDENTIAL, detail: 'Classroom video may fail on strict networks' },
    { name: 'CloudConvert', ok: e.CLOUDCONVERT_API_KEY, detail: 'Office uploads stay in their original format' },
    { name: 'Discord posting', ok: e.DISCORD_WEBHOOK_URL, detail: 'Optional: set DISCORD_WEBHOOK_URL' },
    { name: 'Mastodon posting', ok: e.MASTODON_API_URL && e.MASTODON_ACCESS_TOKEN, detail: 'Optional: set MASTODON_API_URL and MASTODON_ACCESS_TOKEN' },
  ].filter(i => !i.ok).map(({ name, detail }) => ({ name, detail }));
}
