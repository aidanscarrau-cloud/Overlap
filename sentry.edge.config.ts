import * as Sentry from "@sentry/nextjs";
import { scrubBreadcrumb, scrubEvent } from "./lib/sentry-scrub";

// Errors in middleware (edge). Off unless SENTRY_DSN is set (Vercel).
const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn)
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV || "development",
    // Collect no personal data: no user details, cookies, headers, bodies or query strings.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0.05,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
