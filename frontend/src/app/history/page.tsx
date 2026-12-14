"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatIDR, useI18n } from "@/lib/i18n";
import type { Loan, LoanStatus, Paginated } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, StatusTag } from "@/components/States";
import { SearchIcon } from "@/components/Icons";

const PAGE_SIZE = 20;

const STATUSES: LoanStatus[] = ["pending", "active", "overdue", "returned", "rejected"];

export default function LoanHistoryPage() {
  return (
    <Suspense fallback={<LoadingState label="..." variant="list" />}>
      <LoanHistory />
    </Suspense>
  );
}

function LoanHistory() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") as LoanStatus | null;

  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<LoanStatus | "">(
    initialStatus && STATUSES.includes(initialStatus) ? initialStatus : ""
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<Paginated<Loan> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));

  // Debounce typing so every keystroke does not hit the API.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    if (authLoading || !isStaff) return;
    let cancelled = false;
    const params = new URLSearchParams({ scope: "all", page: String(page), limit: String(PAGE_SIZE) });
    if (query) params.set("q", query);
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    apiRequest<Paginated<Loan>>(`/api/v1/loans?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat riwayat.", "Failed to load history."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isStaff, page, query, status, from, to, reloadKey, t]);

  const statusLabel = (loan: Loan) => {
    if (loan.status === "returned" && loan.incident_type === "lost") return t("Hilang (ditutup)", "Lost (closed)");
    switch (loan.status) {
      case "pending":
        return t("Menunggu serah terima", "Awaiting handover");
      case "active":
        return t("Dipinjam", "On loan");
      case "overdue":
        return t("Terlambat", "Overdue");
      case "returned":
        return t("Dikembalikan", "Returned");
      case "rejected":
        return t("Ditolak", "Rejected");
      default:
        return loan.status;
    }
  };
  const statusTone = (loan: Loan): "ok" | "warn" | "danger" | "neutral" => {
    if (loan.status === "overdue" || loan.incident_type === "lost") return "danger";
    if (loan.status === "pending") return "warn";
    if (loan.status === "active") return "ok";
    return "neutral";
  };
  const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(dateLocale) : "-");

  if (authLoading) return <LoadingState label={t("Lagi memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user || !isStaff) {
    return (
      <EmptyState
        title={t("Khusus Petugas & Admin", "Librarians & admins only")}
        description={t(
          "Riwayat peminjaman seluruh anggota hanya bisa dilihat petugas dan admin. Riwayat pinjamanmu sendiri ada di halaman Pinjaman.",
          "The full loan history is for librarians and admins. Your own loan history is on the Loans page."
        )}
        action={
          <Link href={user ? "/loans" : "/login?next=%2Fhistory"} className="btn-primary">
            {user ? t("Buka Pinjaman Saya", "Open My Loans") : t("Masuk", "Sign in")}
          </Link>
        }
      />
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const hasFilters = Boolean(searchInput || status || from || to);

  return (
    <div className="space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Riwayat Peminjaman", "Loan History")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Semua pengajuan, serah terima, pengembalian, denda, dan insiden buku dari seluruh anggota.",
            "Every request, handover, return, fine and book incident across all members."
          )}
        </p>
      </div>

      <form
        className="folio-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end"
        onSubmit={(e) => e.preventDefault()}
      >
        <div>
          <label htmlFor="history-q" className="field-label">
            {t("Cari anggota atau buku", "Search member or book")}
          </label>
          <div className="input-icon-wrap">
            <SearchIcon className="input-icon-left" />
            <input
              id="history-q"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("Nama, email, judul, ISBN", "Name, email, title, ISBN")}
              className="field-input"
            />
          </div>
        </div>
        <div>
          <label htmlFor="history-status" className="field-label">
            Status
          </label>
          <select
            id="history-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as LoanStatus | "");
              setPage(1);
            }}
            className="field-input"
          >
            <option value="">{t("Semua status", "All statuses")}</option>
            <option value="pending">{t("Menunggu serah terima", "Awaiting handover")}</option>
            <option value="active">{t("Dipinjam", "On loan")}</option>
            <option value="overdue">{t("Terlambat", "Overdue")}</option>
            <option value="returned">{t("Dikembalikan", "Returned")}</option>
            <option value="rejected">{t("Ditolak", "Rejected")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="history-from" className="field-label">
            {t("Dari tanggal", "From")}
          </label>
          <input
            id="history-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="history-to" className="field-label">
            {t("Sampai tanggal", "To")}
          </label>
          <input
            id="history-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className="field-input"
          />
        </div>
        <button
          type="button"
          disabled={!hasFilters}
          onClick={() => {
            setSearchInput("");
            setQuery("");
            setStatus("");
            setFrom("");
            setTo("");
            setPage(1);
          }}
          className="btn-secondary"
        >
          {t("Reset", "Reset")}
        </button>
      </form>

      {loading ? (
        <LoadingState label={t("Lagi memuat riwayat...", "Loading history...")} variant="list" />
      ) : error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={t("Tidak ada riwayat yang cocok", "No matching history")}
          description={t(
            "Coba ubah kata kunci, status, atau rentang tanggal.",
            "Try a different keyword, status, or date range."
          )}
        />
      ) : (
        <>
          <p className="text-sm text-[var(--ink-muted)]">
            {t(`${data.total} catatan peminjaman`, `${data.total} loan records`)}
          </p>
          <div className="folio-card overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="border-b border-[var(--rule)] text-xs text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">{t("Diajukan", "Requested")}</th>
                  <th className="px-4 py-3 font-semibold">{t("Anggota", "Member")}</th>
                  <th className="px-4 py-3 font-semibold">{t("Buku", "Book")}</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">{t("Jatuh tempo", "Due")}</th>
                  <th className="px-4 py-3 font-semibold">{t("Dikembalikan", "Returned")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("Denda", "Fine")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("Kompensasi", "Compensation")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule)]">
                {data.items.map((loan) => {
                  const handedOver = loan.status !== "pending" && loan.status !== "rejected";
                  return (
                    <tr key={loan.id} className="align-top">
                      <td className="px-4 py-3 whitespace-nowrap">{fmtDate(loan.requested_at || loan.borrowed_at)}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--ink)]">{loan.user_name}</p>
                        <p className="text-xs text-[var(--ink-muted)]">{loan.user_email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/catalog/${loan.book_id}`}
                          className="font-medium text-[var(--ink)] underline-offset-4 hover:text-[var(--pine)] hover:underline"
                        >
                          {loan.book_title}
                        </Link>
                        <p className="font-callnum text-xs text-[var(--ink-muted)]">{loan.book_isbn}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag tone={statusTone(loan)} label={statusLabel(loan)} />
                        {loan.renew_count > 0 ? (
                          <p className="mt-1 text-xs text-[var(--ink-muted)]">{t("Diperpanjang", "Renewed")}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{handedOver ? fmtDate(loan.due_at) : "-"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{fmtDate(loan.returned_at)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {loan.fine_amount > 0 ? formatIDR(loan.fine_amount) : "-"}
                        {loan.late_days > 0 ? (
                          <p className="text-xs text-[var(--ink-muted)]">{t(`${loan.late_days} hari`, `${loan.late_days} days`)}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {loan.compensation_status === "pending" || loan.compensation_status === "settled" ? (
                          <>
                            {formatIDR(loan.final_compensation)}
                            <p className="text-xs text-[var(--ink-muted)]">
                              {loan.incident_type === "lost" ? t("Hilang", "Lost") : t("Rusak", "Damaged")} ·{" "}
                              {loan.compensation_status === "settled" ? t("lunas", "settled") : t("belum lunas", "unpaid")}
                            </p>
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary">
              {t("Sebelumnya", "Previous")}
            </button>
            <span className="text-sm text-[var(--ink-muted)]">
              {t(`Halaman ${page} dari ${totalPages}`, `Page ${page} of ${totalPages}`)}
            </span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn-secondary">
              {t("Berikutnya", "Next")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
