"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { readingListSchema } from "@/lib/schemas";
import type { ReadingList, ReadingListDetail } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";

export default function ReadingListDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();

  const [detail, setDetail] = useState<ReadingListDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPublic, setEditPublic] = useState(false);

  useEffect(() => {
    if (detail?.list?.title) {
      document.title = `${detail.list.title} | DLMS`;
    }
  }, [detail?.list?.title]);

  const loadDetail = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      setError("");
      try {
        const data = await apiRequest<ReadingListDetail>(`/api/v1/lists/${params.id}`);
        setDetail(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar bacaan.", "Failed to load reading list."));
      } finally {
        setLoading(false);
      }
    },
    [params.id, t]
  );

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    apiRequest<ReadingListDetail>(`/api/v1/lists/${params.id}`)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar bacaan.", "Failed to load reading list."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, params.id, t]);

  const handleRemoveItem = async (bookId: string) => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/lists/${params.id}/items/${bookId}`, { method: "DELETE" });
      setNotice(t("Buku dikeluarkan dari daftar.", "Book removed from the list."));
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal menghapus buku dari daftar.", "Failed to remove book from list."));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteList = async () => {
    setBusy(true);
    setActionError("");
    try {
      await apiRequest(`/api/v1/lists/${params.id}`, { method: "DELETE" });
      router.push("/lists");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal menghapus daftar.", "Failed to delete list."));
      setBusy(false);
    }
  };

  const startEdit = (list: ReadingList) => {
    setEditTitle(list.title);
    setEditDescription(list.description);
    setEditPublic(list.is_public);
    setEditing(true);
    setConfirmDeleteList(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    setNotice("");
    const canPublish = user?.role === "librarian" || user?.role === "admin";
    const parsed = readingListSchema.safeParse({ title: editTitle, description: editDescription, is_public: canPublish && editPublic });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message || t("Data daftar bacaan belum valid.", "Invalid reading list."));
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/v1/lists/${params.id}`, { method: "PATCH", body: JSON.stringify(parsed.data) });
      setEditing(false);
      setNotice(t("Daftar bacaan diperbarui.", "Reading list updated."));
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal memperbarui daftar.", "Failed to update list."));
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) return <LoadingState label={t("Lagi memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk dulu untuk melihat daftar ini", "Sign in to view this list")}
        description={t("Isi daftar bacaan bisa diakses setelah kamu masuk.", "Reading lists are available after you sign in.")}
        action={
          <Link href={`/login?next=${encodeURIComponent(`/lists/${params.id}`)}`} className="btn-primary">
            {t("Masuk", "Sign in")}
          </Link>
        }
      />
    );
  }
  if (loading) return <LoadingState label={t("Lagi membuka daftar bacaan...", "Opening reading list...")} variant="list" />;
  if (error || !detail) {
    return (
      <ErrorState
        message={error || t("Daftar bacaan tidak ditemukan.", "Reading list not found.")}
        onRetry={() => void loadDetail(true)}
      />
    );
  }

  const isOwner = detail.list.user_id === user.id;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-[var(--ink-muted)]">
        <Link
          href="/lists"
          className="inline-flex min-h-[44px] items-center rounded-lg px-2 underline underline-offset-4 hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
        >
          {t("Daftar Bacaan", "Reading Lists")}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="px-1 text-[var(--ink)]">{detail.list.title}</span>
      </nav>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      <div className="folio-card folio-enter space-y-4 p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag
                tone={detail.list.is_public ? "ok" : "neutral"}
                label={detail.list.is_public ? t("Rekomendasi petugas", "Staff pick") : t("Pribadi", "Private")}
              />
              <span className="text-xs text-[var(--ink-muted)]">
                {t("Dibuat oleh", "Created by")} {detail.owner_name}
              </span>
            </div>
            <h1 className="mt-2.5 text-3xl font-semibold">{detail.list.title}</h1>
            {detail.list.description ? <p className="mt-1 text-sm text-[var(--ink-muted)]">{detail.list.description}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isOwner && !editing ? (
              <button type="button" disabled={busy} onClick={() => startEdit(detail.list)} className="btn-secondary text-sm">
                {t("Ubah daftar", "Edit list")}
              </button>
            ) : null}
            {isOwner || user.role === "admin" ? (
              confirmDeleteList ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void handleDeleteList()} className="btn-danger">
                    {busy ? t("Menghapus...", "Deleting...") : t("Yakin hapus", "Confirm delete")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setConfirmDeleteList(false)} className="btn-secondary text-sm">
                    {t("Batal", "Cancel")}
                  </button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => setConfirmDeleteList(true)} className="btn-danger">
                  {t("Hapus daftar", "Delete list")}
                </button>
              )
            ) : null}
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSaveEdit} className="folio-well grid gap-4 p-4 md:grid-cols-2">
            <div>
              <label htmlFor="edit-list-title" className="field-label">
                {t("Judul daftar", "List title")}
              </label>
              <input id="edit-list-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="field-input" required />
            </div>
            <div>
              <label htmlFor="edit-list-desc" className="field-label">
                {t("Deskripsi singkat", "Short description")}
              </label>
              <input id="edit-list-desc" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} className="field-input" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 md:col-span-2">
              {user.role === "librarian" || user.role === "admin" ? (
                <label htmlFor="edit-list-public" className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-[var(--ink)]">
                  <input
                    id="edit-list-public"
                    type="checkbox"
                    checked={editPublic}
                    onChange={(e) => setEditPublic(e.target.checked)}
                    className="h-5 w-5 accent-[var(--pine)]"
                  />
                  <span>{t("Publikasikan sebagai rekomendasi petugas", "Publish as a staff recommendation")}</span>
                </label>
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">
                  {t("Daftar bacaan anggota bersifat pribadi.", "Member reading lists are private.")}
                </p>
              )}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? t("Menyimpan...", "Saving...") : t("Simpan", "Save")}
                </button>
                <button type="button" onClick={() => setEditing(false)} className="btn-secondary text-sm">
                  {t("Batal", "Cancel")}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </div>

      {detail.items.length === 0 ? (
        <EmptyState
          title={t("Daftar ini masih kosong", "This list is empty")}
          description={t(
            "Buka halaman detail buku di katalog, lalu simpan ke daftar bacaan ini.",
            "Open a book in the catalog and save it to this list."
          )}
          action={
            <Link href="/catalog" className="btn-primary">
              {t("Buka katalog", "Browse catalog")}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3.5">
          {detail.items.map((entry, idx) => (
            <li
              key={entry.book_id}
              className="folio-card folio-enter flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              style={{ "--stagger": Math.min(idx, 8) } as React.CSSProperties}
            >
              <div>
                <h2 className="text-xl font-semibold">
                  <Link
                    href={`/catalog/${entry.book_id}`}
                    className="inline-flex min-h-[44px] items-center hover:text-[var(--pine)] hover:underline underline-offset-4"
                  >
                    {entry.book?.title || t("Judul katalog", "Catalog title")}
                  </Link>
                </h2>
                {entry.book ? (
                  <p className="text-sm text-[var(--ink-muted)]">
                    {entry.book.author} · {entry.book.published_year}
                  </p>
                ) : null}
                {entry.note ? (
                  <p className="mt-1.5 text-sm text-[var(--ink)]">
                    {t("Catatan", "Note")}: {entry.note}
                  </p>
                ) : null}
              </div>
              {isOwner ? (
                <button type="button" disabled={busy} onClick={() => void handleRemoveItem(entry.book_id)} className="btn-danger shrink-0">
                  {t("Keluarkan", "Remove")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
