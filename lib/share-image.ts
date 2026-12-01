"use client";

/* Save or share pictures made by the app (moment and season cards). Phones get the share sheet (save to
 * Photos, WhatsApp, Messages); computers download the files. Returns false if they couldn't be made. */
export const fileName = (s: string) => (s.replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "card") + ".png";

export async function shareImages(items: { url: string; name: string }[], title: string): Promise<"shared" | "saved" | "cancelled" | false> {
  try {
    const files: File[] = [];
    for (const it of items) {
      const res = await fetch(it.url);
      if (!res.ok) continue;
      files.push(new File([await res.blob()], it.name, { type: "image/png" }));
    }
    if (!files.length) return false;
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title });
        return "shared";
      } catch (e) {
        if ((e as Error).name === "AbortError") return "cancelled";
        // Some phones refuse many files at once: fall through to downloading.
      }
    }
    for (const f of files) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      await new Promise((r) => setTimeout(r, 250));
    }
    return "saved";
  } catch {
    return false;
  }
}
