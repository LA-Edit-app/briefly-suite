import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BrandSelect } from "./BrandSelect";

const mutateAsync = vi.fn();
const brands = [
  { id: "b1", name: "Boots", campaignCount: 0, liveCampaigns: [] },
  { id: "b2", name: "Brown Thomas", campaignCount: 0, liveCampaigns: [] },
  { id: "z1", name: "Zara", campaignCount: 0, liveCampaigns: [] },
];

const state = { isLoading: false, isSuccess: true, isPending: false };
vi.mock("@/hooks/useBrands", () => ({
  useBrands: () => ({
    data: state.isLoading ? undefined : brands,
    isLoading: state.isLoading,
    isSuccess: state.isSuccess,
  }),
  useCreateBrand: () => ({ mutateAsync, isPending: state.isPending }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  mutateAsync.mockReset();
  Object.assign(state, { isLoading: false, isSuccess: true, isPending: false });
});

function open(canCreate = true, onChange = vi.fn()) {
  render(<BrandSelect value={null} onChange={onChange} canCreate={canCreate} />);
  fireEvent.click(screen.getByRole("combobox"));
  return onChange;
}

const type = (v: string) =>
  fireEvent.change(screen.getByPlaceholderText("Search brands"), { target: { value: v } });

describe("BrandSelect", () => {
  it("filters by substring", () => {
    open();
    type("bro");
    expect(screen.getByText("Brown Thomas")).toBeInTheDocument();
    expect(screen.queryByText("Boots")).not.toBeInTheDocument();
    expect(screen.queryByText("Zara")).not.toBeInTheDocument();
  });

  it("creates a brand then selects it", async () => {
    mutateAsync.mockResolvedValue({ id: "new1", name: "Lidl" });
    const onChange = open();
    type("Lidl");
    fireEvent.click(screen.getByText('+ Add "Lidl"'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("new1", "Lidl"));
    expect(mutateAsync).toHaveBeenCalledWith({ name: "Lidl" });
  });

  it("hides + Add on exact match ignoring case", () => {
    open();
    type("zara");
    expect(screen.queryByText(/\+ Add/)).not.toBeInTheDocument();
  });

  it("does not offer + Add for the placeholder name", () => {
    open();
    type(" Untitled Campaign ");
    expect(screen.queryByText(/\+ Add/)).not.toBeInTheDocument();
  });

  it("hides + Add when canCreate is false", () => {
    open(false);
    type("Lidl");
    expect(screen.queryByText(/\+ Add/)).not.toBeInTheDocument();
  });

  it("selects an existing brand", () => {
    const onChange = open();
    fireEvent.click(screen.getByText("Zara"));
    expect(onChange).toHaveBeenCalledWith("z1", "Zara");
  });

  it("does not create twice while pending", () => {
    state.isPending = true;
    open();
    type("Lidl");
    fireEvent.click(screen.getByText('+ Add "Lidl"'));
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("shows Loading... while loading, then Unknown brand or fallbackLabel", () => {
    state.isLoading = true;
    state.isSuccess = false;
    const { unmount } = render(<BrandSelect value="x" onChange={vi.fn()} canCreate />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Loading…");
    unmount();
    Object.assign(state, { isLoading: false, isSuccess: true });
    const r2 = render(<BrandSelect value="x" onChange={vi.fn()} canCreate />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Unknown brand");
    r2.unmount();
    render(<BrandSelect value="x" onChange={vi.fn()} canCreate fallbackLabel="Nike" />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Nike");
  });

  it("hides + Add while loading", () => {
    state.isLoading = true;
    state.isSuccess = false;
    open();
    type("Lidl");
    expect(screen.queryByText(/\+ Add/)).not.toBeInTheDocument();
  });
});
