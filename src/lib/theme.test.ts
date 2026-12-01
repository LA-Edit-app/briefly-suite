import { describe, expect, it } from "vitest";
import {
  FALLBACK_THEME_COLORS,
  THEME_COLOR_KEYS,
  THEME_COLOR_LABELS,
  contrastRatio,
  contrastWarnings,
  hexToHslString,
  isThemeColors,
  normalizeHex,
  resolveThemeColors,
  themeToCssVars,
  type BrandTheme,
} from "./theme";

const ENHANCE = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};

describe("theme colours (#48)", () => {
  it("has the 6 elements from the issue, with their labels", () => {
    expect(THEME_COLOR_KEYS).toEqual(["text", "primary", "selected_nav", "background", "card", "border"]);
    expect(THEME_COLOR_LABELS).toEqual({
      text: "Primary text and icons",
      primary: "Primary buttons and accents",
      selected_nav: "Selected navigation",
      background: "Background",
      card: "Cards",
      border: "Borders",
    });
  });

  it("normalizeHex accepts 6-digit hex in any case, with or without #", () => {
    expect(normalizeHex("#c99520")).toBe("#C99520");
    expect(normalizeHex("C99520")).toBe("#C99520");
    expect(normalizeHex(" #c99520 ")).toBe("#C99520");
    expect(normalizeHex("#12")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#FFF")).toBeNull();
  });

  it("hexToHslString converts to shadcn HSL form", () => {
    expect(hexToHslString("#FFFFFF")).toBe("0 0% 100%");
    expect(hexToHslString("#000000")).toBe("0 0% 0%");
    expect(hexToHslString("#FF0000")).toBe("0 100% 50%");
  });

  it("contrastRatio matches WCAG", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });

  it("themeToCssVars maps the 6 colours onto the app variables", () => {
    const v = themeToCssVars(ENHANCE);
    expect(v["--foreground"]).toBe(hexToHslString("#101D33"));
    expect(v["--card-foreground"]).toBe(hexToHslString("#101D33"));
    expect(v["--primary"]).toBe(hexToHslString("#C99520"));
    expect(v["--ring"]).toBe(hexToHslString("#C99520"));
    expect(v["--sidebar-accent"]).toBe(hexToHslString("#F5E7C7"));
    expect(v["--sidebar-accent-foreground"]).toBe(hexToHslString("#101D33"));
    expect(v["--background"]).toBe(hexToHslString("#FAFAF8"));
    expect(v["--card"]).toBe(hexToHslString("#FFFFFF"));
    expect(v["--popover"]).toBe(hexToHslString("#FFFFFF"));
    expect(v["--border"]).toBe(hexToHslString("#E5E5E5"));
    expect(v["--input"]).toBe(hexToHslString("#E5E5E5"));
    expect(v["--primary-foreground"]).toBeDefined();
    expect(v["--muted"]).toBeDefined();
    expect(v["--muted-foreground"]).toBeDefined();
    expect(v["--chart-line"]).toBeDefined();
    expect(v["--destructive"]).toBeUndefined();
    expect(v["--radius"]).toBeUndefined();
  });

  it("picks the more readable button text on the primary colour", () => {
    // White on violet reads better than dark text.
    expect(themeToCssVars(FALLBACK_THEME_COLORS)["--primary-foreground"]).toBe("0 0% 100%");
    // Dark text on a pale yellow reads better than white.
    const pale = themeToCssVars({ ...ENHANCE, primary: "#F5E7C7" });
    expect(pale["--primary-foreground"]).toBe(hexToHslString("#101D33"));
  });

  it("contrastWarnings flags unreadable text and not readable text", () => {
    expect(contrastWarnings(ENHANCE).map((w) => w.pair)).not.toContain("text/background");
    expect(contrastWarnings({ ...ENHANCE, text: "#EEEEEE" }).map((w) => w.pair)).toEqual(
      expect.arrayContaining(["text/background", "text/card"]),
    );
  });

  it("contrastWarnings compares before rounding and shows the ratio rounded down (4.48:1 → 4.4)", () => {
    const warnings = contrastWarnings({ ...ENHANCE, primary: "#777777", text: "#555555" });
    expect(warnings).toContainEqual({ pair: "button text/primary", ratio: 4.4 });
  });

  it("isThemeColors rejects missing keys and bad hex", () => {
    expect(isThemeColors(ENHANCE)).toBe(true);
    expect(isThemeColors({ ...ENHANCE, border: undefined })).toBe(false);
    expect(isThemeColors({ ...ENHANCE, card: "white" })).toBe(false);
    expect(isThemeColors("junk")).toBe(false);
    expect(isThemeColors(null)).toBe(false);
  });
});

describe("resolveThemeColors (#48)", () => {
  const def: BrandTheme = {
    id: "d",
    name: "Default Violet",
    description: null,
    colors: FALLBACK_THEME_COLORS,
    is_default: true,
    is_active: true,
    sort_order: 0,
    agency_id: null,
  };
  const enh: BrandTheme = { ...def, id: "e", name: "Enhance Management", colors: ENHANCE, is_default: false };
  const retired: BrandTheme = { ...enh, id: "r", is_active: false };
  const own: BrandTheme = { ...enh, id: "o", name: "My theme", colors: { ...ENHANCE, primary: "#000000" }, agency_id: "a1" };

  it("applies the agency's own saved theme", () => {
    expect(resolveThemeColors({ theme_id: "o" }, [def, enh, own]).primary).toBe("#000000");
  });

  it("applies a built-in theme", () => {
    expect(resolveThemeColors({ theme_id: "e" }, [def, enh, own])).toEqual(ENHANCE);
  });

  it("still applies a retired theme", () => {
    expect(resolveThemeColors({ theme_id: "r" }, [def, retired])).toEqual(ENHANCE);
  });

  it("falls back to the default row when theme_id is unknown (e.g. deleted) or null", () => {
    const enhDefault = { ...enh, is_default: true };
    expect(resolveThemeColors({ theme_id: "gone" }, [enhDefault])).toEqual(ENHANCE);
    expect(resolveThemeColors({ theme_id: null }, [enhDefault])).toEqual(ENHANCE);
  });

  it("uses the built-in fallback with no agency and no themes", () => {
    expect(resolveThemeColors(null, [])).toEqual(FALLBACK_THEME_COLORS);
  });
});
