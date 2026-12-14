"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { BookDetail } from "@/lib/types";
import { EmptyState, LoadingState } from "@/components/States";
import { ChevronLeftIcon, ChevronRightIcon, EbookIcon } from "@/components/Icons";

type Zoom = "fit" | number;
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];

function pageKey(id: string) {
  return `dlms-ebook-page-${id}`;
}

/** In-app e-book reader (pdf.js renders each page to a canvas, so it also works on phones). */
export default function ReadEbookPage() {
  const params = useParams<{ id: string }>();
  const bookId = params.id;
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();

  const [title, setTitle] = useState("");
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [error, setError] = useState<"" | "verify" | "missing" | "failed">("");
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const taskRef = useRef<RenderTask | null>(null);
  const [width, setWidth] = useState(0);

  // Load the book title and the PDF bytes, then open it with pdf.js.
  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const detail = await apiRequest<BookDetail>(`/api/v1/books/${bookId}`, { skipAuthRedirect: true });
        if (!cancelled) setTitle(detail.book.title);
        const res = await fetch(`/api/v1/books/${bookId}/ebook`, { credentials: "include" });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
          if (!cancelled) {
            setError(body?.error?.code === "verification_required" ? "verify" : res.status === 404 ? "missing" : "failed");
            setLoading(false);
          }
          return;
        }
        const data = new Uint8Array(await res.arrayBuffer());
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const task = pdfjs.getDocument({ data });
        loadingTask = task;
        const opened = await task.promise;
        if (cancelled) return;
        let start = 1;
        try {
          const saved = Number(window.localStorage.getItem(pageKey(bookId)));
          if (saved >= 1 && saved <= opened.numPages) start = saved;
        } catch {
          /* storage unavailable: start at page 1 */
        }
        setDoc(opened);
        setPage(start);
        setPageInput(String(start));
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError("failed");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [authLoading, user, bookId]);

  // Track the available width for "fit to width".
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc]);

  // Render the current page.
  useEffect(() => {
    if (!doc || !canvasRef.current || width === 0) return;
    let cancelled = false;
    (async () => {
      setRendering(true);
      const p = await doc.getPage(page);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const scale = zoom === "fit" ? Math.min((width - 2) / base.width, 2.5) : zoom;
      const viewport = p.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      const canvas = canvasRef.current!;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      taskRef.current?.cancel();
      const task = p.render({ canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      taskRef.current = task;
      try {
        await task.promise;
      } catch {
        /* cancelled by a newer render */
      }
      if (!cancelled) setRendering(false);
    })();
    try {
      window.localStorage.setItem(pageKey(bookId), String(page));
    } catch {
      /* ignore */
    }
    return () => {
      cancelled = true;
    };
  }, [doc, page, zoom, width, bookId]);

  const total = doc?.numPages ?? 0;
  const go = useCallback(
    (n: number) => {
      if (!total) return;
      const next = Math.min(Math.max(1, n), total);
      setPage(next);
      setPageInput(String(next));
      wrapRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    },
    [total]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") go(page + 1);
      if (e.key === "ArrowLeft") go(page - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, page]);

  const zoomStep = (dir: 1 | -1) => {
    const current = zoom === "fit" ? 1 : zoom;
    const idx = ZOOMS.findIndex((z) => z >= current);
    const next = ZOOMS[Math.min(Math.max((idx < 0 ? ZOOMS.length - 1 : idx) + dir, 0), ZOOMS.length - 1)];
    setZoom(next);
  };

  if (authLoading) return <LoadingState label={t("Memeriksa sesi...", "Checking session...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk untuk membaca e-book", "Sign in to read e-books")}
        description={t("E-book bisa dibaca oleh anggota yang identitasnya sudah diverifikasi.", "E-books are available to members with a verified ID.")}
        action={
          <Link href={`/login?next=${encodeURIComponent(`/catalog/${bookId}/baca`)}`} className="btn-primary">
            {t("Masuk", "Sign in")}
          </Link>
        }
      />
    );
  }
  if (error) {
    const msg =
      error === "verify"
        ? [t("Identitas belum diverifikasi", "ID not verified yet"), t("E-book bisa dibaca setelah petugas menyetujui KTP/KTM kamu.", "You can read e-books after staff approve your KTP/KTM.")]
        : error === "missing"
          ? [t("E-book tidak tersedia", "No e-book"), t("Buku ini belum punya versi e-book.", "This title has no e-book edition.")]
          : [t("E-book gagal dibuka", "Could not open e-book"), t("Coba muat ulang halaman ini.", "Try reloading this page.")];
    return (
      <EmptyState
        title={msg[0]}
        description={msg[1]}
        action={
          <Link href={error === "verify" ? "/profile#verifikasi" : `/catalog/${bookId}`} className="btn-primary">
            {error === "verify" ? t("Cek verifikasi", "Check verification") : t("Kembali ke detail buku", "Back to book")}
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/catalog/${bookId}`} className="editorial-link text-sm">
            <ChevronLeftIcon className="h-4 w-4" />
            <span>{t("Kembali ke detail buku", "Back to book")}</span>
          </Link>
          <h1 className="mt-1 flex items-center gap-2 truncate text-[clamp(1.4rem,2.6vw,2rem)] font-semibold">
            <EbookIcon className="h-6 w-6 shrink-0 text-[var(--pine-text)]" />
            <span className="truncate">{title || t("E-book", "E-book")}</span>
          </h1>
        </div>
      </div>

      <div
        role="toolbar"
        aria-label={t("Kontrol pembaca", "Reader controls")}
        className="sticky top-[72px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--rule)] bg-[var(--folio)]/95 p-2 backdrop-blur"
      >
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-secondary px-3 text-sm" onClick={() => go(page - 1)} disabled={page <= 1 || loading} aria-label={t("Halaman sebelumnya", "Previous page")}>
            <ChevronLeftIcon className="h-4 w-4" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              go(Number(pageInput) || page);
            }}
            className="flex items-center gap-1.5 text-sm"
          >
            <label htmlFor="ebook-page" className="sr-only">
              {t("Nomor halaman", "Page number")}
            </label>
            <input
              id="ebook-page"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
              onBlur={() => go(Number(pageInput) || page)}
              className="field-input h-10 w-14 px-2 text-center"
            />
            <span className="text-[var(--ink-muted)]">/ {total || "–"}</span>
          </form>
          <button type="button" className="btn-secondary px-3 text-sm" onClick={() => go(page + 1)} disabled={page >= total || loading} aria-label={t("Halaman berikutnya", "Next page")}>
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-secondary px-3 text-sm" onClick={() => zoomStep(-1)} aria-label={t("Perkecil", "Zoom out")}>
            −
          </button>
          <button type="button" className={`${zoom === "fit" ? "btn-primary" : "btn-secondary"} px-3 text-sm`} onClick={() => setZoom("fit")}>
            {t("Lebar layar", "Fit width")}
          </button>
          {zoom !== "fit" ? (
            <span className="w-12 text-center text-xs text-[var(--ink-muted)]" aria-live="polite">
              {`${Math.round(zoom * 100)}%`}
            </span>
          ) : null}
          <button type="button" className="btn-secondary px-3 text-sm" onClick={() => zoomStep(1)} aria-label={t("Perbesar", "Zoom in")}>
            +
          </button>
        </div>
      </div>

      <div ref={wrapRef} className="scroll-mt-32 overflow-x-auto rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] p-0">
        {loading ? (
          <LoadingState label={t("Membuka e-book...", "Opening e-book...")} variant="inline" />
        ) : (
          <div className="relative flex justify-center">
            <canvas ref={canvasRef} className="block bg-white shadow-sm" aria-label={t(`Halaman ${page} dari ${total}`, `Page ${page} of ${total}`)} role="img" />
            {rendering ? <span className="sr-only">{t("Memuat halaman...", "Rendering page...")}</span> : null}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-[var(--ink-muted)]">
        {t("Gunakan tombol panah ← → di keyboard untuk berpindah halaman. Halaman terakhir yang dibaca disimpan di browser ini.", "Use the ← → keys to turn pages. Your last page is remembered in this browser.")}
      </p>
    </div>
  );
}
