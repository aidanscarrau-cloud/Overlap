/** Where to go after signing in: only a path on this site. Rejects "//evil.com", "/\evil.com" (browsers read
 * a backslash as a slash) and anything with control characters, which could send someone to another site. */
export function safeNext(raw: string | null | undefined, fallback = "/home"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}
