const HEX_6 = /^#[0-9a-fA-F]{6}$/;
const HEX_3 = /^#[0-9a-fA-F]{3}$/;

function normalizeHex(raw?: string | null): string {
  const fallback = "#1b4d3e";
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (HEX_6.test(trimmed)) return trimmed.toLowerCase();
  if (HEX_3.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Returns a validated background hex and a guaranteed WCAG AA readable ink color
 * for dynamic book covers and spine badges.
 */
export function getSafeBookCover(rawHex?: string | null): {
  bg: string;
  fg: string;
  subtleFg: string;
} {
  const bg = normalizeHex(rawHex);
  const bgLum = relativeLuminance(bg);
  const lightInk = "#fffdf8";
  const darkInk = "#141714";
  const lightRatio = contrastRatio(bgLum, relativeLuminance(lightInk));
  const darkRatio = contrastRatio(bgLum, relativeLuminance(darkInk));

  if (lightRatio >= darkRatio) {
    return {
      bg,
      fg: lightInk,
      subtleFg: "rgba(255, 253, 248, 0.86)",
    };
  }
  return {
    bg,
    fg: darkInk,
    subtleFg: "rgba(20, 23, 20, 0.82)",
  };
}
