"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useI18n } from "@/lib/i18n";
import { GlobalVerificationBar } from "@/components/VerificationNotice";
import { BackToTopButton } from "@/components/FolioOrnaments";
import {
  BookIcon,
  ChevronDownIcon,
  CloseIcon,
  DeskIcon,
  HoldIcon,
  HomeIcon,
  ListIcon,
  LoansIcon,
  LogoutIcon,
  MenuIcon,
  MoonIcon,
  OverviewIcon,
  ProfileIcon,
  SunIcon,
  UsersIcon,
  HistoryIcon,
  ReportIcon,
  IdCardIcon,
} from "@/components/Icons";

type NavGroup = "public" | "member" | "circulation" | "admin";
type OpenMenuKey = "circulation" | "admin" | "account" | null;

interface NavItem {
  href: string;
  label: string;
  description?: string;
  group: NavGroup;
  Icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

// Compact counter badge shown next to staff workflows that have pending work.
function CountBadge({ count, label }: { count?: number; label: string }) {
  if (!count) return null;
  return (
    <span
      aria-label={label}
      className="ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--danger)] px-1.5 text-[11px] leading-5 font-bold text-white"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

// Sections of the public homepage that have their own nav link.
const LANDING_SECTIONS = ["ruang-kerja", "alur-sirkulasi", "koleksi-pilihan"] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "DL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();

  const [openDrawerPath, setOpenDrawerPath] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<{ path: string; key: OpenMenuKey }>({ path: "", key: null });

  const menuOpen = openDrawerPath === pathname;
  const activeMenu: OpenMenuKey = openMenu.path === pathname ? openMenu.key : null;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const circulationMenuRef = useRef<HTMLDivElement>(null);
  const adminMenuRef = useRef<HTMLDivElement>(null);

  const isLandingHome = pathname === "/";

  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const syncScroll = () => {
      rafId = 0;
      const y = window.scrollY;
      setScrolled(y > 18);
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(docHeight > 40 ? Math.min(1, Math.max(0, y / docHeight)) : 0);
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncScroll);
    };
    syncScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  const [landingSection, setLandingSection] = useState("");
  useEffect(() => {
    if (!isLandingHome) return;
    const update = () => {
      const offset = 140;
      let current = "";
      for (const id of LANDING_SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - offset <= 0) current = id;
      }
      setLandingSection(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("hashchange", update);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("hashchange", update);
      window.removeEventListener("resize", update);
    };
  }, [isLandingHome]);

  const isStaff = Boolean(user && (user.role === "librarian" || user.role === "admin"));
  const isAdmin = user?.role === "admin";
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [pendingVerifications, setPendingVerifications] = useState(0);

  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    const load = () => {
      apiRequest<{ total: number }>("/api/v1/loans?scope=all&status=pending&limit=1", { skipAuthRedirect: true })
        .then((res) => {
          if (!cancelled) setPendingApprovals(res.total || 0);
        })
        .catch(() => {
          if (!cancelled) setPendingApprovals(0);
        });
      apiRequest<{ total: number }>("/api/v1/verifications?status=pending&limit=1", { skipAuthRedirect: true })
        .then((res) => {
          if (!cancelled) setPendingVerifications(res.total || 0);
        })
        .catch(() => {
          if (!cancelled) setPendingVerifications(0);
        });
    };
    void load();
    const id = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isStaff, pathname]);

  useEffect(() => {
    const titles: Record<string, [string, string]> = {
      "/": ["DLMS: Perpustakaan Digital & Katalog Sirkulasi", "DLMS: Digital Library & Circulation Catalog"],
      "/dashboard": ["Ruang Baca Saya | DLMS", "My Reading Room | DLMS"],
      "/catalog": ["Katalog Buku | DLMS", "Library Catalog | DLMS"],
      "/loans": ["Pinjaman Saya | DLMS", "My Loans | DLMS"],
      "/reservations": ["Reservasi | DLMS", "Holds | DLMS"],
      "/lists": ["Daftar Bacaan | DLMS", "Reading Lists | DLMS"],
      "/profile": ["Profil Akun | DLMS", "Account Profile | DLMS"],
      "/login": ["Masuk Akun | DLMS", "Sign In | DLMS"],
      "/register": ["Daftar Anggota | DLMS", "Create Member Account | DLMS"],
      "/forgot-password": ["Lupa Kata Sandi | DLMS", "Forgot Password | DLMS"],
      "/reset-password": ["Atur Ulang Kata Sandi | DLMS", "Reset Password | DLMS"],
      "/librarian": ["Meja Petugas | DLMS", "Librarian Desk | DLMS"],
      "/history": ["Riwayat Sirkulasi | DLMS", "Circulation History | DLMS"],
      "/admin/users": ["Kelola Pengguna | DLMS", "User Directory | DLMS"],
      "/admin/reports": ["Laporan Perpustakaan | DLMS", "Library Reports | DLMS"],
      "/verifications": ["Verifikasi Anggota | DLMS", "Member Verification | DLMS"],
    };
    const match =
      pathname === "/dashboard" && isStaff ? (["Dasbor | DLMS", "Dashboard | DLMS"] as [string, string]) : titles[pathname];
    if (match) {
      document.title = locale === "en" ? match[1] : match[0];
    } else if (pathname.startsWith("/catalog/")) {
      document.title = t("Detail Buku | DLMS", "Book Record | DLMS");
    } else if (pathname.startsWith("/lists/")) {
      document.title = t("Daftar Bacaan | DLMS", "Reading List | DLMS");
    }
  }, [pathname, locale, t, isStaff]);

  useEffect(() => {
    if (!activeMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideAccount = accountMenuRef.current?.contains(target);
      const insideCirc = circulationMenuRef.current?.contains(target);
      const insideAdmin = adminMenuRef.current?.contains(target);
      if (!insideAccount && !insideCirc && !insideAdmin) {
        setOpenMenu({ path: "", key: null });
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu({ path: "", key: null });
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeMenu]);

  useEffect(() => {
    if (!menuOpen) return;

    const drawerEl = drawerRef.current;
    const focusables = drawerEl?.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])'
    );
    focusables?.[0]?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenDrawerPath(null);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === "Tab" && drawerEl) {
        const items = drawerEl.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])'
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const toggleMenu = (key: Exclude<OpenMenuKey, null>) => {
    setOpenMenu((prev) => (prev.path === pathname && prev.key === key ? { path: "", key: null } : { path: pathname, key }));
  };

  const closeAllMenus = () => setOpenMenu({ path: "", key: null });

  const roleLabel = (role: string) => {
    if (role === "librarian") return t("Petugas", "Librarian");
    if (role === "admin") return "Admin";
    return t("Anggota", "Member");
  };

  const publicHomeLinks = [
    { href: "/", label: t("Beranda", "Home"), exact: true },
    { href: "/catalog", label: t("Katalog", "Catalog"), exact: false },
    { href: "/#ruang-kerja", label: t("Fitur", "Workspace"), exact: true },
    { href: "/#alur-sirkulasi", label: t("Alur Pinjam", "How Loans Work"), exact: true },
    { href: "/#koleksi-pilihan", label: t("Koleksi", "Featured"), exact: true },
  ];

  // Chunked staff navigation:
  // 1. Core views: Dashboard, Catalog
  // 2. Circulation dropdown: Librarian Desk, ID Verifications, Holds, History
  // 3. Administration dropdown (Admin): Users, Reports, Reading Lists (Librarian sees Lists directly)
  const circulationLinks: NavItem[] = [
    {
      href: "/librarian",
      label: t("Meja Petugas", "Librarian Desk"),
      description: t("Persetujuan, serah terima & pengembalian", "Approvals, handovers & returns"),
      group: "circulation",
      Icon: DeskIcon,
      badge: pendingApprovals,
    },
    {
      href: "/verifications",
      label: t("Verifikasi ID", "ID Verification"),
      description: t("Periksa foto KTP/KTM anggota baru", "Review member KTP/KTM cards"),
      group: "circulation",
      Icon: IdCardIcon,
      badge: pendingVerifications,
    },
    {
      href: "/reservations",
      label: t("Reservasi", "Holds"),
      description: t("Antrean buku & batas klaim 48 jam", "Waitlist queues & 48-hour holds"),
      group: "circulation",
      Icon: HoldIcon,
    },
    {
      href: "/history",
      label: t("Riwayat", "History"),
      description: t("Arsip pinjaman selesai & denda", "Completed loans & fines archive"),
      group: "circulation",
      Icon: HistoryIcon,
    },
  ];

  const adminLinks: NavItem[] = [
    {
      href: "/admin/users",
      label: t("Pengguna", "Users"),
      description: t("Atur peran & status aktif akun", "Manage roles & account status"),
      group: "admin",
      Icon: UsersIcon,
    },
    {
      href: "/admin/reports",
      label: t("Laporan", "Reports"),
      description: t("Statistik sirkulasi & ekspor CSV", "Circulation stats & CSV export"),
      group: "admin",
      Icon: ReportIcon,
    },
    {
      href: "/lists",
      label: t("Daftar Baca", "Reading Lists"),
      description: t("Kurasi daftar bacaan publik", "Curate public reading lists"),
      group: "admin",
      Icon: ListIcon,
    },
  ];

  const memberPrimaryLinks: NavItem[] = isStaff
    ? [
        { href: "/dashboard", label: t("Dasbor", "Dashboard"), group: "member", Icon: OverviewIcon },
        { href: "/catalog", label: t("Katalog", "Catalog"), group: "public", Icon: BookIcon },
      ]
    : [
        { href: "/dashboard", label: t("Ruang Baca", "Reading Room"), group: "member", Icon: OverviewIcon },
        { href: "/catalog", label: t("Katalog", "Catalog"), group: "public", Icon: BookIcon },
        { href: "/loans", label: t("Pinjaman", "Loans"), group: "member", Icon: LoansIcon },
        { href: "/reservations", label: t("Reservasi", "Holds"), group: "member", Icon: HoldIcon },
        { href: "/lists", label: t("Daftar Baca", "Lists"), group: "member", Icon: ListIcon },
      ];

  const totalPendingCirculation = pendingApprovals + pendingVerifications;

  const drawerSections: Array<{ group: NavGroup; label: string; items: NavItem[] }> = [
    {
      group: "public",
      label: t("Jelajahi", "Explore"),
      items: [
        { href: "/", label: t("Beranda Utama", "Public Homepage"), group: "public", Icon: HomeIcon },
        { href: "/catalog", label: t("Katalog Buku", "Library Catalog"), group: "public", Icon: BookIcon },
      ],
    },
  ];

  if (user) {
    if (isStaff) {
      drawerSections.push({
        group: "circulation",
        label: t("Sirkulasi Harian", "Daily Circulation"),
        items: circulationLinks,
      });
      if (isAdmin) {
        drawerSections.push({
          group: "admin",
          label: t("Administrasi", "Administration"),
          items: adminLinks,
        });
      }
      drawerSections.push({
        group: "member",
        label: t("Akun Saya", "My Account"),
        items: [
          { href: "/dashboard", label: t("Dasbor", "Dashboard"), group: "member", Icon: OverviewIcon },
          ...(!isAdmin ? [{ href: "/lists", label: t("Daftar Bacaan", "Reading Lists"), group: "member" as const, Icon: ListIcon }] : []),
          { href: "/profile", label: t("Profil Akun", "Account Profile"), group: "member", Icon: ProfileIcon },
        ],
      });
    } else {
      drawerSections.push({
        group: "member",
        label: t("Rak Saya", "My Shelf"),
        items: [
          { href: "/dashboard", label: t("Ruang Baca", "Reading Room"), group: "member", Icon: OverviewIcon },
          { href: "/loans", label: t("Pinjaman Saya", "My Loans"), group: "member", Icon: LoansIcon },
          { href: "/reservations", label: t("Reservasi & Antrean", "Holds & Waitlist"), group: "member", Icon: HoldIcon },
          { href: "/lists", label: t("Daftar Bacaan", "Reading Lists"), group: "member", Icon: ListIcon },
          { href: "/profile", label: t("Profil Akun", "Account Profile"), group: "member", Icon: ProfileIcon },
        ],
      });
    }
  }

  const isActive = (href: string) => {
    if (href.includes("#")) {
      const [path, hash] = href.split("#");
      return (path || "/") === pathname && landingSection === hash;
    }
    if (href === "/") return pathname === "/" && landingSection === "";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const circulationActive = circulationLinks.some((item) => isActive(item.href));
  const adminActive = adminLinks.some((item) => isActive(item.href));

  const closeMenu = () => {
    setOpenDrawerPath(null);
    triggerRef.current?.focus();
  };

  const navItemClass = (active: boolean) =>
    active
      ? "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--pine)]/35 bg-[var(--pine-soft)] px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-[var(--pine-text)] transition-all duration-150"
      : "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-transparent px-3 py-1.5 text-sm font-medium whitespace-nowrap text-[var(--ink-muted)] transition-all duration-150 hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]";

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[var(--pine)] focus:px-4 focus:py-2.5 focus:font-semibold focus:text-[var(--pine-ink)]"
      >
        {t("Langsung ke konten utama", "Skip to main content")}
      </a>

      <header
        data-scrolled={scrolled ? "true" : "false"}
        className="floating-nav-wrap"
      >
        <div className="site-wrap">
          <div className="floating-nav-shell flex h-[60px] items-center justify-between gap-3 px-3 sm:px-4 lg:h-[66px] lg:px-5">
            <Link
              href="/"
              className="brand-link flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl pr-2 text-[var(--ink)] no-underline"
            >
              <span className="brand-mark-box flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--pine)] text-[var(--pine-ink)]">
                <BookIcon className="h-5 w-5" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-xl font-bold tracking-tight text-[var(--ink)]">
                  DLMS
                </span>
                <span className="hidden text-[11px] font-medium text-[var(--ink-muted)] sm:inline">
                  {t("Perpustakaan Digital", "Digital Library")}
                </span>
              </span>
            </Link>

          <nav
            aria-label={t("Navigasi utama", "Primary navigation")}
            className="hidden items-center gap-1 lg:flex"
          >
            {user ? (
              <>
                {memberPrimaryLinks.map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.Icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={navItemClass(active)}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}

                {isStaff ? (
                  <>
                    <div ref={circulationMenuRef} className="relative">
                      <button
                        type="button"
                        aria-expanded={activeMenu === "circulation"}
                        aria-haspopup="menu"
                        onClick={() => toggleMenu("circulation")}
                        className={navItemClass(circulationActive || activeMenu === "circulation")}
                      >
                        <DeskIcon className="h-4 w-4" />
                        <span>{t("Sirkulasi", "Circulation")}</span>
                        <CountBadge
                          count={totalPendingCirculation}
                          label={t(`${totalPendingCirculation} tugas sirkulasi menunggu`, `${totalPendingCirculation} circulation tasks waiting`)}
                        />
                        <ChevronDownIcon
                          className={`h-3.5 w-3.5 transition-transform ${activeMenu === "circulation" ? "rotate-180" : ""}`}
                        />
                      </button>

                      {activeMenu === "circulation" ? (
                        <div
                          role="menu"
                          aria-label={t("Menu sirkulasi harian", "Daily circulation menu")}
                          className="drawer-enter absolute top-full left-0 z-50 mt-2 w-72 rounded-xl border border-[var(--rule-strong)] bg-[var(--folio)] p-2 shadow-lg"
                        >
                          <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-[var(--ink-muted)]">
                            {t("Operasional Harian", "Daily Operations")}
                          </p>
                          <div className="space-y-0.5">
                            {circulationLinks.map((item) => {
                              const Icon = item.Icon;
                              const active = isActive(item.href);
                              return (
                                <Link
                                  key={item.href}
                                  href={item.href}
                                  role="menuitem"
                                  onClick={closeAllMenus}
                                  className={
                                    active
                                      ? "flex min-h-[48px] items-center gap-3 rounded-lg bg-[var(--pine-soft)] px-2.5 py-2 text-[var(--pine-text)]"
                                      : "flex min-h-[48px] items-center gap-3 rounded-lg px-2.5 py-2 text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                                  }
                                >
                                  <span
                                    className={
                                      active
                                        ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--pine)] text-[var(--pine-ink)]"
                                        : "flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--paper-deep)] text-[var(--ink-muted)]"
                                    }
                                  >
                                    <Icon className="h-4 w-4" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold leading-tight">{item.label}</span>
                                    {item.description ? (
                                      <span className="mt-0.5 block truncate text-xs text-[var(--ink-muted)]">
                                        {item.description}
                                      </span>
                                    ) : null}
                                  </span>
                                  <CountBadge
                                    count={item.badge}
                                    label={
                                      item.href === "/verifications"
                                        ? t(`${item.badge} identitas menunggu`, `${item.badge} IDs waiting`)
                                        : t(`${item.badge} pinjaman menunggu`, `${item.badge} loans waiting`)
                                    }
                                  />
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {isAdmin ? (
                      <div ref={adminMenuRef} className="relative">
                        <button
                          type="button"
                          aria-expanded={activeMenu === "admin"}
                          aria-haspopup="menu"
                          onClick={() => toggleMenu("admin")}
                          className={navItemClass(adminActive || activeMenu === "admin")}
                        >
                          <UsersIcon className="h-4 w-4" />
                          <span>{t("Administrasi", "Administration")}</span>
                          <ChevronDownIcon
                            className={`h-3.5 w-3.5 transition-transform ${activeMenu === "admin" ? "rotate-180" : ""}`}
                          />
                        </button>

                        {activeMenu === "admin" ? (
                          <div
                            role="menu"
                            aria-label={t("Menu administrasi", "Administration menu")}
                            className="drawer-enter absolute top-full right-0 z-50 mt-2 w-72 rounded-xl border border-[var(--rule-strong)] bg-[var(--folio)] p-2 shadow-lg"
                          >
                            <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-[var(--ink-muted)]">
                              {t("Manajemen Sistem", "System Management")}
                            </p>
                            <div className="space-y-0.5">
                              {adminLinks.map((item) => {
                                const Icon = item.Icon;
                                const active = isActive(item.href);
                                return (
                                  <Link
                                    key={item.href}
                                    href={item.href}
                                    role="menuitem"
                                    onClick={closeAllMenus}
                                    className={
                                      active
                                        ? "flex min-h-[48px] items-center gap-3 rounded-lg bg-[var(--pine-soft)] px-2.5 py-2 text-[var(--pine-text)]"
                                        : "flex min-h-[48px] items-center gap-3 rounded-lg px-2.5 py-2 text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                                    }
                                  >
                                    <span
                                      className={
                                        active
                                          ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--pine)] text-[var(--pine-ink)]"
                                          : "flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--paper-deep)] text-[var(--ink-muted)]"
                                      }
                                    >
                                      <Icon className="h-4 w-4" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-sm font-semibold leading-tight">{item.label}</span>
                                      {item.description ? (
                                        <span className="mt-0.5 block truncate text-xs text-[var(--ink-muted)]">
                                          {item.description}
                                        </span>
                                      ) : null}
                                    </span>
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <Link
                        href="/lists"
                        aria-current={isActive("/lists") ? "page" : undefined}
                        className={navItemClass(isActive("/lists"))}
                      >
                        <ListIcon className="h-4 w-4" />
                        <span>{t("Daftar Baca", "Lists")}</span>
                      </Link>
                    )}
                  </>
                ) : null}
              </>
            ) : (
              publicHomeLinks.map((link) => {
                const active = isActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={navItemClass(active)}
                  >
                    {link.label}
                  </Link>
                );
              })
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Grouped utility strip (locale + theme) visually lighter than primary nav */}
            <div className="inline-flex items-center rounded-xl border border-[var(--rule)] bg-[var(--folio)]/85 p-0.5">
              <button
                type="button"
                onClick={toggleLocale}
                aria-label={locale === "id" ? "Switch language to English" : "Ganti bahasa ke Bahasa Indonesia"}
                title={locale === "id" ? "Switch to English" : "Ganti ke Bahasa Indonesia"}
                className="inline-flex h-9 min-w-[38px] items-center justify-center rounded-lg px-2 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
              >
                <span key={locale} className="font-callnum badge-pop inline-block">
                  {locale === "id" ? "ID" : "EN"}
                </span>
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-[var(--rule)]" />
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark"
                    ? t("Ganti ke mode terang", "Switch to light theme")
                    : t("Ganti ke mode gelap", "Switch to dark theme")
                }
                title={theme === "dark" ? t("Mode terang", "Light mode") : t("Mode gelap", "Dark mode")}
                className="inline-flex h-9 min-w-[38px] items-center justify-center rounded-lg px-2 text-[var(--ink-muted)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
              >
                <span key={theme} className="icon-spin-in inline-flex">
                  {theme === "dark" ? <SunIcon className="h-4 w-4 text-[var(--terracotta)]" /> : <MoonIcon className="h-4 w-4" />}
                </span>
              </button>
            </div>

            <span aria-hidden="true" className="hidden h-5 w-px bg-[var(--rule)] lg:block" />

            <div className="hidden items-center gap-2 lg:flex">
              {loading ? (
                <span className="px-2 text-sm text-[var(--ink-muted)]">
                  {t("Memuat...", "Loading...")}
                </span>
              ) : user ? (
                <div ref={accountMenuRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={activeMenu === "account"}
                    aria-haspopup="menu"
                    onClick={() => toggleMenu("account")}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[var(--rule)] bg-[var(--folio)] px-2 py-1 text-sm transition-colors hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)]/60"
                  >
                    <span
                      aria-hidden="true"
                      className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--pine)] text-xs font-bold text-[var(--pine-ink)]"
                    >
                      {getInitials(user.full_name)}
                    </span>
                    <span className="flex flex-col items-start leading-tight">
                      <span className="max-w-[100px] truncate text-xs font-semibold text-[var(--ink)]">
                        {user.full_name.split(" ")[0]}
                      </span>
                      <span className="font-callnum text-[10px] text-[var(--ink-muted)]">
                        {roleLabel(user.role)}
                      </span>
                    </span>
                    <ChevronDownIcon
                      className={`h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform ${activeMenu === "account" ? "rotate-180" : ""}`}
                    />
                  </button>

                  {activeMenu === "account" ? (
                    <div
                      role="menu"
                      aria-label={t("Menu akun pengguna", "User account menu")}
                      className="drawer-enter absolute top-full right-0 z-50 mt-2 w-64 rounded-xl border border-[var(--rule-strong)] bg-[var(--folio)] p-2 shadow-lg"
                    >
                      <div className="border-b border-[var(--rule)] px-3 py-2.5">
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">{user.full_name}</p>
                        <p className="truncate text-xs text-[var(--ink-muted)]">{user.email}</p>
                        <span className="font-callnum mt-1 inline-block rounded bg-[var(--paper-deep)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink)]">
                          {roleLabel(user.role)}
                        </span>
                      </div>

                      <div className="mt-1 space-y-0.5">
                        <Link
                          href="/dashboard"
                          role="menuitem"
                          onClick={closeAllMenus}
                          className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                        >
                          <OverviewIcon className="h-4 w-4 text-[var(--pine-text)]" />
                          <span>{isStaff ? t("Dasbor", "Dashboard") : t("Ruang Baca Saya", "My Reading Room")}</span>
                        </Link>
                        <Link
                          href="/"
                          role="menuitem"
                          onClick={closeAllMenus}
                          className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                        >
                          <HomeIcon className="h-4 w-4 text-[var(--ink-muted)]" />
                          <span>{t("Beranda Utama", "Public Homepage")}</span>
                        </Link>
                        <Link
                          href="/profile"
                          role="menuitem"
                          onClick={closeAllMenus}
                          className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                        >
                          <ProfileIcon className="h-4 w-4 text-[var(--ink-muted)]" />
                          <span>{t("Profil Akun", "Account Profile")}</span>
                        </Link>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeAllMenus();
                            void logout();
                          }}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                        >
                          <LogoutIcon className="h-4 w-4" />
                          <span>{t("Keluar", "Sign out")}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <Link href="/login" className="btn-secondary min-h-[40px] px-3.5 py-1.5 text-sm">
                  {t("Masuk", "Sign in")}
                </Link>
              )}
            </div>

            <button
              ref={triggerRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation-drawer"
              onClick={() => setOpenDrawerPath((prev) => (prev === pathname ? null : pathname))}
              className="btn-secondary px-3 lg:hidden"
            >
              {menuOpen ? <CloseIcon className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
              <span>{menuOpen ? t("Tutup", "Close") : "Menu"}</span>
            </button>
          </div>

          {scrollProgress > 0.005 ? (
            <div aria-hidden="true" className="nav-progress-track">
              <div
                className="nav-progress-bar"
                style={{ transform: `scaleX(${scrollProgress})` }}
              />
            </div>
          ) : null}
        </div>
        </div>
      </header>

      {/* Global member ID verification reminder visible on every open page */}
      <GlobalVerificationBar />

      {menuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t("Navigasi mobile", "Mobile navigation")}
        >
          <div aria-hidden="true" onClick={closeMenu} className="fixed inset-0 bg-black/50" />
          <nav
            ref={drawerRef}
            id="mobile-navigation-drawer"
            aria-label={t("Navigasi mobile", "Mobile navigation")}
            className="drawer-enter relative z-10 max-h-dvh overflow-y-auto border-b border-[var(--rule)] bg-[var(--folio)] px-5 py-5 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--rule)] pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--pine)] text-[var(--pine-ink)]">
                  <BookIcon className="h-4 w-4" />
                </span>
                <span className="font-display text-lg font-bold text-[var(--ink)]">Menu DLMS</span>
              </div>
              <button type="button" onClick={closeMenu} className="btn-secondary px-3">
                <CloseIcon className="h-4 w-4" />
                <span>{t("Tutup", "Close")}</span>
              </button>
            </div>

            <div className="space-y-5">
              {drawerSections.map((section) => (
                <div key={section.group}>
                  <p className="mb-1.5 px-3 text-xs font-semibold text-[var(--ink-muted)]">
                    {section.label}
                  </p>
                  <ul className="space-y-1">
                    {section.items.map((item) => {
                      const active = isActive(item.href);
                      const Icon = item.Icon;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setOpenDrawerPath(null)}
                            aria-current={active ? "page" : undefined}
                            className={
                              active
                                ? "flex min-h-[48px] items-center gap-3 rounded-xl border border-[var(--pine)]/35 bg-[var(--pine-soft)] px-3.5 font-semibold text-[var(--pine-text)]"
                                : "flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                            }
                          >
                            <Icon className="h-4 w-4" />
                            <span>{item.label}</span>
                            <CountBadge count={item.badge} label={t(`${item.badge} menunggu`, `${item.badge} waiting`)} />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-2.5 border-t border-[var(--rule)] pt-4">
              {user ? (
                <>
                  <p className="px-1 text-sm text-[var(--ink-muted)]">
                    {t("Masuk sebagai", "Signed in as")}{" "}
                    <strong className="text-[var(--ink)]">{user.full_name}</strong>{" "}
                    <span className="font-callnum text-xs">({roleLabel(user.role)})</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDrawerPath(null);
                      void logout();
                    }}
                    className="btn-secondary w-full"
                  >
                    <LogoutIcon className="h-4 w-4" />
                    <span>{t("Keluar", "Sign out")}</span>
                  </button>
                </>
              ) : (
                <Link href="/login" onClick={() => setOpenDrawerPath(null)} className="btn-secondary w-full">
                  {t("Masuk", "Sign in")}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}

      {isLandingHome ? (
        <main id="main-content" className="w-full flex-1">
          {children}
        </main>
      ) : (
        <main id="main-content" className="site-wrap flex-1 py-7 sm:py-10">
          <div key={pathname} className="folio-enter">
            {children}
          </div>
        </main>
      )}

      <footer className="border-t border-[var(--rule)] bg-[var(--folio)]">
        <div className="site-wrap py-10 sm:py-12">
          <div className="grid gap-8 border-b border-[var(--rule)] pb-8 md:grid-cols-[1.4fr_1fr_1fr]">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--pine)] text-[var(--pine-ink)]">
                  <BookIcon className="h-4 w-4" />
                </span>
                <span className="font-display text-xl font-bold text-[var(--ink)]">DLMS</span>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
                {t(
                  "Sistem manajemen perpustakaan digital untuk pencarian katalog, sirkulasi pinjaman fisik 7 hari, antrean reservasi otomatis, dan daftar bacaan terkurasi.",
                  "Digital library management system for catalog search, 7-day physical loan circulation, automated hold queues, and curated reading lists."
                )}
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {t("Layanan Pembaca", "Reader Services")}
              </h3>
              <ul className="mt-2.5 space-y-1 text-sm">
                <li>
                  <Link href="/" className="editorial-link text-sm text-[var(--ink-muted)]">
                    {t("Beranda Utama", "Public Homepage")}
                  </Link>
                </li>
                <li>
                  <Link href="/catalog" className="editorial-link text-sm text-[var(--ink-muted)]">
                    {t("Katalog Buku", "Book Catalog")}
                  </Link>
                </li>
                {user ? (
                  <>
                    <li>
                      <Link href="/dashboard" className="editorial-link text-sm text-[var(--ink-muted)]">
                        {isStaff ? t("Dasbor", "Dashboard") : t("Ruang Baca Saya", "My Reading Room")}
                      </Link>
                    </li>
                    <li>
                      <Link href="/lists" className="editorial-link text-sm text-[var(--ink-muted)]">
                        {t("Daftar Bacaan", "Reading Lists")}
                      </Link>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <Link href="/register" className="editorial-link text-sm text-[var(--ink-muted)]">
                        {t("Daftar Akun Anggota", "Create Member Account")}
                      </Link>
                    </li>
                    <li>
                      <Link href="/login" className="editorial-link text-sm text-[var(--ink-muted)]">
                        {t("Masuk ke Akun", "Sign In")}
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {t("Aturan Sirkulasi & API", "Circulation Rules & API")}
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-sm text-[var(--ink-muted)]">
                <li>{t("Kuota: maks. 5 buku aktif per anggota", "Quota: max 5 active books per member")}</li>
                <li>{t("Durasi: 7 hari + 1x perpanjangan (+7 hari)", "Duration: 7 days + 1 renewal (+7 days)")}</li>
                <li>{t("Denda keterlambatan: Rp 1.000 per hari", "Late fee: Rp 1,000 per overdue day")}</li>
                <li>{t("Klaim reservasi siap: 48 jam", "Ready hold claim window: 48 hours")}</li>
              </ul>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ink-muted)]">
            <p>
              DLMS &middot; {t("Sistem Perpustakaan Digital", "Digital Library Management System")}
            </p>
            <p>
              {t("Akses publik katalog & ruang baca daring.", "Public catalog & online reading room.")}
            </p>
          </div>
        </div>
      </footer>

      <BackToTopButton />
    </div>
  );
}
