"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { EbookInfo, MyVerification } from "@/lib/types";
import { NoticeBanner } from "@/components/States";
import { EbookIcon } from "@/components/Icons";

const MAX_MB = 15;

function readCsrf(): string {
  const m = document.cookie.split("; ").find((c) => c.startsWith("dlms_csrf="));
  return m ? decodeURIComponent(m.slice("dlms_csrf=".length)) : "";
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** E-book block on the book detail page: read button for readers, upload/replace/remove for staff. */
export function EbookPanel({
  bookId,
  ebook,
  verification,
  onChanged,
}: {
  bookId: string;
  ebook?: EbookInfo;
  verification: MyVerification | null;
  onChanged: () => Promise<void> | void;
}) {
  const { user } = useAuth();
  const { t, dateLocale } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));
  const verified = !user || isStaff || verification?.status === "verified";

  if (!ebook && !isStaff) return null;

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    if (file.type && file.type !== "application/pdf") {
      setError(t("File e-book harus PDF.", "The e-book file must be a PDF."));
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(t(`Ukuran PDF maksimal ${MAX_MB} MB.`, `PDF must be at most ${MAX_MB} MB.`));
      return;
    }
    setBusy(true);
    try {
      // Raw PDF body (not JSON), so the shared JSON helper is not used here.
      const res = await fetch(`/api/v1/books/${bookId}/ebook`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/pdf", "X-CSRF-Token": readCsrf(), "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
        throw new ApiError(res.status, body?.error?.code || "upload_failed", "upload failed");
      }
      setNotice(t("E-book tersimpan. Anggota terverifikasi sekarang bisa membacanya.", "E-book saved. Verified members can read it now."));
      await onChanged();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "body_too_large"
          ? t(`Ukuran PDF maksimal ${MAX_MB} MB.`, `PDF must be at most ${MAX_MB} MB.`)
          : code === "validation_error"
            ? t("File bukan PDF yang valid.", "The file is not a valid PDF.")
            : t("Gagal mengunggah e-book.", "Failed to upload the e-book.")
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t("Hapus e-book dari buku ini?", "Remove the e-book from this title?"))) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/v1/books/${bookId}/ebook`, { method: "DELETE" });
      setNotice(t("E-book dihapus.", "E-book removed."));
      await onChanged();
    } catch {
      setError(t("Gagal menghapus e-book.", "Failed to remove the e-book."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <EbookIcon className="h-5 w-5 shrink-0 text-[var(--pine-text)]" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--ink)]">{ebook ? t("E-book tersedia", "E-book available") : t("Belum ada e-book", "No e-book yet")}</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              {ebook
                ? `PDF · ${formatSize(ebook.size_bytes)} · ${t("diunggah", "uploaded")} ${new Date(ebook.uploaded_at).toLocaleDateString(dateLocale)}`
                : t("Unggah PDF agar anggota bisa membaca online.", "Upload a PDF so members can read online.")}
            </p>
          </div>
        </div>
        {ebook ? (
          !user ? (
            <Link href={`/login?next=${encodeURIComponent(`/catalog/${bookId}/baca`)}`} className="btn-secondary text-sm">
              {t("Masuk untuk membaca", "Sign in to read")}
            </Link>
          ) : verified ? (
            <Link href={`/catalog/${bookId}/baca`} className="btn-primary text-sm">
              <EbookIcon className="h-4 w-4" />
              <span>{t("Baca e-book", "Read e-book")}</span>
            </Link>
          ) : null
        ) : null}
      </div>
      {ebook && user && !verified ? (
        <p className="text-xs font-medium text-[var(--warn-text)]">
          {t("E-book bisa dibaca setelah KTP/KTM kamu diverifikasi petugas.", "You can read e-books once staff verify your KTP/KTM.")}
        </p>
      ) : null}

      {isStaff ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3">
          <input ref={fileRef} type="file" accept="application/pdf" onChange={upload} className="sr-only" id={`ebook-file-${bookId}`} />
          <label htmlFor={`ebook-file-${bookId}`} className="btn-secondary cursor-pointer text-sm" aria-disabled={busy}>
            {busy ? t("Memproses...", "Processing...") : ebook ? t("Ganti PDF", "Replace PDF") : t("Unggah PDF e-book", "Upload e-book PDF")}
          </label>
          {ebook ? (
            <button type="button" onClick={remove} disabled={busy} className="btn-secondary text-sm text-[var(--danger)]">
              {t("Hapus e-book", "Remove e-book")}
            </button>
          ) : null}
          <span className="text-xs text-[var(--ink-muted)]">{t(`PDF, maks. ${MAX_MB} MB`, `PDF, max ${MAX_MB} MB`)}</span>
        </div>
      ) : null}
      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {error ? <NoticeBanner tone="danger" message={error} /> : null}
    </div>
  );
}
