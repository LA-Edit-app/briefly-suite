import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { hasEq, supabaseMock } from "@/test/supabaseMock";
import type { BrandTheme } from "@/lib/theme";
import { useBrandThemes, useUpdateAgencyTheme } from "./useBrandThemes";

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
  return { wrapper, invalidatedKeys };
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
});

describe("useUpdateAgencyTheme (#48)", () => {
  beforeEach(() => supabaseMock.reset());

  it("writes either a theme or custom colours to the agency", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useUpdateAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ agencyId: "a1", themeId: null, customTheme: ENHANCE }));

    const call = supabaseMock.calls.find((c) => c.table === "agencies");
    expect(call?.ops).toContainEqual(["update", [{ theme_id: null, custom_theme: ENHANCE }]]);
    expect(hasEq(call!, "id", "a1")).toBe(true);
  });

  it("refreshes the agency after saving", async () => {
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useUpdateAgencyTheme, { wrapper });

    await act(() => result.current.mutateAsync({ agencyId: "a1", themeId: "e", customTheme: null }));

    expect(invalidatedKeys()).toEqual(expect.arrayContaining([["current-agency"]]));
  });
});
