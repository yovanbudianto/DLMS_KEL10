"use client";

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

export type Locale = "id" | "en";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: (idText: string, enText: string) => string;
  dateLocale: string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "id",
  setLocale: () => {},
  toggleLocale: () => {},
  t: (idText) => idText,
  dateLocale: "id-ID",
});

const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "dlms-locale") {
      if (e.newValue === "en" || e.newValue === "id") {
        document.documentElement.lang = e.newValue;
      }
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function getClientLocale(): Locale {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.locale;
    if (attr === "en" || attr === "id") return attr;
  }
  return "id";
}

function getServerLocale(): Locale {
  return "id";
}

function applyLocale(next: Locale) {
  document.documentElement.dataset.locale = next;
  document.documentElement.lang = next;
  try {
    window.localStorage.setItem("dlms-locale", next);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  notify();
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribe, getClientLocale, getServerLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    applyLocale(next);
  }, []);

  const toggleLocale = useCallback(() => {
    const cur = getClientLocale();
    applyLocale(cur === "id" ? "en" : "id");
  }, []);

  const t = useCallback(
    (idText: string, enText: string) => (locale === "en" ? enText : idText),
    [locale]
  );

  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale,
        toggleLocale,
        t,
        dateLocale: locale === "en" ? "en-US" : "id-ID",
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}
