import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { hasEq, supabaseMock } from "@/test/supabaseMock";
import { FALLBACK_THEME_COLORS, type BrandTheme } from "@/lib/theme";
import {
  useBrandThemeUsage,
  useBrandThemes,
  useSaveBrandTheme,
  useSetBrandThemeActive,
  useSetDefaultBrandTheme,
  useUpdateAgencyTheme,
} from "./useBrandThemes";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

const ENHANCE = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};

const themeRow = (overrides: Partial<BrandTheme> = {}): BrandTheme => ({
  id: "e",
  name: "Enhance Management",
  description: null,
  colors: ENHANCE,
  is_default: false,
  is_active: true,
  sort_order: 10,
  ...overrides,
});

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const invalidatedKeys = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { queryClient, wrapper, invalidatedKeys };
}

describe("brand theme queries (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("useBrandThemes drops rows whose colours are invalid", async () => {
    supabaseMock.setResult("brand_themes", {
      data: [themeRow(), themeRow({ id: "bad", name: "Broken", colors: { text: "x" } as never })],
    });
    const { wrapper } = setup();
    const { result } = renderHook(useBrandThemes, { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((t) => t.id)).toEqual(["e"]);
  });

  it("useBrandThemeUsage counts agencies per theme", async () => {
    supabaseMock.setResult("agencies", { data: [{ theme_id: "e" }, { theme_id: "e" }, { theme_id: null }] });
    const { wrapper } = setup();
    const { result } = renderHook(useBrandThemeUsage, { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ e: 2 });
  });
});

describe("brand theme mutations (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  const cases: Array<[string, () => { mutateAsync: (args: never) => Promise<unknown> }, unknown, unknown[][]]> = [
    ["useUpdateAgencyTheme", useUpdateAgencyTheme, { agencyId: "a1", themeId: "e", customTheme: null }, [["current-agency"]]],
    [
      "useSaveBrandTheme",
      useSaveBrandTheme,
      { name: "New", description: null, colors: ENHANCE, sort_order: 50 },
      [["brand-themes"]],
    ],
    ["useSetDefaultBrandTheme", useSetDefaultBrandTheme, { id: "e" }, [["brand-themes"]]],
    ["useSetBrandThemeActive", useSetBrandThemeActive, { id: "e", is_active: false }, [["brand-themes"]]],
  ];

  it.each(cases)("%s invalidates its queries", async (_name, useMutationHook, args, expectedKeys) => {
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useMutationHook, { wrapper });

    await act(() => result.current.mutateAsync(args as never));

    expect(invalidatedKeys()).toEqual(expect.arrayContaining(expectedKeys));
  });

  it("useUpdateAgencyTheme writes either a theme or custom colours to the agency", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useUpdateAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ agencyId: "a1", themeId: null, customTheme: ENHANCE }));

    const call = supabaseMock.calls.find((c) => c.table === "agencies");
    expect(call?.ops).toContainEqual(["update", [{ theme_id: null, custom_theme: ENHANCE }]]);
    expect(hasEq(call!, "id", "a1")).toBe(true);
  });

  it("useSaveBrandTheme inserts without an id and updates with one", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useSaveBrandTheme, { wrapper });
    const theme = { name: "New", description: null, colors: ENHANCE, sort_order: 50 };

    await act(() => result.current.mutateAsync(theme));
    await act(() => result.current.mutateAsync({ ...theme, id: "t1" }));

    const [insert, update] = supabaseMock.calls.filter((c) => c.table === "brand_themes");
    expect(insert.ops.map(([m]) => m)).toContain("insert");
    expect(update.ops.map(([m]) => m)).toContain("update");
    expect(hasEq(update, "id", "t1")).toBe(true);
  });

  it("useSetDefaultBrandTheme clears the old default before setting the new one", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useSetDefaultBrandTheme, { wrapper });

    await act(() => result.current.mutateAsync({ id: "e" }));

    const [clear, set] = supabaseMock.calls.filter((c) => c.table === "brand_themes");
    expect(clear.ops).toContainEqual(["update", [{ is_default: false }]]);
    expect(hasEq(clear, "is_default", true)).toBe(true);
    expect(set.ops).toContainEqual(["update", [{ is_default: true, is_active: true }]]);
    expect(hasEq(set, "id", "e")).toBe(true);
  });

  it("useSetBrandThemeActive refuses to retire the default theme", async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(["brand-themes"], [
      themeRow({ id: "d", name: "LA Edit Violet", colors: FALLBACK_THEME_COLORS, is_default: true }),
    ]);
    const { result } = renderHook(useSetBrandThemeActive, { wrapper });

    await act(() =>
      expect(result.current.mutateAsync({ id: "d", is_active: false })).rejects.toThrow(
        "The default theme can't be retired",
      ),
    );
    expect(supabaseMock.calls.filter((c) => c.table === "brand_themes")).toHaveLength(0);
  });
});
