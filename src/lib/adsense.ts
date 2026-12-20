// The AdSense publisher ID is public (it is printed in every page's source and in
// /ads.txt), so it is safe to keep in code. The environment variable still wins if
// it is set, but the site no longer goes silent when a deploy target forgets it.
export const ADSENSE_CLIENT: string =
  process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || 'ca-pub-7986362278317260';
