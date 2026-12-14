"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiRequest, setCsrfToken, setOnUnauthorized } from "./api";
import type { AuthResult, User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  setSession: (auth: AuthResult) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/catalog"]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<AuthResult>("/api/v1/auth/me", {
        skipAuthRedirect: true,
      });
      setUser(res.user);
      setCsrfToken(res.csrf_token);
    } catch {
      setUser(null);
      setCsrfToken("");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiRequest<AuthResult>("/api/v1/auth/me", { skipAuthRedirect: true })
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        setCsrfToken(res.csrf_token);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setCsrfToken("");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setCsrfToken("");
      const isPublic =
        PUBLIC_PATHS.has(pathname) || pathname.startsWith("/catalog/");
      if (!isPublic) {
        router.push(`/login?expired=1&next=${encodeURIComponent(pathname)}`);
      }
    });
  }, [pathname, router]);

  const setSession = useCallback((auth: AuthResult) => {
    setUser(auth.user);
    setCsrfToken(auth.csrf_token);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/api/v1/auth/logout", {
        method: "POST",
        skipAuthRedirect: true,
      });
    } finally {
      setUser(null);
      setCsrfToken("");
      router.push("/login");
    }
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
