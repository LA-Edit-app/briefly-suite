import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { hasEq, supabaseMock } from "@/test/supabaseMock";
import type { BrandTheme } from "@/lib/theme";
import { useBrandThemes, useDeleteAgencyTheme, useSaveAgencyTheme, useUpdateAgencyTheme } from "./useBrandThemes";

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
  agency_id: null,
  ...overrides,
});

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const invalidatedKeys = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { wrapper, invalidatedKeys };
}

describe("useBrandThemes (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("drops rows whose colours are invalid and keeps who owns each theme", async () => {
    supabaseMock.setResult("brand_themes", {
      data: [
        themeRow(),
        themeRow({ id: "o", name: "My theme", agency_id: "a1" }),
        themeRow({ id: "bad", name: "Broken", colors: { text: "x" } as never }),
      ],
    });
    const { wrapper } = setup();
    const { result } = renderHook(useBrandThemes, { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((t) => [t.id, t.agency_id])).toEqual([
      ["e", null],
      ["o", "a1"],
    ]);
  });
});

describe("useUpdateAgencyTheme (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("points the agency at a theme and refreshes the agency", async () => {
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useUpdateAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ agencyId: "a1", themeId: "e" }));

    const call = supabaseMock.calls.find((c) => c.table === "agencies");
    expect(call?.ops).toContainEqual(["update", [{ theme_id: "e" }]]);
    expect(hasEq(call!, "id", "a1")).toBe(true);
    expect(invalidatedKeys()).toEqual(expect.arrayContaining([["current-agency"]]));
  });
});

describe("useSaveAgencyTheme (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("creates a theme for the agency and returns its id", async () => {
    supabaseMock.setResult("brand_themes", { data: { id: "new" } });
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useSaveAgencyTheme, { wrapper });

    let id: string | undefined;
    await act(async () => {
      id = await result.current.mutateAsync({ agencyId: "a1", name: "Summer", colors: ENHANCE });
    });

    const call = supabaseMock.calls.find((c) => c.table === "brand_themes");
    expect(call?.ops).toContainEqual(["insert", [{ agency_id: "a1", name: "Summer", colors: ENHANCE }]]);
    expect(id).toBe("new");
    expect(invalidatedKeys()).toEqual(expect.arrayContaining([["brand-themes"]]));
  });

  it("edits an existing theme's name and colours", async () => {
    supabaseMock.setResult("brand_themes", { data: { id: "o" } });
    const { wrapper } = setup();
    const { result } = renderHook(useSaveAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ id: "o", agencyId: "a1", name: "Renamed", colors: ENHANCE }));

    const call = supabaseMock.calls.find((c) => c.table === "brand_themes");
    expect(call?.ops).toContainEqual(["update", [{ name: "Renamed", colors: ENHANCE }]]);
    expect(hasEq(call!, "id", "o")).toBe(true);
  });
});

describe("useDeleteAgencyTheme (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("deletes the theme and refreshes themes and the agency", async () => {
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useDeleteAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ id: "o" }));

    const call = supabaseMock.calls.find((c) => c.table === "brand_themes");
    expect(call?.ops.map(([m]) => m)).toContain("delete");
    expect(hasEq(call!, "id", "o")).toBe(true);
    expect(invalidatedKeys()).toEqual(expect.arrayContaining([["brand-themes"], ["current-agency"]]));
  });
});
