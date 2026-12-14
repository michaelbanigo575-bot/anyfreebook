/** The site's links, shown under Settings > Help and links. */

/** Matches the `sameAs` handles declared in organizationSchema() (src/lib/schema.ts). */
export const SOCIAL_LINKS = [
  { name: 'Twitter', url: 'https://twitter.com/anyfreebook' },
  { name: 'LinkedIn', url: 'https://linkedin.com/company/anyfreebook' },
  { name: 'TikTok', url: 'https://tiktok.com/@anyfreebook' },
  { name: 'Instagram', url: 'https://instagram.com/anyfreebook' },
];

export const LINK_GROUPS = [
  {
    title: 'Browse',
    links: [
      { label: 'All Categories', href: '/explore' },
      { label: 'Trending', href: '/trending' },
      { label: 'New Arrivals', href: '/new' },
      { label: 'Audiobooks', href: '/audiobooks' },
      { label: 'Published by Authors', href: '/creators/discover' },
    ],
  },
  {
    title: 'Popular Categories',
    links: [
      { label: 'Technology', href: '/category/free-technology-books' },
      { label: 'Engineering', href: '/category/free-engineering-books' },
      { label: 'Medicine', href: '/category/free-medicine-books' },
      { label: 'Business', href: '/category/free-business-books' },
      { label: 'Sciences', href: '/category/free-science-books' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'What’s New', href: '/changelog' },
      { label: 'Our Sources', href: '/sources' },
      { label: 'Free Guides', href: '/guides' },
      { label: 'FAQ', href: '/faq' },
      { label: 'Blog', href: '/blog' },
      { label: 'Contact', href: '/contact' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Service', href: '/terms' },
      { label: 'Community Rules', href: '/community-rules' },
      { label: 'Copyright', href: '/copyright' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Publish & Earn (Creators)', href: '/creators' },
      { label: 'Study Plan & Reminders', href: '/study-plan' },
      { label: 'Free Textbook Alternatives', href: '/free-textbook-alternatives' },
      { label: 'CBT Practice Tests', href: '/cbt' },
      { label: 'WAEC & JAMB Resources', href: '/waec-jamb' },
      { label: 'Rewards & Referrals', href: '/rewards' },
    ],
  },
];
