"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { friendlyError } from "@/lib/identity-doc";
import { readingListSchema } from "@/lib/schemas";
import type { ReadingList } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { ArrowRightIcon, ListIcon } from "@/components/Icons";

function ListCard({ rl, idx, staffPick }: { rl: ReadingList; idx: number; staffPick: boolean }) {
  const { t } = useI18n();
  return (
    <article
      className="book-card folio-enter flex flex-col p-5"
      style={{ "--stagger": Math.min(idx, 8) } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-2">
        <StatusTag
          tone={rl.is_public ? "ok" : "neutral"}
          label={rl.is_public ? t("Rekomendasi petugas", "Staff pick") : t("Pribadi", "Private")}
        />
        <span className="font-callnum text-xs text-[var(--ink-muted)]">
          {rl.item_count} {t("buku", rl.item_count === 1 ? "book" : "books")}
        </span>
      </div>
      <h3 className="mt-3 text-lg leading-snug font-semibold">
        <Link href={`/lists/${rl.id}`} className="hover:text-[var(--pine-text)] hover:underline underline-offset-4">
          {rl.title}
        </Link>
      </h3>
      <p className="mt-1.5 line-clamp-2 flex-1 text-sm text-[var(--ink-muted)]">
        {rl.description || t("Belum ada deskripsi.", "No description yet.")}
      </p>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
        <span className="truncate text-xs text-[var(--ink-muted)]">
          {staffPick ? t(`Oleh ${rl.owner_name || "petugas"}`, `By ${rl.owner_name || "staff"}`) : t("Milikmu", "Yours")}
        </span>
        <Link href={`/lists/${rl.id}`} className="editorial-link shrink-0 text-sm">
          <span>{t("Buka", "Open")}</span>
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}

export default function ListsPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();
  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));
  const [lists, setLists] = useState<ReadingList[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadLists = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ items: ReadingList[] }>("/api/v1/lists");
      setLists(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memuat daftar bacaan.", "Failed to load reading lists."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    apiRequest<{ items: ReadingList[] }>("/api/v1/lists")
      .then((res) => {
        if (cancelled) return;
        setLists(res.items || []);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar bacaan.", "Failed to load reading lists."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, t]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setNotice("");
    // Only librarians and admins may publish; members always create private lists.
    const parsed = readingListSchema.safeParse({ title, description, is_public: isStaff && isPublic });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || t("Data daftar bacaan belum valid.", "Invalid reading list."));
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/lists", { method: "POST", body: JSON.stringify(parsed.data) });
      setTitle("");
      setDescription("");
      setNotice(
        parsed.data.is_public
          ? t("Rekomendasi baru sudah dipublikasikan untuk semua anggota.", "New recommendation published for every member.")
          : t("Daftar bacaan baru sudah dibuat.", "New reading list created.")
      );
      await loadLists();
    } catch (err) {
      setFormError(friendlyError(err, t, t("Gagal membuat daftar bacaan.", "Failed to create reading list.")));
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) return <LoadingState label={t("Lagi memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk dulu untuk membuat daftar bacaan", "Sign in to build reading lists")}
        description={t(
          "Susun rak bacaan pribadimu dan lihat rekomendasi bacaan dari petugas perpustakaan.",
          "Build your own reading shelves and browse recommendations from library staff."
        )}
        action={<Link href="/login?next=%2Flists" className="btn-primary">{t("Masuk", "Sign in")}</Link>}
      />
    );
  }

  const mine = lists.filter((l) => l.is_mine ?? l.user_id === user.id);
  const picks = lists.filter((l) => !(l.is_mine ?? l.user_id === user.id));

  return (
    <div className="space-y-8">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Daftar Bacaan", "Reading Lists")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {isStaff
            ? t(
                "Buat daftar pribadi, atau publikasikan rekomendasi bacaan yang bisa dilihat semua anggota.",
                "Keep private lists, or publish reading recommendations that every member can see."
              )
            : t(
                "Kelompokkan buku menurut mata kuliah atau target baca. Daftarmu bersifat pribadi; rekomendasi publik disusun oleh petugas.",
                "Group books by course or reading goal. Your lists are private; public recommendations come from library staff."
              )}
        </p>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}

      <section className="folio-card p-6">
        <div className="flex items-center gap-2.5">
          <ListIcon className="h-5 w-5 text-[var(--pine-text)]" />
          <h2 className="text-xl font-semibold">{t("Buat daftar baru", "Create a new list")}</h2>
        </div>
        {formError ? (
          <div className="mt-3">
            <NoticeBanner tone="danger" message={formError} />
          </div>
        ) : null}
        <form onSubmit={handleCreate} className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="list-title" className="field-label">
              {t("Judul daftar", "List title")}
            </label>
            <input
              id="list-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("Misalnya: Referensi Arsitektur Perangkat Lunak", "e.g. Software Architecture References")}
              className="field-input"
              required
            />
          </div>
          <div>
            <label htmlFor="list-desc" className="field-label">
              {t("Deskripsi singkat", "Short description")}
            </label>
            <input
              id="list-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("Catatan singkat soal isi daftar ini", "A short note about this list")}
              className="field-input"
            />
          </div>
          <div className="flex flex-col gap-3 border-t border-[var(--rule)] pt-4 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
            {isStaff ? (
              <label htmlFor="list-public" className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-[var(--ink)]">
                <input
                  id="list-public"
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-5 w-5 accent-[var(--pine)]"
                />
                <span>{t("Publikasikan sebagai rekomendasi untuk semua anggota", "Publish as a recommendation for every member")}</span>
              </label>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">
                {t("Daftar ini hanya bisa dilihat olehmu.", "Only you can see this list.")}
              </p>
            )}
            <button type="submit" disabled={submitting} className="btn-primary sm:w-auto">
              {submitting ? t("Membuat...", "Creating...") : t("Buat daftar", "Create list")}
            </button>
          </div>
        </form>
      </section>

      {loading ? (
        <LoadingState label={t("Lagi memuat daftar bacaan...", "Loading reading lists...")} variant="grid" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadLists(true)} />
      ) : (
        <>
          <section className="space-y-4" aria-labelledby="mine-heading">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="mine-heading" className="text-2xl font-semibold">
                {t("Daftar saya", "My lists")}
              </h2>
              <span className="font-callnum text-xs text-[var(--ink-muted)]">{t(`${mine.length} daftar`, `${mine.length} lists`)}</span>
            </div>
            {mine.length === 0 ? (
              <div className="folio-well p-5 text-sm text-[var(--ink-muted)]">
                {t(
                  "Belum ada daftar. Buat daftar pertamamu di atas, lalu simpan buku dari halaman detail katalog.",
                  "No lists yet. Create your first one above, then save books from a catalog detail page."
                )}
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {mine.map((rl, idx) => (
                  <ListCard key={rl.id} rl={rl} idx={idx} staffPick={false} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4" aria-labelledby="picks-heading">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 id="picks-heading" className="text-2xl font-semibold">
                  {t("Rekomendasi petugas", "Staff recommendations")}
                </h2>
                <p className="text-sm text-[var(--ink-muted)]">
                  {t("Daftar publik dari petugas dan admin perpustakaan.", "Public lists from library staff.")}
                </p>
              </div>
              <span className="font-callnum text-xs text-[var(--ink-muted)]">{t(`${picks.length} daftar`, `${picks.length} lists`)}</span>
            </div>
            {picks.length === 0 ? (
              <div className="folio-well p-5 text-sm text-[var(--ink-muted)]">
                {isStaff
                  ? t("Rekomendasi dari petugas lain akan muncul di sini.", "Recommendations from other staff appear here.")
                  : t("Belum ada rekomendasi dari petugas.", "No staff recommendations yet.")}
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {picks.map((rl, idx) => (
                  <ListCard key={rl.id} rl={rl} idx={idx} staffPick />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
