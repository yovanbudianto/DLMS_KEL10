"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatIDR, useI18n } from "@/lib/i18n";
import type { Loan, Paginated } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";

export default function LoansPage() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const [statusFilter, setStatusFilter] = useState("");
  const [data, setData] = useState<Paginated<Loan> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [nowMs] = useState(() => Date.now());

  const loadLoans = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const qs = `?limit=100${statusFilter ? `&status=${statusFilter}` : ""}`;
      const res = await apiRequest<Paginated<Loan>>(`/api/v1/loans${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memuat daftar pinjaman.", "Failed to load loans."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, t]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    const qs = `?limit=100${statusFilter ? `&status=${statusFilter}` : ""}`;
    apiRequest<Paginated<Loan>>(`/api/v1/loans${qs}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar pinjaman.", "Failed to load loans."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, statusFilter, t]);

  const handleRenew = async (id: string) => {
    setBusyId(id);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/loans/${id}/renew`, { method: "POST" });
      setNotice(t("Masa pinjam diperpanjang 7 hari.", "Loan extended by 7 days."));
      await loadLoans();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal memperpanjang pinjaman.", "Could not renew loan."));
    } finally {
      setBusyId("");
    }
  };

  const formatDueRelative = (dueAt: string, status: Loan["status"]): string => {
    if (status === "returned" || status === "pending" || status === "rejected") return "";
    const msPerDay = 86_400_000;
    const diffDays = Math.ceil((new Date(dueAt).getTime() - nowMs) / msPerDay);
    if (diffDays < 0) {
      const overdue = Math.abs(diffDays);
      return t(`Terlambat ${overdue} hari`, `${overdue} days overdue`);
    }
    if (diffDays === 0) return t("Sudah waktunya mengembalikan buku hari ini", "Due today");
    if (diffDays === 1) return t("Jatuh tempo besok", "Due tomorrow");
    return t(`Sisa ${diffDays} hari lagi`, `Due in ${diffDays} days`);
  };

  const statusLabel = (st: Loan["status"]) => {
    if (st === "pending") return t("Menunggu petugas", "Pending handover");
    if (st === "overdue") return t("Terlambat", "Overdue");
    if (st === "returned") return t("Dikembalikan", "Returned");
    if (st === "rejected") return t("Ditolak", "Rejected");
    return t("Dipinjam", "Active");
  };

  if (authLoading) return <LoadingState label={t("Lagi memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk dulu untuk melihat pinjamanmu", "Sign in to view your loans")}
        description={t(
          "Daftar buku yang sedang dipinjam, tanggal jatuh tempo, dan riwayat perpanjangan muncul di sini setelah kamu masuk.",
          "Your borrowed books, due dates, and renewal status appear here after signing in."
        )}
        action={<Link href="/login" className="btn-primary">{t("Masuk", "Sign in")}</Link>}
      />
    );
  }
  if (user.role !== "member") {
    return (
      <EmptyState
        title={t("Halaman ini khusus anggota", "This page is for members")}
        description={t(
          "Akun petugas dan admin tidak meminjam buku. Lihat seluruh riwayat peminjaman anggota di halaman Riwayat.",
          "Librarian and admin accounts do not borrow books. See every member's loan history on the History page."
        )}
        action={
          <Link href="/history" className="btn-primary">
            {t("Buka Riwayat Peminjaman", "Open Loan History")}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4 border-b border-[var(--rule)] pb-5">
        <div>
          <h1 className="text-[clamp(1.8rem,3.2vw,2.5rem)] font-semibold">{t("Pinjaman Saya", "My Loans")}</h1>
          <p className="mt-1 text-base text-[var(--ink-muted)]">
            {t(
              "Maksimal 5 buku aktif, durasi 7 hari sejak serah terima petugas, perpanjangan 1x (+7 hari) sebelum jatuh tempo, denda keterlambatan Rp3.000/hari.",
              "Max 5 active books, 7-day term starting at librarian handover, 1 renewal (+7 days) before due date, Rp3,000/day late fine."
            )}
          </p>
        </div>
        <div role="group" aria-label={t("Filter status pinjaman", "Filter loan status")} className="flex flex-wrap gap-2">
          {[
            { value: "", label: t("Semua", "All") },
            { value: "active", label: t("Sedang dipinjam", "Active") },
            { value: "pending", label: t("Menunggu petugas", "Pending handover") },
            { value: "overdue", label: t("Terlambat", "Overdue") },
            { value: "returned", label: t("Dikembalikan", "Returned") },
            { value: "rejected", label: t("Ditolak", "Rejected") },
          ].map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              aria-pressed={statusFilter === opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className="filter-chip"
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      {loading ? (
        <LoadingState label={t("Lagi memuat pinjamanmu...", "Loading your loans...")} variant="list" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadLoans(true)} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={t("Belum ada pinjaman", "No loans found")}
          description={
            statusFilter
              ? t("Tidak ada pinjaman dengan status yang dipilih.", "No loans match this status filter.")
              : t("Kamu belum meminjam buku apa pun. Cari bacaan dulu di katalog, yuk.", "You have no loans yet. Browse the catalog to pick a book.")
          }
          action={
            statusFilter ? (
              <button type="button" onClick={() => setStatusFilter("")} className="btn-secondary">
                {t("Tampilkan semua pinjaman", "Show all loans")}
              </button>
            ) : (
              <Link href="/catalog" className="btn-primary">
                {t("Buka katalog", "Browse catalog")}
              </Link>
            )
          }
        />
      ) : (
        <ul className="space-y-3.5">
          {data.items.map((loan, idx) => (
            <li
              key={loan.id}
              className="folio-card folio-enter flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              style={{ "--stagger": Math.min(idx, 8) } as React.CSSProperties}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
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
                    label={
                      loan.status === "returned" && loan.incident_type === "lost"
                        ? t("Ditutup (buku hilang)", "Closed (book lost)")
                        : statusLabel(loan.status)
                    }
                  />
                  {loan.status === "active" || loan.status === "overdue" || loan.status === "returned" ? (
                    <span className="font-callnum text-xs text-[var(--ink-muted)]">
                      {t("Perpanjangan", "Renewals")}: {loan.renew_count}/1
                    </span>
                  ) : null}
                  {loan.status === "active" || loan.status === "overdue" ? (
                    <span
                      className={`text-xs font-semibold ${
                        loan.status === "overdue"
                          ? "text-[var(--danger)]"
                          : "text-[var(--terracotta)]"
                      }`}
                    >
                      {formatDueRelative(loan.due_at, loan.status)}
                    </span>
                  ) : null}
                </div>

                <h2 className="text-xl font-semibold">
                  <Link
                    href={`/catalog/${loan.book_id}`}
                    className="inline-flex min-h-[44px] items-center hover:text-[var(--pine)] hover:underline underline-offset-4"
                  >
                    {loan.book_title || t("Buku perpustakaan", "Library book")}
                  </Link>
                </h2>

                <p className="text-sm text-[var(--ink-muted)]">
                  {loan.book_author}
                  {loan.status === "pending" ? (
                    <>
                      {" · "}
                      {t("Diajukan", "Requested")}{" "}
                      {new Date(loan.requested_at || loan.borrowed_at).toLocaleDateString(dateLocale)}
                    </>
                  ) : (
                    <>
                      {" · "}
                      {t("Dipinjam", "Borrowed")} {new Date(loan.borrowed_at).toLocaleDateString(dateLocale)} ·{" "}
                      {t("Jatuh tempo", "Due")}{" "}
                      <strong className="text-[var(--ink)]">
                        {new Date(loan.due_at).toLocaleDateString(dateLocale)}
                      </strong>
                    </>
                  )}
                </p>

                {loan.fine_amount > 0 ? (
                  <p className="text-xs font-semibold text-[var(--danger)]">
                    {t(
                      `Denda keterlambatan (${loan.late_days} hari): ${formatIDR(loan.fine_amount)}`,
                      `Late fine (${loan.late_days} days): ${formatIDR(loan.fine_amount)}`
                    )}
                  </p>
                ) : null}

                {loan.incident_type ? (
                  <p className="text-xs font-semibold text-[var(--terracotta)]">
                    {t(
                      `Catatan ${loan.incident_type === "lost" ? "buku hilang" : "buku rusak"}: kompensasi ${formatIDR(loan.final_compensation)} (${loan.compensation_status === "settled" ? "Lunas" : "Menunggu penyelesaian"})`,
                      `${loan.incident_type === "lost" ? "Lost" : "Damaged"} book compensation: ${formatIDR(loan.final_compensation)} (${loan.compensation_status})`
                    )}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col items-start gap-2 sm:items-end">
                {loan.status === "active" && loan.renew_count < 1 ? (
                  <button
                    type="button"
                    disabled={busyId === loan.id}
                    onClick={() => void handleRenew(loan.id)}
                    className="btn-secondary"
                  >
                    {t("Perpanjang (+7 hari)", "Renew (+7 days)")}
                  </button>
                ) : null}
                {loan.status === "pending" ? (
                  <p className="text-xs text-[var(--ink-muted)]">
                    {t("Ambil di meja petugas untuk mulai pinjam", "Pick up at desk to start loan")}
                  </p>
                ) : loan.status === "active" || loan.status === "overdue" ? (
                  <p className="text-xs text-[var(--ink-muted)]">
                    {t("Pengembalian dikonfirmasi oleh petugas", "Return is confirmed by librarian")}
                  </p>
                ) : loan.returned_at ? (
                  <p className="text-xs text-[var(--ink-muted)]">
                    {t("Dikembalikan", "Returned")} {new Date(loan.returned_at).toLocaleDateString(dateLocale)}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
