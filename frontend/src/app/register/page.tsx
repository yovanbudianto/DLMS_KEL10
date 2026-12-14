"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { registerSchema } from "@/lib/schemas";
import type { AuthResult } from "@/lib/types";
import { NoticeBanner } from "@/components/States";
import { IdentityDocumentFields } from "@/components/IdentityDocumentFields";
import { docPayload, emptyDocDraft, friendlyError, validateDocDraft, type DocDraft } from "@/lib/identity-doc";
import { ArrowRightIcon, BookIcon, CheckCircleIcon, ChevronLeftIcon } from "@/components/Icons";

function omitKeys(obj: Record<string, string>, keys: string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

export default function RegisterPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const { t } = useI18n();

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [doc, setDoc] = useState<DocDraft>(emptyDocDraft);
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const validateStep1 = (): boolean => {
    const parsed = registerSchema.safeParse({ full_name: fullName, email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return false;
    }
    setFieldErrors({});
    return true;
  };

  const handleNextStep = () => {
    setServerError("");
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");

    if (step === 1) {
      handleNextStep();
      return;
    }

    const parsed = registerSchema.safeParse({ full_name: fullName, email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      setStep(1);
      return;
    }

    const errs: Record<string, string> = validateDocDraft(doc, t);
    if (!consent) {
      errs.consent = t(
        "Centang persetujuan agar petugas boleh memeriksa identitasmu.",
        "Tick the consent box so staff may check your ID."
      );
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<AuthResult>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({ ...parsed.data, ...docPayload(doc) }),
        skipAuthRedirect: true,
      });
      setSession(res);
      router.push("/dashboard");
    } catch (err) {
      const msg = friendlyError(err, t, t("Pendaftaran gagal. Silakan coba lagi.", "Registration failed. Please try again."));
      setServerError(msg);
      if (msg.toLowerCase().includes("email")) {
        setStep(1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-8 py-2 lg:grid-cols-12 lg:items-start lg:gap-12">
      <div className="space-y-5 lg:col-span-6 lg:pt-4">
        <p className="font-callnum text-xs font-semibold text-[var(--pine-text)]">
          {t("Keanggotaan Pembaca Baru", "New Reader Membership")}
        </p>
        <h1 className="text-[clamp(1.9rem,3.4vw,2.7rem)] font-semibold leading-tight">
          {t("Buat akun anggota untuk mulai meminjam buku.", "Create a member account to borrow physical editions.")}
        </h1>
        <p className="text-base leading-relaxed text-[var(--ink-muted)]">
          {t(
            "Pendaftaran terdiri dari dua langkah singkat: isi data akun, lalu unggah KTP atau KTM sebagai jaminan peminjaman fisik.",
            "Registration takes two quick steps: fill in your account details, then upload a KTP or student card as a borrowing guarantee."
          )}
        </p>

        <ul className="space-y-2.5 border-y border-[var(--rule)] py-4 text-sm text-[var(--ink)]">
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Kuota hingga 5 buku aktif bersamaan (masa pinjam 7 hari)", "Borrow up to 5 active books at once (7-day loan window)")}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Hak klaim 48 jam saat giliran antrean reservasi tiba", "48-hour claim window whenever your reserved copy arrives")}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 text-[var(--ok-border)]" />
            <span>{t("Daftar bacaan pribadi, ulasan, dan akses e-book setelah diverifikasi", "Personal reading lists, reviews, and e-book access once verified")}</span>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <Link href="/catalog" className="btn-secondary text-sm">
            <BookIcon className="h-4 w-4" />
            <span>{t("Jelajahi katalog dulu", "Explore catalog first")}</span>
          </Link>
          <Link href="/" className="editorial-link px-2 text-sm">
            <span>{t("Kembali ke Beranda", "Back to Homepage")}</span>
          </Link>
        </div>
      </div>

      <div className="folio-card p-6 sm:p-7 lg:col-span-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-semibold">{t("Daftar Akun Anggota", "Member Registration")}</h2>
          <span className="font-callnum text-xs font-semibold text-[var(--ink-muted)]">
            {t(`Langkah ${step} dari 2`, `Step ${step} of 2`)}
          </span>
        </div>

        {/* 2-step chunked progress indicator */}
        <ol aria-label={t("Tahap pendaftaran", "Registration steps")} className="mt-4 grid grid-cols-2 gap-2">
          <li>
            <button
              type="button"
              onClick={() => setStep(1)}
              aria-current={step === 1 ? "step" : undefined}
              className={
                step === 1
                  ? "flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[var(--pine)] bg-[var(--pine-soft)] px-3 py-2 text-left text-xs font-semibold text-[var(--pine-text)]"
                  : "flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[var(--ok-border)]/45 bg-[var(--ok-bg)] px-3 py-2 text-left text-xs font-semibold text-[var(--ok-text)]"
              }
            >
              <span className="font-callnum inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-current/15 text-[11px]">
                {step > 1 ? "✓" : "1"}
              </span>
              <span className="truncate">{t("Data Akun", "Account Info")}</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => {
                if (step === 1) handleNextStep();
              }}
              aria-current={step === 2 ? "step" : undefined}
              className={
                step === 2
                  ? "flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[var(--pine)] bg-[var(--pine-soft)] px-3 py-2 text-left text-xs font-semibold text-[var(--pine-text)]"
                  : "flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[var(--rule)] bg-[var(--paper-tint)] px-3 py-2 text-left text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--rule-strong)]"
              }
            >
              <span className="font-callnum inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-current/10 text-[11px]">
                2
              </span>
              <span className="truncate">{t("Verifikasi ID", "ID Verification")}</span>
            </button>
          </li>
        </ol>

        {serverError ? (
          <div className="mt-4">
            <NoticeBanner tone="danger" message={serverError} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5">
          {step === 1 ? (
            <div key="step-1" className="panel-swap space-y-4">
              <div>
                <label htmlFor="reg-name" className="field-label">
                  {t("Nama lengkap", "Full name")}
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  placeholder={t("Nama lengkapmu", "Your full name")}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setFieldErrors((prev) => omitKeys(prev, ["full_name"]));
                  }}
                  aria-invalid={Boolean(fieldErrors.full_name)}
                  aria-describedby={fieldErrors.full_name ? "reg-name-error" : undefined}
                  className="field-input"
                  required
                />
                {fieldErrors.full_name ? (
                  <p id="reg-name-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                    {fieldErrors.full_name}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="reg-email" className="field-label">
                  {t("Alamat email", "Email address")}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="email@domain.id"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((prev) => omitKeys(prev, ["email"]));
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "reg-email-error" : undefined}
                  className="field-input"
                  required
                />
                {fieldErrors.email ? (
                  <p id="reg-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="reg-password" className="field-label">
                  {t("Kata sandi (min. 8 karakter, huruf & angka)", "Password (8+ characters, letters & digits)")}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFieldErrors((prev) => omitKeys(prev, ["password"]));
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? "reg-password-error" : undefined}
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
                  <p id="reg-password-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              <button type="submit" className="btn-primary w-full">
                <span>{t("Lanjut ke Verifikasi Identitas", "Continue to ID Verification")}</span>
                <ArrowRightIcon className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div key="step-2" className="panel-swap space-y-4">
              <IdentityDocumentFields
                embedded
                value={doc}
                onChange={(next) => {
                  setDoc(next);
                  setFieldErrors((prev) => omitKeys(prev, ["document_number", "institution", "document_image"]));
                }}
                errors={fieldErrors}
              />

              <div className="rounded-lg border border-[var(--rule)] bg-[var(--paper-tint)] p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      setFieldErrors((prev) => omitKeys(prev, ["consent"]));
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--pine)]"
                    aria-invalid={Boolean(fieldErrors.consent)}
                  />
                  <span>
                    {t(
                      "Saya menyatakan data identitas di atas benar dan setuju petugas perpustakaan memeriksanya sebagai jaminan peminjaman.",
                      "I confirm the ID details are true and agree that library staff may check them as a borrowing guarantee."
                    )}
                  </span>
                </label>
                {fieldErrors.consent ? (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                    {fieldErrors.consent}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={submitting}
                  className="btn-secondary sm:w-auto"
                >
                  <ChevronLeftIcon className="h-4 w-4" />
                  <span>{t("Kembali", "Back")}</span>
                </button>
                <button type="submit" disabled={submitting} className="btn-primary flex-1">
                  <span>{submitting ? t("Membuat akun...", "Creating account...") : t("Buat Akun Anggota", "Create Member Account")}</span>
                  {!submitting ? <ArrowRightIcon className="h-4 w-4" /> : null}
                </button>
              </div>
            </div>
          )}
        </form>

        <p className="mt-5 border-t border-[var(--rule)] pt-4 text-sm text-[var(--ink-muted)]">
          {t("Sudah punya akun?", "Already registered?")}{" "}
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--pine-text)] underline underline-offset-4"
          >
            {t("Masuk di sini", "Sign in here")}
          </Link>
        </p>
      </div>
    </div>
  );
}
