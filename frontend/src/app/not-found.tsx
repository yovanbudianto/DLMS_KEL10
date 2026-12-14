"use client";

import React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { BookIcon, HomeIcon } from "@/components/Icons";

export default function NotFoundPage() {
  const { t } = useI18n();

  return (
    <div className="mx-auto max-w-xl py-10">
      <div className="folio-card flex flex-col items-center p-8 text-center sm:p-10">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--pine-text)]">
          <BookIcon className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold text-[var(--ink)] sm:text-3xl">
          {t("Halaman tidak ditemukan", "Page not found")}
        </h1>
        <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
          {t(
            "Tautan yang kamu buka mungkin salah ketik, sudah dipindahkan, atau koleksi yang dicari tidak lagi tersedia.",
            "The link you opened may be mistyped, moved, or the item is no longer available."
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn-primary text-sm">
            <HomeIcon className="h-4 w-4" />
            <span>{t("Kembali ke Beranda", "Back to Home")}</span>
          </Link>
          <Link href="/catalog" className="btn-secondary text-sm">
            <BookIcon className="h-4 w-4" />
            <span>{t("Jelajahi Katalog", "Browse Catalog")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
