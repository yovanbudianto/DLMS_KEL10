"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import type { Paginated, Role, User } from "@/lib/types";
import { EmptyState, ErrorState, LoadingState, NoticeBanner, StatusTag } from "@/components/States";
import { SearchIcon } from "@/components/Icons";

export default function AdminUsersPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();
  const roleLabel = (role: Role) =>
    role === "librarian" ? t("Petugas", "Librarian") : role === "admin" ? "Admin" : t("Anggota", "Member");
  const [data, setData] = useState<Paginated<User> | null>(null);
  // searchInput follows every keystroke; query is debounced so typing does not
  // fire a request per character (and trip the API rate limit).
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [actionError, setActionError] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(searchInput), 350);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const loadUsers = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "30" });
      if (query.trim()) params.set("q", query.trim());
      if (roleFilter) params.set("role", roleFilter);
      const res = await apiRequest<Paginated<User>>(`/api/v1/users?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memuat daftar pengguna.", "Failed to load users."));
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, t]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "admin") return;
    let cancelled = false;
    const params = new URLSearchParams({ limit: "30" });
    if (query.trim()) params.set("q", query.trim());
    if (roleFilter) params.set("role", roleFilter);
    apiRequest<Paginated<User>>(`/api/v1/users?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat daftar pengguna.", "Failed to load users."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, query, roleFilter, t]);

  const handleRoleChange = async (targetId: string, role: Role) => {
    setBusyId(targetId);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/users/${targetId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      setNotice(t(`Peran diubah menjadi ${roleLabel(role)}.`, `Role changed to ${roleLabel(role)}.`));
      await loadUsers();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal mengubah peran.", "Failed to change role."));
    } finally {
      setBusyId("");
    }
  };

  const handleToggleActive = async (target: User) => {
    setBusyId(target.id);
    setNotice("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/users/${target.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !target.is_active }),
      });
      setNotice(
        target.is_active
          ? t(
              `${target.full_name} dinonaktifkan dan semua sesi aktifnya langsung dihentikan.`,
              `${target.full_name} was deactivated and all of their sessions were ended.`
            )
          : t(`${target.full_name} diaktifkan kembali.`, `${target.full_name} was reactivated.`)
      );
      await loadUsers();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("Gagal memperbarui status akun.", "Failed to update account status."));
    } finally {
      setBusyId("");
    }
  };

  if (authLoading) return <LoadingState label={t("Lagi memeriksa izin akses...", "Checking permissions...")} variant="inline" />;
  if (!user || user.role !== "admin") {
    return (
      <EmptyState
        title={t("Khusus Admin", "Admins only")}
        description={t(
          "Pengelolaan akun dan peran pengguna hanya tersedia untuk akun administrator.",
          "Account and role management is only available to administrators."
        )}
        action={<Link href="/dashboard" className="btn-primary">{t("Kembali ke Ruang Baca", "Back to Reading Room")}</Link>}
      />
    );
  }

  const hasFilters = Boolean(searchInput.trim() || roleFilter);

  return (
    <div className="space-y-6">
      <div className="folio-enter border-b border-[var(--rule)] pb-5">
        <h1 className="text-[clamp(1.7rem,3vw,2.4rem)] font-semibold">{t("Kelola Pengguna & Peran", "Manage Users & Roles")}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Atur peran anggota, petugas, dan admin. Menonaktifkan akun akan langsung menghentikan semua sesi aktif pengguna.",
            "Assign member, librarian and admin roles. Deactivating an account ends all of that user's sessions immediately."
          )}
        </p>
      </div>

      <div className="folio-card grid gap-3.5 p-5 sm:grid-cols-[1fr_210px]">
        <div>
          <label htmlFor="admin-search" className="field-label">
            {t("Cari pengguna", "Search users")}
          </label>
          <div className="input-icon-wrap">
            <SearchIcon className="input-icon-left" />
            <input
              id="admin-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("Nama atau email", "Name or email")}
              className="field-input"
            />
          </div>
        </div>
        <div>
          <label htmlFor="admin-role-filter" className="field-label">
            {t("Peran", "Role")}
          </label>
          <select
            id="admin-role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="field-input"
          >
            <option value="">{t("Semua peran", "All roles")}</option>
            <option value="member">{roleLabel("member")}</option>
            <option value="librarian">{roleLabel("librarian")}</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      </div>

      {notice ? <NoticeBanner tone="ok" message={notice} /> : null}
      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      {loading ? (
        <LoadingState label={t("Lagi memuat daftar akun...", "Loading accounts...")} variant="list" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadUsers(true)} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={t("Pengguna tidak ditemukan", "No users found")}
          description={t(
            "Belum ada akun yang cocok dengan pencarian atau filter peran saat ini.",
            "No accounts match the current search or role filter."
          )}
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setQuery("");
                  setRoleFilter("");
                }}
                className="btn-secondary"
              >
                {t("Reset filter", "Reset filters")}
              </button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3.5">
          {data.items.map((u, idx) => {
            const isSelf = u.id === user.id;
            return (
              <li
                key={u.id}
                className="folio-card folio-enter flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                style={{ "--stagger": Math.min(idx, 8) } as React.CSSProperties}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[var(--ink)]">{u.full_name}</p>
                    <StatusTag
                      tone={u.is_active ? "ok" : "danger"}
                      label={u.is_active ? t("Aktif", "Active") : t("Nonaktif", "Inactive")}
                    />
                    {isSelf ? <StatusTag tone="neutral" label={t("Kamu", "You")} /> : null}
                  </div>
                  <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{u.email}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label htmlFor={`role-${u.id}`} className="sr-only">
                      {t("Peran untuk", "Role for")} {u.full_name}
                    </label>
                    <select
                      id={`role-${u.id}`}
                      value={u.role}
                      disabled={isSelf || busyId === u.id}
                      onChange={(e) => void handleRoleChange(u.id, e.target.value as Role)}
                      className="field-input"
                    >
                      <option value="member">{roleLabel("member")}</option>
                      <option value="librarian">{roleLabel("librarian")}</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  {u.is_active && confirmDeactivateId === u.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isSelf || busyId === u.id}
                        onClick={() => {
                          setConfirmDeactivateId(null);
                          void handleToggleActive(u);
                        }}
                        className="btn-danger"
                      >
                        {t("Yakin nonaktifkan", "Confirm deactivate")}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => setConfirmDeactivateId(null)}
                        className="btn-secondary text-sm"
                      >
                        {t("Batal", "Cancel")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isSelf || busyId === u.id}
                      onClick={() => {
                        if (u.is_active) {
                          setConfirmDeactivateId(u.id);
                        } else {
                          void handleToggleActive(u);
                        }
                      }}
                      className={u.is_active ? "btn-danger" : "btn-secondary"}
                    >
                      {u.is_active ? t("Nonaktifkan", "Deactivate") : t("Aktifkan lagi", "Reactivate")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
