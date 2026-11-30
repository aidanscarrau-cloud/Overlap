import type { SupabaseClient } from "@supabase/supabase-js";
import { prepareLogo } from "./logo";

/* Profile pictures live in a private Storage bucket ("avatars", update 46): only people in the same club can
 * open them, through short-lived signed links. The database keeps the file's address in its old public form
 * (it only names the file); avatarPath() turns either form into the file's path. */

const SIGN_SECONDS = 7 * 24 * 3600;

export function avatarPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/avatars\/([^?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Signed links for many pictures at once: { stored address -> link you can show }. Unreadable ones are left out. */
export async function signAvatars(supabase: SupabaseClient, urls: string[]): Promise<Record<string, string>> {
  const paths = [...new Set(urls.map(avatarPath).filter((p): p is string => !!p))];
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from("avatars").createSignedUrls(paths, SIGN_SECONDS);
  if (error || !data) return {};
  const byPath = new Map(data.filter((d) => d.signedUrl && !d.error).map((d) => [d.path, d.signedUrl]));
  const out: Record<string, string> = {};
  for (const u of urls) {
    const p = avatarPath(u);
    const s = p ? byPath.get(p) : undefined;
    if (s) out[u] = s;
  }
  return out;
}

/** Upload a profile picture into the person's own folder. Returns the address to store and a link to show now. */
export async function uploadAvatar(supabase: SupabaseClient, userId: string, file: File) {
  const blob = await prepareLogo(file);
  const ext = blob.type === "image/webp" ? "webp" : "png";
  const path = `${userId}/${crypto.randomUUID().replace(/-/g, "")}.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(/bucket not found/i.test(error.message) ? "Profile pictures aren't set up yet. Run update 32 in Supabase, then try again." : error.message);
  const stored = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const signed = await supabase.storage.from("avatars").createSignedUrl(path, SIGN_SECONDS);
  return { stored, display: signed.data?.signedUrl ?? stored };
}

export async function removeAvatarFile(supabase: SupabaseClient, url: string | null | undefined) {
  const path = avatarPath(url);
  if (path) await supabase.storage.from("avatars").remove([path]);
}
