"use client";

import React, { useId, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { prepareDocImage, type DocDraft } from "@/lib/identity-doc";
import { IdCardIcon } from "@/components/Icons";

/** KTP/KTM fields shared by registration and resubmission on the profile page. */
export function IdentityDocumentFields({
  value,
  onChange,
  errors,
  embedded = false,
}: {
  value: DocDraft;
  onChange: (next: DocDraft) => void;
  errors: Record<string, string>;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const uid = useId();
  const [imgError, setImgError] = useState("");
  const [processing, setProcessing] = useState(false);
  const set = (patch: Partial<DocDraft>) => onChange({ ...value, ...patch });

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImgError("");
    setProcessing(true);
    try {
      const data = await prepareDocImage(file, t);
      set({ image: data, imageName: file.name });
    } catch (err) {
      setImgError(err instanceof Error ? err.message : t("Foto tidak bisa dipakai.", "Photo cannot be used."));
    } finally {
      setProcessing(false);
    }
  };

  const err = (key: string) =>
    errors[key] ? (
      <p id={`${uid}-${key}-err`} role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
        {errors[key]}
      </p>
    ) : null;

  const isKTP = value.type === "ktp";
  const imageErr = imgError || errors.document_image;

  return (
    <fieldset
      className={
        embedded
          ? "space-y-3.5 border-0 p-0"
          : "space-y-4 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]/40 p-4"
      }
    >
      {!embedded ? (
        <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-[var(--ink)]">
          <IdCardIcon className="h-4 w-4 text-[var(--pine-text)]" />
          {t("Identitas sebagai jaminan peminjaman", "ID as borrowing guarantee")}
        </legend>
      ) : (
        <legend className="sr-only">
          {t("Identitas sebagai jaminan peminjaman", "ID as borrowing guarantee")}
        </legend>
      )}
      <p className={embedded ? "text-xs leading-relaxed text-[var(--ink-muted)]" : "-mt-1 text-xs leading-relaxed text-[var(--ink-muted)]"}>
        {t(
          "Petugas mencocokkan foto dengan nomor identitas sebelum akunmu bisa meminjam. Foto hanya bisa dilihat petugas dan admin.",
          "Staff match the photo with the number before your account can borrow. Only staff and admins can see the photo."
        )}
      </p>

      <div role="radiogroup" aria-label={t("Jenis identitas", "ID type")} className="grid grid-cols-2 gap-2">
        {(["ktp", "ktm"] as const).map((type) => {
          const active = value.type === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ type })}
              className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-sm transition ${
                active
                  ? "border-[var(--pine)] bg-[var(--pine)]/10 font-semibold text-[var(--pine-text)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
              }`}
            >
              <span className="block">{type === "ktp" ? "KTP" : "KTM"}</span>
              <span className="block text-xs font-normal text-[var(--ink-muted)]">
                {type === "ktp" ? t("Kartu Tanda Penduduk", "National ID card") : t("Kartu Tanda Mahasiswa", "Student ID card")}
              </span>
            </button>
          );
        })}
      </div>

      <div>
        <label htmlFor={`${uid}-number`} className="field-label">
          {isKTP ? t("NIK (16 angka)", "NIK (16 digits)") : t("NIM / nomor induk mahasiswa", "Student number (NIM)")}
        </label>
        <input
          id={`${uid}-number`}
          type="text"
          inputMode={isKTP ? "numeric" : "text"}
          autoComplete="off"
          maxLength={isKTP ? 20 : 24}
          placeholder={isKTP ? "3578xxxxxxxxxxxx" : "5803025003"}
          value={value.number}
          onChange={(e) => set({ number: e.target.value })}
          aria-invalid={Boolean(errors.document_number)}
          aria-describedby={errors.document_number ? `${uid}-document_number-err` : undefined}
          className="field-input font-callnum tracking-wide"
        />
        {err("document_number")}
      </div>

      {!isKTP ? (
        <div>
          <label htmlFor={`${uid}-inst`} className="field-label">
            {t("Nama kampus", "Campus name")}
          </label>
          <input
            id={`${uid}-inst`}
            type="text"
            autoComplete="organization"
            placeholder={t("Universitas Katolik Widya Mandala Surabaya", "Your university")}
            value={value.institution}
            onChange={(e) => set({ institution: e.target.value })}
            aria-invalid={Boolean(errors.institution)}
            className="field-input"
          />
          {err("institution")}
        </div>
      ) : null}

      <div>
        <span className="field-label">{isKTP ? t("Foto KTP", "KTP photo") : t("Foto KTM", "KTM photo")}</span>
        <div className="flex flex-wrap items-center gap-3">
          {value.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value.image}
              alt={t("Pratinjau foto identitas", "ID photo preview")}
              className="h-16 w-24 rounded-lg border border-[var(--rule)] object-cover"
            />
          ) : (
            <div className="flex h-16 w-24 items-center justify-center rounded-lg border border-dashed border-[var(--rule)] text-[var(--ink-muted)]">
              <IdCardIcon className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor={`${uid}-file`} className="btn-secondary cursor-pointer text-sm">
              {processing ? t("Memproses...", "Processing...") : value.image ? t("Ganti foto", "Change photo") : t("Pilih foto", "Choose photo")}
            </label>
            <input id={`${uid}-file`} type="file" accept="image/jpeg,image/png" capture="environment" onChange={onFile} className="sr-only" />
            <p className="truncate text-xs text-[var(--ink-muted)]">
              {value.imageName || t("JPG/PNG, foto jelas & tidak terpotong. Dikompres otomatis maks. 2 MB.", "JPG/PNG, clear and uncropped. Auto-compressed to max 2 MB.")}
            </p>
          </div>
        </div>
        {imageErr ? (
          <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
            {imageErr}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
