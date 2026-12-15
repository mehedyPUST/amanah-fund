import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    '*.asia-east1.run.app',
    '*.asia-northeast1.run.app',
    '*.asia-southeast1.run.app',
    '*.run.app',
    'localhost',
  ],
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ik.imagekit.io',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'i.ibb.co.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'miro.medium.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  serverExternalPackages: [
    'mongodb',
    'bcryptjs',
    'express',
    'jsonwebtoken',
    'qrcode',
    'cookie-parser',
    'nodemailer',
    'jspdf',
    'firebase-admin',
  ],
  outputFileTracingIncludes: {
    '/api/**': ['./firebase-applet-config.json'],
  },
  async redirects() {
    return [
      {
        source: '/signup',
        destination: '/signup-and-agreement',
        permanent: true,
      },
      {
        source: '/join',
        destination: '/signup-and-agreement',
        permanent: true,
      },
      {
        source: '/sign-in',
        destination: '/login',
        permanent: true,
      },
      {
        source: '/charter',
        destination: '/rules',
        permanent: true,
      },
      {
        source: '/constitution',
        destination: '/documents/amanah-cooperative-constitution.pdf',
        permanent: false,
      },
      {
        source: '/assets/aistudio/__________Rev._ca01754a.pdf',
        destination: '/documents/amanah-cooperative-constitution.pdf',
        permanent: true,
      },
      {
        source: '/assets/aistudio/image_5fd8619d.png',
        destination: '/images/amanah-dashboard-banner.png',
        permanent: true,
      },
    ];
  },
  async headers() {
    const baseSecurityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    ];
    const noStoreHeaders = [
      { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, private' },
      { key: 'Pragma', value: 'no-cache' },
    ];
    return [
      {
        source: '/:path*',
        headers: baseSecurityHeaders,
      },
      {
        source: '/dashboard',
        headers: noStoreHeaders,
      },
      {
        source: '/dashboard/:path*',
        headers: noStoreHeaders,
      },
      {
        source: '/api/auth/:path*',
        headers: noStoreHeaders,
      },
    ];
  },
};

export default withNextIntl(nextConfig);

