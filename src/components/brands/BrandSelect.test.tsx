import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BrandSelect } from "./BrandSelect";

const mutateAsync = vi.fn();
const brands = [
  { id: "b1", name: "Boots", campaignCount: 0, liveCampaigns: [] },
  { id: "b2", name: "Brown Thomas", campaignCount: 0, liveCampaigns: [] },
  { id: "z1", name: "Zara", campaignCount: 0, liveCampaigns: [] },
];

vi.mock("@/hooks/useBrands", () => ({
  useBrands: () => ({ data: brands }),
  useCreateBrand: () => ({ mutateAsync }),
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
});
