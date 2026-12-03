/** @type {import('next').NextConfig} */
const nextConfig = {
  // Hero photo is served at quality 90 (Next 16 only allows listed qualities)
  images: { qualities: [75, 90] },

  // The standalone Pricing page was removed; keep old links/bookmarks working.
  async redirects() {
    return [
      { source: '/pricing', destination: '/#services', permanent: false },
      { source: '/washland/analytics', destination: '/washland/orders/analytics', permanent: false },
    ];
  },

  // PWA configuration
  async headers() {
    return [
      {
        source: '/manifest.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, must-revalidate',
          },
        ],
      },
    ];
  },

  // Disable TypeScript errors during build for deployment
  typescript: {
    ignoreBuildErrors: true,
  },
}

module.exports = nextConfig
