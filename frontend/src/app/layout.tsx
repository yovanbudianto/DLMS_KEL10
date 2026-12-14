import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { ThemeProvider } from "@/lib/theme-context";
import { I18nProvider } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: {
    default: "DLMS: Perpustakaan Digital",
    template: "%s | DLMS",
  },
  description:
    "Cari buku yang mau kamu baca, pinjam koleksi, pantau antrean reservasi, dan susun daftar bacaan di DLMS.",
};

const initScript = `
(function(){
  try {
    var storedTheme = localStorage.getItem("dlms-theme");
    var theme = storedTheme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    var storedLocale = localStorage.getItem("dlms-locale");
    var locale = storedLocale === "en" || storedLocale === "id" ? storedLocale : "id";
    document.documentElement.dataset.locale = locale;
    document.documentElement.lang = locale;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
      </head>
      <body>
        <I18nProvider>
          <ThemeProvider>
            <AuthProvider>
              <AppShell>{children}</AppShell>
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
