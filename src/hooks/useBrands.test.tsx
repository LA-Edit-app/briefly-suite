import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { supabaseMock } from "@/test/supabaseMock";
import { useCreateBrand, useDeleteBrand, useMergeBrands, useUpdateBrand } from "./useBrands";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

vi.mock("./useDatabase", () => ({
  useAgencyId: () => ({ data: "agency-1" }),
}));

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const invalidatedKeys = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { wrapper, invalidatedKeys };
}

const BRANDS = ["brands"];
const CAMPAIGNS = ["campaigns"];

const cases: Array<[string, () => { mutateAsync: (args: never) => Promise<unknown> }, unknown, unknown[][]]> = [
  ["useCreateBrand", useCreateBrand, { name: "Zara" }, [BRANDS]],
  ["useUpdateBrand", useUpdateBrand, { id: "b1", name: "Zara" }, [BRANDS, CAMPAIGNS]],
  ["useDeleteBrand", useDeleteBrand, "b1", [BRANDS]],
  ["useMergeBrands", useMergeBrands, { sourceId: "b1", targetId: "b2" }, [BRANDS, CAMPAIGNS]],
];

describe("brand mutations refresh the right data", () => {
  beforeEach(() => supabaseMock.reset());

  it.each(cases)("%s invalidates its queries", async (_name, useMutationHook, args, expectedKeys) => {
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useMutationHook, { wrapper });

    await act(() => result.current.mutateAsync(args as never));

    expect(invalidatedKeys()).toEqual(expectedKeys);
  });

  it.each(cases)("%s resolves only after the brand list has refetched", async (_name, useMutationHook, args) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let finishRefetch!: () => void;
    const refetch = new Promise<void>((resolve) => (finishRefetch = resolve));
    vi.spyOn(queryClient, "invalidateQueries").mockReturnValue(refetch);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(useMutationHook, { wrapper });

    let settled = false;
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.mutateAsync(args as never).then(() => void (settled = true));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(settled).toBe(false);

    await act(async () => {
      finishRefetch();
      await pending;
    });
    expect(settled).toBe(true);
  });

  it("does not invalidate when the request fails", async () => {
    supabaseMock.setResult("brands", { error: { message: "denied" } });
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(useCreateBrand, { wrapper });

    await act(() => expect(result.current.mutateAsync({ name: "Zara" })).rejects.toBeTruthy());

    expect(invalidatedKeys()).toHaveLength(0);
  });

  it("trims the name and sets agency and creator on create", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useCreateBrand, { wrapper });

    await act(() => result.current.mutateAsync({ name: "  Zara  " }));

    const call = supabaseMock.calls.find((c) => c.table === "brands");
    const insert = call?.ops.find(([method]) => method === "insert");
    expect(insert?.[1][0]).toMatchObject({ name: "Zara", agency_id: "agency-1", created_by: "user-1" });
  });

  it("merges via the merge_brands rpc", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(useMergeBrands, { wrapper });

    await act(() => result.current.mutateAsync({ sourceId: "b1", targetId: "b2" }));

    expect(supabaseMock.client.rpc).toHaveBeenCalledWith("merge_brands", { p_source: "b1", p_target: "b2" });
  });
});
