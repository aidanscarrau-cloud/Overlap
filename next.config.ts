import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Standard browser protections on every page and API response.
const securityHeaders = [
  // Only ever load the site over HTTPS (for two years, including subdomains).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Nobody can show Overlap inside their own site (stops "clickjacking" tricks).
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  // Browsers mustn't guess file types (a picture can't be run as a script).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Links to other sites don't carry the page address (which can include ids and tokens).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app doesn't use the microphone, location or payment features, so no page can ask for them.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Reuse pages you've already opened for a few minutes instead of asking the server again.
  // Saving anything refreshes them straight away.
  experimental: { staleTimes: { dynamic: 180, static: 300 } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

// Sentry (error alerts). Readable error locations need SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT at
// build time; without them errors are still reported, just harder to read.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  widenClientFileUpload: false,
});
