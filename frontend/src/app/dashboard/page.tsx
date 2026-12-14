"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { DashboardSummary } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, StatusTag } from "@/components/States";
import { BookCard } from "@/components/BookCard";
import { StaffDashboard } from "@/components/StaffDashboard";
import {
  ArrowRightIcon,
  BookIcon,
  DeskIcon,
  HoldIcon,
  ListIcon,
  LoansIcon,
  UsersIcon,
} from "@/components/Icons";

export default function DashboardPage() {
  const { user } = useAuth();
  // Librarians and admins get operational dashboards; members get their reading room.
  if (user && (user.role === "librarian" || user.role === "admin")) {
    return <StaffDashboard role={user.role} />;
  }
  return <ReadingRoomDashboard />;
}

function ReadingRoomDashboard() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const loadDashboard = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    apiRequest<DashboardSummary>("/api/v1/dashboard")
      .then((summary) => {
        if (cancelled) return;
        setDashboard(summary);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat ruang baca.", "Failed to load reading room."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, reloadKey, t]);

  const loanStatusLabel = (status: string) => {
    if (status === "pending") return t("Menunggu petugas", "Pending handover");
    if (status === "overdue") return t("Terlambat", "Overdue");
    if (status === "returned") return t("Dikembalikan", "Returned");
    if (status === "rejected") return t("Ditolak", "Rejected");
    return t("Dipinjam", "Active");
  };

  if (authLoading) {
    return <LoadingState label={t("Memeriksa sesi akun...", "Checking session...")} variant="inline" />;
  }

  if (!user) {
    return (
      <EmptyState
        title={t("Masuk ke akun untuk membuka Ruang Baca", "Sign in to open your Reading Room")}
        description={t(
          "Pantau pinjaman aktif, klaim reservasi yang sudah siap, dan kelola daftar bacaan pribadimu setelah masuk.",
          "Track active loans, claim ready holds, and manage your personal reading lists after signing in."
        )}
        action={
          <>
            <Link href="/login" className="btn-primary">
              {t("Masuk ke Akun", "Sign in")}
            </Link>
            <Link href="/catalog" className="btn-secondary">
              {t("Lihat Katalog Publik", "Browse Public Catalog")}
            </Link>
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-8">
      <section className="folio-card grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.35fr_1fr] lg:items-center">
        <div className="space-y-3.5">
          <p className="font-callnum text-xs font-semibold text-[var(--pine-text)]">
            {t("Ruang Baca Anggota", "Member Reading Room")}
          </p>
          <h1 className="text-[clamp(1.85rem,3.3vw,2.65rem)] font-semibold leading-tight">
            {t(`Halo, ${user.full_name}`, `Welcome back, ${user.full_name}`)}
          </h1>
          <p className="max-w-xl text-base text-[var(--ink-muted)]">
            {t(
              "Periksa jatuh tempo buku yang sedang kamu baca, klaim antrean reservasi tepat waktu, atau jelajahi katalog untuk pinjaman berikutnya.",
              "Check due dates on borrowed editions, claim ready holds on time, or browse the catalog for your next loan."
            )}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/catalog" className="btn-primary">
              <BookIcon className="h-4 w-4" />
              <span>{t("Cari Buku di Katalog", "Browse Catalog")}</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
            {(user.role === "librarian" || user.role === "admin") ? (
              <Link href="/librarian" className="btn-secondary">
                <DeskIcon className="h-4 w-4" />
                <span>{t("Buka Meja Petugas", "Librarian Desk")}</span>
              </Link>
            ) : (
              <Link href="/lists" className="btn-secondary">
                <ListIcon className="h-4 w-4" />
                <span>{t("Daftar Bacaan Saya", "My Reading Lists")}</span>
              </Link>
            )}
            {user.role === "admin" ? (
              <Link href="/admin/users" className="btn-secondary">
                <UsersIcon className="h-4 w-4" />
                <span>{t("Kelola Pengguna", "Manage Users")}</span>
              </Link>
            ) : null}
          </div>
        </div>

        {dashboard ? (
          <aside
            aria-label={t("Ringkasan aktivitas akun", "Account activity summary")}
            className="space-y-3"
          >
            {dashboard.ready_holds_count > 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--warn-border)] bg-[var(--warn-bg)] p-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--warn-text)]">
                    {t(
                      `${dashboard.ready_holds_count} reservasi siap diambil`,
                      `${dashboard.ready_holds_count} holds ready for pickup`
                    )}
                  </p>
                  <p className="text-xs text-[var(--warn-text)] opacity-90">
                    {t("Klaim dalam 48 jam sebelum dialihkan", "Claim within 48 hours before expiry")}
                  </p>
                </div>
                <Link href="/reservations" className="btn-accent shrink-0 px-3.5 text-sm">
                  {t("Klaim", "Claim")}
                </Link>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              <Link
                href="/loans"
                className="interactive-card flex flex-col justify-between p-4 no-underline"
              >
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  {t("Dipinjam", "Active loans")}
                </span>
                <strong className="font-display mt-1 text-2xl font-semibold text-[var(--ink)]">
                  {dashboard.active_loans_count}
                </strong>
              </Link>

              <Link
                href={dashboard.pending_loans_count > 0 ? "/loans" : "/reservations"}
                className="interactive-card flex flex-col justify-between p-4 no-underline"
              >
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  {dashboard.pending_loans_count > 0
                    ? t("Menunggu", "Pending")
                    : t("Antrean", "Waitlist")}
                </span>
                <strong className="font-display mt-1 text-2xl font-semibold text-[var(--ink)]">
                  {dashboard.pending_loans_count > 0
                    ? dashboard.pending_loans_count
                    : dashboard.waiting_holds_count}
                </strong>
              </Link>

              <Link
                href="/lists"
                className="interactive-card flex flex-col justify-between p-4 no-underline"
              >
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  {t("Daftar baca", "Lists")}
                </span>
                <strong className="font-display mt-1 text-2xl font-semibold text-[var(--ink)]">
                  {dashboard.reading_lists_count}
                </strong>
              </Link>
            </div>
          </aside>
        ) : null}
      </section>

      {loading ? (
        <LoadingState label={t("Menyiapkan ruang bacamu...", "Loading your reading room...")} variant="grid" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : dashboard ? (
        <>
          <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
            <section className="folio-card p-6">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <LoansIcon className="h-5 w-5 text-[var(--pine-text)]" />
                  <h2 className="text-xl font-semibold">{t("Pinjaman terbaru", "Recent loans")}</h2>
                </div>
                <Link href="/loans" className="btn-ghost text-sm">
                  <span>{t("Semua pinjaman", "All loans")}</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>

              {dashboard.recent_loans.length === 0 ? (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-[var(--ink-muted)]">
                    {t(
                      "Kamu belum memiliki riwayat pinjaman aktif. Pilih buku dari katalog untuk mengajukan pinjaman 7 hari.",
                      "You have no active loan records yet. Pick a title from the catalog to request a 7-day loan."
                    )}
                  </p>
                  <Link href="/catalog" className="btn-secondary text-sm">
                    <BookIcon className="h-4 w-4" />
                    <span>{t("Jelajahi katalog", "Explore catalog")}</span>
                  </Link>
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--rule)]">
                  {dashboard.recent_loans.map((loan) => (
                    <li key={loan.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <Link
                          href={`/catalog/${loan.book_id}`}
                          className="inline-flex min-h-[44px] items-center font-semibold text-[var(--ink)] underline-offset-4 hover:text-[var(--pine-text)] hover:underline"
                        >
                          {loan.book_title || t("Buku perpustakaan", "Library book")}
                        </Link>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {loan.status === "pending"
                            ? t("Menunggu konfirmasi serah terima petugas", "Awaiting librarian handover")
                            : `${t("Jatuh tempo", "Due")} ${new Date(loan.due_at).toLocaleDateString(dateLocale)}`}
                        </p>
                      </div>
                      <StatusTag
                        tone={
                          loan.status === "overdue" || loan.status === "rejected"
                            ? "danger"
                            : loan.status === "pending"
                              ? "warn"
                              : loan.status === "returned"
                                ? "neutral"
                                : "ok"
                        }
                        label={loanStatusLabel(loan.status)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="folio-card p-6">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <HoldIcon className="h-5 w-5 text-[var(--terracotta-text)]" />
                  <h2 className="text-xl font-semibold">{t("Reservasi aktif", "Active holds")}</h2>
                </div>
                <Link href="/reservations" className="btn-ghost text-sm">
                  <span>{t("Semua reservasi", "All holds")}</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>

              {dashboard.active_holds.length === 0 ? (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-[var(--ink-muted)]">
                    {t(
                      "Tidak ada antrean reservasi saat ini. Jika buku yang kamu cari sedang habis dipinjam, kamu bisa ikut antrean dari halaman detail buku.",
                      "No active waitlist holds right now. Join a hold queue from any checked-out book's detail page."
                    )}
                  </p>
                  <Link href="/lists" className="btn-secondary text-sm">
                    <ListIcon className="h-4 w-4" />
                    <span>
                      {t("Buka daftar bacaan", "Open reading lists")} ({dashboard.reading_lists_count})
                    </span>
                  </Link>
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--rule)]">
                  {dashboard.active_holds.map((hold) => (
                    <li key={hold.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <Link
                          href={`/catalog/${hold.book_id}`}
                          className="inline-flex min-h-[44px] items-center font-semibold text-[var(--ink)] underline-offset-4 hover:text-[var(--pine-text)] hover:underline"
                        >
                          {hold.book_title || t("Buku perpustakaan", "Library book")}
                        </Link>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {t("Urutan antrean", "Queue position")} #{hold.queue_position}
                        </p>
                      </div>
                      <StatusTag
                        tone={hold.status === "ready" ? "warn" : "neutral"}
                        label={
                          hold.status === "ready"
                            ? t("Siap diklaim", "Ready to claim")
                            : t("Menunggu", "Waiting")
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {dashboard.featured_books.length > 0 ? (
            <section className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-semibold">
                    {t("Rekomendasi untuk rak bacamu", "Recommended from the shelf")}
                  </h2>
                  <p className="text-sm text-[var(--ink-muted)]">
                    {t(
                      `Pilihan tertinggi dari ${dashboard.total_books_count} judul di katalog.`,
                      `Highest-rated picks across ${dashboard.total_books_count} catalog titles.`
                    )}
                  </p>
                </div>
                <Link href="/catalog" className="btn-secondary text-sm">
                  <span>{t("Buka katalog lengkap", "Browse full catalog")}</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {dashboard.featured_books.slice(0, 6).map((book, idx) => (
                  <BookCard key={book.id} book={book} index={idx} showDescription />
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
