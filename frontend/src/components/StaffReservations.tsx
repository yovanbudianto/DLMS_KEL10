"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Reservation } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { SearchIcon } from "@/components/Icons";

type Tab = "ready" | "waiting" | "done";

/** Reservation queue for librarians and admins: every member's holds, read-only plus cancel. */
export function StaffReservations() {
  const { t, dateLocale } = useI18n();
  const [items, setItems] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [tab, setTab] = useState<Tab>("ready");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ items: Reservation[] }>("/api/v1/reservations?scope=all")
      .then((res) => {
        if (cancelled) return;
        setItems(res.items || []);
        setNow(Date.now());
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat reservasi.", "Failed to load holds."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, t]);

  const counts = useMemo(
    () => ({
      ready: items.filter((r) => r.status === "ready").length,
      waiting: items.filter((r) => r.status === "waiting").length,
      done: items.filter((r) => r.status === "claimed" || r.status === "cancelled").length,
    }),
    [items]
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items
      .filter((r) => (tab === "done" ? r.status === "claimed" || r.status === "cancelled" : r.status === tab))
      .filter((r) =>
        !needle
          ? true
          : [r.book_title, r.book_author, r.user_name, r.user_email, r.call_number].some((v) => (v || "").toLowerCase().includes(needle))
      )
      .sort((a, b) =>
        tab === "ready"
          ? new Date(a.expires_at || 0).getTime() - new Date(b.expires_at || 0).getTime()
          : tab === "waiting"
            ? (a.book_title || "").localeCompare(b.book_title || "") || a.queue_position - b.queue_position
            : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
  }, [items, tab, q]);

  const timeLeft = (iso?: string) => {
    if (!iso) return "";
    const ms = new Date(iso).getTime() - now;
    if (ms <= 0) return t("lewat batas", "expired");
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return h > 0 ? t(`sisa ${h} jam ${m} mnt`, `${h}h ${m}m left`) : t(`sisa ${m} menit`, `${m} min left`);
  };

  const cancel = async (r: Reservation) => {
    if (!window.confirm(t(`Batalkan reservasi ${r.user_name} untuk "${r.book_title}"?`, `Cancel ${r.user_name}'s hold on "${r.book_title}"?`))) return;
    setBusyId(r.id);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/reservations/${r.id}/cancel`, { method: "POST" });
      setNotice(
        r.status === "ready"
          ? t("Reservasi dibatalkan. Salinan yang disisihkan diteruskan ke antrean berikutnya atau kembali ke rak.", "Hold cancelled. The set-aside copy goes to the next member or back to the shelf.")
          : t("Reservasi dibatalkan.", "Hold cancelled.")
      );
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal membatalkan reservasi.", "Failed to cancel hold."));
    } finally {
      setBusyId("");
    }
  };

  const tabs: Array<{ key: Tab; label: string; n: number }> = [
    { key: "ready", label: t("Siap diklaim", "Ready to claim"), n: counts.ready },
    { key: "waiting", label: t("Menunggu giliran", "Waiting"), n: counts.waiting },
    { key: "done", label: t("Selesai / batal", "Claimed / cancelled"), n: counts.done },
  ];

  return (
    <div className="space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Reservasi Anggota", "Member Holds")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Pantau semua antrean reservasi. Salinan untuk status Siap diklaim sudah disisihkan di meja petugas, jadi jangan diberikan ke anggota lain sebelum batas 48 jam.",
            "Watch every hold queue. Copies marked Ready are set aside at the desk; do not hand them to anyone else before the 48-hour limit."
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div role="tablist" aria-label={t("Status reservasi", "Hold status")} className="flex flex-wrap gap-2">
          {tabs.map((tb) => (
            <button
              key={tb.key}
              type="button"
              role="tab"
              aria-selected={tab === tb.key}
              onClick={() => setTab(tb.key)}
              className={tab === tb.key ? "btn-primary text-sm" : "btn-secondary text-sm"}
            >
              {tb.label} ({tb.n})
            </button>
          ))}
        </div>
        <div className="w-full sm:w-72">
          <label htmlFor="hold-search" className="sr-only">
            {t("Cari anggota atau buku", "Search member or book")}
          </label>
          <div className="input-icon-wrap">
            <SearchIcon className="input-icon-left" />
            <input
              id="hold-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Cari anggota atau judul buku", "Search member or title")}
              className="field-input"
            />
          </div>
        </div>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      {loading ? (
        <LoadingState label={t("Memuat reservasi...", "Loading holds...")} variant="list" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : shown.length === 0 ? (
        <EmptyState
          title={t("Tidak ada reservasi di sini", "No holds here")}
          description={
            tab === "ready"
              ? t("Belum ada salinan yang disisihkan untuk anggota.", "No copies are set aside for members right now.")
              : tab === "waiting"
                ? t("Tidak ada anggota yang sedang mengantre.", "No members are waiting.")
                : t("Riwayat reservasi yang sudah diklaim atau dibatalkan muncul di sini.", "Claimed or cancelled holds appear here.")
          }
        />
      ) : (
        <div className="folio-card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-[var(--rule)] text-xs text-[var(--ink-muted)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">{t("Buku", "Book")}</th>
                <th scope="col" className="px-4 py-3 font-medium">{t("Anggota", "Member")}</th>
                <th scope="col" className="px-4 py-3 font-medium">{tab === "waiting" ? t("Antrean", "Queue") : t("Status", "Status")}</th>
                <th scope="col" className="px-4 py-3 font-medium">{tab === "ready" ? t("Batas klaim", "Claim by") : t("Masuk antrean", "Joined")}</th>
                <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">{t("Aksi", "Action")}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-[var(--rule)] last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/catalog/${r.book_id}`} className="font-semibold text-[var(--ink)] hover:underline">
                      {r.book_title || "-"}
                    </Link>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {r.book_author}
                      {r.call_number ? <span className="font-callnum"> · {r.call_number}</span> : null}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.user_name || "-"}</p>
                    <p className="text-xs text-[var(--ink-muted)]">{r.user_email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {r.status === "waiting" ? (
                      <span className="font-callnum font-semibold">#{r.queue_position}</span>
                    ) : (
                      <StatusTag
                        tone={r.status === "ready" ? "warn" : r.status === "claimed" ? "ok" : "neutral"}
                        label={r.status === "ready" ? t("Siap diklaim", "Ready") : r.status === "claimed" ? t("Sudah diklaim", "Claimed") : t("Dibatalkan / kedaluwarsa", "Cancelled / expired")}
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {tab === "ready" && r.expires_at ? (
                      <>
                        <p>{new Date(r.expires_at).toLocaleString(dateLocale)}</p>
                        <p className="font-semibold text-[var(--terracotta-text)]">{timeLeft(r.expires_at)}</p>
                      </>
                    ) : (
                      new Date(r.created_at).toLocaleString(dateLocale)
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.status === "waiting" || r.status === "ready" ? (
                      <button type="button" disabled={busyId === r.id} onClick={() => void cancel(r)} className="btn-secondary text-xs">
                        {busyId === r.id ? t("Memproses...", "Processing...") : t("Batalkan", "Cancel")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
