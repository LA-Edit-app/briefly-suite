import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Brands from "./Brands";

const createMutateAsync = vi.fn();
const mergeMutateAsync = vi.fn();
const navigate = vi.fn();

const lumiere = {
  id: "b-lum",
  agency_id: "a1",
  name: "Lumière Skin",
  contact_name: "Aoife Byrne",
  contact_title: "Marketing Manager",
  email: "aoife@lumiere.ie",
  phone: "0871234567",
  campaignCount: 2,
  liveCampaigns: [{ id: "c1", title: "TK MAX Christmas 26", creatorId: "cr1", creatorName: "Lauren Arthurs" }],
};
const kelp = {
  id: "b-kelp",
  agency_id: "a1",
  name: "Kelp & Co.",
  contact_name: null,
  contact_title: null,
  email: null,
  phone: null,
  campaignCount: 0,
  liveCampaigns: [],
};

const state = { brands: [lumiere, kelp] as unknown[], role: "admin" as string | null | undefined };

vi.mock("@/hooks/useBrands", () => ({
  useBrands: () => ({ data: state.brands, isLoading: false, error: null }),
  useCreateBrand: () => ({ mutateAsync: createMutateAsync, isPending: false }),
  useUpdateBrand: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteBrand: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMergeBrands: () => ({ mutateAsync: mergeMutateAsync, isPending: false }),
}));
vi.mock("@/hooks/useAgencyMembers", () => ({
  useCurrentUserRole: () => ({ data: state.role }),
}));
vi.mock("@/components/layout/DashboardLayout", () => ({
  DashboardLayout: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("react-router-dom", async (orig) => ({
  ...(await orig<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
}));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  createMutateAsync.mockReset();
  mergeMutateAsync.mockReset();
  navigate.mockReset();
  state.brands = [lumiere, kelp];
  state.role = "admin";
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <Brands />
    </MemoryRouter>,
  );

describe("Brands page", () => {
  it("renders the directory", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { name: "Brands" })).toHaveLength(1);
    expect(screen.getByText("Lumière Skin")).toBeInTheDocument();
    expect(screen.getByText("Kelp & Co.")).toBeInTheDocument();
    expect(screen.getByText("Marketing Manager")).toBeInTheDocument();
    expect(screen.getByText("TK MAX Christmas 26 · Lauren Arthurs")).toBeInTheDocument();
    expect(screen.getByText("No live campaigns")).toBeInTheDocument();
  });

  it("navigates to the tracker from a live campaign chip", () => {
    renderPage();
    fireEvent.click(screen.getByText("TK MAX Christmas 26 · Lauren Arthurs"));
    expect(navigate).toHaveBeenCalledWith("/campaign-tracker", {
      state: { campaignId: "c1", creatorId: "cr1" },
    });
  });

  it("edit dialog blocks delete for a used brand and allows it for an unused one", () => {
    renderPage();
    fireEvent.click(screen.getByText("Lumière Skin"));
    expect(screen.getByRole("button", { name: "Delete brand" })).toBeDisabled();
    expect(
      screen.getByText("Used by 2 campaigns. Use Merge into… to move them to another brand."),
    ).toBeInTheDocument();
  });

  it("allows deleting an unused brand", () => {
    renderPage();
    fireEvent.click(screen.getByText("Kelp & Co."));
    expect(screen.getByRole("button", { name: "Delete brand" })).toBeEnabled();
  });

  it("shows the duplicate-name error when adding", async () => {
    createMutateAsync.mockRejectedValue({ code: "23505" });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "+ Add brand" }));
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "tk max" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText('A brand called "tk max" already exists.')).toBeInTheDocument();
  });

  it("rejects the placeholder name without saving", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "+ Add brand" }));
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Untitled campaign" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose a real brand name.")).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it("merges a brand into another", async () => {
    mergeMutateAsync.mockResolvedValue(2);
    renderPage();
    fireEvent.click(screen.getByText("Lumière Skin"));
    fireEvent.click(screen.getByRole("button", { name: "Merge into…" }));
    const mergeDialog = await screen.findByRole("dialog", { name: /Merge/ });
    expect(within(mergeDialog).queryByText("Lumière Skin")).toBeNull();
    fireEvent.click(within(mergeDialog).getByText("Kelp & Co."));
    expect(
      within(mergeDialog).getByText("Move 2 campaigns from Lumière Skin to Kelp & Co. and delete Lumière Skin? This can't be undone."),
    ).toBeInTheDocument();
    fireEvent.click(within(mergeDialog).getByRole("button", { name: "Merge" }));
    await waitFor(() =>
      expect(mergeMutateAsync).toHaveBeenCalledWith({ sourceId: "b-lum", targetId: "b-kelp" }),
    );
  });

  it("exposes the brand name as a focusable native button that opens the edit dialog", async () => {
    // user-event is not installed; a native <button> gets Enter/Space activation from the browser.
    renderPage();
    const btn = screen.getByRole("button", { name: "Kelp & Co." });
    expect(btn.tagName).toBe("BUTTON");
    expect(screen.getByRole("button", { name: "TK MAX Christmas 26 · Lauren Arthurs" })).toBeInTheDocument();
    btn.focus();
    expect(btn).toHaveFocus();
    fireEvent.click(btn);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("is read-only while the role is loading", () => {
    state.role = undefined;
    renderPage();
    expect(screen.queryByRole("button", { name: "+ Add brand" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kelp & Co." })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Kelp & Co."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is read-only for creators", () => {
    state.role = "creator";
    renderPage();
    expect(screen.queryByRole("button", { name: "+ Add brand" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Lumière Skin"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the empty state", () => {
    state.brands = [];
    renderPage();
    expect(
      screen.getByText("No brands yet. Add your first brand, or they'll be created when you add campaigns."),
    ).toBeInTheDocument();
  });
});
