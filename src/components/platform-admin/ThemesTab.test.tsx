import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_THEME_COLORS, type BrandTheme, type ThemeColors } from "@/lib/theme";
import { ThemesTab } from "./ThemesTab";

const ENHANCE: ThemeColors = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};
const THEMES: BrandTheme[] = [
  { id: "d", name: "LA Edit Violet", description: "Original", colors: FALLBACK_THEME_COLORS, is_default: true, is_active: true, sort_order: 0 },
  { id: "e", name: "Enhance Management", description: "Navy and gold", colors: ENHANCE, is_default: false, is_active: true, sort_order: 10 },
  { id: "r", name: "Old Theme", description: null, colors: ENHANCE, is_default: false, is_active: false, sort_order: 20 },
];

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  setDefault: vi.fn(),
  setActive: vi.fn(),
}));

vi.mock("@/hooks/useBrandThemes", () => ({
  useBrandThemes: () => ({ data: THEMES, isPending: false }),
  useBrandThemeUsage: () => ({ data: { e: 2, d: 1 } }),
  useSaveBrandTheme: () => ({ mutate: mocks.save, isPending: false }),
  useSetDefaultBrandTheme: () => ({ mutate: mocks.setDefault, isPending: false }),
  useSetBrandThemeActive: () => ({ mutate: mocks.setActive, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const row = (name: string) => screen.getByText(name).closest("[data-theme-row]") as HTMLElement;

describe("ThemesTab (#48)", () => {
  beforeEach(() => {
    mocks.save.mockReset();
    mocks.setDefault.mockReset();
    mocks.setActive.mockReset();
  });

  it("lists every theme with its usage and status", () => {
    render(<ThemesTab />);
    expect(within(row("Enhance Management")).getByText("Used by 2 agencies")).toBeInTheDocument();
    expect(within(row("LA Edit Violet")).getByText("Used by 1 agency")).toBeInTheDocument();
    expect(within(row("Old Theme")).getByText("Used by 0 agencies")).toBeInTheDocument();
    expect(within(row("LA Edit Violet")).getByText("Default")).toBeInTheDocument();
    expect(within(row("Old Theme")).getByText("Retired")).toBeInTheDocument();
  });

  it("does not offer to retire or re-default the default theme", () => {
    render(<ThemesTab />);
    const def = row("LA Edit Violet");
    expect(within(def).queryByRole("button", { name: "Retire" })).toBeNull();
    expect(within(def).queryByRole("button", { name: "Make default" })).toBeNull();
  });

  it("makes a theme the default", () => {
    render(<ThemesTab />);
    fireEvent.click(within(row("Enhance Management")).getByRole("button", { name: "Make default" }));
    expect(mocks.setDefault).toHaveBeenCalledWith({ id: "e" }, expect.anything());
  });

  it("retires and restores themes", () => {
    render(<ThemesTab />);
    fireEvent.click(within(row("Enhance Management")).getByRole("button", { name: "Retire" }));
    expect(mocks.setActive).toHaveBeenCalledWith({ id: "e", is_active: false }, expect.anything());
    fireEvent.click(within(row("Old Theme")).getByRole("button", { name: "Restore" }));
    expect(mocks.setActive).toHaveBeenCalledWith({ id: "r", is_active: true }, expect.anything());
  });

  it("keeps Save disabled for a new theme without a name", () => {
    render(<ThemesTab />);
    fireEvent.click(screen.getByRole("button", { name: "New theme" }));
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "   " } });
    expect(save).toBeDisabled();
  });

  it("creates a theme starting from the default colours", () => {
    render(<ThemesTab />);
    fireEvent.click(screen.getByRole("button", { name: "New theme" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Sunrise " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mocks.save).toHaveBeenCalledWith(
      { name: "Sunrise", description: null, colors: FALLBACK_THEME_COLORS, sort_order: 0 },
      expect.anything(),
    );
  });

  it("edits an existing theme", () => {
    render(<ThemesTab />);
    fireEvent.click(within(row("Enhance Management")).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Borders hex"), { target: { value: "#DDDDDD" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mocks.save).toHaveBeenCalledWith(
      { id: "e", name: "Enhance Management", description: "Navy and gold", colors: { ...ENHANCE, border: "#DDDDDD" }, sort_order: 10 },
      expect.anything(),
    );
  });
});
