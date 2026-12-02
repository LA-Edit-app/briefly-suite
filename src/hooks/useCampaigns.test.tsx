import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { hasEq, supabaseMock } from "@/test/supabaseMock";
import { useAgencyId } from "./useDatabase";
import {
  useActiveCampaignsPerCreator,
  useCampaigns,
  useCampaignStats,
  useCreateCampaign,
  useCreatorCampaigns,
  useDeleteCampaign,
  useRecentCampaigns,
  useSyncCampaignsFromXero,
  useRevenueByMonth,
  useUpcomingCampaignEvents,
  useUpdateCampaign,
} from "./useCampaigns";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

vi.mock("./useNotifications", () => ({
  useCreateNotification: () => ({ mutate: vi.fn() }),
}));

// Every hook that lists campaigns for the dashboard, tracker or calendar (#22).
const campaignListHooks: Record<string, () => unknown> = {
  useCampaigns: () => useCampaigns(),
  useCreatorCampaigns: () => useCreatorCampaigns("creator-1"),
  useCampaignStats: () => useCampaignStats(),
  useRevenueByMonth: () => useRevenueByMonth(),
  useUpcomingCampaignEvents: () => useUpcomingCampaignEvents(),
  useRecentCampaigns: () => useRecentCampaigns(),
  useActiveCampaignsPerCreator: () => useActiveCampaignsPerCreator(),
};

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const campaignQueries = () => supabaseMock.calls.filter((c) => c.table === "campaigns");

describe("campaign hooks are scoped to the user's agency", () => {
  beforeEach(() => supabaseMock.reset());

  it.each(Object.entries(campaignListHooks))("%s filters campaigns by agency_id", async (_name, useHook) => {
    supabaseMock.setResult("profiles", { data: { id: "user-1", agency_id: "agency-1" } });

    renderHook(useHook, { wrapper });

    await waitFor(() => expect(campaignQueries().length).toBeGreaterThan(0));
    for (const call of campaignQueries()) {
      expect(hasEq(call, "agency_id", "agency-1"), `${call.table}: ${JSON.stringify(call.ops)}`).toBe(true);
    }
  });

  it("does not query campaigns when the user has no agency", async () => {
    supabaseMock.setResult("profiles", { data: { id: "user-1", agency_id: null } });

    const { result } = renderHook(
      () => {
        useCampaigns();
        useCreatorCampaigns("creator-1");
        useCampaignStats();
        useRevenueByMonth();
        useUpcomingCampaignEvents();
        useRecentCampaigns();
        useActiveCampaignsPerCreator();
        return useAgencyId();
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.isFetched).toBe(true));
    expect(result.current.data).toBeNull();
    expect(campaignQueries()).toHaveLength(0);
  });
});

describe("campaign events use the campaign title", () => {
  beforeEach(() => supabaseMock.reset());

  it("carries title alongside brand on upcoming events", async () => {
    supabaseMock.setResult("profiles", { data: { id: "user-1", agency_id: "agency-1" } });
    supabaseMock.setResult("campaigns", {
      data: [
        {
          id: "c1",
          title: "Zara Spring",
          brand: "Zara",
          campaign_status: "pending",
          launch_date: "2999-01-01",
          live_date: null,
          creators: { name: "Ana", email: null },
        },
      ],
    });

    const { result } = renderHook(() => useUpcomingCampaignEvents(), { wrapper });

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(result.current.data?.[0]).toMatchObject({ title: "Zara Spring", brand: "Zara", type: "launch" });
  });
});

// Campaign writes can create brands (the brand trigger) and change a brand's
// campaign count and live campaigns, so the brand list must refresh (#58).
describe("campaign mutations refresh the brand list", () => {
  beforeEach(() => supabaseMock.reset());

  const cases: Array<[string, () => { mutateAsync: (args: never) => Promise<unknown> }, unknown]> = [
    ["useCreateCampaign", useCreateCampaign, { creator_id: "cr1", brand: "Zara", title: "Zara" }],
    ["useUpdateCampaign", useUpdateCampaign, { id: "c1", updates: { title: "Zara Spring" } }],
    ["useDeleteCampaign", useDeleteCampaign, "c1"],
    ["useSyncCampaignsFromXero", useSyncCampaignsFromXero, {}],
  ];

  it.each(cases)("%s invalidates brands", async (_name, useMutationHook, args) => {
    supabaseMock.setResult("campaigns", { data: { id: "c1", creator_id: "cr1", title: "Zara" } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(useMutationHook, {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await act(() => result.current.mutateAsync(args as never));

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(["brands"]);
  });
});
