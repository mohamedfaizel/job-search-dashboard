import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

/**
 * Safety headers on every page:
 * - frame-ancestors / X-Frame-Options: no other site can show our pages in a hidden frame and
 *   trick you into clicking (clickjacking).
 * - object-src, base-uri, form-action: block old plugin tricks, a planted <base> link, and forms
 *   that post your data to another site.
 * - nosniff: the browser never guesses a file is a script.
 * - Referrer-Policy: other sites see only our address, never the page you were on.
 * - Permissions-Policy: no camera, microphone or location.
 * - HSTS (production only): always HTTPS once you have visited.
 */
export const SECURITY_HEADERS = [
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(process.env['NODE_ENV'] === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];

const config: NextConfig = {
  // The shared data layer is TypeScript source, not a built package, so Next compiles it too.
  transpilePackages: ['@jobsearch/data'],
  // Next doesn't need to tell everyone which framework runs the site.
  poweredByHeader: false,
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: SECURITY_HEADERS }]);
  },
};

// Points next-intl at src/i18n/request.ts, which picks the language for each request.
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default withNextIntl(config);
