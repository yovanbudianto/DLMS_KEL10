"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatIDR, useI18n } from "@/lib/i18n";
import type { Loan, StaffOverview } from "@/lib/types";
import { ErrorState, LoadingState, StatusTag } from "@/components/States";
import { ArrowRightIcon, DeskIcon, HistoryIcon, ReportIcon, UsersIcon, IdCardIcon, HoldIcon } from "@/components/Icons";

function Metric({
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "neutral" | "warn" | "danger";
  href?: string;
}) {
  const ring =
    tone === "danger"
      ? "border-[var(--danger)]"
      : tone === "warn"
        ? "border-[var(--terracotta)]"
        : "border-[var(--rule)]";
  const body = (
    <>
      <p className="text-xs font-medium text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold text-[var(--ink)]">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{hint}</p> : null}
    </>
  );
  return href ? (
    <Link href={href} className={`folio-card block border p-4 no-underline transition-colors hover:bg-[var(--paper-deep)] ${ring}`}>
      {body}
    </Link>
  ) : (
    <div className={`folio-card border p-4 ${ring}`}>{body}</div>
  );
}

function LoanList({ loans, empty, render }: { loans: Loan[]; empty: string; render: (l: Loan) => React.ReactNode }) {
  if (loans.length === 0) return <p className="mt-2 text-sm text-[var(--ink-muted)]">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-[var(--rule)]">
      {loans.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--ink)]">{l.book_title}</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              {l.user_name} · {l.user_email}
            </p>
          </div>
          {render(l)}
        </li>
      ))}
    </ul>
  );
}

