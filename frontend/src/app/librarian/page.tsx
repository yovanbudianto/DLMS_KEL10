"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatIDR, useI18n } from "@/lib/i18n";
import { bookCreateSchema, bookUpdateSchema, tagSchema } from "@/lib/schemas";
import type { Book, IncidentType, Loan, Paginated, Tag } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { BookCover } from "@/components/BookCover";
import { SearchIcon } from "@/components/Icons";

interface DeskData {
  books: Book[];
  booksTotal: number;
  pending: Loan[];
  checkedOut: Loan[];
  unsettled: Loan[];
  tags: Tag[];
}

async function fetchDesk(bookQuery: string): Promise<DeskData> {
  const bookParams = new URLSearchParams({ limit: "50", sort: "title" });
  if (bookQuery.trim()) bookParams.set("q", bookQuery.trim());
  const [booksRes, pendingRes, activeRes, overdueRes, compRes, tagsRes] = await Promise.all([
    apiRequest<Paginated<Book>>(`/api/v1/books?${bookParams.toString()}`),
    apiRequest<Paginated<Loan>>("/api/v1/loans?scope=all&status=pending&limit=100"),
    apiRequest<Paginated<Loan>>("/api/v1/loans?scope=all&status=active&limit=100"),
    apiRequest<Paginated<Loan>>("/api/v1/loans?scope=all&status=overdue&limit=100"),
    apiRequest<Paginated<Loan>>("/api/v1/loans?scope=all&compensation=pending&limit=100"),
    apiRequest<{ items: Tag[] }>("/api/v1/tags"),
  ]);
  const checkedOut = [...(overdueRes.items || []), ...(activeRes.items || [])].filter(
    (loan, idx, arr) => arr.findIndex((x) => x.id === loan.id) === idx
  );
  const openIds = new Set(checkedOut.map((l) => l.id));
  return {
    books: booksRes.items || [],
    booksTotal: booksRes.total || 0,
    pending: pendingRes.items || [],
    checkedOut,
    // Closed loans (returned or lost) that still owe compensation: they no longer
    // appear in the checked-out list, so they need their own queue to be settled.
    unsettled: (compRes.items || []).filter((l) => !openIds.has(l.id)),
    tags: tagsRes.items || [],
  };
}

interface BookFormValues {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  year: number;
  callNumber: string;
  description: string;
  coverColor: string;
  totalCopies: number;
  tagIds: string[];
}

const EMPTY_BOOK: BookFormValues = {
  isbn: "",
  title: "",
  author: "",
  publisher: "",
  year: new Date().getFullYear(),
  callNumber: "",
  description: "",
  coverColor: "#1d4ed8",
  totalCopies: 2,
  tagIds: [],
};

function bookToForm(b: Book): BookFormValues {
  return {
    isbn: b.isbn,
    title: b.title,
    author: b.author,
    publisher: b.publisher,
    year: b.published_year,
    callNumber: b.call_number,
    description: b.description,
    coverColor: b.cover_color,
    totalCopies: b.total_copies,
    tagIds: (b.tags || []).map((tg) => tg.id),
  };
}

