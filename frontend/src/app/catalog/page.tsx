"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Book, Paginated, Tag } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { BookCard } from "@/components/BookCard";
import { CloseIcon, SearchIcon } from "@/components/Icons";

function CatalogInner({
  initialQuery,
  initialTag,
}: {
  initialQuery: string;
  initialTag: string;
}) {
  const { t } = useI18n();
  const resultsTopRef = useRef<HTMLDivElement>(null);

  const [booksPage, setBooksPage] = useState<Paginated<Book> | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState(initialQuery);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [ebookOnly, setEbookOnly] = useState(false);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const limit = 6;

  useEffect(() => {
    void apiRequest<{ items: Tag[] }>("/api/v1/tags", { skipAuthRedirect: true })
      .then((res) => setTags(res.items || []))
      .catch(() => setTags([]));
  }, []);

  const loadBooks = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      sort,
    });
    if (query.trim()) params.set("q", query.trim());
    if (selectedTag) params.set("tag", selectedTag);
    if (availableOnly) params.set("available", "true");
    if (ebookOnly) params.set("ebook", "true");

    apiRequest<Paginated<Book>>(`/api/v1/books?${params.toString()}`, {
      skipAuthRedirect: true,
    })
      .then((data) => {
        if (cancelled) return;
        setBooksPage(data);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat katalog buku.", "Failed to load catalog."));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, query, selectedTag, availableOnly, ebookOnly, sort, reloadKey, t]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setPage(1);
    setQuery(searchInput);
  };

  const resetFilters = () => {
    setLoading(true);
    setSearchInput("");
    setQuery("");
    setSelectedTag("");
    setAvailableOnly(false);
    setEbookOnly(false);
    setSort("newest");
    setPage(1);
  };

  const changePage = (nextPage: number) => {
    setLoading(true);
    setPage(nextPage);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    resultsTopRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
  };

  const activeFilterCount =
    (query.trim() ? 1 : 0) + (selectedTag ? 1 : 0) + (availableOnly ? 1 : 0) + (ebookOnly ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;
  const selectedTagName = tags.find((tg) => tg.slug === selectedTag)?.name || selectedTag;
  const totalPages = booksPage ? Math.max(1, Math.ceil(booksPage.total / booksPage.limit)) : 1;

  return (
    <div className="space-y-6">
      <div ref={resultsTopRef} className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-5">
        <div>
          <h1 className="text-[clamp(1.8rem,3.2vw,2.6rem)] font-semibold">
            {t("Katalog Buku", "Library Catalog")}
          </h1>
          <p className="mt-1 text-base text-[var(--ink-muted)]">
            {t(
              "Cari buku yang ingin kamu baca menurut judul, penulis, ISBN, nomor panggil, atau kategori topik.",
              "Search books by title, author, ISBN, call number, or subject category."
            )}
          </p>
        </div>
        {booksPage ? (
          <span className="font-callnum rounded-lg border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]">
            {t(`${booksPage.total} judul ditemukan`, `${booksPage.total} titles found`)}
          </span>
        ) : null}
      </div>

      <section aria-label={t("Pencarian dan filter katalog", "Catalog search and filters")} className="folio-card p-5 sm:p-6">
        <form onSubmit={handleSearchSubmit} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="catalog-search" className="field-label">
                {t("Cari buku", "Search books")}
              </label>
              <div className="input-icon-wrap">
                <SearchIcon className="input-icon-left" />
                <input
                  id="catalog-search"
                  type="search"
                  placeholder={t("Judul, penulis, ISBN, atau nomor panggil", "Title, author, ISBN, or call number")}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                aria-expanded={filtersOpenMobile}
                aria-controls="catalog-secondary-filters"
                onClick={() => setFiltersOpenMobile((prev) => !prev)}
                className="btn-secondary flex-1 sm:flex-none md:hidden"
              >
                <span>
                  {t("Filter", "Filters")}
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </span>
              </button>
              <button type="submit" className="btn-primary flex-1 px-6 sm:flex-none">
                {t("Cari", "Search")}
              </button>
            </div>
          </div>

          <div
            id="catalog-secondary-filters"
            className={`${filtersOpenMobile ? "grid" : "hidden"} gap-4 border-t border-[var(--rule)] pt-4 md:grid md:grid-cols-[1fr_1fr_auto] md:items-end`}
          >
            <div>
              <label htmlFor="catalog-tag" className="field-label">
                {t("Kategori topik", "Subject category")}
              </label>
              <select
                id="catalog-tag"
                value={selectedTag}
                onChange={(e) => {
                  setSelectedTag(e.target.value);
                  setPage(1);
                }}
                className="field-input"
              >
                <option value="">{t("Semua kategori", "All categories")}</option>
                {tags.map((tg) => (
                  <option key={tg.id} value={tg.slug}>
                    {tg.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="catalog-sort" className="field-label">
                {t("Urutkan", "Sort by")}
              </label>
              <select
                id="catalog-sort"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                className="field-input"
              >
                <option value="newest">{t("Terbaru ditambahkan", "Recently added")}</option>
                <option value="title">{t("Judul (A sampai Z)", "Title (A to Z)")}</option>
                <option value="rating">{t("Rating tertinggi", "Highest rated")}</option>
                <option value="year">{t("Tahun terbit", "Publication year")}</option>
              </select>
            </div>

            <label
              htmlFor="available-only"
              className="inline-flex min-h-[46px] items-center gap-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper-tint)] px-3.5 text-sm font-medium text-[var(--ink)]"
            >
              <input
                id="available-only"
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => {
                  setAvailableOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-5 w-5 accent-[var(--pine)]"
              />
              <span>{t("Hanya yang tersedia", "Available copies only")}</span>
            </label>

            <label
              htmlFor="ebook-only"
              className="inline-flex min-h-[46px] items-center gap-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper-tint)] px-3.5 text-sm font-medium text-[var(--ink)]"
            >
              <input
                id="ebook-only"
                type="checkbox"
                checked={ebookOnly}
                onChange={(e) => {
                  setEbookOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-5 w-5 accent-[var(--pine)]"
              />
              <span>{t("Ada e-book", "Has e-book")}</span>
            </label>
          </div>
        </form>

        {tags.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-4">
            <button
              type="button"
              aria-pressed={selectedTag === ""}
              onClick={() => {
                setSelectedTag("");
                setPage(1);
              }}
              className="filter-chip"
            >
              {t("Semua Topik", "All Topics")}
            </button>
            {tags.map((tg) => (
              <button
                key={tg.id}
                type="button"
                aria-pressed={selectedTag === tg.slug}
                onClick={() => {
                  setSelectedTag((prev) => (prev === tg.slug ? "" : tg.slug));
                  setPage(1);
                }}
                className="filter-chip"
              >
                {tg.name}
              </button>
            ))}
          </div>
        ) : null}

        {hasActiveFilters ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3.5">
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              {t("Filter aktif:", "Active filters:")}
            </span>
            {query.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setQuery("");
                  setPage(1);
                }}
                className="filter-chip gap-1.5"
              >
                <span>
                  {t("Kata kunci", "Keyword")}: {query.trim()}
                </span>
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {selectedTag ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedTag("");
                  setPage(1);
                }}
                className="filter-chip gap-1.5"
              >
                <span>
                  {t("Topik", "Topic")}: {selectedTagName}
                </span>
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {availableOnly ? (
              <button
                type="button"
                onClick={() => {
                  setAvailableOnly(false);
                  setPage(1);
                }}
                className="filter-chip gap-1.5"
              >
                <span>{t("Hanya tersedia", "Available only")}</span>
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {ebookOnly ? (
              <button
                type="button"
                onClick={() => {
                  setEbookOnly(false);
                  setPage(1);
                }}
                className="filter-chip gap-1.5"
              >
                <span>{t("Ada e-book", "Has e-book")}</span>
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={resetFilters}
              className="btn-ghost text-sm text-[var(--terracotta-text)]"
            >
              {t("Hapus semua", "Clear all")}
            </button>
          </div>
        ) : null}
      </section>

      {loading ? (
        <LoadingState label={t("Mencari buku di katalog...", "Searching the catalog...")} variant="grid" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadBooks} />
      ) : !booksPage || booksPage.items.length === 0 ? (
        <EmptyState
          title={t("Belum ada buku yang cocok", "No matching books found")}
          description={
            hasActiveFilters
              ? t(
                  "Coba ubah kata kunci pencarian atau hapus salah satu filter topik yang sedang aktif.",
                  "Try adjusting your search keywords or clearing one of the active topic filters."
                )
              : t("Koleksi katalog masih kosong.", "The catalog collection is currently empty.")
          }
          action={
            hasActiveFilters ? (
              <button type="button" onClick={resetFilters} className="btn-primary">
                {t("Reset filter", "Reset filters")}
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p role="status" aria-live="polite" className="text-sm text-[var(--ink-muted)]">
            {t("Menampilkan", "Showing")}{" "}
            <strong className="text-[var(--ink)]">{booksPage.items.length}</strong>{" "}
            {t("dari", "of")}{" "}
            <strong className="text-[var(--ink)]">{booksPage.total}</strong>{" "}
            {t(`buku (halaman ${booksPage.page} dari ${totalPages})`, `books (page ${booksPage.page} of ${totalPages})`)}
          </p>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {booksPage.items.map((book, idx) => (
              <BookCard
                key={book.id}
                book={book}
                index={idx}
                headingLevel="h2"
                showDescription
                selectedTagSlug={selectedTag}
                onSelectTag={(slug) => {
                  setSelectedTag((prev) => (prev === slug ? "" : slug));
                  setPage(1);
                }}
              />
            ))}
          </div>

          <nav
            aria-label={t("Navigasi halaman katalog", "Catalog pagination")}
            className="flex items-center justify-between border-t border-[var(--rule)] pt-5"
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => changePage(Math.max(1, page - 1))}
              className="btn-secondary"
            >
              {t("Sebelumnya", "Previous")}
            </button>
            <span className="font-callnum text-sm text-[var(--ink-muted)]">
              {t(`Halaman ${page} dari ${totalPages}`, `Page ${page} of ${totalPages}`)}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => changePage(Math.min(totalPages, page + 1))}
              className="btn-secondary"
            >
              {t("Berikutnya", "Next")}
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

function CatalogContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const initialTag = searchParams.get("tag") || "";
  return (
    <CatalogInner
      key={`${initialQuery}::${initialTag}`}
      initialQuery={initialQuery}
      initialTag={initialTag}
    />
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat katalog..." variant="grid" />}>
      <CatalogContent />
    </Suspense>
  );
}
