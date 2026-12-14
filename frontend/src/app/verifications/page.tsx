"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { friendlyError } from "@/lib/identity-doc";
import type { Paginated, VerificationStatus, VerificationWithUser } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { CloseIcon, IdCardIcon } from "@/components/Icons";

const PAGE_SIZE = 10;

export default function VerificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));

  const [status, setStatus] = useState<VerificationStatus>("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<VerificationWithUser> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [preview, setPreview] = useState<VerificationWithUser | null>(null);

  useEffect(() => {
    if (authLoading || !isStaff) return;
    let cancelled = false;
    apiRequest<Paginated<VerificationWithUser>>(`/api/v1/verifications?status=${status}&page=${page}&limit=${PAGE_SIZE}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat data verifikasi.", "Failed to load verifications."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isStaff, status, page, reloadKey, t]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPreview(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  if (authLoading) return <LoadingState label={t("Memuat...", "Loading...")} variant="list" />;
  if (!isStaff) {
    return (
      <EmptyState
        title={t("Khusus petugas dan admin", "Staff only")}
        description={t("Halaman ini dipakai petugas untuk memeriksa KTP/KTM anggota baru.", "Staff use this page to check new members' IDs.")}
        action={<Link href="/" className="btn-primary">{t("Ke Beranda", "Go home")}</Link>}
      />
    );
  }

  const tabs: Array<{ key: VerificationStatus; label: string }> = [
    { key: "pending", label: t("Menunggu", "Pending") },
    { key: "verified", label: t("Disetujui", "Approved") },
    { key: "rejected", label: t("Ditolak", "Rejected") },
  ];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const done = (msg: string) => {
    setNotice(msg);
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Verifikasi Anggota", "Member Verification")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Cocokkan foto KTP/KTM dengan nama dan nomor identitas. Anggota baru bisa meminjam setelah disetujui.",
            "Match the KTP/KTM photo with the name and ID number. New members can borrow once approved."
          )}
        </p>
      </div>

      <div role="tablist" aria-label={t("Status verifikasi", "Verification status")} className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={status === tab.key}
            onClick={() => {
              setStatus(tab.key);
              setPage(1);
              setLoading(true);
              setNotice("");
            }}
            className={status === tab.key ? "btn-primary text-sm" : "btn-secondary text-sm"}
          >
            {tab.label}
            {status === tab.key && data ? ` (${data.total})` : ""}
          </button>
        ))}
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}

      {loading ? (
        <LoadingState label={t("Memuat pengajuan...", "Loading submissions...")} variant="list" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={status === "pending" ? t("Tidak ada yang menunggu", "Nothing waiting") : t("Belum ada data", "No records yet")}
          description={
            status === "pending"
              ? t("Semua pengajuan identitas sudah diperiksa.", "Every ID submission has been reviewed.")
              : t("Pengajuan yang sudah diproses akan muncul di sini.", "Reviewed submissions appear here.")
          }
        />
      ) : (
        <ul className="space-y-4">
          {data.items.map((v) => (
            <VerificationCard key={v.id} v={v} onPreview={() => setPreview(v)} onDone={done} dateLocale={dateLocale} />
          ))}
        </ul>
      )}

      {data && totalPages > 1 ? (
        <nav className="flex items-center justify-between text-sm" aria-label={t("Halaman", "Pages")}>
          <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t("Sebelumnya", "Previous")}
          </button>
          <span className="text-[var(--ink-muted)]">
            {t(`Halaman ${page} dari ${totalPages}`, `Page ${page} of ${totalPages}`)}
          </span>
          <button type="button" className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            {t("Berikutnya", "Next")}
          </button>
        </nav>
      ) : null}

      {preview && typeof document !== "undefined" ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(`Foto identitas ${preview.user_name}`, `ID photo of ${preview.user_name}`)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPreview(null)}
        >
          <div className="relative max-h-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/v1/verifications/${preview.id}/document`}
              alt={t(`Foto identitas ${preview.user_name}`, `ID photo of ${preview.user_name}`)}
              className="max-h-[85vh] rounded-xl bg-white object-contain"
            />
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label={t("Tutup", "Close")}
              className="absolute right-2 top-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>,
        document.body
      ) : null}
    </div>
  );
}

