import type { ErrorEvent, Breadcrumb } from "@sentry/nextjs";

/* What goes to Sentry: the error and where it happened, never people's details. Cookies, headers, request
 * bodies, the user's identity, email addresses and the secret parts of links (offer and invite tokens, codes,
 * ids) are removed before anything leaves the browser or server. */

const SECRET_PATHS = /\/(t\/offer|join|api\/calendar|reset-password)\/[^/?#\s]+/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LONG_ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const QUERY = /\?[^#\s"']*/g;

export function clean(s: string | undefined): string | undefined {
  if (!s) return s;
  return s.replace(SECRET_PATHS, "/$1/[hidden]").replace(EMAIL, "[email]").replace(LONG_ID, "[id]").replace(QUERY, "?[hidden]");
}

export function scrubEvent(event: ErrorEvent): ErrorEvent | null {
  delete event.user;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
    event.request.query_string = undefined;
    event.request.url = clean(event.request.url);
  }
  if (event.message) event.message = clean(event.message);
  for (const ex of event.exception?.values ?? []) ex.value = clean(ex.value);
  if (event.transaction) event.transaction = clean(event.transaction);
  event.breadcrumbs = (event.breadcrumbs ?? []).map(scrubBreadcrumb).filter((b): b is Breadcrumb => !!b);
  return event;
}

export function scrubBreadcrumb(b: Breadcrumb): Breadcrumb | null {
  // Console output can contain anything (names, messages): leave it out.
  if (b.category === "console") return null;
  const data = b.data ? { ...b.data } : undefined;
  if (data) for (const k of ["url", "from", "to"]) if (typeof data[k] === "string") data[k] = clean(data[k] as string);
  return { ...b, message: clean(b.message), data };
}
