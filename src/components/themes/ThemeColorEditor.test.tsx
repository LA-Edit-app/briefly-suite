import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ThemeColors } from "@/lib/theme";
import { ThemeColorEditor } from "./ThemeColorEditor";

const ENHANCE: ThemeColors = {
  text: "#101D33",
  primary: "#C99520",
  selected_nav: "#F5E7C7",
  background: "#FAFAF8",
  card: "#FFFFFF",
  border: "#E5E5E5",
};

describe("ThemeColorEditor (#48)", () => {
  it("renders all 6 elements with their labels", () => {
    render(<ThemeColorEditor value={ENHANCE} onChange={vi.fn()} />);
    for (const label of [
      "Primary text and icons",
      "Primary buttons and accents",
      "Selected navigation",
      "Background",
      "Cards",
      "Borders",
    ]) {
      expect(screen.getByLabelText(`${label} hex`)).toBeInTheDocument();
      expect(screen.getByLabelText(`${label} colour`)).toBeInTheDocument();
    }
  });

  it("normalises a typed hex value and reports it as valid", () => {
    const onChange = vi.fn();
    render(<ThemeColorEditor value={ENHANCE} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Primary buttons and accents hex"), { target: { value: "#c99521" } });

    expect(onChange).toHaveBeenLastCalledWith({ ...ENHANCE, primary: "#C99521" }, true);
  });

  it("reports invalid hex without changing the colours", () => {
    const onChange = vi.fn();
    render(<ThemeColorEditor value={ENHANCE} onChange={onChange} />);
    const field = screen.getByLabelText("Primary buttons and accents hex");

    fireEvent.change(field, { target: { value: "#12" } });

    expect(onChange).toHaveBeenLastCalledWith(ENHANCE, false);
    expect(field).toHaveAttribute("aria-invalid", "true");
  });

  it("updates from the colour picker", () => {
    const onChange = vi.fn();
    render(<ThemeColorEditor value={ENHANCE} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Borders colour"), { target: { value: "#dddddd" } });

    expect(onChange).toHaveBeenLastCalledWith({ ...ENHANCE, border: "#DDDDDD" }, true);
  });

  it("warns when text would be hard to read", () => {
    render(<ThemeColorEditor value={{ ...ENHANCE, text: "#EEEEEE" }} onChange={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("text/background");
  });

  it("shows no warning for a readable theme", () => {
    render(<ThemeColorEditor value={ENHANCE} onChange={vi.fn()} />);
    expect(screen.queryByText(/hard to read/)).toBeNull();
  });
});
