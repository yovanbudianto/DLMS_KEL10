"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { forgotPasswordSchema } from "@/lib/schemas";
import { NoticeBanner } from "@/components/States";
import { ArrowRightIcon, CheckCircleIcon, ChevronLeftIcon, KeyIcon } from "@/components/Icons";

interface ForgotPasswordResponse {
  message: string;
  dev_reset_token?: string;
  expires_at?: string;
}

export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError("");
    setServerError("");

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message || t("Masukkan alamat email yang valid.", "Enter a valid email address."));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<ForgotPasswordResponse>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(parsed.data),
        skipAuthRedirect: true,
      });
      setResult(res);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : t("Permintaan gagal diproses. Silakan coba lagi.", "Could not process your request. Please try again.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-8 py-4 lg:grid-cols-12 lg:items-center lg:gap-12">
      <div className="space-y-5 lg:col-span-6">
        <p className="font-callnum text-xs font-semibold text-[var(--pine-text)]">
          {t("Pemulihan Akses Akun", "Account Recovery")}
        </p>
        <h1 className="text-[clamp(1.9rem,3.4vw,2.7rem)] font-semibold leading-tight">
          {t("Atur ulang kata sandi akun perpustakaanmu.", "Reset your library account password.")}
        </h1>
        <p className="text-base leading-relaxed text-[var(--ink-muted)]">
          {t(
            "Masukkan alamat email yang terdaftar di DLMS. Kami akan menyiapkan tautan pemulihan satu kali pakai yang berlaku selama 30 menit.",
            "Enter the email address registered with DLMS. We will prepare a single-use recovery link valid for 30 minutes."
          )}
        </p>

        <ul className="space-y-2.5 border-y border-[var(--rule)] py-4 text-sm text-[var(--ink)]">
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Tautan pemulihan hanya berlaku 30 menit dan satu kali pakai", "Recovery links expire in 30 minutes and can be used once")}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Semua sesi aktif di perangkat lain otomatis keluar setelah kata sandi diganti", "Active sessions on other devices are signed out after reset")}</span>
          </li>
        </ul>

        <Link href="/login" className="btn-secondary text-sm">
          <ChevronLeftIcon className="h-4 w-4" />
          <span>{t("Kembali ke halaman masuk", "Back to sign in")}</span>
        </Link>
      </div>

      <div className="folio-card p-6 sm:p-8 lg:col-span-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--pine-soft)] text-[var(--pine-text)]">
            <KeyIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-2xl font-semibold">{t("Lupa Kata Sandi", "Forgot Password")}</h2>
          </div>
        </div>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          {t("Masukkan email akunmu untuk membuat tautan atur ulang.", "Enter your account email to generate a reset link.")}
        </p>

        {serverError ? (
          <div className="mt-4">
            <NoticeBanner tone="danger" message={serverError} />
          </div>
        ) : null}

        {result ? (
          <div className="mt-5 space-y-4">
            <NoticeBanner
              tone="ok"
              message={t(
                "Jika email tersebut terdaftar dan aktif, instruksi atur ulang kata sandi telah disiapkan (berlaku 30 menit).",
                "If that email belongs to an active account, password reset instructions are ready (valid for 30 minutes)."
              )}
            />

            {result.dev_reset_token ? (
              <div className="space-y-3 rounded-xl border border-[var(--pine)]/35 bg-[var(--pine-soft)]/50 p-4 text-sm">
                <p className="font-semibold text-[var(--pine-text)]">
                  {t("Mode lokal (tanpa SMTP)", "Local mode (no SMTP configured)")}
                </p>
                <p className="text-xs leading-relaxed text-[var(--ink)]">
                  {t(
                    "Tautan pemulihan disiapkan langsung agar kamu bisa melanjutkan proses atur ulang kata sandi di peramban ini.",
                    "The recovery link is provided directly here so you can finish resetting your password in this browser."
                  )}
                </p>
                <Link
                  href={`/reset-password?token=${encodeURIComponent(result.dev_reset_token)}`}
                  className="btn-primary w-full text-sm"
                >
                  <span>{t("Lanjut atur kata sandi baru", "Continue to set new password")}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <p className="text-sm text-[var(--ink-muted)]">
                {t(
                  "Sudah menerima kode pemulihan? Kamu bisa langsung membukanya di halaman atur ulang.",
                  "Already have a recovery token? Open the reset page directly."
                )}{" "}
                <Link href="/reset-password" className="font-semibold text-[var(--pine-text)] underline underline-offset-4">
                  {t("Buka halaman atur ulang", "Open reset page")}
                </Link>
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setResult(null);
                setEmail("");
              }}
              className="btn-secondary w-full text-sm"
            >
              {t("Gunakan alamat email lain", "Use a different email address")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="forgot-email" className="field-label">
                {t("Alamat email terdaftar", "Registered email address")}
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="email@domain.id"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldError("");
                }}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? "forgot-email-error" : undefined}
                className="field-input"
                required
              />
              {fieldError ? (
                <p id="forgot-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                  {fieldError}
                </p>
              ) : null}
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              <span>{submitting ? t("Menyiapkan tautan...", "Preparing link...") : t("Kirim Tautan Pemulihan", "Send Recovery Link")}</span>
              {!submitting ? <ArrowRightIcon className="h-4 w-4" /> : null}
            </button>
          </form>
        )}

        <p className="mt-5 border-t border-[var(--rule)] pt-4 text-sm text-[var(--ink-muted)]">
          {t("Ingat kata sandimu?", "Remembered your password?")}{" "}
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--pine-text)] underline underline-offset-4"
          >
            {t("Masuk sekarang", "Sign in now")}
          </Link>
        </p>
      </div>
    </div>
  );
}