function BookFields({
  idPrefix,
  values,
  onChange,
  tags,
  isbnLocked,
}: {
  idPrefix: string;
  values: BookFormValues;
  onChange: (next: BookFormValues) => void;
  tags: Tag[];
  isbnLocked?: boolean;
}) {
  const { t } = useI18n();
  const set = <K extends keyof BookFormValues>(key: K, value: BookFormValues[K]) =>
    onChange({ ...values, [key]: value });
  const toggleTag = (id: string) =>
    set("tagIds", values.tagIds.includes(id) ? values.tagIds.filter((x) => x !== id) : [...values.tagIds, id]);

  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-isbn`} className="field-label">ISBN</label>
        <input
          id={`${idPrefix}-isbn`}
          value={values.isbn}
          onChange={(e) => set("isbn", e.target.value)}
          className="field-input"
          disabled={isbnLocked}
          required
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-call`} className="field-label">{t("Nomor panggil", "Call number")}</label>
        <input id={`${idPrefix}-call`} value={values.callNumber} onChange={(e) => set("callNumber", e.target.value)} className="field-input" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-title`} className="field-label">{t("Judul buku", "Title")}</label>
        <input id={`${idPrefix}-title`} value={values.title} onChange={(e) => set("title", e.target.value)} className="field-input" required />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-author`} className="field-label">{t("Penulis", "Author")}</label>
        <input id={`${idPrefix}-author`} value={values.author} onChange={(e) => set("author", e.target.value)} className="field-input" required />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-publisher`} className="field-label">{t("Penerbit", "Publisher")}</label>
        <input id={`${idPrefix}-publisher`} value={values.publisher} onChange={(e) => set("publisher", e.target.value)} className="field-input" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-year`} className="field-label">{t("Tahun terbit", "Published year")}</label>
        <input
          id={`${idPrefix}-year`}
          type="number"
          value={Number.isFinite(values.year) ? values.year : ""}
          onChange={(e) => set("year", Number(e.target.value))}
          className="field-input"
          required
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-copies`} className="field-label">{t("Jumlah salinan", "Total copies")}</label>
        <input
          id={`${idPrefix}-copies`}
          type="number"
          min={0}
          value={Number.isFinite(values.totalCopies) ? values.totalCopies : ""}
          onChange={(e) => set("totalCopies", Number(e.target.value))}
          className="field-input"
          required
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-color`} className="field-label">{t("Warna sampul (hex)", "Cover accent (hex)")}</label>
        <div className="flex flex-wrap items-center gap-4">
          <input
            id={`${idPrefix}-color`}
            value={values.coverColor}
            onChange={(e) => set("coverColor", e.target.value)}
            className="field-input font-callnum max-w-[180px]"
          />
          <BookCover
            seed={values.isbn || values.title || "preview"}
            title={values.title || t("Pratinjau Judul", "Title Preview")}
            callNumber={values.callNumber || "QA76.76"}
            year={values.year}
            coverColor={values.coverColor}
            size="sm"
          />
        </div>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-desc`} className="field-label">{t("Ringkasan", "Summary")}</label>
        <textarea id={`${idPrefix}-desc`} rows={3} value={values.description} onChange={(e) => set("description", e.target.value)} className="field-input" />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="field-label">{t("Kategori topik", "Subject tags")}</legend>
        {tags.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            {t("Belum ada kategori. Tambahkan dulu di panel Kategori topik.", "No tags yet. Add some in the Subject tags panel.")}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                aria-pressed={values.tagIds.includes(tag.id)}
                onClick={() => toggleTag(tag.id)}
                className="filter-chip"
              >
                {tag.name}
              </button>
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}

export default function LibrarianDeskPage() {
  const { user, loading: authLoading } = useAuth();
  const { t, dateLocale } = useI18n();
  const [desk, setDesk] = useState<DeskData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  const [newBook, setNewBook] = useState<BookFormValues>(EMPTY_BOOK);
  const [newTagName, setNewTagName] = useState("");
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<string | null>(null);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<BookFormValues>(EMPTY_BOOK);
  const [bookSearch, setBookSearch] = useState("");
  const [bookQuery, setBookQuery] = useState("");

  // Incident / compensation form state
  const [incidentLoanId, setIncidentLoanId] = useState<string | null>(null);
  const [incidentType, setIncidentType] = useState<IncidentType>("damaged");
  const [incidentNote, setIncidentNote] = useState("");
  const [incidentAmount, setIncidentAmount] = useState("50000");

  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));

  // Silent refresh after an action: keeps the desk on screen instead of flashing a spinner.
  const reloadDesk = useCallback(async () => {
    try {
      setDesk(await fetchDesk(bookQuery));
      setError("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal memuat meja petugas.", "Failed to load desk."));
    }
  }, [bookQuery, t]);

  useEffect(() => {
    if (authLoading || !isStaff) return;
    let cancelled = false;
    fetchDesk(bookQuery)
      .then((data) => {
        if (cancelled) return;
        setDesk(data);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat meja petugas.", "Failed to load desk."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isStaff, bookQuery, t]);

  const runAction = async (fn: () => Promise<string>, fallbackError: string) => {
    setBusy(true);
    setNotice("");
    setActionError("");
    try {
      const msg = await fn();
      setNotice(msg);
      await reloadDesk();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallbackError);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleHandover = (loanId: string) =>
    runAction(async () => {
      await apiRequest(`/api/v1/loans/${loanId}/handover`, { method: "POST" });
      return t("Serah terima fisik dikonfirmasi. Masa pinjam 7 hari dimulai sekarang.", "Physical handover confirmed. 7-day loan started.");
    }, t("Gagal mengonfirmasi serah terima.", "Failed to confirm handover."));

  const handleReject = (loanId: string) =>
    runAction(async () => {
      await apiRequest(`/api/v1/loans/${loanId}/reject`, { method: "POST" });
      return t(
        "Permintaan pinjam ditolak. Salinannya diteruskan ke antrean reservasi atau kembali ke rak.",
        "Loan request rejected. The copy goes to the next hold or back to the shelf."
      );
    }, t("Gagal menolak permintaan.", "Failed to reject loan."));

  const handleCheckInLoan = (loanId: string) =>
    runAction(async () => {
      const res = await apiRequest<{ loan: Loan; promoted_reservation?: unknown }>(`/api/v1/loans/${loanId}/return`, { method: "POST" });
      const fine = res.loan?.fine_amount || 0;
      const base =
        fine > 0
          ? t(`Pengembalian dikonfirmasi dengan denda keterlambatan ${formatIDR(fine)}.`, `Return confirmed with late fine ${formatIDR(fine)}.`)
          : t("Pengembalian buku dikonfirmasi tanpa denda.", "Book return confirmed with no fine.");
      return res.promoted_reservation
        ? `${base} ${t("Salinan disisihkan untuk anggota berikutnya di antrean reservasi.", "The copy is set aside for the next member in the hold queue.")}`
        : base;
    }, t("Gagal mengonfirmasi pengembalian.", "Failed to confirm return."));

  const handleRecordIncident = async (e: React.FormEvent, loanId: string) => {
    e.preventDefault();
    const parsedAmount = Number(incidentAmount);
    const ok = await runAction(async () => {
      await apiRequest(`/api/v1/loans/${loanId}/incident`, {
        method: "POST",
        body: JSON.stringify({
          incident_type: incidentType,
          incident_note: incidentNote,
          final_compensation: incidentAmount !== "" && Number.isFinite(parsedAmount) && parsedAmount >= 0 ? Math.round(parsedAmount) : undefined,
        }),
      });
      return incidentType === "lost"
        ? t(
            "Buku dicatat hilang: pinjaman ditutup, salinan dikeluarkan dari inventaris, dan kompensasi menunggu pelunasan.",
            "Book recorded as lost: loan closed, copy removed from inventory, compensation awaiting payment."
          )
        : t(
            "Kerusakan dicatat. Konfirmasi pengembalian saat bukunya diserahkan, lalu tandai kompensasi lunas.",
            "Damage recorded. Confirm the return when the book is handed in, then mark compensation settled."
          );
    }, t("Gagal mencatat insiden.", "Failed to record incident."));
    if (ok) {
      setIncidentLoanId(null);
      setIncidentNote("");
    }
  };

  const handleSettleComp = (loanId: string) =>
    runAction(async () => {
      await apiRequest(`/api/v1/loans/${loanId}/compensation`, { method: "PATCH" });
      return t("Status kompensasi ditandai lunas.", "Compensation marked as settled.");
    }, t("Gagal menyelesaikan kompensasi.", "Failed to settle compensation."));

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    setNotice("");
    const parsed = bookCreateSchema.safeParse({
      isbn: newBook.isbn,
      title: newBook.title,
      author: newBook.author,
      publisher: newBook.publisher,
      published_year: newBook.year,
      call_number: newBook.callNumber,
      description: newBook.description,
      cover_color: newBook.coverColor,
      total_copies: newBook.totalCopies,
      tag_ids: newBook.tagIds,
    });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message || t("Data buku belum valid.", "Invalid book fields."));
      return;
    }
    const ok = await runAction(async () => {
      await apiRequest("/api/v1/books", { method: "POST", body: JSON.stringify(parsed.data) });
      return t("Buku baru berhasil ditambahkan ke katalog.", "New book added to catalog.");
    }, t("Gagal menambahkan buku.", "Failed to add book."));
    if (ok) setNewBook({ ...EMPTY_BOOK, coverColor: newBook.coverColor });
  };

  const startEdit = (b: Book) => {
    setConfirmDeleteBookId(null);
    setEditingBookId(b.id);
    setEditValues(bookToForm(b));
  };

  const handleSaveEdit = async (e: React.FormEvent, bookId: string) => {
    e.preventDefault();
    setActionError("");
    setNotice("");
    const parsed = bookUpdateSchema.safeParse({
      title: editValues.title,
      author: editValues.author,
      publisher: editValues.publisher,
      published_year: editValues.year,
      call_number: editValues.callNumber,
      description: editValues.description,
      cover_color: editValues.coverColor,
      total_copies: editValues.totalCopies,
    });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message || t("Data buku belum valid.", "Invalid book fields."));
      return;
    }
    const ok = await runAction(async () => {
      await apiRequest(`/api/v1/books/${bookId}`, { method: "PATCH", body: JSON.stringify(parsed.data) });
      await apiRequest(`/api/v1/books/${bookId}/tags`, { method: "PUT", body: JSON.stringify({ tag_ids: editValues.tagIds }) });
      return t("Data buku diperbarui.", "Book record updated.");
    }, t("Gagal memperbarui buku.", "Failed to update book."));
    if (ok) setEditingBookId(null);
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    const parsed = tagSchema.safeParse({ name: newTagName });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message || t("Nama kategori belum valid.", "Invalid tag name."));
      return;
    }
    const ok = await runAction(async () => {
      await apiRequest("/api/v1/tags", { method: "POST", body: JSON.stringify(parsed.data) });
      return t("Kategori topik baru ditambahkan.", "Subject tag added.");
    }, t("Gagal menambahkan kategori.", "Failed to add tag."));
    if (ok) setNewTagName("");
  };

  const handleDeleteBook = (bookId: string) =>
    runAction(async () => {
      await apiRequest(`/api/v1/books/${bookId}`, { method: "DELETE" });
      return t("Buku dihapus dari katalog.", "Book deleted from catalog.");
    }, t("Gagal menghapus buku.", "Failed to delete book."));

  if (authLoading) return <LoadingState label={t("Lagi memeriksa izin akses...", "Checking permissions...")} variant="inline" />;
  if (!user || !isStaff) {
    return (
      <EmptyState
        title={t("Khusus Petugas & Admin", "Librarian & Admin access required")}
        description={t(
          "Halaman pengelolaan katalog dan sirkulasi ini hanya bisa dibuka oleh akun petugas atau admin.",
          "Cataloging and circulation controls are restricted to librarian and admin accounts."
        )}
        action={<Link href="/catalog" className="btn-primary">{t("Kembali ke katalog", "Return to catalog")}</Link>}
      />
    );
  }

  const tags = desk?.tags || [];

  return (
    <div className="space-y-8">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Meja Petugas", "Librarian Desk")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Konfirmasi serah terima pinjaman, terima pengembalian & denda, catat kompensasi rusak/hilang, serta kelola koleksi buku.",
            "Confirm physical handovers, process returns & fines, log damaged/lost compensation, and manage catalog records."
          )}
        </p>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      {loading ? (
        <LoadingState label={t("Lagi memuat antrean petugas...", "Loading desk queues...")} variant="list" />
      ) : error || !desk ? (
        <ErrorState
          message={error || t("Gagal memuat meja petugas.", "Failed to load desk.")}
          onRetry={() => {
            setLoading(true);
            void reloadDesk().finally(() => setLoading(false));
          }}
        />
      ) : (
        <div className="space-y-6">
          {/* Queue 1: Pending Handover Approvals */}
          <section className="folio-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">
                {t("Menunggu serah terima fisik", "Pending physical handover")} ({desk.pending.length})
              </h2>
              {desk.pending.length > 0 ? <StatusTag tone="warn" label={t("Perlu tindakan", "Action needed")} /> : null}
            </div>
            {desk.pending.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                {t("Tidak ada permintaan pinjam yang menunggu konfirmasi.", "No pending loan requests.")}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--rule)]">
                {desk.pending.map((loan) => (
                  <li key={loan.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div>
                      <p className="font-semibold text-[var(--ink)]">{loan.book_title}</p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {t("Pemohon", "Member")}: {loan.user_name} ({loan.user_email}) ·{" "}
                        {new Date(loan.requested_at || loan.borrowed_at).toLocaleDateString(dateLocale)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy} onClick={() => void handleHandover(loan.id)} className="btn-primary text-sm">
                        {t("Konfirmasi serah terima (7 hari)", "Confirm handover (7d)")}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void handleReject(loan.id)} className="btn-danger">
                        {t("Tolak", "Reject")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Queue 2: Active Member Loans + Return + Damage/Loss Incident */}
          <section className="folio-card p-6">
            <h2 className="text-xl font-semibold">
              {t("Pinjaman aktif anggota", "Active member loans")} ({desk.checkedOut.length})
            </h2>
            {desk.checkedOut.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                {t("Belum ada buku yang sedang dipinjam saat ini.", "No books are currently checked out.")}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--rule)]">
                {desk.checkedOut.map((loan) => (
                  <li key={loan.id} className="space-y-3 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[var(--ink)]">{loan.book_title}</p>
                          {loan.status === "overdue" ? (
                            <StatusTag tone="danger" label={t(`Terlambat (${formatIDR(loan.fine_amount)})`, `Overdue (${formatIDR(loan.fine_amount)})`)} />
                          ) : null}
                          {loan.compensation_status === "pending" ? (
                            <StatusTag tone="warn" label={t(`Rusak · kompensasi ${formatIDR(loan.final_compensation)}`, `Damaged · comp ${formatIDR(loan.final_compensation)}`)} />
                          ) : loan.compensation_status === "settled" ? (
                            <StatusTag tone="ok" label={t("Kompensasi lunas", "Comp settled")} />
                          ) : null}
                        </div>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {t("Peminjam", "Borrower")}: {loan.user_name} ({loan.user_email}) ·{" "}
                          {t("Jatuh tempo", "Due")} {new Date(loan.due_at).toLocaleDateString(dateLocale)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={busy} onClick={() => void handleCheckInLoan(loan.id)} className="btn-primary text-sm">
                          {t("Konfirmasi kembali", "Confirm return")}
                        </button>
                        {loan.compensation_status === "pending" ? (
                          <button type="button" disabled={busy} onClick={() => void handleSettleComp(loan.id)} className="btn-accent text-sm">
                            {t("Tandai lunas", "Mark settled")}
                          </button>
                        ) : loan.compensation_status === "none" || !loan.compensation_status ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setIncidentLoanId((prev) => (prev === loan.id ? null : loan.id));
                              setIncidentType("damaged");
                              setIncidentAmount("50000");
                              setIncidentNote("");
                            }}
                            className="btn-secondary text-sm"
                          >
                            {t("Catat rusak/hilang", "Log damaged/lost")}
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {incidentLoanId === loan.id ? (
                      <form onSubmit={(e) => void handleRecordIncident(e, loan.id)} className="folio-well grid gap-3 p-4 sm:grid-cols-3">
                        <div>
                          <label htmlFor={`inc-type-${loan.id}`} className="field-label">
                            {t("Kondisi buku", "Incident type")}
                          </label>
                          <select
                            id={`inc-type-${loan.id}`}
                            value={incidentType}
                            onChange={(e) => {
                              const next = e.target.value as IncidentType;
                              setIncidentType(next);
                              setIncidentAmount(next === "lost" ? "150000" : "50000");
                            }}
                            className="field-input"
                          >
                            <option value="damaged">{t("Rusak (rekomendasi Rp50.000)", "Damaged (rec. Rp50,000)")}</option>
                            <option value="lost">{t("Hilang (rekomendasi Rp150.000)", "Lost (rec. Rp150,000)")}</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`inc-amt-${loan.id}`} className="field-label">
                            {t("Nilai akhir kompensasi (IDR)", "Final compensation (IDR)")}
                          </label>
                          <input
                            id={`inc-amt-${loan.id}`}
                            type="number"
                            min={0}
                            max={10000000}
                            value={incidentAmount}
                            onChange={(e) => setIncidentAmount(e.target.value)}
                            className="field-input"
                          />
                        </div>
                        <div>
                          <label htmlFor={`inc-note-${loan.id}`} className="field-label">
                            {t("Catatan petugas", "Staff note")}
                          </label>
                          <input
                            id={`inc-note-${loan.id}`}
                            value={incidentNote}
                            onChange={(e) => setIncidentNote(e.target.value)}
                            placeholder={t("Detail kerusakan/kehilangan", "Damage/loss details")}
                            className="field-input"
                          />
                        </div>
                        {incidentType === "lost" ? (
                          <p className="text-xs text-[var(--ink-muted)] sm:col-span-3">
                            {t(
                              "Buku hilang akan langsung menutup pinjaman (denda keterlambatan tetap dihitung) dan mengurangi jumlah salinan di inventaris.",
                              "A lost book closes the loan right away (late fines still apply) and removes the copy from inventory."
                            )}
                          </p>
                        ) : null}
                        <div className="flex gap-2 sm:col-span-3">
                          <button type="submit" disabled={busy} className="btn-accent text-sm">
                            {t("Simpan kompensasi", "Save compensation")}
                          </button>
                          <button type="button" onClick={() => setIncidentLoanId(null)} className="btn-secondary text-sm">
                            {t("Batal", "Cancel")}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Queue 3: Closed loans that still owe compensation */}
          <section className="folio-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">
                {t("Kompensasi belum lunas", "Unsettled compensation")} ({desk.unsettled.length})
              </h2>
              {desk.unsettled.length > 0 ? <StatusTag tone="warn" label={t("Perlu tindakan", "Action needed")} /> : null}
            </div>
            {desk.unsettled.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                {t("Tidak ada kompensasi rusak/hilang yang menunggu pelunasan.", "No damage/loss compensation awaiting payment.")}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--rule)]">
                {desk.unsettled.map((loan) => (
                  <li key={loan.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[var(--ink)]">{loan.book_title}</p>
                        <StatusTag
                          tone="warn"
                          label={
                            loan.incident_type === "lost"
                              ? t(`Hilang · ${formatIDR(loan.final_compensation)}`, `Lost · ${formatIDR(loan.final_compensation)}`)
                              : t(`Rusak · ${formatIDR(loan.final_compensation)}`, `Damaged · ${formatIDR(loan.final_compensation)}`)
                          }
                        />
                      </div>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {t("Peminjam", "Borrower")}: {loan.user_name} ({loan.user_email})
                        {loan.incident_note ? ` · ${loan.incident_note}` : ""}
                      </p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => void handleSettleComp(loan.id)} className="btn-accent text-sm">
                      {t("Tandai lunas", "Mark settled")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Catalog Management */}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section className="folio-card folio-enter p-6">
          <h2 className="text-xl font-semibold">{t("Tambah koleksi buku", "Add catalog record")}</h2>
          <form onSubmit={handleAddBook} className="mt-4 grid gap-3.5 sm:grid-cols-2">
            <BookFields idPrefix="book" values={newBook} onChange={setNewBook} tags={tags} />
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? t("Menyimpan...", "Saving...") : t("Simpan buku ke katalog", "Add book to catalog")}
              </button>
            </div>
          </form>
        </section>

        <section className="folio-card folio-enter p-6" style={{ "--stagger": 1 } as React.CSSProperties}>
          <h2 className="text-xl font-semibold">{t("Kategori topik", "Subject tags")} ({tags.length})</h2>
          <form onSubmit={handleAddTag} className="mt-4 flex gap-2">
            <label htmlFor="new-tag" className="sr-only">{t("Nama kategori baru", "New tag name")}</label>
            <input
              id="new-tag"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder={t("Misalnya: Desain UI", "e.g. UI Design")}
              className="field-input"
              required
            />
            <button type="submit" disabled={busy} className="btn-secondary shrink-0">
              {t("Tambah", "Add")}
            </button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span
                key={tag.id}
                className="rounded-md border border-[var(--rule-strong)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
              >
                {tag.name}
              </span>
            ))}
          </div>
        </section>
      </div>

      {!loading && desk ? (
        <section className="folio-card p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-semibold">
              {t("Inventaris katalog", "Catalog inventory")} ({desk.booksTotal})
            </h2>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setBookQuery(bookSearch);
              }}
            >
              <label htmlFor="inventory-search" className="sr-only">{t("Cari buku", "Search books")}</label>
              <div className="input-icon-wrap">
                <SearchIcon className="input-icon-left" />
                <input
                  id="inventory-search"
                  type="search"
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder={t("Judul, penulis, ISBN", "Title, author, ISBN")}
                  className="field-input"
                />
              </div>
              <button type="submit" className="btn-secondary shrink-0">{t("Cari", "Search")}</button>
            </form>
          </div>
          {desk.booksTotal > desk.books.length ? (
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              {t(
                `Menampilkan ${desk.books.length} dari ${desk.booksTotal} buku. Gunakan pencarian untuk menemukan buku lain.`,
                `Showing ${desk.books.length} of ${desk.booksTotal} books. Use search to find others.`
              )}
            </p>
          ) : null}
          {desk.books.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">{t("Tidak ada buku yang cocok.", "No matching books.")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--rule)]">
              {desk.books.map((b) => (
                <li key={b.id} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Link
                        href={`/catalog/${b.id}`}
                        className="inline-flex min-h-[44px] items-center font-semibold text-[var(--ink)] hover:text-[var(--pine)] hover:underline underline-offset-4"
                      >
                        {b.title}
                      </Link>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {b.author} · <span className="font-callnum">{b.isbn}</span>
                        {b.tags && b.tags.length > 0 ? ` · ${b.tags.map((tg) => tg.name).join(", ")}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusTag tone={b.available_copies > 0 ? "ok" : "warn"} label={`${b.available_copies}/${b.total_copies}`} />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => (editingBookId === b.id ? setEditingBookId(null) : startEdit(b))}
                        className="btn-secondary text-sm"
                      >
                        {editingBookId === b.id ? t("Tutup", "Close") : t("Ubah", "Edit")}
                      </button>
                      {confirmDeleteBookId === b.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmDeleteBookId(null);
                              void handleDeleteBook(b.id);
                            }}
                            className="btn-danger"
                          >
                            {t("Yakin hapus", "Confirm delete")}
                          </button>
                          <button type="button" disabled={busy} onClick={() => setConfirmDeleteBookId(null)} className="btn-secondary text-sm">
                            {t("Batal", "Cancel")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || b.available_copies < b.total_copies}
                          title={
                            b.available_copies < b.total_copies
                              ? t("Masih ada salinan yang dipinjam atau disisihkan untuk reservasi.", "Some copies are still on loan or held for a reservation.")
                              : undefined
                          }
                          onClick={() => setConfirmDeleteBookId(b.id)}
                          className="btn-danger"
                        >
                          {t("Hapus", "Delete")}
                        </button>
                      )}
                    </div>
                  </div>
                  {editingBookId === b.id ? (
                    <form onSubmit={(e) => void handleSaveEdit(e, b.id)} className="folio-well mt-3 grid gap-3.5 p-4 sm:grid-cols-2">
                      <BookFields idPrefix={`edit-${b.id}`} values={editValues} onChange={setEditValues} tags={tags} isbnLocked />
                      <p className="text-xs text-[var(--ink-muted)] sm:col-span-2">
                        {t(
                          `Salinan yang sedang keluar: ${b.total_copies - b.available_copies}. Jumlah salinan tidak boleh di bawah angka ini. Salinan tambahan otomatis diberikan ke antrean reservasi.`,
                          `Copies currently out: ${b.total_copies - b.available_copies}. Total copies cannot go below this. Extra copies go to waiting holds automatically.`
                        )}
                      </p>
                      <div className="flex gap-2 sm:col-span-2">
                        <button type="submit" disabled={busy} className="btn-primary">
                          {busy ? t("Menyimpan...", "Saving...") : t("Simpan perubahan", "Save changes")}
                        </button>
                        <button type="button" onClick={() => setEditingBookId(null)} className="btn-secondary text-sm">
                          {t("Batal", "Cancel")}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
