"use client";

import React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { AlertIcon, HomeIcon } from "@/components/Icons";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="mx-auto max-w-xl py-10">
      <div role="alert" className="folio-card flex flex-col items-center p-8 text-center sm:p-10">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-bg)] text-[var(--danger)]">
          <AlertIcon className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold text-[var(--ink)] sm:text-3xl">
          {t("Terjadi gangguan sementara", "Something went wrong")}
        </h1>
        <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
          {t(
            "Maaf, halaman ini belum bisa dimuat dengan normal. Kamu bisa mencoba memuat ulang atau kembali ke beranda.",
            "Sorry, this page could not load properly right now. You can try reloading or head back to the homepage."
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="btn-primary text-sm">
            {t("Muat ulang halaman", "Reload page")}
          </button>
          <Link href="/" className="btn-secondary text-sm">
            <HomeIcon className="h-4 w-4" />
            <span>{t("Kembali ke Beranda", "Back to Home")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
