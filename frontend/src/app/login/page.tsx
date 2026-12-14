"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { loginSchema } from "@/lib/schemas";
import type { AuthResult } from "@/lib/types";
import { LoadingState, NoticeBanner } from "@/components/States";
import { ArrowRightIcon, BookIcon, CheckCircleIcon } from "@/components/Icons";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const expired = searchParams.get("expired") === "1";
  const resetDone = searchParams.get("reset") === "1";
  // Only allow same-site relative paths so the login page cannot be used as an open redirect.
  const rawNext = searchParams.get("next") || "";
  const nextPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const { setSession } = useAuth();
  const { t } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<AuthResult>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(parsed.data),
        skipAuthRedirect: true,
      });
      setSession(res);
      router.push(nextPath);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : t("Gagal masuk. Periksa kembali alamat email dan kata sandimu.", "Sign-in failed. Check your email and password.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-8 py-4 lg:grid-cols-12 lg:items-center lg:gap-12">
      <div className="space-y-5 lg:col-span-6">
        <p className="font-callnum text-xs font-semibold text-[var(--pine-text)]">
          {t("Akses Anggota & Staf DLMS", "DLMS Member & Staff Sign-In")}
        </p>
        <h1 className="text-[clamp(2rem,3.6vw,2.85rem)] font-semibold leading-tight">
          {t("Masuk ke Ruang Baca perpustakaanmu.", "Sign in to your library Reading Room.")}
        </h1>
        <p className="text-base leading-relaxed text-[var(--ink-muted)]">
          {t(
            "Kelola buku yang sedang kamu pinjam, perpanjang masa baca secara daring, klaim antrean reservasi dalam 48 jam, atau akses meja sirkulasi staf.",
            "Manage active loans, extend due dates online, claim ready holds within 48 hours, or access the staff circulation desk."
          )}
        </p>

        <ul className="space-y-2.5 border-y border-[var(--rule)] py-4 text-sm text-[var(--ink)]">
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Masa pinjam 7 hari dengan 1x perpanjangan mandiri (+7 hari)", "7-day physical loans with 1 self-service renewal (+7 days)")}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Daftar bacaan pribadi dan publik lengkap dengan catatan studi", "Private and shared reading lists with per-book study notes")}</span>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <Link href="/catalog" className="btn-secondary text-sm">
            <BookIcon className="h-4 w-4" />
            <span>{t("Lihat katalog tanpa login", "Browse catalog without signing in")}</span>
          </Link>
          <Link href="/" className="editorial-link px-2 text-sm">
            <span>{t("Kembali ke Beranda", "Back to Homepage")}</span>
          </Link>
        </div>
      </div>

      <div className="folio-card p-6 sm:p-8 lg:col-span-6">
        <h2 className="text-2xl font-semibold">{t("Masuk Akun", "Account Sign In")}</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t("Gunakan email dan kata sandi akun perpustakaanmu.", "Enter your registered library email and password.")}
        </p>

        {resetDone ? (
          <div className="mt-4">
            <NoticeBanner
              tone="ok"
              message={t(
                "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi barumu.",
                "Your password has been updated. Sign in with your new password."
              )}
            />
          </div>
        ) : null}

        {expired ? (
          <div className="mt-4">
            <NoticeBanner
              tone="warn"
              message={t("Sesi kamu sudah berakhir. Silakan masuk kembali untuk melanjutkan.", "Your session expired. Please sign in again.")}
            />
          </div>
        ) : null}

        {serverError ? (
          <div className="mt-4">
            <NoticeBanner tone="danger" message={serverError} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="field-label">
              {t("Alamat email", "Email address")}
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="email@domain.id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
              className="field-input"
              required
            />
            {fieldErrors.email ? (
              <p id="login-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="field-label !mb-0">
                {t("Kata sandi", "Password")}
              </label>
              <Link
                href="/forgot-password"
                className="inline-flex min-h-[32px] items-center rounded px-1 text-xs font-semibold text-[var(--pine-text)] underline decoration-[var(--pine)]/40 underline-offset-4 transition-colors hover:decoration-[var(--pine)]"
              >
                {t("Lupa kata sandi?", "Forgot password?")}
              </Link>
            </div>
            <div className="relative flex items-center">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                className="field-input pr-24"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t("Sembunyikan kata sandi", "Hide password") : t("Tampilkan kata sandi", "Show password")}
                className="absolute right-1.5 inline-flex min-h-[36px] items-center rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
              >
                {showPassword ? t("Sembunyi", "Hide") : t("Lihat", "Show")}
              </button>
            </div>
            {fieldErrors.password ? (
              <p id="login-password-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            <span>{submitting ? t("Sedang masuk...", "Signing in...") : t("Masuk ke Ruang Baca", "Sign in to Reading Room")}</span>
            {!submitting ? <ArrowRightIcon className="h-4 w-4" /> : null}
          </button>
        </form>

        <p className="mt-5 border-t border-[var(--rule)] pt-4 text-sm text-[var(--ink-muted)]">
          {t("Belum punya akun anggota?", "New to the library?")}{" "}
          <Link
            href="/register"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--pine-text)] underline underline-offset-4"
          >
            {t("Daftar akun baru", "Create a member account")}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat halaman masuk..." variant="inline" />}>
      <LoginForm />
    </Suspense>
  );
}
