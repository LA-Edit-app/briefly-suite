/**
 * Agency colour themes (issue #48).
 *
 * Every theme — ready-made or custom — is exactly 6 hex colours. This module
 * turns them into the shadcn/Tailwind CSS variables the app uses (src/index.css),
 * checks readability, and decides which colours an agency gets.
 */

export const THEME_COLOR_KEYS = ["text", "primary", "selected_nav", "background", "card", "border"] as const;

export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];
export type ThemeColors = Record<ThemeColorKey, string>;

export const THEME_COLOR_LABELS: Record<ThemeColorKey, string> = {
  text: "Primary text and icons",
  primary: "Primary buttons and accents",
  selected_nav: "Selected navigation",
  background: "Background",
  card: "Cards",
  border: "Borders",
};

/** The Default Violet look — used when nothing else is available. */
export const FALLBACK_THEME_COLORS: ThemeColors = {
  text: "#241F2E",
  primary: "#7C3BED",
  selected_nav: "#F6F3FC",
  background: "#FFFFFF",
  card: "#FFFFFF",
  border: "#E4E2E9",
};

export type BrandTheme = {
  id: string;
  name: string;
  description: string | null;
  colors: ThemeColors;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  /** `null` for Briefly's built-in themes; otherwise the agency that saved it. */
  agency_id: string | null;
};

/** Minimum WCAG contrast ratio before a warning is shown. */
export const MIN_CONTRAST = 4.5;

const WHITE = "#FFFFFF";
const HEX_RE = /^#?([0-9A-Fa-f]{6})$/;

export function normalizeHex(value: string): string | null {
  const match = HEX_RE.exec(value.trim());
  return match ? `#${match[1].toUpperCase()}` : null;
}

export function isThemeColors(value: unknown): value is ThemeColors {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return THEME_COLOR_KEYS.every((key) => {
    const v = record[key];
    return typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v);
  });
}

type Rgb = [number, number, number];
type Hsl = { h: number; s: number; l: number };

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function formatHsl({ h, s, l }: Hsl): string {
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  return `${Math.round(h) % 360} ${Math.round(clamp(s))}% ${Math.round(clamp(l))}%`;
}

export function hexToHslString(hex: string): string {
  return formatHsl(rgbToHsl(hexToRgb(hex)));
}

function shiftLightness(hex: string, delta: number): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  return formatHsl({ ...hsl, l: hsl.l + delta });
}

/** `weight` of colour a, the rest of colour b, mixed in RGB. */
function mix(a: string, b: string, weight: number): string {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  const rgb = ra.map((v, i) => Math.round(v * weight + rb[i] * (1 - weight))) as Rgb;
  return formatHsl(rgbToHsl(rgb));
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** White or the theme's text colour — whichever reads better on the primary colour. */
function buttonText(colors: ThemeColors): string {
  return contrastRatio(WHITE, colors.primary) >= contrastRatio(colors.text, colors.primary) ? WHITE : colors.text;
}

export function themeToCssVars(colors: ThemeColors): Record<string, string> {
  const text = hexToHslString(colors.text);
  const primary = hexToHslString(colors.primary);
  const onPrimary = hexToHslString(buttonText(colors));
  const selected = hexToHslString(colors.selected_nav);
  const background = hexToHslString(colors.background);
  const card = hexToHslString(colors.card);
  const border = hexToHslString(colors.border);
  const muted = shiftLightness(colors.background, -3);

  return {
    "--foreground": text,
    "--card-foreground": text,
    "--popover-foreground": text,
    "--secondary-foreground": text,
    "--sidebar-foreground": text,
    "--sidebar-accent-foreground": text,

    "--primary": primary,
    "--accent": primary,
    "--ring": primary,
    "--sidebar-primary": primary,
    "--sidebar-ring": primary,
    "--stat-icon-color": primary,
    "--chart-area": primary,
    "--chart-line": shiftLightness(colors.primary, -10),

    "--primary-foreground": onPrimary,
    "--accent-foreground": onPrimary,
    "--sidebar-primary-foreground": onPrimary,

    "--sidebar-accent": selected,
    "--stat-icon-bg": selected,
    "--card-decoration": selected,

    "--background": background,
    "--sidebar-background": background,
    "--card": card,
    "--popover": card,
    "--border": border,
    "--input": border,
    "--sidebar-border": border,

    "--muted": muted,
    "--secondary": muted,
    "--muted-foreground": mix(colors.text, colors.background, 0.55),
  };
}

export function contrastWarnings(colors: ThemeColors): Array<{ pair: string; ratio: number }> {
  const pairs: Array<[string, string, string]> = [
    ["text/background", colors.text, colors.background],
    ["text/card", colors.text, colors.card],
    ["text/selected_nav", colors.text, colors.selected_nav],
    ["button text/primary", buttonText(colors), colors.primary],
  ];
  return pairs
    .map(([pair, a, b]) => ({ pair, raw: contrastRatio(a, b) }))
    .filter((w) => w.raw < MIN_CONTRAST)
    // Rounded down for display, so a warning never shows "4.5:1".
    .map(({ pair, raw }) => ({ pair, ratio: Math.floor(raw * 10) / 10 }));
}

export function resolveThemeColors(
  agency: { theme_id: string | null } | null,
  themes: BrandTheme[],
): ThemeColors {
  const chosen = agency?.theme_id ? themes.find((t) => t.id === agency.theme_id) : undefined;
  if (chosen) return chosen.colors;
  return themes.find((t) => t.is_default)?.colors ?? FALLBACK_THEME_COLORS;
}
