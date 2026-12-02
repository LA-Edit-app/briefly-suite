import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CreateCampaignDialog } from "./CreateCampaignDialog";
import { DEFAULT_COLUMNS } from "@/hooks/useColumnSchemas";
import { toast } from "sonner";

// Importing useColumnSchemas loads the real Supabase client, which needs env vars that CI does not set.
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

const mutateAsync = vi.fn();
vi.mock("@/hooks/useCampaigns", () => ({
  useCreateCampaign: () => ({ mutateAsync, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/brands/BrandSelect", () => ({
  BrandSelect: ({ onChange }: { onChange: (id: string, name: string) => void }) => (
    <button type="button" onClick={() => onChange("b1", "Zara")}>
      pick brand
    </button>
  ),
}));

const creators = [
  { id: "c1", name: "Ann", handle: "@ann", avatar: "", platforms: [] },
] as never;

function renderDialog(activeColumns = DEFAULT_COLUMNS.filter((c) => c.key === "title" || c.key === "brand")) {
  render(
    <CreateCampaignDialog
      open
      onOpenChange={() => {}}
      creators={creators}
      activeColumns={activeColumns}
      preselectedCreatorId="c1"
    />,
  );
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Create Campaign" }));

describe("CreateCampaignDialog", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue({});
    vi.mocked(toast.error).mockClear();
  });

  it("requires a title first", () => {
    renderDialog();
    submit();
    expect(toast.error).toHaveBeenCalledWith("Title is required");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("requires a brand once there is a title", () => {
    renderDialog();
    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: "Zara Spring" } });
    submit();
    expect(toast.error).toHaveBeenCalledWith("Brand is required");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("sends title and brand_id, not brand text", async () => {
    renderDialog();
    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: " Zara Spring " } });
    fireEvent.click(screen.getByText("pick brand"));
    submit();
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    const arg = mutateAsync.mock.calls[0][0];
    expect(arg).toEqual(expect.objectContaining({ title: "Zara Spring", brand_id: "b1" }));
    expect(arg).not.toHaveProperty("brand");
  });

  it.each([
    ["has no Title column", DEFAULT_COLUMNS.filter((c) => c.key === "brand")],
    ["has neither Title nor Brand", DEFAULT_COLUMNS.filter((c) => c.key === "shot")],
  ])("still shows Title and Brand when the schema %s", async (_case, activeColumns) => {
    renderDialog(activeColumns);
    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: "Zara Spring" } });
    fireEvent.click(screen.getByText("pick brand"));
    submit();
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0][0]).toEqual(expect.objectContaining({ title: "Zara Spring", brand_id: "b1" }));
  });
});
