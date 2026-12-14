"use client";

import React from "react";
import { useI18n } from "@/lib/i18n";
import { sanitizeErrorText } from "@/lib/error-messages";
import { AlertIcon, BookIcon, CheckCircleIcon, ClockIcon, InfoIcon } from "@/components/Icons";

export function LoadingState({
  label = "Lagi memuat data...",
  variant = "list",
}: {
  label?: string;
  variant?: "grid" | "list" | "detail" | "inline";
}) {
  if (variant === "inline") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="folio-card flex items-center gap-3 p-5 text-sm text-[var(--ink-muted)]"
      >
        <span
          aria-hidden="true"
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--rule-strong)] border-t-[var(--pine)]"
        />
        <span>{label}</span>
      </div>
    );
  }

  if (variant === "grid") {
    return (
      <div role="status" aria-live="polite" className="space-y-4">
        <p className="text-sm text-[var(--ink-muted)]">{label}</p>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="folio-card space-y-4 p-5">
              <div className="flex items-start gap-4">
                <div className="skeleton-block aspect-[2/3] w-[74px] shrink-0" />
                <div className="flex-1 space-y-2.5">
                  <div className="skeleton-block h-6 w-24" />
                  <div className="skeleton-block h-5 w-4/5" />
                  <div className="skeleton-block h-4 w-3/5" />
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[var(--rule)] pt-3">
                <div className="skeleton-block h-4 w-20" />
                <div className="skeleton-block h-5 w-24" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "detail") {
    return (
      <div role="status" aria-live="polite" className="space-y-6">
        <p className="text-sm text-[var(--ink-muted)]">{label}</p>
        <div className="folio-card grid gap-6 p-6 md:grid-cols-[220px_1fr]">
          <div className="skeleton-block aspect-[2/3] w-full max-w-[220px]" />
          <div className="space-y-4">
            <div className="skeleton-block h-6 w-40" />
            <div className="skeleton-block h-9 w-3/4" />
            <div className="skeleton-block h-4 w-1/2" />
            <div className="skeleton-block h-20 w-full" />
            <div className="skeleton-block h-11 w-48" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <p className="text-sm text-[var(--ink-muted)]">{label}</p>
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="folio-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
        >
          <div className="w-full max-w-md space-y-2.5">
            <div className="skeleton-block h-5 w-24" />
            <div className="skeleton-block h-6 w-3/4" />
            <div className="skeleton-block h-4 w-1/2" />
          </div>
          <div className="skeleton-block h-11 w-32 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="folio-card folio-enter flex flex-col items-center p-8 text-center sm:p-10">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--pine)]">
        <BookIcon className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-semibold text-[var(--ink)]">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-muted)]">{description}</p>
      {action ? <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { locale, t } = useI18n();
  const safeMessage = sanitizeErrorText(
    message,
    t("Layanan sedang mengalami kendala sementara. Silakan coba lagi.", "Something went wrong on our side. Please try again."),
    locale
  );
  return (
    <div
      role="alert"
      className="notice-enter rounded-xl border border-[var(--danger)] bg-[var(--danger-bg)] p-5 text-[var(--danger)]"
    >
      <div className="flex items-start gap-3">
        <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {t("Ada kendala saat memproses permintaan", "We ran into a problem")}
          </p>
          <p className="mt-1 text-sm">{safeMessage}</p>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="btn-secondary mt-4 text-sm">
              {t("Coba lagi", "Try again")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function NoticeBanner({
  tone = "ok",
  message,
}: {
  tone?: "ok" | "warn" | "danger";
  message: string;
}) {
  const { locale, t } = useI18n();
  const displayMessage =
    tone === "danger"
      ? sanitizeErrorText(
          message,
          t("Terjadi kendala saat memproses permintaan. Silakan coba lagi.", "Something went wrong. Please try again."),
          locale
        )
      : message;
  const styles: Record<typeof tone, string> = {
    ok: "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok-text)]",
    warn: "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]",
    danger: "border-[var(--danger)] bg-[var(--danger-bg)] text-[var(--danger)]",
  };
  const Icon = tone === "danger" ? AlertIcon : tone === "warn" ? ClockIcon : CheckCircleIcon;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`notice-enter flex items-start gap-2.5 rounded-xl border p-4 text-sm font-medium ${styles[tone]}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{displayMessage}</span>
    </div>
  );
}

export function StatusTag({
  tone,
  label,
}: {
  tone: "ok" | "warn" | "danger" | "neutral";
  label: string;
}) {
  const styles: Record<typeof tone, string> = {
    ok: "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok-text)]",
    warn: "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn-text)]",
    danger: "border-[var(--danger)] bg-[var(--danger-bg)] text-[var(--danger)]",
    neutral: "border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-text)]",
  };
  const Icon =
    tone === "ok"
      ? CheckCircleIcon
      : tone === "warn"
        ? ClockIcon
        : tone === "danger"
          ? AlertIcon
          : InfoIcon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tracking-wide ${styles[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </span>
  );
}
