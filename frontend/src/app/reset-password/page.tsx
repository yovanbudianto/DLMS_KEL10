"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { resetPasswordSchema } from "@/lib/schemas";
import { LoadingState, NoticeBanner } from "@/components/States";
import { ArrowRightIcon, ChevronLeftIcon, KeyIcon } from "@/components/Icons";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") || "";
  const { t } = useI18n();

  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError("");

    const parsed = resetPasswordSchema.safeParse({
      token,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          token: parsed.data.token,
          new_password: parsed.data.new_password,
        }),
        skipAuthRedirect: true,
      });
      router.push("/login?reset=1");
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : t("Gagal memperbarui kata sandi. Silakan coba lagi.", "Failed to update password. Please try again.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-4">
      <div className="folio-card p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--pine-soft)] text-[var(--pine-text)]">
            <KeyIcon className="h-4 w-4" />
          </span>
          <h1 className="text-2xl font-semibold">{t("Buat Kata Sandi Baru", "Set a New Password")}</h1>
        </div>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          {t(
            "Gunakan minimal 8 karakter yang memuat huruf dan angka.",
            "Use at least 8 characters containing both letters and digits."
          )}
        </p>

        {serverError ? (
          <div className="mt-4">
            <NoticeBanner tone="danger" message={serverError} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {!initialToken ? (
            <div>
              <label htmlFor="reset-token" className="field-label">
                {t("Kode pemulihan", "Recovery token")}
              </label>
              <input
                id="reset-token"
                type="text"
                autoComplete="off"
                placeholder={t("Tempel kode pemulihan di sini", "Paste your recovery token here")}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                aria-invalid={Boolean(fieldErrors.token)}
                aria-describedby={fieldErrors.token ? "reset-token-error" : undefined}
                className="field-input font-callnum text-sm"
                required
              />
              {fieldErrors.token ? (
                <p id="reset-token-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                  {fieldErrors.token}
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor="reset-password" className="field-label">
              {t("Kata sandi baru", "New password")}
            </label>
            <div className="relative flex items-center">
              <input
                id="reset-password"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.new_password)}
                aria-describedby={fieldErrors.new_password ? "reset-password-error" : undefined}
                className="field-input pr-24"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? t("Sembunyikan kata sandi", "Hide password") : t("Tampilkan kata sandi", "Show password")}
                className="absolute right-1.5 inline-flex min-h-[36px] items-center rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
              >
                {showNew ? t("Sembunyi", "Hide") : t("Lihat", "Show")}
              </button>
            </div>
            {fieldErrors.new_password ? (
              <p id="reset-password-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                {fieldErrors.new_password}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="reset-confirm" className="field-label">
              {t("Ulangi kata sandi baru", "Confirm new password")}
            </label>
            <div className="relative flex items-center">
              <input
                id="reset-confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.confirm_password)}
                aria-describedby={fieldErrors.confirm_password ? "reset-confirm-error" : undefined}
                className="field-input pr-24"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? t("Sembunyikan konfirmasi", "Hide confirmation") : t("Tampilkan konfirmasi", "Show confirmation")}
                className="absolute right-1.5 inline-flex min-h-[36px] items-center rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
              >
                {showConfirm ? t("Sembunyi", "Hide") : t("Lihat", "Show")}
              </button>
            </div>
            {fieldErrors.confirm_password ? (
              <p id="reset-confirm-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                {fieldErrors.confirm_password}
              </p>
            ) : null}
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            <span>{submitting ? t("Menyimpan kata sandi...", "Saving password...") : t("Simpan Kata Sandi Baru", "Save New Password")}</span>
            {!submitting ? <ArrowRightIcon className="h-4 w-4" /> : null}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-4 text-sm">
          <Link href="/login" className="inline-flex min-h-[44px] items-center gap-1 font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
            <ChevronLeftIcon className="h-4 w-4" />
            <span>{t("Kembali ke Masuk", "Back to Sign In")}</span>
          </Link>
          <Link href="/forgot-password" className="inline-flex min-h-[44px] items-center font-semibold text-[var(--pine-text)] underline underline-offset-4">
            {t("Minta tautan baru", "Request new link")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat halaman atur ulang..." variant="inline" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
