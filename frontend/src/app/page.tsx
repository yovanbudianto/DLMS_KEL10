"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { Book, Paginated, Tag } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, StatusTag } from "@/components/States";
import { BookCard } from "@/components/BookCard";
import { BookCover } from "@/components/BookCover";
import { BookmarkRibbon, ExLibrisStamp, FolioDivider, ScrollReveal } from "@/components/FolioOrnaments";
import {
  ArrowRightIcon,
  BookIcon,
  CheckCircleIcon,
  ClockIcon,
  DeskIcon,
  HoldIcon,
  ListIcon,
  LoansIcon,
  OverviewIcon,
  PauseIcon,
  PlayIcon,
  SearchIcon,
  StarIcon,
  UsersIcon,
} from "@/components/Icons";

type WorkspaceTab = "catalog" | "circulation" | "roles";
type RolePreview = "member" | "librarian" | "admin";

function SpotlightBook({ book }: { book: Book }) {
  const { t } = useI18n();
  return (
    <article className="spotlight-card relative grid gap-6 overflow-hidden p-6 sm:p-8 md:grid-cols-[200px_1fr] md:items-center">
      <BookmarkRibbon tone="accent" className="absolute -top-0.5 right-6 hidden sm:block" />
      <Link
        href={`/catalog/${book.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className="cover-zoom-trigger mx-auto md:mx-0"
      >
        <BookCover
          seed={book.id || book.isbn}
          title={book.title}
          author={book.author}
          callNumber={book.call_number}
          isbn={book.isbn}
          year={book.published_year}
          coverColor={book.cover_color}
          size="md"
        />
      </Link>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusTag
            tone={book.available_copies > 0 ? "ok" : "warn"}
            label={
              book.available_copies > 0
                ? t(
                    `${book.available_copies} dari ${book.total_copies} salinan tersedia`,
                    `${book.available_copies} of ${book.total_copies} copies available`
                  )
                : t("Antrean reservasi", "Waitlist only")
            }
          />
          {book.review_count > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
              <StarIcon className="star-pop h-4 w-4 text-[var(--terracotta)]" />
              <strong className="font-semibold text-[var(--ink)]">
                {book.avg_rating.toFixed(1)}
              </strong>
              <span>
                ({book.review_count} {t("ulasan", "reviews")})
              </span>
            </span>
          ) : null}
        </div>

        <div>
          <h3 className="text-[clamp(1.4rem,2.4vw,1.95rem)] font-semibold leading-snug">
            <Link
              href={`/catalog/${book.id}`}
              className="inline-flex min-h-[44px] items-center text-[var(--ink)] hover:text-[var(--pine-text)] hover:underline underline-offset-4"
            >
              {book.title}
            </Link>
          </h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            {book.author} · {book.publisher || t("Edisi Perpustakaan", "Library Edition")} ({book.published_year})
          </p>
        </div>

        {book.description ? (
          <p className="max-w-2xl text-base leading-relaxed text-[var(--ink-muted)] line-clamp-3">
            {book.description}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3.5 pt-1">
          <Link href={`/catalog/${book.id}`} className="btn-primary text-sm">
            <span>{t("Buka detail buku", "Open book record")}</span>
            <ArrowRightIcon className="arrow-step h-4 w-4" />
          </Link>
          <span className="font-callnum text-xs text-[var(--ink-muted)]">
            ISBN {book.isbn}
            {book.call_number ? ` · ${book.call_number}` : ""}
          </span>
        </div>
      </div>
    </article>
  );
}

export default function LandingHomePage() {
  const router = useRouter();
  const { user } = useAuth();
  // Librarians and admins run the desk; they never borrow, so they get desk links instead of member ones.
  const staff = Boolean(user && (user.role === "librarian" || user.role === "admin"));
  const { t } = useI18n();

  const [books, setBooks] = useState<Book[]>([]);
  const [totalBooks, setTotalBooks] = useState(0);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Hero interactive rack state
  const [quickQuery, setQuickQuery] = useState("");
  const [activeRackIdx, setActiveRackIdx] = useState(0);
  const [rackPaused, setRackPaused] = useState(false);
  const [rackHoverPaused, setRackHoverPaused] = useState(false);

  // Interactive workspace app-frame state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("catalog");
  const [demoAvailableOnly, setDemoAvailableOnly] = useState(false);
  const [demoTagSlug, setDemoTagSlug] = useState("");
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [activeRole, setActiveRole] = useState<RolePreview>("member");

  const loadCollection = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<Paginated<Book>>("/api/v1/books?sort=rating&limit=7", {
        skipAuthRedirect: true,
      }),
      apiRequest<{ items: Tag[] }>("/api/v1/tags", {
        skipAuthRedirect: true,
      }).catch(() => ({ items: [] as Tag[] })),
    ])
      .then(([booksRes, tagsRes]) => {
        if (cancelled) return;
        setBooks(booksRes.items || []);
        setTotalBooks(booksRes.total || booksRes.items?.length || 0);
        setTags(tagsRes.items || []);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : t("Gagal memuat koleksi beranda.", "Failed to load homepage collection.")
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey, t]);

  const rackBooks = books.slice(0, 5);
  const safeRackIdx = rackBooks.length > 0 ? activeRackIdx % rackBooks.length : 0;
  const activeRackBook = rackBooks[safeRackIdx] || null;

  // Purposeful 3.6s rack cycle with explicit pause control & reduced-motion guard
  useEffect(() => {
    if (rackBooks.length <= 1 || rackPaused || rackHoverPaused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveRackIdx((prev) => (prev + 1) % rackBooks.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [rackBooks.length, rackPaused, rackHoverPaused]);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    router.push(trimmed ? `/catalog?q=${encodeURIComponent(trimmed)}` : "/catalog");
  };

  const demoFilteredBooks = books.filter((b) => {
    if (demoAvailableOnly && b.available_copies <= 0) return false;
    if (demoTagSlug && !(b.tags || []).some((tg) => tg.slug === demoTagSlug)) return false;
    return true;
  });

  const circulationSteps = [
    {
      step: "01",
      title: t("Ajukan pinjaman dari katalog", "Request a loan from the catalog"),
      badge: t("Menunggu petugas", "Pending handover"),
      tone: "warn" as const,
      summary: t(
        "Pilih buku yang memiliki salinan tersedia lalu tekan Ajukan Pinjam. Salinan langsung ditahan atas namamu sehingga tidak diambil pembaca lain saat kamu menuju meja sirkulasi.",
        "Pick an available title and request a loan. One copy is immediately held under your name while you head to the circulation desk."
      ),
      detail: t("Batas kuota: maksimal 5 pinjaman aktif per anggota.", "Quota limit: up to 5 active loans per member."),
      href: "/catalog",
      cta: t("Cari buku di katalog", "Find a book in catalog"),
    },
    {
      step: "02",
      title: t("Konfirmasi serah terima fisik (7 hari)", "Physical handover confirmation (7 days)"),
      badge: t("Sedang dipinjam", "Active loan"),
      tone: "ok" as const,
      summary: t(
        "Masa pinjam 7 hari baru dihitung sejak petugas perpustakaan mengonfirmasi penyerahan buku fisik di meja petugas, bukan sejak tombol diklik.",
        "Your 7-day loan window starts only when the librarian confirms physical handover at the desk, not while waiting in queue."
      ),
      detail: t("Tanggal jatuh tempo tercatat otomatis di Ruang Baca.", "Due dates appear automatically in your Reading Room."),
      href: staff ? "/history" : user ? "/loans" : "/register",
      cta: staff
        ? t("Lihat riwayat peminjaman", "View loan history")
        : user
          ? t("Lihat pinjaman saya", "View my loans")
          : t("Daftar akun anggota", "Create member account"),
    },
    {
      step: "03",
      title: t("Perpanjang 1 kali (+7 hari) secara daring", "Extend once (+7 days) online"),
      badge: t("Diperpanjang +7 hari", "Extended +7 days"),
      tone: "ok" as const,
      summary: t(
        "Masih butuh waktu membaca? Selama belum melewati tanggal jatuh tempo, kamu dapat memperpanjang masa pinjam satu kali selama 7 hari langsung dari halaman Pinjaman.",
        "Need another week? Before the due date passes, extend an active loan once for 7 extra days straight from My Loans."
      ),
      detail: t("Keterlambatan dihitung transparan Rp3.000 per hari saat pengembalian.", "Late returns calculate transparently at Rp3,000 per day."),
      href: staff ? "/librarian" : user ? "/loans" : "/login",
      cta: staff
        ? t("Proses di Meja Petugas", "Handle at the Librarian Desk")
        : user
          ? t("Kelola masa pinjam", "Manage loan dates")
          : t("Masuk untuk mencoba", "Sign in to manage loans"),
    },
    {
      step: "04",
      title: t("Antrean reservasi otomatis 48 jam", "48-hour automated hold promotion"),
      badge: t("Siap diklaim 48 jam", "Ready to claim (48h)"),
      tone: "warn" as const,
      summary: t(
        "Jika seluruh salinan sedang dipinjam, masuk ke antrean reservasi. Begitu satu salinan dikembalikan di meja petugas, antrean nomor #1 otomatis mendapat hak klaim selama 48 jam.",
        "When every copy is checked out, join the waitlist. As soon as a copy returns at the desk, position #1 automatically gets a 48-hour claim window."
      ),
      detail: t("Urutan antrean dikalkulasi secara adil berdasarkan waktu pendaftaran.", "Queue positions rebalance automatically in arrival order."),
      href: user ? "/reservations" : "/catalog",
      cta: user ? t("Pantau antrean reservasi", "Check hold queue") : t("Lihat status stok buku", "Check book availability"),
    },
  ];

  const roleDetails: Record<
    RolePreview,
    {
      title: string;
      subtitle: string;
      points: string[];
      ctaLabel: string;
      ctaHref: string;
    }
  > = {
    member: {
      title: t("Anggota Pembaca", "Reader Member"),
      subtitle: t(
        "Cari referensi kuliah atau bacaan mingguan, pantau jatuh tempo, dan simpan daftar bacaan.",
        "Find course references or weekly reads, track due dates, and curate reading lists."
      ),
      points: [
        t("Pencarian instan menurut judul, penulis, ISBN, nomor panggil, dan topik", "Instant search across title, author, ISBN, call number, and subject tags"),
        t("Pinjam hingga 5 buku fisik dengan perpanjangan mandiri 1x (+7 hari)", "Borrow up to 5 physical books with 1 self-service renewal (+7 days)"),
        t("Susun daftar bacaan pribadi maupun publik beserta catatan per buku", "Build private or shared reading lists with per-book study notes"),
      ],
      ctaLabel: staff
        ? t("Lihat verifikasi anggota", "Review member IDs")
        : user
          ? t("Buka Ruang Baca Saya", "Open My Reading Room")
          : t("Daftar sebagai Anggota", "Register as Member"),
      ctaHref: staff ? "/verifications" : user ? "/dashboard" : "/register",
    },
    librarian: {
      title: t("Petugas Sirkulasi", "Circulation Librarian"),
      subtitle: t(
        "Kelola meja layanan fisik, validasi penyerahan buku, pengembalian, serta katalog koleksi baru.",
        "Run the physical circulation desk, validate handovers and returns, and catalog new editions."
      ),
      points: [
        t("Antrean konfirmasi serah terima fisik dan penolakan permintaan yang batal diambil", "Physical handover approval queue and stock release for unclaimed requests"),
        t("Pemrosesan pengembalian otomatis menghitung denda keterlambatan & memajukan antrean reservasi", "One-click check-in calculates overdue fines and promotes the next waiting hold"),
        t("Pencatatan insiden buku rusak atau hilang beserta pelunasan kompensasi", "Structured damaged or lost book incident logging and compensation settlement"),
      ],
      ctaLabel:
        user && (user.role === "librarian" || user.role === "admin")
          ? t("Buka Meja Petugas", "Open Librarian Desk")
          : t("Masuk sebagai Petugas", "Sign in as Librarian"),
      ctaHref:
        user && (user.role === "librarian" || user.role === "admin") ? "/librarian" : "/login",
    },
    admin: {
      title: t("Administrator Sistem", "System Administrator"),
      subtitle: t(
        "Atur hak akses staf dan anggota serta jaga keamanan sesi seluruh pengguna perpustakaan.",
        "Manage staff and member roles while governing active account sessions across the library."
      ),
      points: [
        t("Ubah peran akun antara Anggota, Petugas, dan Admin secara langsung", "Assign Member, Librarian, and Admin roles with immediate effect"),
        t("Penonaktifan akun otomatis mencabut seluruh sesi login aktif pengguna tersebut", "Deactivating an account immediately revokes all active sessions"),
        t("Akses penuh ke katalog, sirkulasi meja petugas, serta direktori pengguna", "Full access across catalog records, circulation desk, and user directory"),
      ],
      ctaLabel:
        user && user.role === "admin"
          ? t("Kelola Direktori Pengguna", "Manage User Directory")
          : t("Masuk ke Akun", "Sign in to Account"),
      ctaHref: user && user.role === "admin" ? "/admin/users" : "/login",
    },
  };

  const [spotlight, ...shelfBooks] = books;
  const activeStep = circulationSteps[activeStepIdx] || circulationSteps[0];
  const currentRoleInfo = roleDetails[activeRole];

  const workspaceTabs: Array<{ id: WorkspaceTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: "catalog", label: t("Eksplorasi Katalog", "Catalog Explorer"), Icon: BookIcon },
    { id: "circulation", label: t("Simulasi Sirkulasi", "Circulation Flow"), Icon: LoansIcon },
    { id: "roles", label: t("Peran & Ruang Baca", "Roles & Workspace"), Icon: UsersIcon },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % workspaceTabs.length;
    if (e.key === "ArrowLeft") nextIdx = (idx - 1 + workspaceTabs.length) % workspaceTabs.length;
    if (e.key === "Home") nextIdx = 0;
    if (e.key === "End") nextIdx = workspaceTabs.length - 1;
    setActiveTab(workspaceTabs[nextIdx].id);
    const btn = document.getElementById(`workspace-tab-${workspaceTabs[nextIdx].id}`);
    btn?.focus();
  };

  return (
    <div>
      {/* SCREEN 1: Website-Scale Editorial Split Hero */}
      <section
        aria-labelledby="home-hero-heading"
        className="border-b border-[var(--rule)] bg-[var(--paper)] py-10 sm:py-14 lg:flex lg:min-h-[calc(100svh-72px)] lg:items-center lg:py-16"
      >
        <div className="site-wrap grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="space-y-6 lg:col-span-6">
            <p className="hero-enter-1 font-callnum text-xs font-semibold text-[var(--pine-text)] sm:text-sm">
              {totalBooks > 0
                ? t(
                    `${totalBooks} edisi terdaftar · Masa pinjam 7 hari · Antrean klaim 48 jam`,
                    `${totalBooks} cataloged editions · 7-day loan term · 48-hour hold pickup`
                  )
                : t(
                    "Katalog terbuka · Masa pinjam 7 hari · Antrean klaim 48 jam",
                    "Open catalog · 7-day loan term · 48-hour hold pickup"
                  )}
            </p>

            <h1
              id="home-hero-heading"
              className="hero-enter-1 text-[clamp(2.15rem,4.1vw,3.55rem)] font-semibold leading-[1.09] tracking-tight text-[var(--ink)]"
            >
              {t(
                "Perpustakaan digital untuk mencari, meminjam, dan mereservasi koleksi buku fisik.",
                "A digital library to search, borrow, and reserve physical book collections."
              )}
            </h1>

            <p className="hero-enter-2 max-w-[58ch] text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg">
              {t(
                "Telusuri ketersediaan salinan di rak secara langsung sebelum membuat akun. Masuk kapan saja untuk mengajukan pinjaman 7 hari, memperpanjang masa baca, atau menyusun daftar referensi.",
                "Check live shelf availability before signing up. Sign in anytime to request 7-day loans, extend active borrows online, or curate structured reading lists."
              )}
            </p>

            <form
              onSubmit={handleQuickSearch}
              aria-label={t("Pencarian cepat katalog", "Quick catalog search")}
              className="hero-enter-3 folio-card p-3 sm:p-3.5"
            >
              <label htmlFor="hero-catalog-search" className="sr-only">
                {t("Cari judul, penulis, ISBN, atau nomor panggil", "Search title, author, ISBN, or call number")}
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="input-icon-wrap flex-1">
                  <SearchIcon className="input-icon-left" />
                  <input
                    id="hero-catalog-search"
                    type="search"
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder={t(
                      "Cari judul buku, penulis, ISBN, atau nomor panggil...",
                      "Search book title, author, ISBN, or call number..."
                    )}
                    className="field-input border-transparent bg-[var(--paper-tint)]"
                  />
                </div>
                <button type="submit" className="btn-primary shrink-0 px-5">
                  <span>{t("Cari Katalog", "Search Catalog")}</span>
                </button>
              </div>

              {tags.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-2.5">
                  <span className="mr-1 text-xs font-medium text-[var(--ink-muted)]">
                    {t("Topik populer:", "Topics:")}
                  </span>
                  {tags.slice(0, 5).map((tag) => (
                    <Link
                      key={tag.id}
                      href={`/catalog?tag=${encodeURIComponent(tag.slug)}`}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--pine)] hover:bg-[var(--pine-soft)] hover:text-[var(--pine-text)]"
                    >
                      {tag.name}
                    </Link>
                  ))}
                </div>
              ) : null}
            </form>

            <div className="hero-enter-4 flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/catalog" className="btn-primary w-full sm:w-auto">
                <BookIcon className="h-4 w-4" />
                <span>{t("Jelajahi Katalog Lengkap", "Browse Full Catalog")}</span>
                <ArrowRightIcon className="arrow-step h-4 w-4" />
              </Link>

              {user ? (
                <Link href="/dashboard" className="btn-secondary w-full sm:w-auto">
                  <OverviewIcon className="h-4 w-4" />
                  <span>{staff ? t("Buka Dasbor Petugas", "Open Staff Dashboard") : t("Buka Ruang Baca Saya", "Open My Reading Room")}</span>
                </Link>
              ) : (
                <>
                  <Link href="/register" className="btn-secondary w-full sm:w-auto">
                    <span>{t("Daftar Akun Anggota", "Create Member Account")}</span>
                  </Link>
                  <Link href="/login" className="editorial-link w-fit self-center px-2 text-sm sm:self-auto">
                    <span>{t("Sudah punya akun? Masuk", "Already a member? Sign in")}</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Interactive Live Folio Rack Stage */}
          <div
            className="hero-stage-enter lg:col-span-6"
            onMouseEnter={() => setRackHoverPaused(true)}
            onMouseLeave={() => setRackHoverPaused(false)}
            onFocusCapture={() => setRackHoverPaused(true)}
            onBlurCapture={() => setRackHoverPaused(false)}
          >
            <div className="folio-card relative overflow-hidden p-5 sm:p-6">
              <BookmarkRibbon tone="primary" className="absolute -top-0.5 right-16 hidden sm:block" />
              <div className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="font-callnum rounded-md bg-[var(--paper-deep)] px-2 py-1 text-xs font-semibold text-[var(--ink)]">
                    {rackBooks.length > 0
                      ? `${String(safeRackIdx + 1).padStart(2, "0")} / ${String(rackBooks.length).padStart(2, "0")}`
                      : "00 / 00"}
                  </span>
                  <span className="text-sm font-medium text-[var(--ink-muted)]">
                    {t("Etalase Rak Langsung", "Live Shelf Showcase")}
                  </span>
                </div>

                {rackBooks.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setRackPaused((prev) => !prev)}
                    aria-pressed={rackPaused}
                    aria-label={
                      rackPaused
                        ? t("Putar pergantian otomatis etalase buku", "Resume automatic book showcase rotation")
                        : t("Jeda pergantian otomatis etalase buku", "Pause automatic book showcase rotation")
                    }
                    title={rackPaused ? t("Putar", "Play") : t("Jeda", "Pause")}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper-deep)] text-[var(--ink)] transition-colors hover:border-[var(--pine)] hover:text-[var(--pine-text)]"
                  >
                    {rackPaused ? <PlayIcon className="h-3.5 w-3.5" /> : <PauseIcon className="h-3.5 w-3.5" />}
                  </button>
                ) : null}
              </div>

              {loading ? (
                <div className="mt-5 grid gap-5 sm:grid-cols-[170px_1fr]">
                  <div className="skeleton-block aspect-[2/3] w-[160px]" />
                  <div className="space-y-3">
                    <div className="skeleton-block h-6 w-36" />
                    <div className="skeleton-block h-8 w-4/5" />
                    <div className="skeleton-block h-4 w-1/2" />
                    <div className="skeleton-block h-16 w-full" />
                    <div className="skeleton-block h-11 w-40" />
                  </div>
                </div>
              ) : error ? (
                <div className="mt-5">
                  <ErrorState message={error} onRetry={loadCollection} />
                </div>
              ) : activeRackBook ? (
                <>
                  <div
                    key={activeRackBook.id}
                    className="panel-swap mt-5 grid gap-5 sm:grid-cols-[180px_1fr] sm:items-center"
                  >
                    <Link
                      href={`/catalog/${activeRackBook.id}`}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="cover-zoom-trigger mx-auto sm:mx-0"
                    >
                      <BookCover
                        seed={activeRackBook.id || activeRackBook.isbn}
                        title={activeRackBook.title}
                        author={activeRackBook.author}
                        callNumber={activeRackBook.call_number}
                        isbn={activeRackBook.isbn}
                        year={activeRackBook.published_year}
                        coverColor={activeRackBook.cover_color}
                        size="md"
                        priority
                      />
                    </Link>

                    <div className="min-w-0 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusTag
                          tone={activeRackBook.available_copies > 0 ? "ok" : "warn"}
                          label={
                            activeRackBook.available_copies > 0
                              ? t(
                                  `${activeRackBook.available_copies}/${activeRackBook.total_copies} salinan siap dipinjam`,
                                  `${activeRackBook.available_copies}/${activeRackBook.total_copies} copies ready`
                                )
                              : t("Antrean reservasi aktif", "Waitlist active")
                          }
                        />
                        {activeRackBook.review_count > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink)]">
                            <StarIcon className="h-3.5 w-3.5 text-[var(--terracotta)]" />
                            <span>{activeRackBook.avg_rating.toFixed(1)}</span>
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <h2 className="text-xl font-semibold leading-snug text-[var(--ink)] sm:text-2xl">
                          <Link
                            href={`/catalog/${activeRackBook.id}`}
                            className="hover:text-[var(--pine-text)] hover:underline underline-offset-4"
                          >
                            {activeRackBook.title}
                          </Link>
                        </h2>
                        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                          {activeRackBook.author} · {activeRackBook.published_year}
                        </p>
                      </div>

                      {activeRackBook.description ? (
                        <p className="line-clamp-3 text-sm leading-relaxed text-[var(--ink-muted)]">
                          {activeRackBook.description}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link href={`/catalog/${activeRackBook.id}`} className="btn-secondary text-sm">
                          <span>{t("Periksa edisi ini", "Inspect edition")}</span>
                          <ArrowRightIcon className="arrow-step h-3.5 w-3.5" />
                        </Link>
                        <span className="font-callnum text-xs text-[var(--ink-muted)]">
                          {activeRackBook.call_number || `ISBN ${activeRackBook.isbn}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tactile Book Spine Selector Row with live cycle progress */}
                  <div
                    role="group"
                    aria-label={t("Pilih buku di etalase", "Select showcase edition")}
                    className="mt-6 grid grid-cols-2 gap-2 border-t border-[var(--rule)] pt-4 sm:grid-cols-5"
                  >
                    {rackBooks.map((b, idx) => {
                      const selected = idx === safeRackIdx;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setActiveRackIdx(idx)}
                          className={`relative flex min-h-[48px] flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left transition-all duration-150 active:scale-[0.98] ${
                            selected
                              ? "border-[var(--pine)] bg-[var(--pine-soft)] text-[var(--pine-text)]"
                              : "border-[var(--rule)] bg-[var(--paper-tint)] text-[var(--ink)] hover:-translate-y-0.5 hover:border-[var(--rule-strong)]"
                          }`}
                        >
                          <span className="font-callnum text-[10px] font-semibold opacity-80">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="mt-1 line-clamp-1 text-xs font-semibold leading-tight">
                            {b.title}
                          </span>
                          {selected && rackBooks.length > 1 ? (
                            <span
                              key={`progress-${safeRackIdx}`}
                              aria-hidden="true"
                              data-paused={rackPaused || rackHoverPaused ? "true" : "false"}
                              className="rack-progress-fill absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--pine)]"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="mt-5 py-6 text-center text-sm text-[var(--ink-muted)]">
                  {t(
                    "Koleksi katalog belum terisi. Jalankan seeder data atau masuk sebagai petugas untuk menambah buku.",
                    "Catalog is currently empty. Seed demo records or sign in as a librarian to add books."
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SCREEN 2: Contrasting Midnight Studio Band: Interactive Workspace App-Frame */}
      <section
        id="ruang-kerja"
        aria-labelledby="workspace-preview-heading"
        className="surface-studio py-16 sm:py-20 lg:py-24"
      >
        <ScrollReveal className="site-wrap space-y-10">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-xl space-y-2.5">
              <h2
                id="workspace-preview-heading"
                className="text-[clamp(1.75rem,3vw,2.55rem)] font-semibold leading-tight text-[#f6f8fc]"
              >
                {t(
                  "Satu ruang kerja untuk katalog, meja sirkulasi, dan daftar bacaan.",
                  "One integrated workspace for catalog search, circulation desk, and reading lists."
                )}
              </h2>
              <p className="text-base text-[#c2cae0]">
                {t(
                  "Coba panel interaktif di bawah ini untuk melihat cara pembaca memeriksa stok, memantau masa pinjam, hingga cara petugas mengelola serah terima fisik.",
                  "Explore the interactive frame below to inspect how readers filter live stock, track loans, and coordinate handovers at the circulation desk."
                )}
              </p>
            </div>

            <div
              role="tablist"
              aria-label={t("Mode pratinjau ruang kerja DLMS", "DLMS workspace preview modes")}
              className="flex w-fit flex-wrap gap-1.5 rounded-xl border border-[#2f3b59] bg-[#1e263b] p-1.5 sm:flex-nowrap sm:shrink-0"
            >
              {workspaceTabs.map((tab, idx) => {
                const selected = activeTab === tab.id;
                const Icon = tab.Icon;
                return (
                  <button
                    key={tab.id}
                    id={`workspace-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`workspace-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                      selected
                        ? "bg-[#60a5fa] text-[#0c1322]"
                        : "text-[#c2cae0] hover:bg-[#28334d] hover:text-[#f6f8fc]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live App-Frame Window */}
          <div className="studio-card overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2f3b59] bg-[#131929] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <BookIcon className="h-4 w-4 text-[#60a5fa]" />
                <span className="font-callnum text-xs font-medium text-[#c2cae0]">
                  {activeTab === "catalog"
                    ? "dlms / catalog-explorer"
                    : activeTab === "circulation"
                      ? "dlms / circulation-lifecycle"
                      : "dlms / role-access-matrix"}
                </span>
              </div>
              <Link
                href={activeTab === "catalog" ? "/catalog" : user ? "/dashboard" : "/register"}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#3b4a6e] bg-[#1e263b] px-3 py-1.5 text-xs font-semibold text-[#f6f8fc] transition-colors hover:border-[#60a5fa] hover:text-[#93c5fd]"
              >
                <span>
                  {activeTab === "catalog"
                    ? t("Buka halaman katalog penuh", "Open full catalog page")
                    : user
                      ? staff
                        ? t("Buka dasbor", "Open dashboard")
                        : t("Masuk ke Ruang Baca", "Go to Reading Room")
                      : t("Mulai buat akun", "Create an account")}
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>

            {activeTab === "catalog" ? (
              <div
                id="workspace-panel-catalog"
                role="tabpanel"
                aria-labelledby="workspace-tab-catalog"
                className="panel-swap p-5 sm:p-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2f3b59] pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={!demoAvailableOnly && !demoTagSlug}
                      onClick={() => {
                        setDemoAvailableOnly(false);
                        setDemoTagSlug("");
                      }}
                      className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        !demoAvailableOnly && !demoTagSlug
                          ? "border-[#60a5fa] bg-[#60a5fa] text-[#0c1322]"
                          : "border-[#3b4a6e] bg-[#151b2b] text-[#c2cae0] hover:text-[#f6f8fc]"
                      }`}
                    >
                      {t("Semua koleksi", "All editions")} ({books.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={demoAvailableOnly}
                      onClick={() => setDemoAvailableOnly((prev) => !prev)}
                      className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        demoAvailableOnly
                          ? "border-[#fbbf24] bg-[#fbbf24] text-[#1f1505]"
                          : "border-[#3b4a6e] bg-[#151b2b] text-[#c2cae0] hover:text-[#f6f8fc]"
                      }`}
                    >
                      {t("Hanya yang siap dipinjam", "Available on shelf only")}
                    </button>
                    {tags.slice(0, 3).map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={demoTagSlug === tag.slug}
                        onClick={() => setDemoTagSlug((prev) => (prev === tag.slug ? "" : tag.slug))}
                        className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          demoTagSlug === tag.slug
                            ? "border-[#60a5fa] bg-[#60a5fa] text-[#0c1322]"
                            : "border-[#3b4a6e] bg-[#151b2b] text-[#c2cae0] hover:text-[#f6f8fc]"
                        }`}
                      >
                        {tag.name}
                      </button>
                    ))}
                  </div>

                  <span className="font-callnum text-xs text-[#c2cae0]">
                    {t(
                      `Menampilkan ${demoFilteredBooks.length} judul contoh`,
                      `Showing ${demoFilteredBooks.length} preview titles`
                    )}
                  </span>
                </div>

                {loading ? (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-28 rounded-xl bg-[#25304a] animate-pulse" />
                    ))}
                  </div>
                ) : demoFilteredBooks.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-[#2f3b59] bg-[#151b2b] p-6 text-center">
                    <p className="text-sm text-[#c2cae0]">
                      {t(
                        "Tidak ada buku pada pratinjau ini yang cocok dengan filter tersebut.",
                        "No preview books match that filter combination."
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoAvailableOnly(false);
                        setDemoTagSlug("");
                      }}
                      className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-[#60a5fa] px-4 text-sm font-semibold text-[#0c1322]"
                    >
                      {t("Reset filter pratinjau", "Reset preview filter")}
                    </button>
                  </div>
                ) : (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {demoFilteredBooks.slice(0, 6).map((b) => (
                      <Link
                        key={b.id}
                        href={`/catalog/${b.id}`}
                        className="group flex items-start gap-3.5 rounded-xl border border-[#2f3b59] bg-[#151b2b] p-4 transition-all hover:-translate-y-0.5 hover:border-[#60a5fa]"
                      >
                        <BookCover
                          seed={b.id || b.isbn}
                          title={b.title}
                          callNumber={b.call_number}
                          year={b.published_year}
                          coverColor={b.cover_color}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              b.available_copies > 0
                                ? "bg-[#132e22] text-[#86efac]"
                                : "bg-[#38260e] text-[#fde68a]"
                            }`}
                          >
                            {b.available_copies > 0
                              ? t(`${b.available_copies}/${b.total_copies} tersedia`, `${b.available_copies}/${b.total_copies} available`)
                              : t("Antrean", "Waitlist")}
                          </span>
                          <p className="font-display line-clamp-2 text-base font-semibold leading-snug text-[#f6f8fc] group-hover:text-[#93c5fd]">
                            {b.title}
                          </p>
                          <p className="truncate text-xs text-[#c2cae0]">
                            {b.author} · {b.published_year}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {activeTab === "circulation" ? (
              <div
                id="workspace-panel-circulation"
                role="tabpanel"
                aria-labelledby="workspace-tab-circulation"
                className="panel-swap grid gap-6 p-5 sm:p-7 lg:grid-cols-12"
              >
                <div className="space-y-2.5 lg:col-span-5">
                  {circulationSteps.map((item, idx) => {
                    const active = idx === activeStepIdx;
                    return (
                      <button
                        key={item.step}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setActiveStepIdx(idx)}
                        className={`flex min-h-[56px] w-full items-center gap-3.5 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[#60a5fa] bg-[#243252] text-[#f6f8fc]"
                            : "border-[#2f3b59] bg-[#151b2b] text-[#c2cae0] hover:border-[#4b5e8a] hover:text-[#f6f8fc]"
                        }`}
                      >
                        <span
                          className={`font-callnum flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                            active ? "bg-[#60a5fa] text-[#0c1322]" : "bg-[#1e263b] text-[#c2cae0]"
                          }`}
                        >
                          {item.step}
                        </span>
                        <span className="text-sm font-semibold leading-snug">{item.title}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  key={activeStep.step}
                  className="panel-swap flex flex-col justify-between rounded-xl border border-[#2f3b59] bg-[#151b2b] p-6 lg:col-span-7"
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-callnum text-xs font-semibold text-[#93c5fd]">
                        {t(`Tahap ${activeStep.step} dari 04`, `Stage ${activeStep.step} of 04`)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                          activeStep.tone === "ok"
                            ? "border-[#4ade80] bg-[#132e22] text-[#86efac]"
                            : "border-[#fbbf24] bg-[#38260e] text-[#fde68a]"
                        }`}
                      >
                        {activeStep.tone === "ok" ? (
                          <CheckCircleIcon className="h-3.5 w-3.5" />
                        ) : (
                          <ClockIcon className="h-3.5 w-3.5" />
                        )}
                        <span>{activeStep.badge}</span>
                      </span>
                    </div>

                    <h3 className="text-2xl font-semibold text-[#f6f8fc]">{activeStep.title}</h3>
                    <p className="text-base leading-relaxed text-[#c2cae0]">{activeStep.summary}</p>
                    <p className="rounded-lg border border-[#2f3b59] bg-[#1e263b] px-4 py-3 text-sm text-[#f6f8fc]">
                      {activeStep.detail}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#2f3b59] pt-4">
                    <Link
                      href={activeStep.href}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#60a5fa] px-4 py-2 text-sm font-semibold text-[#0c1322] transition-colors hover:bg-[#93c5fd]"
                    >
                      <span>{activeStep.cta}</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => setActiveStepIdx((prev) => (prev + 1) % circulationSteps.length)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-[#3b4a6e] px-3.5 text-xs font-semibold text-[#c2cae0] hover:border-[#60a5fa] hover:text-[#f6f8fc]"
                    >
                      {t("Tahap berikutnya", "Next stage")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {activeTab === "roles" ? (
              <div
                id="workspace-panel-roles"
                role="tabpanel"
                aria-labelledby="workspace-tab-roles"
                className="panel-swap grid gap-6 p-5 sm:p-7 lg:grid-cols-12"
              >
                <div className="space-y-2.5 lg:col-span-4">
                  {(
                    [
                      { id: "member" as const, label: t("Anggota Pembaca", "Reader Member"), Icon: BookIcon },
                      { id: "librarian" as const, label: t("Petugas Sirkulasi", "Circulation Librarian"), Icon: DeskIcon },
                      { id: "admin" as const, label: t("Administrator", "Administrator"), Icon: UsersIcon },
                    ]
                  ).map((r) => {
                    const selected = activeRole === r.id;
                    const Icon = r.Icon;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveRole(r.id)}
                        className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                          selected
                            ? "border-[#60a5fa] bg-[#243252] text-[#f6f8fc]"
                            : "border-[#2f3b59] bg-[#151b2b] text-[#c2cae0] hover:text-[#f6f8fc]"
                        }`}
                      >
                        <Icon className="h-4 w-4 text-[#60a5fa]" />
                        <span>{r.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  key={activeRole}
                  className="panel-swap flex flex-col justify-between rounded-xl border border-[#2f3b59] bg-[#151b2b] p-6 lg:col-span-8"
                >
                  <div className="space-y-4">
                    <h3 className="text-2xl font-semibold text-[#f6f8fc]">{currentRoleInfo.title}</h3>
                    <p className="text-base text-[#c2cae0]">{currentRoleInfo.subtitle}</p>
                    <ul className="space-y-2.5 border-t border-[#2f3b59] pt-4">
                      {currentRoleInfo.points.map((pt) => (
                        <li key={pt} className="flex items-start gap-2.5 text-sm leading-relaxed text-[#f6f8fc]">
                          <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[#86efac]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-2">
                    <Link
                      href={currentRoleInfo.ctaHref}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#60a5fa] px-4 py-2 text-sm font-semibold text-[#0c1322] transition-colors hover:bg-[#93c5fd]"
                    >
                      <span>{currentRoleInfo.ctaLabel}</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </ScrollReveal>
      </section>

      {/* SCREEN 3: Sticky Editorial Circulation Policy & Varied Hierarchy Cards (RHYTHM 3 + R-14) */}
      <section
        id="alur-sirkulasi"
        aria-labelledby="policy-heading"
        className="border-b border-[var(--rule)] bg-[var(--paper)] py-16 sm:py-20 lg:py-24"
      >
        <div className="site-wrap space-y-10">
          <FolioDivider label={t("ATURAN SIRKULASI", "CIRCULATION POLICY")} />
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
          <div className="space-y-6 lg:sticky lg:top-28 lg:col-span-5">
            <h2
              id="policy-heading"
              className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold leading-tight text-[var(--ink)]"
            >
              {t(
                "Aturan pinjam yang jelas sejak sebelum kamu mengambil buku di rak.",
                "Transparent circulation rules before you even pick a book off the shelf."
              )}
            </h2>
            <p className="text-base leading-relaxed text-[var(--ink-muted)]">
              {t(
                "Setiap kebijakan sirkulasi dihitung langsung oleh sistem supaya giliran pinjam, masa baca, dan antrean reservasi tetap adil untuk seluruh anggota.",
                "Every circulation rule is enforced directly in the system so loan windows, renewals, and hold queues stay fair for every reader."
              )}
            </p>

            <dl className="divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-sm">
              <div className="flex items-center justify-between py-3.5">
                <dt className="text-[var(--ink-muted)]">{t("Durasi pinjam standar", "Standard loan term")}</dt>
                <dd className="font-callnum font-semibold text-[var(--ink)]">{t("7 hari sejak serah terima", "7 days from handover")}</dd>
              </div>
              <div className="flex items-center justify-between py-3.5">
                <dt className="text-[var(--ink-muted)]">{t("Perpanjangan mandiri", "Self-service renewal")}</dt>
                <dd className="font-callnum font-semibold text-[var(--ink)]">{t("1 kali (+7 hari)", "1 time (+7 days)")}</dd>
              </div>
              <div className="flex items-center justify-between py-3.5">
                <dt className="text-[var(--ink-muted)]">{t("Batas pinjaman aktif", "Active loan limit")}</dt>
                <dd className="font-callnum font-semibold text-[var(--ink)]">{t("5 buku / anggota", "5 books / member")}</dd>
              </div>
              <div className="flex items-center justify-between py-3.5">
                <dt className="text-[var(--ink-muted)]">{t("Jendela klaim reservasi", "Hold pickup window")}</dt>
                <dd className="font-callnum font-semibold text-[var(--terracotta-text)]">{t("48 jam", "48 hours")}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-3">
              {user ? (
                <Link href={staff ? "/librarian" : "/loans"} className="btn-primary">
                  <LoansIcon className="h-4 w-4" />
                  <span>{staff ? t("Buka Meja Petugas", "Open Librarian Desk") : t("Lihat Pinjaman Saya", "View My Loans")}</span>
                </Link>
              ) : (
                <Link href="/register" className="btn-primary">
                  <span>{t("Daftar Akun Gratis", "Create Free Member Account")}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              )}
              <Link href="/catalog" className="btn-secondary">
                <span>{t("Cek Ketersediaan Buku", "Check Book Stock")}</span>
              </Link>
            </div>
          </div>

          {/* Varied Hierarchy Feature Composition (1 Flagship Wide Card + 2 Paired Supporting Cards) */}
          <div className="space-y-5 lg:col-span-7">
            <ScrollReveal delay={0}>
              <article className="folio-card interactive-card page-fold-card p-6 sm:p-8">
                <span aria-hidden="true" className="page-fold-corner" />
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--pine-soft)] text-[var(--pine-text)]">
                    <HoldIcon className="h-5 w-5" />
                  </span>
                  <div className="space-y-2.5">
                    <h3 className="text-2xl font-semibold text-[var(--ink)]">
                      {t(
                        "Perlindungan stok ganda dan antrean otomatis",
                        "Duplicate-hold protection and automatic waitlist promotion"
                      )}
                    </h3>
                    <p className="text-base leading-relaxed text-[var(--ink-muted)]">
                      {t(
                        "Tidak perlu menyegarkan halaman berkali-kali saat buku populer habis. Masuk ke antrean satu kali, pantau posisi urutmu secara terbuka, dan klaim salinan begitu status berubah menjadi Siap Diklaim.",
                        "No need to refresh pages waiting for a popular textbook to return. Join the waitlist once, see your exact queue number, and claim your copy as soon as it becomes ready."
                      )}
                    </p>
                    <Link href={user ? "/reservations" : "/catalog"} className="editorial-link text-sm text-[var(--pine-text)]">
                      <span>
                        {user
                          ? t("Buka halaman Reservasi & Antrean", "Open Holds & Waitlist")
                          : t("Cari judul untuk direservasi", "Find titles in the catalog")}
                      </span>
                      <ArrowRightIcon className="arrow-step h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            </ScrollReveal>

            <div className="grid gap-5 sm:grid-cols-2">
              <ScrollReveal delay={1}>
                <article className="folio-card interactive-card page-fold-card flex h-full flex-col justify-between p-6">
                  <span aria-hidden="true" className="page-fold-corner" />
                  <div className="space-y-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--paper-deep)] text-[var(--ink)]">
                      <ListIcon className="h-5 w-5" />
                    </span>
                    <h3 className="text-xl font-semibold text-[var(--ink)]">
                      {t("Daftar bacaan kuliah & riset", "Course & study reading lists")}
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
                      {t(
                        "Kumpulkan buku per mata kuliah atau topik, tambahkan catatan bab penting, lalu bagikan sebagai daftar publik atau simpan pribadi.",
                        "Group editions by course or topic, attach chapter notes, and keep lists private or share them publicly with peers."
                      )}
                    </p>
                  </div>
                  <div className="mt-5 border-t border-[var(--rule)] pt-3">
                    <Link href={user ? "/lists" : "/login"} className="editorial-link text-sm">
                      <span>{user ? t("Kelola daftar bacaan", "Manage reading lists") : t("Masuk untuk membuat daftar", "Sign in to build lists")}</span>
                      <ArrowRightIcon className="arrow-step h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              </ScrollReveal>

              <ScrollReveal delay={2}>
                <article className="folio-card interactive-card page-fold-card flex h-full flex-col justify-between p-6">
                  <span aria-hidden="true" className="page-fold-corner" />
                  <div className="space-y-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--terracotta-soft)] text-[var(--terracotta-text)]">
                      <StarIcon className="star-pop h-5 w-5" />
                    </span>
                    <h3 className="text-xl font-semibold text-[var(--ink)]">
                      {t("Ulasan pembaca terverifikasi", "Member-authored book reviews")}
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
                      {t(
                        "Beri rating 1 sampai 5 bintang beserta ulasan sesudah membaca agar pembaca berikutnya bisa memilih edisi yang tepat.",
                        "Rate editions from 1 to 5 stars and leave notes so fellow readers can pick the most helpful reference."
                      )}
                    </p>
                  </div>
                  <div className="mt-5 border-t border-[var(--rule)] pt-3">
                    <Link href="/catalog" className="editorial-link text-sm">
                      <span>{t("Lihat ulasan di katalog", "Read catalog reviews")}</span>
                      <ArrowRightIcon className="arrow-step h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              </ScrollReveal>
            </div>
          </div>
          </div>
        </div>
      </section>

      {/* SCREEN 4: Live Curated Shelf from Real Catalog */}
      <section
        id="koleksi-pilihan"
        aria-labelledby="featured-shelf-heading"
        className="border-b border-[var(--rule)] bg-[var(--paper-tint)] py-16 sm:py-20 lg:py-24"
      >
        <ScrollReveal className="site-wrap space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h2
                id="featured-shelf-heading"
                className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold text-[var(--ink)]"
              >
                {t("Koleksi pilihan di rak perpustakaan", "Featured editions on the shelf")}
              </h2>
              <p className="text-base text-[var(--ink-muted)]">
                {t(
                  "Judul dengan rating tertinggi yang siap kamu telusuri detailnya atau ajukan pinjam hari ini.",
                  "Top-rated editions ready to inspect, borrow, or save to your reading list today."
                )}
              </p>
            </div>

            <Link href="/catalog" className="btn-secondary">
              <span>
                {totalBooks > 0
                  ? t(`Lihat seluruh ${totalBooks} judul`, `Browse all ${totalBooks} titles`)
                  : t("Buka seluruh katalog", "Open full catalog")}
              </span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <LoadingState
              label={t("Sedang menyiapkan koleksi pilihan...", "Loading featured editions...")}
              variant="grid"
            />
          ) : error ? (
            <ErrorState message={error} onRetry={loadCollection} />
          ) : books.length === 0 ? (
            <EmptyState
              title={t("Belum ada buku di katalog", "No books in the catalog yet")}
              description={t(
                "Jalankan seeder demo atau masuk sebagai petugas perpustakaan untuk mulai mengisi koleksi buku.",
                "Run the demo seeder or sign in as a librarian to add books to the catalog."
              )}
              action={
                <Link href="/login" className="btn-primary">
                  {t("Masuk ke Akun", "Sign in")}
                </Link>
              }
            />
          ) : (
            <div className="space-y-6">
              {spotlight ? <SpotlightBook book={spotlight} /> : null}

              {shelfBooks.length > 0 ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {shelfBooks.map((book, idx) => (
                    <BookCard key={book.id} book={book} index={idx + 1} showDescription />
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </ScrollReveal>
      </section>

      {/* SCREEN 5: Calm Editorial Closing Band with Ex-Libris Library Stamp */}
      <section
        aria-labelledby="closing-cta-heading"
        className="relative overflow-hidden bg-[var(--paper-deep)] py-16 sm:py-20"
      >
        <ScrollReveal className="site-wrap flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
          <div className="flex items-start gap-6 max-w-2xl">
            <ExLibrisStamp className="hidden h-24 w-24 shrink-0 text-[var(--terracotta)]/75 md:block" />
            <div className="space-y-2.5">
            <h2
              id="closing-cta-heading"
              className="text-[clamp(1.75rem,3.2vw,2.6rem)] font-semibold leading-tight text-[var(--ink)]"
            >
              {user && staff
                ? t(
                    `Siap melayani pembaca hari ini, ${user.full_name.split(" ")[0]}?`,
                    `Ready to serve readers today, ${user.full_name.split(" ")[0]}?`
                  )
                : user
                ? t(
                    `Siap melanjutkan bacaanmu, ${user.full_name.split(" ")[0]}?`,
                    `Ready for your next chapter, ${user.full_name.split(" ")[0]}?`
                  )
                : t(
                    "Mulai jelajahi katalog atau buat akun anggota dalam satu menit.",
                    "Start browsing the catalog or create a member account in under a minute."
                  )}
            </h2>
            <p className="text-base text-[var(--ink-muted)]">
              {staff
                ? t(
                    "Buka dasbor untuk melihat serah terima, reservasi, dan identitas anggota yang menunggu diproses.",
                    "Open the dashboard for pending handovers, holds and member IDs waiting for review."
                  )
                : user
                ? t(
                    "Buka Ruang Baca untuk memeriksa pinjaman aktif dan antrean reservasi, atau langsung cari buku baru di katalog.",
                    "Open your Reading Room to check active loans and holds, or search the catalog for your next title."
                  )
                : t(
                    "Akses katalog terbuka tanpa login. Buat akun anggota saat kamu siap meminjam buku atau menyimpan daftar bacaan.",
                    "Catalog browsing is open without signing in. Create an account whenever you are ready to borrow or save lists."
                  )}
            </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/catalog" className="btn-primary">
              <BookIcon className="h-4 w-4" />
              <span>{t("Buka Katalog Buku", "Browse Book Catalog")}</span>
              <ArrowRightIcon className="arrow-step h-4 w-4" />
            </Link>
            {user ? (
              <Link href="/dashboard" className="btn-secondary">
                <OverviewIcon className="h-4 w-4" />
                <span>{staff ? t("Buka Dasbor", "Open Dashboard") : t("Buka Ruang Baca", "Open Reading Room")}</span>
              </Link>
            ) : (
              <>
                <Link href="/register" className="btn-secondary">
                  <span>{t("Daftar Akun", "Create Account")}</span>
                </Link>
                <Link href="/login" className="btn-secondary">
                  <span>{t("Masuk", "Sign In")}</span>
                </Link>
              </>
            )}
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}
