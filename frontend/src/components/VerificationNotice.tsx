"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { MyVerification } from "@/lib/types";
import { ArrowRightIcon, IdCardIcon } from "@/components/Icons";

/** Loads the signed-in member's KTP/KTM verification status. */
export function useMyVerification() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [fetched, setFetched] = useState<MyVerification | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const isMember = user?.role === "member";

  useEffect(() => {
    if (!isMember) return;
    let cancelled = false;
    apiRequest<MyVerification>("/api/v1/verification/me", { skipAuthRedirect: true })
      .then((res) => {
        if (!cancelled) setFetched(res);
      })
      .catch(() => {
        if (!cancelled) setFetched(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isMember, user?.id, pathname, reloadKey]);

  useEffect(() => {
    const onUpdated = () => setReloadKey((k) => k + 1);
    window.addEventListener("dlms:verification-updated", onUpdated);
    return () => window.removeEventListener("dlms:verification-updated", onUpdated);
  }, []);

  const reload = useCallback(async () => {
    setReloadKey((k) => k + 1);
    window.dispatchEvent(new Event("dlms:verification-updated"));
  }, []);

  const data: MyVerification | null = !user ? null : isMember ? fetched : { status: "not_required" };
  return { verification: data, reload, canBorrow: !isMember || data?.status === "verified" };
}

/** Persistent slim verification strip rendered across all pages for unverified members. */
export function GlobalVerificationBar() {
  const { verification } = useMyVerification();
  const { t } = useI18n();
  const pathname = usePathname();

  if (!verification || verification.status === "verified" || verification.status === "not_required") {
    return null;
  }

  const rejected = verification.status === "rejected";
  const missing = verification.status === "none";
  const isDanger = rejected || missing;
  const onProfile = pathname === "/profile";

  const toneClasses = isDanger
    ? "border-[var(--danger)]/35 bg-[var(--danger-bg)] text-[var(--danger)]"
    : "border-[var(--warn-border)]/35 bg-[var(--warn-bg)] text-[var(--warn-text)]";

  const title = rejected
    ? t("Verifikasi identitas ditolak", "ID verification rejected")
    : missing
      ? t("Identitas KTP/KTM belum diunggah", "KTP/KTM ID not uploaded yet")
      : t("Identitas sedang diverifikasi petugas", "ID verification is in review");

  const detail = rejected
    ? t(
        `Catatan: "${verification.verification?.reject_reason ?? "-"}". Unggah ulang foto identitas agar dapat meminjam buku.`,
        `Staff note: "${verification.verification?.reject_reason ?? "-"}". Re-upload your ID photo to borrow books.`
      )
    : missing
      ? t(
          "Unggah KTP atau KTM untuk membuka akses peminjaman dan reservasi.",
          "Upload your KTP or KTM to unlock borrowing and reservations."
        )
      : t(
          "Kamu tetap bisa menjelajah katalog dan membuat daftar bacaan; peminjaman aktif setelah disetujui.",
          "You can browse the catalog and build reading lists while waiting; borrowing unlocks once approved."
        );

  return (
    <div role="status" aria-live="polite" className={`border-b text-sm ${toneClasses}`}>
      <div className="site-wrap flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
          <IdCardIcon className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />
          <p className="min-w-0 leading-snug">
            <strong className="font-semibold">{title}.</strong>{" "}
            <span className="opacity-90">{detail}</span>
          </p>
        </div>
        {!onProfile ? (
          <Link
            href="/profile#verifikasi"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-current/25 bg-[var(--folio)]/70 px-3 py-1 text-xs font-semibold transition-colors hover:bg-[var(--folio)]"
          >
            <span>
              {isDanger
                ? t("Unggah ulang identitas", "Re-upload ID")
                : t("Lihat status", "View status")}
            </span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** Inline card notice shown in context (e.g. beside disabled borrow actions). */
export function VerificationNotice({ data, compact = false }: { data: MyVerification | null; compact?: boolean }) {
  const { t } = useI18n();
  if (!data || data.status === "verified" || data.status === "not_required") return null;

  const rejected = data.status === "rejected";
  const missing = data.status === "none";
  const tone = rejected || missing ? "danger" : "warn";
  const styles =
    tone === "danger"
      ? "border-[var(--danger)] bg-[var(--danger-bg)] text-[var(--danger)]"
      : "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]";

  const title = rejected
    ? t("Verifikasi identitas ditolak", "ID verification rejected")
    : missing
      ? t("Identitas belum diunggah", "ID not uploaded yet")
      : t("Akun sedang diverifikasi", "Account is being verified");
  const body = rejected
    ? t(
        `Alasan petugas: "${data.verification?.reject_reason ?? "-"}". Unggah ulang foto KTP/KTM di halaman Profil agar bisa meminjam.`,
        `Staff note: "${data.verification?.reject_reason ?? "-"}". Re-upload your KTP/KTM on the Profile page to borrow.`
      )
    : missing
      ? t("Unggah foto KTP/KTM di halaman Profil. Peminjaman dan reservasi terbuka setelah petugas memverifikasi.", "Upload your KTP/KTM on the Profile page. Borrowing and holds open after staff verify it.")
      : t(
          "Petugas sedang memeriksa KTP/KTM kamu. Sambil menunggu, kamu bisa menjelajah katalog dan membuat daftar bacaan; peminjaman & reservasi terbuka setelah disetujui.",
          "Staff are checking your KTP/KTM. Meanwhile you can browse and build reading lists; borrowing & holds open once approved."
        );

  return (
    <div role="status" className={`notice-enter flex items-start gap-3 rounded-xl border p-4 text-sm ${styles}`}>
      <IdCardIcon className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{title}</p>
        {!compact ? <p className="font-medium opacity-90">{body}</p> : null}
        {rejected || missing ? (
          <Link href="/profile#verifikasi" className="inline-flex min-h-[36px] items-center font-semibold underline underline-offset-4">
            {t("Unggah ulang identitas", "Re-upload ID")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
