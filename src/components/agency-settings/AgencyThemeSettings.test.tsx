import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_THEME_COLORS, type BrandTheme, type ThemeColors } from "@/lib/theme";
import { AgencyThemeSettings } from "./AgencyThemeSettings";

const ENHANCE: ThemeColors = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};
const THEMES: BrandTheme[] = [
  { id: "d", name: "LA Edit Violet", description: null, colors: FALLBACK_THEME_COLORS, is_default: true, is_active: true, sort_order: 0 },
  { id: "e", name: "Enhance Management", description: null, colors: ENHANCE, is_default: false, is_active: true, sort_order: 10 },
  { id: "r", name: "Old Theme", description: null, colors: ENHANCE, is_default: false, is_active: false, sort_order: 20 },
];

const mocks = vi.hoisted(() => ({
  previewTheme: vi.fn(),
  mutate: vi.fn(),
  savedColors: null as unknown,
  appliedColors: null as unknown,
}));

vi.mock("@/hooks/useBrandThemes", () => ({
  useBrandThemes: () => ({ data: THEMES, isPending: false }),
  useUpdateAgencyTheme: () => ({ mutate: mocks.mutate, isPending: false }),
}));
vi.mock("@/context/BrandThemeContext", () => ({
  useBrandTheme: () => ({
    previewTheme: mocks.previewTheme,
    savedColors: mocks.savedColors,
    appliedColors: mocks.appliedColors ?? mocks.savedColors,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const agency = (overrides: Partial<{ theme_id: string | null; custom_theme: unknown }> = {}) => ({
  id: "a1",
  theme_id: null,
  custom_theme: null,
  ...overrides,
});

const save = () => screen.getByRole("button", { name: "Save theme" });

describe("AgencyThemeSettings (#48)", () => {
  beforeEach(() => {
    mocks.previewTheme.mockReset();
    mocks.mutate.mockReset();
    mocks.savedColors = FALLBACK_THEME_COLORS;
    mocks.appliedColors = null;
  });

  it("starts Custom from the colours on screen, e.g. a previewed theme", () => {
    // Like the real provider: a preview changes the colours on screen.
    mocks.previewTheme.mockImplementation((colors: unknown) => {
      mocks.appliedColors = colors;
    });
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enhance Management/ }));
    fireEvent.click(screen.getByRole("button", { name: /Custom/ }));
    expect(screen.getByLabelText("Primary buttons and accents hex")).toHaveValue("#C99520");
  });

  it("lists active themes and Custom, but not retired ones the agency doesn't use", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(screen.getByRole("button", { name: /LA Edit Violet/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enhance Management/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Custom/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Old Theme/ })).toBeNull();
  });

  it("shows a retired theme the agency still uses, marked as retired", () => {
    render(<AgencyThemeSettings agency={agency({ theme_id: "r" })} />);
    const card = screen.getByRole("button", { name: /Old Theme/ });
    expect(card).toHaveTextContent("Retired");
    expect(card).toHaveAttribute("aria-pressed", "true");
  });

  it("selects the default theme when the agency has none", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(screen.getByRole("button", { name: /LA Edit Violet/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps Save disabled until something changes", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(save()).toBeDisabled();
  });

  it("previews a theme when it is picked", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enhance Management/ }));
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(ENHANCE);
  });

  it("saves a ready-made theme", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enhance Management/ }));
    fireEvent.click(save());
    expect(mocks.mutate).toHaveBeenCalledWith(
      { agencyId: "a1", themeId: "e", customTheme: null },
      expect.anything(),
    );
  });

  it("saves custom colours, starting from the applied theme", () => {
    mocks.savedColors = ENHANCE;
    render(<AgencyThemeSettings agency={agency({ theme_id: "e" })} />);
    fireEvent.click(screen.getByRole("button", { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText("Borders hex"), { target: { value: "#DDDDDD" } });
    fireEvent.click(save());
    expect(mocks.mutate).toHaveBeenCalledWith(
      { agencyId: "a1", themeId: null, customTheme: { ...ENHANCE, border: "#DDDDDD" } },
      expect.anything(),
    );
  });

  it("does not save while a custom colour is invalid", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText("Borders hex"), { target: { value: "#12" } });
    expect(save()).toBeDisabled();
  });

  it("Reset goes back to the saved theme", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enhance Management/ }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("button", { name: /LA Edit Violet/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("drops the preview when leaving the page", () => {
    const { unmount } = render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enhance Management/ }));
    unmount();
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(null);
  });
});
