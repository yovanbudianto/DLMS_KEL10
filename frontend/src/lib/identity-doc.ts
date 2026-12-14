// Helpers for the KTP/KTM identity document used at registration.
// The rules mirror backend/internal/concepts/verification so mistakes are
// caught before upload; the backend still re-checks everything.
import { ApiError } from "@/lib/api";
import { sanitizeErrorText, toHumanErrorMessage } from "@/lib/error-messages";
import type { DocumentType } from "@/lib/types";

type T = (id: string, en: string) => string;

export const MAX_DOC_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 1600; // phone photos are scaled down to this before upload

export function normalizeDocNumber(raw: string): string {
  return raw.replace(/[\s.-]/g, "").toUpperCase();
}

// NIK: 16 digits, province code 11-94, birth date DDMMYY (women add 40 to the day).
export function isValidNIK(nik: string): boolean {
  if (!/^\d{16}$/.test(nik)) return false;
  const prov = Number(nik.slice(0, 2));
  let day = Number(nik.slice(6, 8));
  const month = Number(nik.slice(8, 10));
  if (day > 40) day -= 40;
  return prov >= 11 && prov <= 94 && day >= 1 && day <= 31 && month >= 1 && month <= 12 && nik.slice(12) !== "0000";
}

export function isValidNIM(nim: string): boolean {
  return /^[A-Z0-9]{5,20}$/.test(nim);
}

export interface DocDraft {
  type: DocumentType;
  number: string;
  institution: string;
  image: string; // data URL after compression
  imageName: string;
}

export const emptyDocDraft: DocDraft = { type: "ktp", number: "", institution: "", image: "", imageName: "" };

export function validateDocDraft(d: DocDraft, t: T): Record<string, string> {
  const errs: Record<string, string> = {};
  const n = normalizeDocNumber(d.number);
  if (d.type === "ktp" && !isValidNIK(n)) {
    errs.document_number = t(
      "NIK harus 16 angka sesuai KTP (kode provinsi dan tanggal lahir harus valid).",
      "NIK must be the 16 digits on your KTP (valid province code and birth date)."
    );
  }
  if (d.type === "ktm") {
    if (!isValidNIM(n)) errs.document_number = t("NIM harus 5–20 huruf atau angka.", "Student number must be 5–20 letters or digits.");
    const inst = d.institution.trim();
    if (inst.length < 3 || inst.length > 120) errs.institution = t("Isi nama kampus (3–120 karakter).", "Enter your campus name (3–120 characters).");
  }
  if (!d.image) errs.document_image = t("Unggah foto KTP/KTM kamu.", "Upload a photo of your KTP/KTM.");
  return errs;
}

export function docPayload(d: DocDraft) {
  return {
    document_type: d.type,
    document_number: normalizeDocNumber(d.number),
    institution: d.type === "ktm" ? d.institution.trim() : "",
    document_image: d.image,
  };
}

/**
 * Reads an image file, scales it to at most 1600 px and re-encodes it as JPEG
 * so phone photos fit under the 2 MB limit. Rejects non-images and tiny photos.
 */
export async function prepareDocImage(file: File, t: T): Promise<string> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) {
    throw new Error(t("Format foto harus JPG atau PNG.", "Photo must be a JPG or PNG."));
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(t("Ukuran foto terlalu besar (maks. 10 MB sebelum dikompres).", "Photo is too large (max 10 MB before compression)."));
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(t("Foto tidak bisa dibaca.", "The photo could not be read.")));
      el.src = url;
    });
    if (img.naturalWidth < 300 || img.naturalHeight < 150) {
      throw new Error(t("Foto terlalu kecil. Gunakan foto minimal 300 piksel lebarnya.", "Photo is too small. Use one at least 300 pixels wide."));
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(t("Browser tidak mendukung pemrosesan foto.", "Your browser cannot process the photo."));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.88, 0.78, 0.65]) {
      const data = canvas.toDataURL("image/jpeg", q);
      if ((data.length * 3) / 4 < MAX_DOC_BYTES) return data;
    }
    throw new Error(t("Foto masih lebih dari 2 MB setelah dikompres.", "Photo is still over 2 MB after compression."));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Translates API or client errors into plain, everyday language without technical jargon.
export function friendlyError(err: unknown, t: T, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const locale = t("id", "en") as "id" | "en";
  if (err instanceof ApiError) {
    return toHumanErrorMessage({
      status: err.status,
      code: err.code,
      rawMessage: err.rawMessage || err.message,
      locale,
    });
  }
  return sanitizeErrorText(err.message, fallback, locale);
}
