import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CampaignDetailModal } from "./CampaignDetailModal";
import { DEFAULT_COLUMNS } from "@/hooks/useColumnSchemas";
import type { CampaignData } from "@/data/campaignTrackerData";

vi.mock("@/hooks/useCampaigns", () => ({
  useUpdateCampaign: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useDatabase", () => ({
  useProfile: () => ({ data: { id: "u1", full_name: "Ann" } }),
  useAgencyId: () => ({ data: "agency-1" }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/brands/BrandSelect", () => ({
  BrandSelect: ({ canCreate }: { canCreate: boolean }) => (
    <div data-testid="brand-select">{canCreate ? "can create" : "pick only"}</div>
  ),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
});

const campaign: CampaignData = {
  id: "c1",
  creatorId: "cr1",
  title: "Zara Spring",
  brandId: "b1",
  brand: "Zara",
  launchDate: "",
  activity: "",
  liveDate: "",
  agPrice: null,
  creatorFee: null,
  shot: "",
  complete: "Pending",
  invoiceNo: "",
  paid: "",
  includesVat: "",
  currency: "GBP",
  brandPOs: "",
  paymentTerms: "",
  campaign_comments: [],
  campaign_attachments: [],
};
const creator = { id: "cr1", name: "Ann", handle: "@ann", avatar: "", platforms: [] } as never;

function renderModal(currentRole: string | null | undefined) {
  render(
    <CampaignDetailModal
      campaign={campaign}
      creator={creator}
      open
      onOpenChange={() => {}}
      onUpdateCampaign={() => {}}
      activeColumns={DEFAULT_COLUMNS}
      currentRole={currentRole}
    />,
  );
}

describe("CampaignDetailModal campaign fields by role (#58)", () => {
  it("lets admins edit fields and add brands", () => {
    renderModal("admin");
    expect(screen.getByTestId("brand-select")).toHaveTextContent("can create");
    expect(screen.getByPlaceholderText("Title")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("shows creators the campaign fields read-only, with no + Add and no Save", () => {
    renderModal("creator");
    expect(screen.queryByTestId("brand-select")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Title")).toBeDisabled();
    expect(screen.getByPlaceholderText("Shot")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("still lets creators add notes", () => {
    renderModal("creator");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Notes/ }));
    expect(screen.getByPlaceholderText("Add a note…")).toBeInTheDocument();
  });
});