export function StaffDashboard({ role }: { role: "librarian" | "admin" }) {
  const { user } = useAuth();
  const { t, dateLocale } = useI18n();
  const [data, setData] = useState<StaffOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiRequest<StaffOverview>("/api/v1/staff/overview")
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat dasbor.", "Failed to load dashboard."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, t]);

  const isAdmin = role === "admin";
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(dateLocale, { day: "numeric", month: "short" });

  const header = (
    <section className="folio-card grid gap-5 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
      <div className="space-y-3">
        <p className="font-callnum text-xs font-semibold text-[var(--pine-text)]">
          {isAdmin ? t("Dasbor Admin", "Admin Dashboard") : t("Dasbor Petugas", "Librarian Dashboard")}
        </p>
        <h1 className="text-[clamp(1.85rem,3.3vw,2.65rem)] leading-tight font-semibold">
          {t(`Halo, ${user?.full_name ?? ""}`, `Welcome back, ${user?.full_name ?? ""}`)}
        </h1>
        <p className="max-w-xl text-base text-[var(--ink-muted)]">
          {isAdmin
            ? t(
                "Pantau kondisi perpustakaan, kelola akun pengguna, dan unduh laporan sirkulasi.",
                "Monitor the library, manage user accounts, and download circulation reports."
              )
            : t(
                "Proses serah terima, pengembalian, dan tagihan yang perlu ditangani hari ini.",
                "Handle the handovers, returns and charges that need attention today."
              )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:max-w-md lg:ml-auto lg:w-full lg:max-w-sm">
        <Link href="/librarian" className="btn-primary w-full justify-center">
          <DeskIcon className="h-4 w-4" />
          <span>{t("Meja Petugas", "Librarian Desk")}</span>
        </Link>
        {isAdmin ? (
          <>
            <Link href="/history" className="btn-secondary w-full justify-center">
              <HistoryIcon className="h-4 w-4" />
              <span>{t("Riwayat", "History")}</span>
            </Link>
            <Link href="/admin/reports" className="btn-secondary w-full justify-center">
              <ReportIcon className="h-4 w-4" />
              <span>{t("Laporan", "Reports")}</span>
            </Link>
            <Link href="/admin/users" className="btn-secondary w-full justify-center">
              <UsersIcon className="h-4 w-4" />
              <span>{t("Pengguna", "Users")}</span>
            </Link>
          </>
        ) : (
          <>
            <Link href="/verifications" className="btn-secondary w-full justify-center">
              <IdCardIcon className="h-4 w-4" />
              <span>{t("Verifikasi", "Verify IDs")}</span>
            </Link>
            <Link href="/reservations" className="btn-secondary w-full justify-center">
              <HoldIcon className="h-4 w-4" />
              <span>{t("Reservasi", "Holds")}</span>
            </Link>
            <Link href="/history" className="btn-secondary w-full justify-center">
              <HistoryIcon className="h-4 w-4" />
              <span>{t("Riwayat", "History")}</span>
            </Link>
          </>
        )}
      </div>
    </section>
  );

  if (loading) {
    return (
      <div className="space-y-8">
        {header}
        <LoadingState label={t("Lagi memuat dasbor...", "Loading dashboard...")} variant="grid" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="space-y-8">
        {header}
        <ErrorState
          message={error || t("Gagal memuat dasbor.", "Failed to load dashboard.")}
          onRetry={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />
      </div>
    );
  }

  const s = data.snapshot;

  const pendingCard = (
    <section className="folio-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Menunggu serah terima", "Awaiting handover")}</h2>
        <Link href="/librarian" className="editorial-link text-sm">
          {t("Proses", "Process")} <ArrowRightIcon className="inline h-3.5 w-3.5" />
        </Link>
      </div>
      <LoanList
        loans={data.pending_loans}
        empty={t("Tidak ada permintaan yang menunggu.", "No pending requests.")}
        render={(l) => (
          <span className="text-xs text-[var(--ink-muted)]">{fmtDate(l.requested_at || l.borrowed_at)}</span>
        )}
      />
    </section>
  );

  const overdueCard = (
    <section className="folio-card p-5">
      <h2 className="text-lg font-semibold">{t("Terlambat dikembalikan", "Overdue")}</h2>
      <LoanList
        loans={data.overdue_loans}
        empty={t("Tidak ada pinjaman yang terlambat.", "Nothing is overdue.")}
        render={(l) => (
          <StatusTag tone="danger" label={t(`${l.late_days} hari · ${formatIDR(l.fine_amount)}`, `${l.late_days}d · ${formatIDR(l.fine_amount)}`)} />
        )}
      />
    </section>
  );

  const dueSoonCard = (
    <section className="folio-card p-5">
      <h2 className="text-lg font-semibold">{t("Jatuh tempo 2 hari ke depan", "Due within 2 days")}</h2>
      <LoanList
        loans={data.due_soon_loans}
        empty={t("Tidak ada yang jatuh tempo dalam waktu dekat.", "Nothing due soon.")}
        render={(l) => <StatusTag tone="warn" label={fmtDate(l.due_at)} />}
      />
    </section>
  );

  const returnsCard = (
    <section className="folio-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Pengembalian terakhir", "Recent returns")}</h2>
        <Link href="/history?status=returned" className="editorial-link text-sm">
          {t("Riwayat", "History")} <ArrowRightIcon className="inline h-3.5 w-3.5" />
        </Link>
      </div>
      <LoanList
        loans={data.recent_returns}
        empty={t("Belum ada pengembalian.", "No returns yet.")}
        render={(l) => (
          <span className="text-xs text-[var(--ink-muted)]">{l.returned_at ? fmtDate(l.returned_at) : ""}</span>
        )}
      />
    </section>
  );

  if (!isAdmin) {
    return (
      <div className="space-y-8">
        {header}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Metric
            label={t("Menunggu serah terima", "Awaiting handover")}
            value={s.pending_approvals}
            tone={s.pending_approvals > 0 ? "warn" : "neutral"}
            href="/librarian"
          />
          <Metric label={t("Sedang dipinjam", "Checked out")} value={s.checked_out} />
          <Metric
            label={t("Terlambat", "Overdue")}
            value={s.overdue}
            tone={s.overdue > 0 ? "danger" : "neutral"}
            hint={s.outstanding_fines > 0 ? t(`Denda berjalan ${formatIDR(s.outstanding_fines)}`, `Accruing ${formatIDR(s.outstanding_fines)}`) : undefined}
          />
          <Metric
            label={t("Identitas menunggu verifikasi", "IDs awaiting review")}
            value={s.pending_verifications ?? 0}
            tone={(s.pending_verifications ?? 0) > 0 ? "warn" : "neutral"}
            href="/verifications"
          />
          <Metric
            label={t("Kompensasi belum lunas", "Unpaid compensation")}
            value={s.unsettled_compensation}
            tone={s.unsettled_compensation > 0 ? "warn" : "neutral"}
            hint={s.unsettled_compensation > 0 ? formatIDR(s.unsettled_compensation_amount) : undefined}
            href="/librarian"
          />
          <Metric
            label={t("Antrean reservasi", "Holds")}
            value={s.waiting_holds + s.ready_holds}
            hint={t(`${s.ready_holds} siap diklaim`, `${s.ready_holds} ready`)}
            href="/reservations"
          />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          {pendingCard}
          {overdueCard}
          {dueSoonCard}
          {returnsCard}
        </div>
      </div>
    );
  }

  const u = s.users;
  return (
    <div className="space-y-8">
      {header}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("Ringkasan perpustakaan", "Library overview")}</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric
            label={t("Pengguna terdaftar", "Registered users")}
            value={u?.total ?? 0}
            hint={u ? t(`${u.members} anggota · ${u.librarians} petugas · ${u.admins} admin`, `${u.members} members · ${u.librarians} librarians · ${u.admins} admins`) : undefined}
            href="/admin/users"
          />
          <Metric
            label={t("Koleksi", "Collection")}
            value={t(`${s.title_count} judul`, `${s.title_count} titles`)}
            hint={t(`${s.available_copies}/${s.total_copies} salinan di rak`, `${s.available_copies}/${s.total_copies} copies on shelf`)}
          />
          <Metric
            label={t("Sedang dipinjam", "Checked out")}
            value={s.checked_out}
            hint={t(`${s.overdue} terlambat`, `${s.overdue} overdue`)}
            tone={s.overdue > 0 ? "danger" : "neutral"}
            href="/history?status=overdue"
          />
          <Metric
            label={t("Tagihan belum lunas", "Outstanding charges")}
            value={formatIDR(s.outstanding_fines + s.unsettled_compensation_amount)}
            hint={t(
              `Denda ${formatIDR(s.outstanding_fines)} · kompensasi ${formatIDR(s.unsettled_compensation_amount)}`,
              `Fines ${formatIDR(s.outstanding_fines)} · compensation ${formatIDR(s.unsettled_compensation_amount)}`
            )}
          />
          <Metric
            label={t("Menunggu serah terima", "Awaiting handover")}
            value={s.pending_approvals}
            tone={s.pending_approvals > 0 ? "warn" : "neutral"}
            href="/librarian"
          />
          <Metric label={t("Antrean reservasi", "Holds")} value={s.waiting_holds + s.ready_holds} hint={t(`${s.ready_holds} siap diklaim`, `${s.ready_holds} ready`)} href="/reservations" />
          <Metric
            label={t("Akun nonaktif", "Inactive accounts")}
            value={u?.inactive ?? 0}
            href="/admin/users"
          />
          <Metric
            label={t("Identitas menunggu verifikasi", "IDs awaiting review")}
            value={s.pending_verifications ?? 0}
            tone={(s.pending_verifications ?? 0) > 0 ? "warn" : "neutral"}
            href="/verifications"
          />
        </div>
      </section>

      <section className="folio-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold">{t("Laporan sirkulasi", "Circulation reports")}</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            {t(
              "Lihat statistik peminjaman, denda, buku terpopuler, lalu unduh sebagai CSV atau cetak ke PDF.",
              "See loan, fine and top-book statistics, then download as CSV or print to PDF."
            )}
          </p>
        </div>
        <Link href="/admin/reports" className="btn-primary shrink-0">
          <ReportIcon className="h-4 w-4" />
          <span>{t("Buka Laporan", "Open Reports")}</span>
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {overdueCard}
        {pendingCard}
      </div>
    </div>
  );
}
