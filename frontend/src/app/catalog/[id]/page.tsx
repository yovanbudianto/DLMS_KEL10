"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useMyVerification, VerificationNotice } from "@/components/VerificationNotice";
import { friendlyError } from "@/lib/identity-doc";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { reviewSchema } from "@/lib/schemas";
import type { BookDetail, ReadingList } from "@/lib/types";
import { ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { BookCover } from "@/components/BookCover";
import { EbookPanel } from "@/components/EbookPanel";
import { ArrowRightIcon, DeskIcon, HoldIcon, ListIcon, LoansIcon, StarIcon } from "@/components/Icons";

export default function BookDetailPage() {
  const params = useParams<{ id: string }>();
  const bookId = params.id;
  const { user } = useAuth();
  const { t, dateLocale } = useI18n();

  const [detail, setDetail] = useState<BookDetail | null>(null);
  const [lists, setLists] = useState<ReadingList[]>([]);
  const [selectedListId, setSelectedListId] = useState("");
  const [listNote, setListNote] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  // Reload without blanking the page, so notices and form state stay visible after an action.
  const loadDetail = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const data = await apiRequest<BookDetail>(`/api/v1/books/${bookId}`, {
        skipAuthRedirect: true,
      });
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memuat detail buku.", "Failed to load book details."));
    } finally {
      setLoading(false);
    }
  }, [bookId, t]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<BookDetail>(`/api/v1/books/${bookId}`, { skipAuthRedirect: true })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat detail buku.", "Failed to load book details."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, t]);

  useEffect(() => {
    if (detail?.book?.title) {
      document.title = `${detail.book.title} | DLMS`;
    }
  }, [detail?.book?.title]);

  useEffect(() => {
    if (!user) return;
    void apiRequest<{ items: ReadingList[] }>("/api/v1/lists", { skipAuthRedirect: true })
      .then((res) => {
        const mine = (res.items || []).filter((l) => l.user_id === user.id);
        setLists(mine);
        setSelectedListId((prev) => prev || (mine[0]?.id ?? ""));
      })
      .catch(() => setLists([]));
  }, [user]);

  // Pre-fill the review form with the reader's existing review so editing it is obvious.
  const myReview = detail?.reviews.find((r) => r.is_mine);
  const [prefilledReviewId, setPrefilledReviewId] = useState("");
  if (myReview && prefilledReviewId !== myReview.id) {
    setPrefilledReviewId(myReview.id);
    setRating(myReview.rating);
    setComment(myReview.comment);
  }

  const { verification, canBorrow } = useMyVerification();

  const handleBorrow = async () => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/loans", {
        method: "POST",
        body: JSON.stringify({ book_id: bookId }),
      });
      setNotice(
        t(
          "Permintaan pinjam terkirim. Ambil bukunya di meja petugas untuk memulai masa pinjam 7 hari.",
          "Loan request submitted. Pick up the book at the librarian desk to start your 7-day loan."
        )
      );
      await loadDetail();
    } catch (err) {
      setActionError(friendlyError(err, t, t("Gagal meminjam buku.", "Failed to request loan.")));
    } finally {
      setBusy(false);
    }
  };

  const handleReserve = async () => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/reservations", {
        method: "POST",
        body: JSON.stringify({ book_id: bookId }),
      });
      setNotice(
        t(
          "Kamu sudah masuk antrean reservasi. Begitu ada salinan kembali, giliranmu siap diklaim dalam 48 jam.",
          "You joined the hold queue. Once a copy returns, you get 48 hours to claim it."
        )
      );
      await loadDetail();
    } catch (err) {
      setActionError(friendlyError(err, t, t("Gagal membuat reservasi.", "Failed to join waitlist.")));
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    setNotice("");
    const parsed = reviewSchema.safeParse({ rating, comment });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message || t("Ulasan belum valid.", "Invalid review input."));
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/v1/books/${bookId}/reviews`, {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
      setNotice(t("Ulasanmu sudah tersimpan.", "Your review has been saved."));
      await loadDetail();
    } catch (err) {
      setActionError(friendlyError(err, t, t("Gagal menyimpan ulasan.", "Failed to save review.")));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setBusy(true);
    setActionError("");
    try {
      await apiRequest(`/api/v1/reviews/${reviewId}`, { method: "DELETE" });
      setNotice(t("Ulasan dihapus.", "Review deleted."));
      if (reviewId === prefilledReviewId) {
        setPrefilledReviewId("");
        setRating(5);
        setComment("");
      }
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal menghapus ulasan.", "Failed to delete review."));
    } finally {
      setBusy(false);
    }
  };

  const handleAddToList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListId) return;
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/lists/${selectedListId}/items`, {
        method: "POST",
        body: JSON.stringify({ book_id: bookId, note: listNote }),
      });
      setListNote("");
      setNotice(t("Buku ditambahkan ke daftar bacaanmu.", "Book saved to your reading list."));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal menambahkan ke daftar bacaan.", "Failed to add book to list."));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label={t("Membuka detail buku...", "Opening book record...")} variant="detail" />;
  if (error || !detail) {
    return <ErrorState message={error || t("Buku tidak ditemukan.", "Book not found.")} onRetry={() => void loadDetail(true)} />;
  }

  const { book, reviews, waitlist_count, user_active_loan, user_reservation, can_review, ebook } = detail;
  const viewerIsStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));

  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--ink-muted)]">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-lg px-2 underline underline-offset-4 hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
        >
          {t("Beranda", "Home")}
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href="/catalog"
          className="inline-flex min-h-[44px] items-center rounded-lg px-2 underline underline-offset-4 hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
        >
          {t("Katalog Buku", "Catalog")}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="px-1 font-medium text-[var(--ink)]">{book.title}</span>
      </nav>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      <section className="folio-card grid gap-8 p-6 sm:p-8 md:grid-cols-[236px_1fr]">
        <div className="mx-auto md:mx-0">
          <BookCover
            seed={book.id || book.isbn}
            title={book.title}
            author={book.author}
            callNumber={book.call_number}
            isbn={book.isbn}
            year={book.published_year}
            coverColor={book.cover_color}
            size="lg"
            priority
          />
        </div>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusTag
              tone={book.available_copies > 0 ? "ok" : "warn"}
              label={t(
                `${book.available_copies} dari ${book.total_copies} salinan tersedia`,
                `${book.available_copies} of ${book.total_copies} copies available`
              )}
            />
            {waitlist_count > 0 ? (
              <StatusTag
                tone="neutral"
                label={t(`${waitlist_count} orang dalam antrean`, `${waitlist_count} readers in waitlist`)}
              />
            ) : null}
          </div>

          <div>
            <h1 className="text-[clamp(1.75rem,3.2vw,2.6rem)] font-semibold leading-tight">
              {book.title}
            </h1>
            <p className="mt-1.5 text-base text-[var(--ink-muted)]">
              {book.author} · {book.publisher || t("Edisi Perpustakaan", "Library Edition")} ({book.published_year})
            </p>
          </div>

          {book.tags && book.tags.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {book.tags.map((tg) => (
                <Link
                  key={tg.id}
                  href={`/catalog?tag=${encodeURIComponent(tg.slug)}`}
                  className="filter-chip no-underline"
                >
                  {tg.name}
                </Link>
              ))}
            </div>
          ) : null}

          <p className="max-w-3xl text-base leading-relaxed text-[var(--ink)]">
            {book.description || t("Belum ada ringkasan untuk buku ini.", "No summary recorded for this edition yet.")}
          </p>

          <dl className="grid gap-4 border-y border-[var(--rule)] py-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-[var(--ink-muted)]">ISBN</dt>
              <dd className="font-callnum mt-0.5 font-semibold text-[var(--ink)]">{book.isbn}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Nomor panggil", "Call number")}</dt>
              <dd className="font-callnum mt-0.5 font-semibold text-[var(--ink)]">
                {book.call_number || t("Belum diatur", "Unassigned")}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Rating pembaca", "Reader rating")}</dt>
              <dd className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                {book.review_count > 0 ? (
                  <>
                    <StarIcon className="h-4 w-4 text-[var(--terracotta)]" />
                    <span>
                      {book.avg_rating.toFixed(1)} / 5 ({book.review_count} {t("ulasan", "reviews")})
                    </span>
                  </>
                ) : (
                  <span className="font-normal text-[var(--ink-muted)]">{t("Belum ada rating", "No ratings yet")}</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3">
            {!user ? (
              <>
                <Link href={`/login?next=${encodeURIComponent(`/catalog/${bookId}`)}`} className="btn-primary">
                  <span>{t("Masuk untuk meminjam atau reservasi", "Sign in to borrow or reserve")}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
                <Link href="/register" className="btn-secondary">
                  <span>{t("Daftar Akun Anggota", "Create Member Account")}</span>
                </Link>
              </>
            ) : user.role !== "member" ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-[var(--ink-muted)]">
                  {t(
                    "Akun petugas dan admin mengelola sirkulasi, jadi tidak bisa meminjam atau reservasi buku.",
                    "Librarian and admin accounts manage circulation, so they cannot borrow or reserve books."
                  )}
                </p>
                <Link href="/librarian" className="btn-secondary">
                  <DeskIcon className="h-4 w-4" />
                  <span>{t("Buka Meja Petugas", "Open Librarian Desk")}</span>
                </Link>
              </div>
            ) : user_active_loan ? (
              <Link href="/loans" className="btn-secondary">
                <LoansIcon className="h-4 w-4" />
                <span>
                  {user_active_loan.status === "pending"
                    ? t(
                        "Menunggu konfirmasi serah terima petugas",
                        "Awaiting librarian handover confirmation"
                      )
                    : t(
                        `Sedang kamu pinjam (jatuh tempo ${new Date(user_active_loan.due_at).toLocaleDateString(dateLocale)})`,
                        `Currently borrowed (due ${new Date(user_active_loan.due_at).toLocaleDateString(dateLocale)})`
                      )}
                </span>
              </Link>
            ) : user_reservation ? (
              <Link href="/reservations" className={user_reservation.status === "ready" ? "btn-accent" : "btn-secondary"}>
                <HoldIcon className="h-4 w-4" />
                <span>
                  {user_reservation.status === "ready"
                    ? t(
                        "Salinan sudah disisihkan untukmu. Klaim di halaman Reservasi",
                        "A copy is set aside for you. Claim it on the Reservations page"
                      )
                    : t(
                        `Kamu di antrean #${user_reservation.queue_position}. Lihat reservasi`,
                        `You are #${user_reservation.queue_position} in the queue. View holds`
                      )}
                </span>
              </Link>
            ) : !canBorrow ? (
              <div className="w-full">
                <VerificationNotice data={verification} />
              </div>
            ) : book.available_copies > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBorrow()}
                className="btn-primary"
              >
                <LoansIcon className="h-4 w-4" />
                <span>{busy ? t("Memproses...", "Processing...") : t("Ajukan pinjam (7 hari)", "Request loan (7 days)")}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReserve()}
                className="btn-accent"
              >
                <HoldIcon className="h-4 w-4" />
                <span>{busy ? t("Memproses...", "Processing...") : t("Ikut antrean reservasi", "Join waitlist")}</span>
              </button>
            )}
          </div>

          <EbookPanel bookId={bookId} ebook={ebook} verification={verification} onChanged={() => loadDetail()} />

          {user ? (
            lists.length > 0 ? (
              <form
                onSubmit={handleAddToList}
                className="mt-3 flex flex-wrap items-end gap-3 border-t border-[var(--rule)] pt-4"
              >
                <div className="min-w-[190px] flex-1">
                  <label htmlFor="select-list" className="field-label">
                    {t("Simpan ke daftar bacaan", "Save to reading list")}
                  </label>
                  <select
                    id="select-list"
                    value={selectedListId}
                    onChange={(e) => setSelectedListId(e.target.value)}
                    className="field-input"
                  >
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[190px] flex-1">
                  <label htmlFor="list-note" className="field-label">
                    {t("Catatan (opsional)", "Study note (optional)")}
                  </label>
                  <input
                    id="list-note"
                    type="text"
                    value={listNote}
                    onChange={(e) => setListNote(e.target.value)}
                    placeholder={t("Misalnya bab penting atau referensi tugas", "Chapter note or assignment reference")}
                    className="field-input"
                  />
                </div>
                <button type="submit" disabled={busy} className="btn-secondary">
                  <ListIcon className="h-4 w-4" />
                  <span>{t("Simpan ke daftar", "Save to list")}</span>
                </button>
              </form>
            ) : (
              <div className="border-t border-[var(--rule)] pt-4">
                <Link href="/lists" className="editorial-link text-sm">
                  <ListIcon className="h-4 w-4" />
                  <span>{t("Buat daftar bacaan baru untuk menyimpan buku ini", "Create a reading list to save this book")}</span>
                </Link>
              </div>
            )
          ) : null}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="folio-card p-6 sm:p-7">
          <h2 className="text-2xl font-semibold">
            {t(`Ulasan pembaca (${reviews.length})`, `Reader reviews (${reviews.length})`)}
          </h2>
          {reviews.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">
              {t(
                "Belum ada ulasan untuk edisi ini. Bagikan penilaianmu setelah membaca.",
                "No reviews for this edition yet. Share your rating once you have read it."
              )}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--rule)]">
              {reviews.map((rev) => {
                const canDelete = Boolean(user && (rev.is_mine || user.role !== "member"));
                return (
                  <li key={rev.id} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--ink)]">{rev.author_name}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-0.5 text-[var(--terracotta)]">
                            {Array.from({ length: rev.rating }).map((_, idx) => (
                              <StarIcon key={idx} className="h-3.5 w-3.5" />
                            ))}
                          </span>
                          <span>
                            {rev.rating} / 5 · {new Date(rev.updated_at).toLocaleDateString(dateLocale)}
                          </span>
                        </p>
                      </div>
                      {canDelete ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteReview(rev.id)}
                          className="btn-danger"
                        >
                          {t("Hapus", "Delete")}
                        </button>
                      ) : null}
                    </div>
                    {rev.comment ? (
                      <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink)]">{rev.comment}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="folio-card p-6 sm:p-7">
          <h2 className="text-xl font-semibold">
            {myReview ? t("Ubah ulasanmu", "Edit your review") : t("Tulis ulasan", "Write a review")}
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t("Hanya dari pembaca yang pernah meminjam buku ini.", "Only from readers who borrowed this book.")}
          </p>
          {!user ? (
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              <Link
                href={`/login?next=${encodeURIComponent(`/catalog/${bookId}`)}`}
                className="inline-flex min-h-[44px] items-center font-semibold text-[var(--pine-text)] underline underline-offset-4"
              >
                {t("Masuk ke akun", "Sign in")}
              </Link>{" "}
              {t("untuk memberi rating dan menulis ulasan.", "to rate and review this book.")}
            </p>
          ) : !can_review && !myReview ? (
            <div className="mt-3 space-y-2 text-sm text-[var(--ink-muted)]">
              <p>
                {viewerIsStaff
                  ? t(
                      "Rating hanya diberikan oleh anggota yang pernah meminjam buku ini. Akun petugas dan admin tidak memberi rating.",
                      "Ratings come only from members who borrowed this book. Staff accounts do not rate books."
                    )
                  : t(
                      "Rating dan ulasan bisa kamu berikan setelah meminjam buku ini, yaitu setelah bukunya diserahkan petugas.",
                      "You can rate and review this book after borrowing it, once the librarian has handed it over."
                    )}
              </p>
            </div>
          ) : (
            <form onSubmit={handleReviewSubmit} className="mt-4 space-y-4">
              <div>
                <span id="star-rating-label" className="field-label">
                  {t(`Pilih rating: ${rating} dari 5 bintang`, `Select rating: ${rating} of 5 stars`)}
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="star-rating-label"
                  className="flex items-center gap-1.5"
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= rating;
                    return (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={rating === star}
                        aria-label={`${star} ${t("bintang", "stars")}`}
                        onClick={() => setRating(star)}
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                          active
                            ? "border-[var(--terracotta)] bg-[var(--terracotta-soft)] text-[var(--terracotta)]"
                            : "border-[var(--rule-strong)] bg-[var(--folio)] text-[var(--ink-muted)] hover:border-[var(--ink)]"
                        }`}
                      >
                        <StarIcon className="h-5 w-5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="review-comment" className="field-label">
                  {t("Komentar bacaan", "Review notes")}
                </label>
                <textarea
                  id="review-comment"
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t("Bagikan kesan atau manfaat buku ini.", "Share what stood out in this edition.")}
                  className="field-input"
                />
              </div>

              <button type="submit" disabled={busy} className="btn-primary w-full">
                {busy
                  ? t("Menyimpan...", "Saving...")
                  : myReview
                    ? t("Perbarui ulasanku", "Update my review")
                    : t("Kirim ulasan", "Submit review")}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
