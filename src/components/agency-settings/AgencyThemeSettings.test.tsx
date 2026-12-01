import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
const MINE: ThemeColors = { ...ENHANCE, primary: "#0F766E", selected_nav: "#CCFBF1" };

const builtIn = (o: Partial<BrandTheme>): BrandTheme => ({
  id: "x",
  name: "x",
  description: null,
  colors: ENHANCE,
  is_default: false,
  is_active: true,
  sort_order: 0,
  agency_id: null,
  ...o,
});
const THEMES: BrandTheme[] = [
  builtIn({ id: "d", name: "Default Violet", colors: FALLBACK_THEME_COLORS, is_default: true }),
  builtIn({ id: "e", name: "Enhance Management", sort_order: 10 }),
  builtIn({ id: "r", name: "Old Theme", is_active: false, sort_order: 20 }),
  builtIn({ id: "o", name: "My theme", colors: MINE, agency_id: "a1" }),
];

const mocks = vi.hoisted(() => ({
  previewTheme: vi.fn(),
  update: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  savedColors: null as unknown,
  appliedColors: null as unknown,
}));

vi.mock("@/hooks/useBrandThemes", () => ({
  useBrandThemes: () => ({ data: THEMES, isPending: false }),
  useUpdateAgencyTheme: () => ({ mutateAsync: mocks.update, isPending: false }),
  useSaveAgencyTheme: () => ({ mutateAsync: mocks.save, isPending: false }),
  useDeleteAgencyTheme: () => ({ mutateAsync: mocks.remove, isPending: false }),
}));
vi.mock("@/context/BrandThemeContext", () => ({
  useBrandTheme: () => ({
    previewTheme: mocks.previewTheme,
    savedColors: mocks.savedColors,
    appliedColors: mocks.appliedColors ?? mocks.savedColors,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const agency = (theme_id: string | null = null) => ({ id: "a1", theme_id });
const chip = (name: string) => screen.getByRole("button", { name });
const save = () => screen.getByRole("button", { name: "Save theme" });

describe("AgencyThemeSettings (#48)", () => {
  beforeEach(() => {
    mocks.previewTheme.mockReset();
    mocks.update.mockReset().mockResolvedValue(undefined);
    mocks.save.mockReset().mockResolvedValue("new-id");
    mocks.remove.mockReset().mockResolvedValue(undefined);
    mocks.savedColors = FALLBACK_THEME_COLORS;
    mocks.appliedColors = null;
  });

  it("lists built-in themes, the agency's own themes and New theme, but not unused retired ones", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(chip("Default Violet")).toBeInTheDocument();
    expect(chip("Enhance Management")).toBeInTheDocument();
    expect(chip("My theme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New theme" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Old Theme" })).toBeNull();
  });

  it("offers edit and delete only on the agency's own themes", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(screen.getByRole("button", { name: "Edit My theme" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete My theme" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Enhance Management" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete Default Violet" })).toBeNull();
  });

  it("selects the agency's theme, or the default when it has none", () => {
    const { unmount } = render(<AgencyThemeSettings agency={agency("o")} />);
    expect(chip("My theme")).toHaveAttribute("aria-pressed", "true");
    unmount();
    render(<AgencyThemeSettings agency={agency()} />);
    expect(chip("Default Violet")).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps Save disabled until something changes", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    expect(save()).toBeDisabled();
  });

  it("previews and saves a picked theme", async () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(chip("Enhance Management"));
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(ENHANCE);

    await act(async () => fireEvent.click(save()));

    expect(mocks.update).toHaveBeenCalledWith({ agencyId: "a1", themeId: "e" });
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("creates a new theme from the colours on screen, needing a name, and switches to it", async () => {
    mocks.previewTheme.mockImplementation((colors: unknown) => {
      mocks.appliedColors = colors;
    });
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(chip("Enhance Management"));
    fireEvent.click(screen.getByRole("button", { name: "New theme" }));

    expect(screen.getByLabelText("Primary buttons and accents hex")).toHaveValue("#C99520");
    expect(save()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "  Summer " } });
    await act(async () => fireEvent.click(save()));

    expect(mocks.save).toHaveBeenCalledWith({ agencyId: "a1", name: "Summer", colors: ENHANCE });
    expect(mocks.update).toHaveBeenCalledWith({ agencyId: "a1", themeId: "new-id" });
  });

  it("edits one of the agency's own themes", async () => {
    mocks.save.mockResolvedValue("o");
    render(<AgencyThemeSettings agency={agency("o")} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit My theme" }));

    expect(screen.getByLabelText("Theme name")).toHaveValue("My theme");
    fireEvent.change(screen.getByLabelText("Borders hex"), { target: { value: "#DDDDDD" } });
    await act(async () => fireEvent.click(save()));

    expect(mocks.save).toHaveBeenCalledWith({
      id: "o",
      agencyId: "a1",
      name: "My theme",
      colors: { ...MINE, border: "#DDDDDD" },
    });
  });

  it("does not save while a colour is invalid", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(screen.getByRole("button", { name: "New theme" }));
    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "Summer" } });
    fireEvent.change(screen.getByLabelText("Borders hex"), { target: { value: "#12" } });
    expect(save()).toBeDisabled();
  });

  it("asks before deleting a theme, and deletes it on confirm", async () => {
    render(<AgencyThemeSettings agency={agency("o")} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete My theme" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete My theme?");
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Delete" })));

    expect(mocks.remove).toHaveBeenCalledWith({ id: "o" });
  });

  it("does nothing when the delete is cancelled", () => {
    render(<AgencyThemeSettings agency={agency("o")} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete My theme" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("Reset goes back to the saved theme", () => {
    render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(chip("Enhance Management"));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(null);
    expect(chip("Default Violet")).toHaveAttribute("aria-pressed", "true");
  });

  it("drops the preview when leaving the page", () => {
    const { unmount } = render(<AgencyThemeSettings agency={agency()} />);
    fireEvent.click(chip("Enhance Management"));
    unmount();
    expect(mocks.previewTheme).toHaveBeenLastCalledWith(null);
  });
});
