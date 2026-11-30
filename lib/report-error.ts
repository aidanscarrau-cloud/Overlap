/** Send an error to Sentry from an error screen (only if it's switched on; loaded only when needed). */
export function reportError(error: unknown) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  import("@sentry/nextjs").then((S) => S.captureException(error)).catch(() => {});
}
