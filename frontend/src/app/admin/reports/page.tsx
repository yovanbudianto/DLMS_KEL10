"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatIDR, useI18n } from "@/lib/i18n";
import type { ReportSummary } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { DownloadIcon, ReportIcon } from "@/components/Icons";

type Preset = "7" | "30" | "90" | "month" | "year" | "custom";

// Calendar date (YYYY-MM-DD) in the browser's time zone.
function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function presetRange(preset: Exclude<Preset, "custom">): { from: string; to: string } {
  const today = new Date();
  const to = isoDate(today);
  if (preset === "month") return { from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to };
  if (preset === "year") return { from: isoDate(new Date(today.getFullYear(), 0, 1)), to };
  const start = new Date(today);
  start.setDate(start.getDate() - (Number(preset) - 1));
  return { from: isoDate(start), to };
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="folio-card p-4">
      <p className="text-xs font-medium text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-[var(--ink)]">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{hint}</p> : null}
    </div>
  );
}

export default function AdminReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();

  const initial = presetRange("30");
  const [preset, setPreset] = useState<Preset>("30");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (authLoading || !isAdmin || !from || !to) return;
    let cancelled = false;
    apiRequest<ReportSummary>(`/api/v1/reports/summary?from=${from}&to=${to}`)
      .then((res) => {
        if (cancelled) return;
        setReport(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal membuat laporan.", "Failed to build report."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAdmin, from, to, reloadKey, t]);

  const choosePreset = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  };

  const fmtDay = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(dateLocale, { day: "numeric", month: "short", year: "numeric" });

  const maxDaily = useMemo(() => Math.max(1, ...(report?.daily || []).map((d) => d.loans)), [report]);

  if (authLoading) return <LoadingState label={t("Lagi memeriksa izin akses...", "Checking permissions...")} variant="inline" />;
  if (!user || !isAdmin) {
    return (
      <EmptyState
        title={t("Khusus Admin", "Admins only")}
        description={t("Laporan perpustakaan hanya bisa dibuka oleh akun admin.", "Library reports are available to admin accounts only.")}
        action={
          <Link href="/dashboard" className="btn-primary">
            {t("Kembali ke Dasbor", "Back to Dashboard")}
          </Link>
        }
      />
    );
  }

  const presets: Array<{ key: Preset; label: string }> = [
    { key: "7", label: t("7 hari", "7 days") },
    { key: "30", label: t("30 hari", "30 days") },
    { key: "90", label: t("90 hari", "90 days") },
    { key: "month", label: t("Bulan ini", "This month") },
    { key: "year", label: t("Tahun ini", "This year") },
    { key: "custom", label: t("Pilih tanggal", "Custom") },
  ];

  const s = report?.loans;
  const snap = report?.snapshot;
  const returnRate = s && s.returned > 0 ? Math.round(((s.returned - s.returned_late) / s.returned) * 100) : null;

  return (
    <div className="space-y-6">
      <div className="folio-enter flex flex-col justify-between gap-4 border-b border-[var(--rule)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Laporan Perpustakaan", "Library Report")}</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {report
              ? t(
                  `Periode ${fmtDay(report.from)} sampai ${fmtDay(report.to)} · dibuat ${new Date(report.generated_at).toLocaleString(dateLocale)}`,
                  `Period ${fmtDay(report.from)} to ${fmtDay(report.to)} · generated ${new Date(report.generated_at).toLocaleString(dateLocale)}`
                )
              : t("Ringkasan sirkulasi, denda, dan koleksi.", "Circulation, fines and collection summary.")}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a href={`/api/v1/reports/loans.csv?from=${from}&to=${to}`} className="btn-secondary" download>
            <DownloadIcon className="h-4 w-4" />
            <span>{t("Unduh CSV (Excel)", "Download CSV (Excel)")}</span>
          </a>
          <button type="button" onClick={() => window.print()} className="btn-primary">
            <ReportIcon className="h-4 w-4" />
            <span>{t("Cetak / Simpan PDF", "Print / Save PDF")}</span>
          </button>
        </div>
      </div>

      <div className="no-print folio-card space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => choosePreset(p.key)}
              className="filter-chip"
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
            <div>
              <label htmlFor="report-from" className="field-label">
                {t("Dari tanggal", "From")}
              </label>
              <input id="report-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="field-input" />
            </div>
            <div>
              <label htmlFor="report-to" className="field-label">
                {t("Sampai tanggal", "To")}
              </label>
              <input id="report-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="field-input" />
            </div>
          </div>
        ) : null}
      </div>

      {loading ? (
        <LoadingState label={t("Lagi menyusun laporan...", "Building report...")} variant="grid" />
      ) : error || !report || !s || !snap ? (
        <ErrorState
          message={error || t("Gagal membuat laporan.", "Failed to build report.")}
          onRetry={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">{t("Sirkulasi pada periode ini", "Circulation in this period")}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label={t("Pengajuan pinjam", "Loan requests")} value={s.requested} />
              <StatCard
                label={t("Diserahkan ke anggota", "Handed over")}
                value={s.handed_over}
                hint={t(`${s.rejected} ditolak · ${s.still_pending} masih menunggu`, `${s.rejected} rejected · ${s.still_pending} still pending`)}
              />
              <StatCard
                label={t("Sudah dikembalikan", "Returned")}
                value={s.returned}
                hint={
                  returnRate === null
                    ? undefined
                    : t(`${returnRate}% tepat waktu · ${s.returned_late} terlambat`, `${returnRate}% on time · ${s.returned_late} late`)
                }
              />
              <StatCard
                label={t("Masih dipinjam", "Still out")}
                value={s.still_out}
                hint={t(`${s.overdue} lewat jatuh tempo`, `${s.overdue} overdue`)}
              />
              <StatCard label={t("Total denda keterlambatan", "Late fines")} value={formatIDR(s.fines_total)} />
              <StatCard
                label={t("Kompensasi rusak/hilang", "Damage/loss compensation")}
                value={formatIDR(s.compensation_total)}
                hint={t(
                  `${formatIDR(s.compensation_settled)} lunas · ${formatIDR(s.compensation_pending)} belum`,
                  `${formatIDR(s.compensation_settled)} paid · ${formatIDR(s.compensation_pending)} unpaid`
                )}
              />
              <StatCard
                label={t("Insiden buku", "Book incidents")}
                value={s.damaged_count + s.lost_count}
                hint={t(`${s.damaged_count} rusak · ${s.lost_count} hilang`, `${s.damaged_count} damaged · ${s.lost_count} lost`)}
              />
              <StatCard
                label={t("Peminjam aktif", "Active borrowers")}
                value={s.unique_borrowers}
                hint={t(`${report.new_members} anggota baru · ${s.unique_titles_borrowed} judul dipinjam`, `${report.new_members} new members · ${s.unique_titles_borrowed} titles borrowed`)}
              />
            </div>
          </section>

          <section className="folio-card p-5">
            <h2 className="text-lg font-semibold">{t("Pengajuan pinjam per hari", "Loan requests per day")}</h2>
            {s.requested === 0 ? (
              <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("Belum ada pengajuan pada periode ini.", "No requests in this period.")}</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <div
                  className="flex h-40 items-end gap-[2px]"
                  style={{ minWidth: `${Math.max(report.daily.length * 10, 300)}px` }}
                  role="img"
                  aria-label={t("Grafik jumlah pengajuan pinjam per hari", "Chart of loan requests per day")}
                >
                  {report.daily.map((d) => (
                    <div
                      key={d.date}
                      title={`${fmtDay(d.date)}: ${d.loans}`}
                      className="flex-1 rounded-t-sm bg-[var(--pine)]"
                      style={{ height: `${(d.loans / maxDaily) * 100}%`, minHeight: d.loans > 0 ? "3px" : "1px", opacity: d.loans > 0 ? 1 : 0.15 }}
                    />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-xs text-[var(--ink-muted)]">
                  <span>{fmtDay(report.daily[0].date)}</span>
                  <span>{t(`Puncak: ${maxDaily} pengajuan/hari`, `Peak: ${maxDaily} requests/day`)}</span>
                  <span>{fmtDay(report.daily[report.daily.length - 1].date)}</span>
                </div>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="folio-card p-5">
              <h2 className="text-lg font-semibold">{t("Buku paling sering dipinjam", "Most borrowed books")}</h2>
              {report.top_books.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("Belum ada data.", "No data yet.")}</p>
              ) : (
                <ol className="mt-3 divide-y divide-[var(--rule)]">
                  {report.top_books.map((b, i) => (
                    <li key={b.book_id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-callnum w-5 text-xs text-[var(--ink-muted)]">{i + 1}.</span>
                        <div>
                          <p className="font-medium text-[var(--ink)]">{b.title}</p>
                          <p className="text-xs text-[var(--ink-muted)]">{b.author}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-semibold">{t(`${b.loans}x`, `${b.loans}x`)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="folio-card p-5">
              <h2 className="text-lg font-semibold">{t("Anggota paling aktif", "Most active members")}</h2>
              {report.top_members.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("Belum ada data.", "No data yet.")}</p>
              ) : (
                <ol className="mt-3 divide-y divide-[var(--rule)]">
                  {report.top_members.map((m, i) => (
                    <li key={m.user_id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-callnum w-5 text-xs text-[var(--ink-muted)]">{i + 1}.</span>
                        <div>
                          <p className="font-medium text-[var(--ink)]">{m.name}</p>
                          <p className="text-xs text-[var(--ink-muted)]">{m.email}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm">
                        <p className="font-semibold">{t(`${m.loans} pinjaman`, `${m.loans} loans`)}</p>
                        {m.fines > 0 ? <p className="text-xs text-[var(--ink-muted)]">{t("Denda", "Fines")} {formatIDR(m.fines)}</p> : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <section className="space-y-3">
            <h2 className="text-xl font-semibold">{t("Kondisi saat ini", "Current status")}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard
                label={t("Koleksi", "Collection")}
                value={t(`${snap.title_count} judul`, `${snap.title_count} titles`)}
                hint={t(`${snap.available_copies} dari ${snap.total_copies} salinan tersedia`, `${snap.available_copies} of ${snap.total_copies} copies available`)}
              />
              <StatCard
                label={t("Sedang dipinjam", "Checked out")}
                value={snap.checked_out}
                hint={t(`${snap.overdue} terlambat · ${snap.pending_approvals} menunggu serah terima`, `${snap.overdue} overdue · ${snap.pending_approvals} awaiting handover`)}
              />
              <StatCard
                label={t("Antrean reservasi", "Reservation queue")}
                value={snap.waiting_holds + snap.ready_holds}
                hint={t(`${snap.ready_holds} siap diklaim`, `${snap.ready_holds} ready to claim`)}
              />
              <StatCard
                label={t("Pengguna", "Users")}
                value={snap.users?.total ?? 0}
                hint={
                  snap.users
                    ? t(
                        `${snap.users.members} anggota · ${snap.users.librarians} petugas · ${snap.users.admins} admin`,
                        `${snap.users.members} members · ${snap.users.librarians} librarians · ${snap.users.admins} admins`
                      )
                    : undefined
                }
              />
            </div>
          </section>

          <p className="no-print text-xs text-[var(--ink-muted)]">
            {t(
              "File CSV berisi semua pinjaman yang diajukan pada periode ini dan bisa dibuka di Excel atau Google Sheets.",
              "The CSV contains every loan requested in this period and opens in Excel or Google Sheets."
            )}
          </p>
        </>
      )}
    </div>
  );
}
