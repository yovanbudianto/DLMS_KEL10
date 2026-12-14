"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { changePasswordSchema, profileSchema } from "@/lib/schemas";
import type { AuthResult, MyVerification } from "@/lib/types";
import { EmptyState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { IdentityDocumentFields } from "@/components/IdentityDocumentFields";
import { useMyVerification } from "@/components/VerificationNotice";
import { IdCardIcon, KeyIcon } from "@/components/Icons";
import { docPayload, emptyDocDraft, friendlyError, validateDocDraft, type DocDraft } from "@/lib/identity-doc";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "DL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfilePage() {
  const { user, loading, refreshUser } = useAuth();
  const { t, dateLocale } = useI18n();
  const roleLabel = (role: string) =>
    role === "librarian" ? t("Petugas", "Librarian") : role === "admin" ? "Admin" : t("Anggota", "Member");
  const [draftName, setDraftName] = useState<string | null>(null);
  const fullName = draftName ?? user?.full_name ?? "";
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const parsed = profileSchema.safeParse({ full_name: fullName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || t("Nama tampilan belum valid.", "Invalid display name."));
      return;
    }
    setSaving(true);
    try {
      await apiRequest("/api/v1/auth/me", {
        method: "PATCH",
        body: JSON.stringify(parsed.data),
      });
      await refreshUser();
      setDraftName(null);
      setNotice(t("Nama profil berhasil diperbarui.", "Profile name updated."));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memperbarui profil.", "Failed to update profile."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label={t("Lagi memuat profil...", "Loading profile...")} variant="inline" />;
  if (!user) {
    return (
      <EmptyState
        title={t("Masuk dulu untuk melihat profil", "Sign in to view your profile")}
        description={t("Ubah nama tampilan dan cek peran akunmu setelah masuk.", "Change your display name and check your role after signing in.")}
        action={<Link href="/login?next=%2Fprofile" className="btn-primary">{t("Masuk", "Sign in")}</Link>}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Profil Akun", "Account Profile")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t("Atur nama tampilan, cek verifikasi identitas, dan ganti kata sandi akunmu.", "Set your display name, check ID verification, and change your password.")}
        </p>
      </div>

      <section className="folio-card folio-enter space-y-5 p-6" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div className="flex items-center gap-4 border-b border-[var(--rule)] pb-5">
          <div
            aria-hidden="true"
            className="font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--pine)] text-xl font-bold text-[var(--pine-ink)]"
          >
            {getInitials(user.full_name)}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold text-[var(--ink)]">{user.full_name}</h2>
            <p className="truncate text-sm text-[var(--ink-muted)]">{user.email}</p>
          </div>
        </div>

        <dl className="grid gap-4 border-b border-[var(--rule)] pb-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">Email</dt>
            <dd className="mt-0.5 font-medium">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Peran", "Role")}</dt>
            <dd className="mt-1">
              <StatusTag tone="ok" label={roleLabel(user.role)} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Bergabung sejak", "Member since")}</dt>
            <dd className="mt-0.5">{new Date(user.created_at).toLocaleDateString(dateLocale)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Status akun", "Account status")}</dt>
            <dd className="mt-1">
              <StatusTag
                tone={user.is_active ? "ok" : "danger"}
                label={user.is_active ? t("Aktif", "Active") : t("Nonaktif", "Inactive")}
              />
            </dd>
          </div>
        </dl>

        {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
        {error ? <NoticeBanner tone="danger" message={error} /> : null}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="profile-fullname" className="field-label">
              {t("Nama tampilan", "Display name")}
            </label>
            <input
              id="profile-fullname"
              type="text"
              value={fullName}
              onChange={(e) => setDraftName(e.target.value)}
              className="field-input"
              required
            />
          </div>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? t("Menyimpan...", "Saving...") : t("Simpan perubahan", "Save changes")}
          </button>
        </form>
      </section>
      {user.role === "member" ? <VerificationSection /> : null}
      <PasswordSection />
    </div>
  );
}

function VerificationSection() {
  const { t, dateLocale } = useI18n();
  const { verification, reload } = useMyVerification();
  const [doc, setDoc] = useState<DocDraft>(emptyDocDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);

  const status = verification?.status;
  const v = verification?.verification;
  const canSubmit = status === "none" || status === "rejected";
  const tag =
    status === "verified"
      ? { tone: "ok" as const, label: t("Terverifikasi", "Verified") }
      : status === "pending"
        ? { tone: "warn" as const, label: t("Menunggu verifikasi", "Awaiting review") }
        : status === "rejected"
          ? { tone: "danger" as const, label: t("Ditolak", "Rejected") }
          : { tone: "danger" as const, label: t("Belum diunggah", "Not uploaded") };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const errs = validateDocDraft(doc, t);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    try {
      await apiRequest<MyVerification>("/api/v1/verification/me", { method: "POST", body: JSON.stringify(docPayload(doc)) });
      setDoc(emptyDocDraft);
      setNotice(t("Identitas terkirim. Petugas akan memeriksanya.", "ID submitted. Staff will review it."));
      await reload();
    } catch (err) {
      setError(friendlyError(err, t, t("Gagal mengirim identitas.", "Failed to submit ID.")));
    } finally {
      setSending(false);
    }
  };

  if (!verification) return null;
  return (
    <section id="verifikasi" className="folio-card folio-enter scroll-mt-24 space-y-4 p-6" style={{ "--stagger": 2 } as React.CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <IdCardIcon className="h-5 w-5 text-[var(--pine-text)]" />
          {t("Verifikasi Identitas", "ID Verification")}
        </h2>
        <StatusTag tone={tag.tone} label={tag.label} />
      </div>
      <p className="text-sm text-[var(--ink-muted)]">
        {t(
          "KTP/KTM dipakai sebagai jaminan. Peminjaman dan reservasi hanya terbuka untuk akun yang sudah diverifikasi petugas.",
          "Your KTP/KTM is the borrowing guarantee. Loans and holds are only open to verified accounts."
        )}
      </p>

      {v ? (
        <dl className="grid gap-3 rounded-xl border border-[var(--rule)] p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Jenis", "Type")}</dt>
            <dd className="mt-0.5 font-medium">{v.document_type === "ktp" ? "KTP" : `KTM · ${v.institution ?? ""}`}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Nomor", "Number")}</dt>
            <dd className="font-callnum mt-0.5 tracking-wide">{v.document_number}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Dikirim", "Submitted")}</dt>
            <dd className="mt-0.5">{new Date(v.submitted_at).toLocaleString(dateLocale)}</dd>
          </div>
          {v.reviewed_at ? (
            <div>
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Diperiksa", "Reviewed")}</dt>
              <dd className="mt-0.5">{new Date(v.reviewed_at).toLocaleString(dateLocale)}</dd>
            </div>
          ) : null}
          {status === "rejected" && v.reject_reason ? (
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{t("Alasan penolakan", "Rejection reason")}</dt>
              <dd className="mt-0.5 font-medium text-[var(--danger)]">{v.reject_reason}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {error ? <NoticeBanner tone="danger" message={error} /> : null}

      {canSubmit ? (
        <form onSubmit={submit} noValidate className="space-y-4">
          <IdentityDocumentFields value={doc} onChange={setDoc} errors={errors} />
          <button type="submit" disabled={sending} className="btn-primary">
            {sending ? t("Mengirim...", "Sending...") : t("Kirim untuk diverifikasi", "Submit for verification")}
          </button>
        </form>
      ) : null}
    </section>
  );
}

function PasswordSection() {
  const { t } = useI18n();
  const { setSession } = useAuth();
  const [form, setForm] = useState({ current_password: "", new_password: "", confirm_password: "" });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const parsed = changePasswordSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!errs[key]) errs[key] = issue.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const res = await apiRequest<AuthResult>("/api/v1/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: form.current_password, new_password: form.new_password }),
        skipAuthRedirect: true,
      });
      setSession(res);
      setForm({ current_password: "", new_password: "", confirm_password: "" });
      setNotice(
        t(
          "Kata sandi berhasil diganti. Sesi di perangkat lain otomatis keluar.",
          "Password changed. Sessions on other devices have been signed out."
        )
      );
    } catch (err) {
      setError(friendlyError(err, t, t("Gagal mengganti kata sandi.", "Failed to change password.")));
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof form, label: string, autoComplete: string) => (
    <div>
      <label htmlFor={`pw-${key}`} className="field-label">
        {label}
      </label>
      <input
        id={`pw-${key}`}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        aria-invalid={Boolean(errors[key])}
        className="field-input"
      />
      {errors[key] ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
          {errors[key]}
        </p>
      ) : null}
    </div>
  );

  return (
    <section className="folio-card folio-enter space-y-4 p-6" style={{ "--stagger": 3 } as React.CSSProperties}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <KeyIcon className="h-5 w-5 text-[var(--pine-text)]" />
        {t("Ganti Kata Sandi", "Change Password")}
      </h2>
      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {error ? <NoticeBanner tone="danger" message={error} /> : null}
      <form onSubmit={submit} noValidate className="space-y-4">
        {field("current_password", t("Kata sandi lama", "Current password"), "current-password")}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("new_password", t("Kata sandi baru", "New password"), "new-password")}
          {field("confirm_password", t("Ulangi kata sandi baru", "Repeat new password"), "new-password")}
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          {t("Minimal 8 karakter, berisi huruf dan angka.", "At least 8 characters with letters and digits.")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? t("Menyimpan...", "Saving...") : t("Ganti kata sandi", "Change password")}
          </button>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--ink-muted)]">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-[var(--pine)]" />
            {t("Tampilkan kata sandi", "Show passwords")}
          </label>
        </div>
      </form>
    </section>
  );
}
