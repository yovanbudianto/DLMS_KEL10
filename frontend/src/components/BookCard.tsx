"use client";

import React from "react";
import Link from "next/link";
import type { Book } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { BookCover } from "@/components/BookCover";
import { StatusTag } from "@/components/States";
import { ArrowRightIcon, EbookIcon, StarIcon } from "@/components/Icons";

interface BookCardProps {
  book: Book;
  index?: number;
  headingLevel?: "h2" | "h3";
  selectedTagSlug?: string;
  onSelectTag?: (slug: string) => void;
  showDescription?: boolean;
}

export function BookCard({
  book,
  index = 0,
  headingLevel = "h3",
  selectedTagSlug,
  onSelectTag,
  showDescription = false,
}: BookCardProps) {
  const { t } = useI18n();
  const Heading = headingLevel;
  const availableLabel =
    book.available_copies > 0
      ? t(
          `${book.available_copies}/${book.total_copies} tersedia`,
          `${book.available_copies}/${book.total_copies} available`
        )
      : t("Antrean reservasi", "Waitlist only");

  return (
    <article
      className="book-card page-fold-card folio-enter flex flex-col justify-between p-5 sm:p-6"
      style={{ "--stagger": Math.min(index, 8) } as React.CSSProperties}
    >
      <span aria-hidden="true" className="page-fold-corner" />
      <div>
        <div className="flex items-start gap-4">
          <Link
            href={`/catalog/${book.id}`}
            tabIndex={-1}
            aria-hidden="true"
            className="cover-zoom-trigger shrink-0"
          >
            <BookCover
              seed={book.id || book.isbn}
              title={book.title}
              callNumber={book.call_number}
              year={book.published_year}
              coverColor={book.cover_color}
              size="sm"
            />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag tone={book.available_copies > 0 ? "ok" : "warn"} label={availableLabel} />
              {book.has_ebook ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pine)]/40 bg-[var(--pine)]/10 px-2 py-1 text-xs font-semibold text-[var(--pine-text)]">
                  <EbookIcon className="h-3.5 w-3.5" />
                  E-book
                </span>
              ) : null}
            </div>

            <Heading className="mt-2.5 text-lg font-semibold leading-snug">
              <Link
                href={`/catalog/${book.id}`}
                className="inline-flex min-h-[44px] items-center text-[var(--ink)] transition-colors hover:text-[var(--pine-text)] hover:underline underline-offset-4"
              >
                {book.title}
              </Link>
            </Heading>

            <p className="text-sm text-[var(--ink-muted)]">
              {book.author} · {book.published_year}
            </p>
          </div>
        </div>

        {showDescription && book.description ? (
          <p className="mt-4 line-clamp-2 text-[15px] leading-relaxed text-[var(--ink-muted)]">
            {book.description}
          </p>
        ) : null}

        {onSelectTag && book.tags && book.tags.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {book.tags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                aria-pressed={selectedTagSlug === tag.slug}
                onClick={() => onSelectTag(tag.slug)}
                className="filter-chip"
              >
                {tag.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--rule)] pt-3.5 text-sm">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--ink-muted)]">
          {book.review_count > 0 ? (
            <>
              <StarIcon className="star-pop h-4 w-4 text-[var(--terracotta)]" />
              <strong className="font-semibold text-[var(--ink)]">
                {book.avg_rating.toFixed(1)}
              </strong>
              <span>({book.review_count})</span>
            </>
          ) : (
            <span className="truncate">{t("Belum ada ulasan", "No ratings yet")}</span>
          )}
        </span>

        <Link href={`/catalog/${book.id}`} className="btn-ghost min-h-[44px] shrink-0 px-3 py-2 text-sm">
          <span>{t("Lihat buku", "View book")}</span>
          <ArrowRightIcon className="arrow-step h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}
