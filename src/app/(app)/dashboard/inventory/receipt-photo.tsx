"use client";

import { useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Button, Spinner } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const LONG_SIDE = 1600;

/** Scaled down, so a phone photo of a receipt stays small but readable. */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.8));
}

/** An optional photo of the receipt: uploaded at once, and the form carries its path. */
export function ReceiptPhoto({ farmId, initial }: { farmId: string; initial?: { path: string; url: string | null } | null }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ path: string; url: string | null; fresh: boolean } | null>(initial ? { ...initial, fresh: false } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bucket = () => createClient().storage.from("receipts");

  // One uploaded just now belongs to no purchase yet; a saved one is deleted when the form is saved.
  const discard = () => {
    if (photo?.fresh) void bucket().remove([photo.path]);
  };

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/") || file.size > MAX_INPUT_BYTES) return setError(t("stock.photoBad"));
    setBusy(true);
    try {
      const blob = await toJpeg(file);
      const path = `${farmId}/${crypto.randomUUID()}.jpg`;
      const { error: failed } = await bucket().upload(path, blob, { contentType: "image/jpeg" });
      if (failed) throw failed;
      discard();
      setPhoto({ path, url: URL.createObjectURL(blob), fresh: true });
    } catch {
      setError(t("stock.photoFailed"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium text-stone-700">{t("stock.photoOptional")}</span>
      <input type="hidden" name="photo_path" value={photo?.path ?? ""} />
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label={t("stock.photoOptional")} tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} data-testid="receipt-input" />
      <div className="flex flex-wrap items-center gap-3">
        {photo?.url && (
          // eslint-disable-next-line @next/next/no-img-element -- a private photo behind a short-lived link
          <img src={photo.url} alt={t("stock.photo")} className="h-20 w-20 rounded-lg border border-stone-200 object-cover" />
        )}
        <Button type="button" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy && <Spinner className="mr-2" />}
          {t(photo ? "stock.photoChange" : "stock.photoAdd")}
        </Button>
        {photo && !busy && (
          <Button type="button" variant="ghost" onClick={() => { discard(); setPhoto(null); }}>
            {t("stock.photoRemove")}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
