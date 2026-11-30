import type React from "react";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_THEME_COLORS, hexToHslString, type BrandTheme, type ThemeColors } from "@/lib/theme";
import { BrandThemeProvider, THEME_CACHE_KEY, useBrandTheme } from "./BrandThemeContext";

const ENHANCE: ThemeColors = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};
const THEMES: BrandTheme[] = [
  { id: "d", name: "LA Edit Violet", description: null, colors: FALLBACK_THEME_COLORS, is_default: true, is_active: true, sort_order: 0 },
  { id: "e", name: "Enhance Management", description: null, colors: ENHANCE, is_default: false, is_active: true, sort_order: 10 },
];

type QueryState<T> = { data: T | undefined; isPending: boolean; isError: boolean };
const loaded = <T,>(data: T): QueryState<T> => ({ data, isPending: false, isError: false });
const pending = <T,>(): QueryState<T> => ({ data: undefined, isPending: true, isError: false });

const state = vi.hoisted(() => ({
  agency: undefined as unknown,
  themes: undefined as unknown,
  authCallback: null as null | ((event: string) => void),
}));

vi.mock("@/hooks/useAgencyMembers", () => ({ useCurrentAgency: () => state.agency }));
vi.mock("@/hooks/useBrandThemes", () => ({ useBrandThemes: () => state.themes }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string) => void) => {
        state.authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));

const primaryVar = () => document.documentElement.style.getPropertyValue("--primary");

let ctx: ReturnType<typeof useBrandTheme> | null = null;
function Probe() {
  ctx = useBrandTheme();
  return null;
}

function renderProvider(queryClient = new QueryClient()) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <BrandThemeProvider>{children}</BrandThemeProvider>
    </QueryClientProvider>
  );
  return render(<Probe />, { wrapper });
}

describe("BrandThemeProvider (#48)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("style");
    state.agency = loaded(null);
    state.themes = loaded(THEMES);
    state.authCallback = null;
    ctx = null;
  });

  it("applies the agency's theme to :root", () => {
    state.agency = loaded({ id: "a1", theme_id: "e", custom_theme: null });
    renderProvider();
    expect(primaryVar()).toBe(hexToHslString("#C99520"));
    expect(ctx?.savedColors).toEqual(ENHANCE);
  });

  it("caches the resolved colours for the next visit", () => {
    state.agency = loaded({ id: "a1", theme_id: "e", custom_theme: null });
    renderProvider();
    expect(JSON.parse(localStorage.getItem(THEME_CACHE_KEY) ?? "null")).toEqual(ENHANCE);
  });

  it("uses cached colours before data loads", () => {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(ENHANCE));
    state.agency = pending();
    state.themes = pending();
    renderProvider();
    expect(primaryVar()).toBe(hexToHslString("#C99520"));
  });

  it.each([["{not json"], [JSON.stringify({ text: "#000000" })]])("ignores a corrupt cache: %s", (cached) => {
    localStorage.setItem(THEME_CACHE_KEY, cached);
    state.agency = pending();
    state.themes = pending();
    renderProvider();
    expect(primaryVar()).toBe(hexToHslString(FALLBACK_THEME_COLORS.primary));
  });

  it("treats an agency query error as no agency", () => {
    state.agency = { data: undefined, isPending: false, isError: true };
    renderProvider();
    expect(primaryVar()).toBe(hexToHslString(FALLBACK_THEME_COLORS.primary));
  });

  it("previewTheme overrides and previewTheme(null) restores the saved theme", () => {
    state.agency = loaded({ id: "a1", theme_id: "e", custom_theme: null });
    renderProvider();

    act(() => ctx!.previewTheme({ ...ENHANCE, primary: "#000000" }));
    expect(primaryVar()).toBe("0 0% 0%");
    expect(ctx?.appliedColors.primary).toBe("#000000");

    act(() => ctx!.previewTheme(null));
    expect(primaryVar()).toBe(hexToHslString("#C99520"));
  });

  it("sign-out clears the cache and applies the fallback", () => {
    state.agency = loaded({ id: "a1", theme_id: "e", custom_theme: null });
    renderProvider();
    expect(localStorage.getItem(THEME_CACHE_KEY)).not.toBeNull();

    act(() => state.authCallback?.("SIGNED_OUT"));

    expect(localStorage.getItem(THEME_CACHE_KEY)).toBeNull();
    expect(primaryVar()).toBe(hexToHslString(FALLBACK_THEME_COLORS.primary));
  });

  it("refetches the agency and theme list on sign-in", () => {
    // Themes were fetched while signed out, so the list came back empty.
    state.themes = loaded([]);
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    renderProvider(queryClient);

    act(() => state.authCallback?.("SIGNED_IN"));

    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(expect.arrayContaining([["brand-themes"], ["current-agency"]]));
  });

  it("removes the legacy laedit.brand-theme key", () => {
    localStorage.setItem("laedit.brand-theme", "coral-pulse");
    renderProvider();
    expect(localStorage.getItem("laedit.brand-theme")).toBeNull();
  });
});
