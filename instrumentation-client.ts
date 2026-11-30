// Errors in people's browsers, sent to Sentry. Off unless NEXT_PUBLIC_SENTRY_DSN is set, and loaded only
// then, so it adds nothing to the app's size otherwise. No screen recordings, no personal data.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Promise.all([import("@sentry/nextjs"), import("./lib/sentry-scrub")])
    .then(([Sentry, { scrubEvent, scrubBreadcrumb }]) =>
      Sentry.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_VERCEL_ENV || "development",
        // Collect no personal data: no user details, cookies, headers, bodies or query strings.
        dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
        tracesSampleRate: 0,
        beforeSend: scrubEvent,
        beforeBreadcrumb: scrubBreadcrumb,
        // After an update, old pages can fail to load new code; they reload themselves, so don't report it.
        ignoreErrors: [/Loading chunk [\d]+ failed/, /ChunkLoadError/, /Failed to fetch dynamically imported module/],
      }),
    )
    .catch(() => {});
}
