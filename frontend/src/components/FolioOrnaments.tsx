"use client";

import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

interface ScrollRevealProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

/**
 * Reveals content once as it enters the viewport (MOTION 2).
 * Respects prefers-reduced-motion via CSS and immediate fallback.
 */
export function ScrollReveal({ children, delay = 0, className = "" }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (
      typeof window === "undefined" ||
      !("IntersectionObserver" in window) ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      const rafId = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(rafId);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.01, rootMargin: "0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible ? "true" : "false"}
      style={{ "--reveal-delay": delay } as React.CSSProperties}
      className={`scroll-reveal ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Editorial silk bookmark ribbon anchored to the top edge of featured book cards.
 */
export function BookmarkRibbon({
  tone = "accent",
  className = "",
}: {
  tone?: "accent" | "primary";
  className?: string;
}) {
  const fill = tone === "accent" ? "var(--terracotta)" : "var(--pine)";
  return (
    <svg
      viewBox="0 0 28 42"
      fill="none"
      aria-hidden="true"
      className={`bookmark-ribbon pointer-events-none h-10 w-7 drop-shadow-sm ${className}`}
    >
      <path d="M2 0H26V39L14 31L2 39V0Z" fill={fill} />
      <path d="M6 0V33.2" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" strokeDasharray="2 2.5" />
      <path d="M22 0V33.2" stroke="rgba(255,255,255,0.32)" strokeWidth="1.2" strokeDasharray="2 2.5" />
    </svg>
  );
}

/**
 * Vintage Ex-Libris circular library seal ornament.
 */
export function ExLibrisStamp({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={`exlibris-stamp select-none ${className}`}
    >
      <circle cx="60" cy="60" r="54" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" />
      <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="60" cy="60" r="29" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <defs>
        <path id="dlms-stamp-top" d="M 22,60 A 38,38 0 1,1 98,60" />
        <path id="dlms-stamp-bottom" d="M 98,60 A 38,38 0 1,1 22,60" />
      </defs>
      <text
        fill="currentColor"
        fontSize="8.2"
        fontWeight="700"
        letterSpacing="2.2"
        fontFamily="var(--font-mono)"
      >
        <textPath href="#dlms-stamp-top" startOffset="50%" textAnchor="middle">
          EX LIBRIS · DLMS
        </textPath>
      </text>
      <text
        fill="currentColor"
        fontSize="7.4"
        fontWeight="600"
        letterSpacing="1.8"
        fontFamily="var(--font-mono)"
      >
        <textPath href="#dlms-stamp-bottom" startOffset="50%" textAnchor="middle">
          SIRKULASI · FOLIO
        </textPath>
      </text>
      <path
        d="M46 53.5C46 51.8 47.4 50.5 49.1 50.5H57.5C58.9 50.5 60 51.6 60 53V69.5C59 68.5 57.5 68 56 68H49.1C47.4 68 46 66.7 46 65V53.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M74 53.5C74 51.8 72.6 50.5 70.9 50.5H62.5C61.1 50.5 60 51.6 60 53V69.5C61 68.5 62.5 68 64 68H70.9C72.6 68 74 66.7 74 65V53.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Editorial open-book fleuron rule divider between sections.
 */
export function FolioDivider({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-3.5 text-[var(--ink-muted)] ${className}`}>
      <span className="h-px flex-1 bg-[var(--rule)]" />
      <span className="inline-flex items-center gap-2 text-xs font-medium">
        <svg viewBox="0 0 24 16" fill="none" className="h-3.5 w-5 text-[var(--terracotta)]">
          <path
            d="M2 3.5C2 2.7 2.7 2 3.5 2H9.5C10.9 2 12 3.1 12 4.5V13.5C11.1 12.7 9.9 12.3 8.7 12.3H3.5C2.7 12.3 2 11.6 2 10.8V3.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M22 3.5C22 2.7 21.3 2 20.5 2H14.5C13.1 2 12 3.1 12 4.5V13.5C12.9 12.7 14.1 12.3 15.3 12.3H20.5C21.3 12.3 22 11.6 22 10.8V3.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
        {label ? <span className="font-callnum tracking-wide">{label}</span> : null}
      </span>
      <span className="h-px flex-1 bg-[var(--rule)]" />
    </div>
  );
}

/**
 * Floating back-to-top button that appears after scrolling down the page.
 */
export function BackToTopButton() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 420);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollToTop = () => {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      data-visible={visible ? "true" : "false"}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      aria-label={t("Kembali ke atas halaman", "Back to top")}
      title={t("Kembali ke atas", "Back to top")}
      className="back-to-top-btn no-print"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-5 w-5" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0-6 6m6-6 6 6" />
      </svg>
    </button>
  );
}
