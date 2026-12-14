"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { Reservation } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { StaffReservations } from "@/components/StaffReservations";

export default function ReservationsPage() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const holdStatusLabel = (status: Reservation["status"]) => {
    if (status === "waiting") return t("Menunggu", "Waiting");
    if (status === "ready") return t("Siap diklaim", "Ready to claim");
    if (status === "claimed") return t("Sudah diklaim", "Claimed");
    return t("Dibatalkan / kedaluwarsa", "Cancelled / expired");
  };
  const [actionError, setActionError] = useState("");
  const [items, setItems] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const loadHolds = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ items: Reservation[] }>("/api/v1/reservations");
      setItems(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memuat daftar reservasi.", "Failed to load holds."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    apiRequest<{ items: Reservation[] }>("/api/v1/reservations")
      .then((res) => {
        if (cancelled) return;
        setItems(res.items || []);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar reservasi.", "Failed to load holds."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, t]);

  const handleClaim = async (id: string) => {
    setBusyId(id);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/reservations/${id}/claim`, { method: "POST" });
      setNotice(
        t(
          "Reservasi berhasil diklaim! Ambil bukunya di meja petugas untuk memulai masa pinjam 7 hari.",
          "Hold claimed! Pick up the book at the librarian desk to start your 7-day loan."
        )
      );
      await loadHolds();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal mengklaim reservasi.", "Failed to claim hold."));
    } finally {
      setBusyId("");
    }
  };

  const handleCancel = async (id: string) => {
    setBusyId(id);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/reservations/${id}/cancel`, { method: "POST" });
      setNotice(t("Reservasi dibatalkan.", "Hold cancelled."));
      await loadHolds();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal membatalkan reservasi.", "Failed to cancel hold."));
    } finally {
      setBusyId("");
    }
  };

  if (authLoading) return <LoadingState label={t("Lagi memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk dulu untuk melihat reservasi", "Sign in to view your holds")}
        description={t(
          "Antrean buku dan batas waktu klaim akan muncul di sini setelah kamu masuk.",
          "Your hold queue and claim deadlines appear here after signing in."
        )}
        action={<Link href="/login?next=%2Freservations" className="btn-primary">{t("Masuk", "Sign in")}</Link>}
      />
    );
  }
  if (user.role !== "member") {
    // Librarians and admins see every member's holds.
    return <StaffReservations />;
  }

  return (
    <div className="space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Reservasi & Antrean", "Holds & Waitlist")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Saat buku yang sedang habis dikembalikan, satu salinan langsung disisihkan untuk antrean terdepan. Klaim dalam 48 jam, kalau tidak giliran pindah ke anggota berikutnya.",
            "When a checked-out book comes back, a copy is set aside for the first person in line. Claim it within 48 hours or it passes to the next member."
          )}
        </p>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      {loading ? (
        <LoadingState label={t("Lagi memuat daftar reservasi...", "Loading holds...")} variant="list" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadHolds(true)} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t("Belum ada reservasi", "No holds yet")}
          description={t(
            "Cari buku favoritmu dulu. Kalau semua salinannya lagi dipinjam, kamu bisa ikut antrean dari halaman detail buku.",
            "Find a book first. When every copy is out, you can join the waitlist from its detail page."
          )}
          action={<Link href="/catalog" className="btn-primary">{t("Buka katalog", "Browse catalog")}</Link>}
        />
      ) : (
        <ul className="space-y-3.5">
          {items.map((hold, idx) => (
            <li
              key={hold.id}
              className={`folio-card folio-enter flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${
                hold.status === "ready" ? "border-[var(--terracotta)]" : ""
              }`}
              style={{ "--stagger": Math.min(idx, 8) } as React.CSSProperties}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusTag
                    tone={
                      hold.status === "ready"
                        ? "warn"
                        : hold.status === "claimed"
                          ? "ok"
                          : "neutral"
                    }
                    label={holdStatusLabel(hold.status)}
                  />
                  {hold.queue_position > 0 ? (
                    <span className="font-callnum text-xs text-[var(--ink-muted)]">
                      {t("Urutan", "Position")} #{hold.queue_position}
                    </span>
                  ) : null}
                </div>
                <h2 className="text-xl font-semibold">
                  <Link
                    href={`/catalog/${hold.book_id}`}
                    className="inline-flex min-h-[44px] items-center hover:text-[var(--pine)] hover:underline underline-offset-4"
                  >
                    {hold.book_title || t("Buku perpustakaan", "Library book")}
                  </Link>
                </h2>
                <p className="text-sm text-[var(--ink-muted)]">
                  {hold.book_author} · {t("Diminta", "Requested")} {new Date(hold.created_at).toLocaleDateString(dateLocale)}
                  {hold.status === "ready" && hold.expires_at
                    ? ` · ${t("Klaim sebelum", "Claim before")} ${new Date(hold.expires_at).toLocaleString(dateLocale)}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {hold.status === "ready" ? (
                  <button
                    type="button"
                    disabled={busyId === hold.id}
                    onClick={() => void handleClaim(hold.id)}
                    className="btn-accent"
                  >
                    {t("Klaim & pinjam", "Claim & borrow")}
                  </button>
                ) : null}
                {hold.status === "waiting" || hold.status === "ready" ? (
                  <button
                    type="button"
                    disabled={busyId === hold.id}
                    onClick={() => void handleCancel(hold.id)}
                    className="btn-danger"
                  >
                    {t("Batalkan", "Cancel")}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