function VerificationCard({
  v,
  onPreview,
  onDone,
  dateLocale,
}: {
  v: VerificationWithUser;
  onPreview: () => void;
  onDone: (msg: string) => void;
  dateLocale: string;
}) {
  const { t } = useI18n();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (approve: boolean) => {
    setError("");
    if (!approve && reason.trim().length < 3) {
      setError(t("Tulis alasan penolakan (min. 3 karakter) supaya anggota tahu yang harus diperbaiki.", "Write a reason (3+ characters) so the member knows what to fix."));
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/v1/verifications/${v.id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
        body: approve ? undefined : JSON.stringify({ reason: reason.trim() }),
      });
      onDone(
        approve
          ? t(`${v.user_name} disetujui dan sekarang bisa meminjam.`, `${v.user_name} approved and can now borrow.`)
          : t(`Pengajuan ${v.user_name} ditolak. Anggota diminta mengunggah ulang.`, `${v.user_name}'s submission rejected; they will re-upload.`)
      );
    } catch (err) {
      setError(friendlyError(err, t, t("Gagal memproses pengajuan.", "Failed to process submission.")));
    } finally {
      setBusy(false);
    }
  };

  const tag =
    v.status === "verified"
      ? { tone: "ok" as const, label: t("Disetujui", "Approved") }
      : v.status === "rejected"
        ? { tone: "danger" as const, label: t("Ditolak", "Rejected") }
        : { tone: "warn" as const, label: t("Menunggu", "Pending") };

  return (
    <li className="folio-card flex flex-col gap-4 p-5 sm:flex-row">
      <button
        type="button"
        onClick={onPreview}
        className="group relative h-36 w-full shrink-0 overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--paper-deep)] sm:w-56"
        aria-label={t(`Perbesar foto identitas ${v.user_name}`, `Enlarge ID photo of ${v.user_name}`)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/v1/verifications/${v.id}/document`} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
          {t("Perbesar", "Enlarge")}
        </span>
      </button>

      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{v.user_name}</p>
            <p className="truncate text-sm text-[var(--ink-muted)]">{v.user_email}</p>
          </div>
          <StatusTag tone={tag.tone} label={tag.label} />
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">{t("Jenis", "Type")}</dt>
            <dd className="flex items-center gap-1.5 font-medium">
              <IdCardIcon className="h-4 w-4 text-[var(--pine-text)]" />
              {v.document_type === "ktp" ? "KTP" : "KTM"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">{v.document_type === "ktp" ? "NIK" : "NIM"}</dt>
            <dd className="font-callnum font-medium tracking-wide">{v.document_number}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">{t("Dikirim", "Submitted")}</dt>
            <dd>{new Date(v.submitted_at).toLocaleString(dateLocale)}</dd>
          </div>
          {v.institution ? (
            <div className="sm:col-span-3">
              <dt className="text-xs text-[var(--ink-muted)]">{t("Kampus", "Campus")}</dt>
              <dd>{v.institution}</dd>
            </div>
          ) : null}
          {v.status !== "pending" ? (
            <div className="sm:col-span-3 text-xs text-[var(--ink-muted)]">
              {t("Diperiksa oleh", "Reviewed by")} {v.reviewer_name || "-"}
              {v.reviewed_at ? ` · ${new Date(v.reviewed_at).toLocaleString(dateLocale)}` : ""}
              {v.reject_reason ? (
                <span className="mt-1 block text-sm font-medium text-[var(--danger)]">
                  {t("Alasan", "Reason")}: {v.reject_reason}
                </span>
              ) : null}
            </div>
          ) : null}
        </dl>

        {error ? <NoticeBanner tone="danger" message={error} /> : null}

        {v.status === "pending" ? (
          rejecting ? (
            <div className="space-y-2">
              <label htmlFor={`reason-${v.id}`} className="field-label">
                {t("Alasan penolakan", "Rejection reason")}
              </label>
              <input
                id={`reason-${v.id}`}
                type="text"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("Contoh: foto buram, NIK tidak terbaca", "E.g. blurry photo, number unreadable")}
                className="field-input"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => act(false)} className="btn-danger text-sm">
                  {busy ? t("Memproses...", "Processing...") : t("Tolak pengajuan", "Reject submission")}
                </button>
                <button type="button" disabled={busy} onClick={() => setRejecting(false)} className="btn-secondary text-sm">
                  {t("Batal", "Cancel")}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => act(true)} className="btn-primary text-sm">
                {busy ? t("Memproses...", "Processing...") : t("Setujui identitas", "Approve ID")}
              </button>
              <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="btn-secondary text-sm">
                {t("Tolak", "Reject")}
              </button>
            </div>
          )
        ) : null}
      </div>
    </li>
  );
}
