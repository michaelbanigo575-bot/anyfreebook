/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Cloudflare Workers has no built-in image optimizer: serve images as-is
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      // Publication covers may be uploaded to storage or linked from anywhere
      { protocol: 'https', hostname: '**' },
    ],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 2592000,
  },
  compress: true,
  experimental: {
    optimizePackageImports: ['lucide-react'],
    // going back to a page seen in the last half minute is instant
    staleTimes: { dynamic: 30, static: 180 },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Camera/mic/screen-share stay available to our own classroom pages
          // Enforced now: no plugins, no rewritten base address, no framing by other sites.
          // These four break nothing. The broad script rules below stay report-only.
          { key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'" },
          // Report-only for now: it only logs what a stricter policy would block, so nothing can break
          {
            key: 'Content-Security-Policy-Report-Only',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://pagead2.googlesyndication.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "img-src 'self' data: blob: https:",
              "media-src 'self' blob: https:",
              "font-src 'self' data: https://fonts.gstatic.com",
              "connect-src 'self' https: wss:",
              "worker-src 'self' blob:",
              "frame-src 'self' https:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'self'",
              'report-uri /api/csp-report',
            ].join('; '),
          },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), interest-cohort=()' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
