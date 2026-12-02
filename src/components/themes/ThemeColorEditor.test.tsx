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

  it("warns when text would be hard to read, using the labels on screen", () => {
    render(<ThemeColorEditor value={{ ...ENHANCE, text: "#EEEEEE" }} onChange={vi.fn()} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Primary text and icons on Background may be hard to read");
    expect(status).toHaveTextContent("Primary text and icons on Cards may be hard to read");
    expect(status).not.toHaveTextContent("text/background");
  });

  it("names the button colour in the button-text warning", () => {
    // Mid grey: neither white nor dark text reads well on it.
    render(<ThemeColorEditor value={{ ...ENHANCE, primary: "#777777", text: "#555555" }} onChange={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Button text on Primary buttons and accents may be hard to read");
  });

  it("explains an invalid hex value next to the field", () => {
    render(<ThemeColorEditor value={ENHANCE} onChange={vi.fn()} />);
    const field = screen.getByLabelText("Primary buttons and accents hex");

    fireEvent.change(field, { target: { value: "#12" } });

    const message = screen.getByText("Use a 6-digit hex colour, like #C99520");
    expect(field).toHaveAttribute("aria-describedby", message.id);
  });

  it("removes the message once the value is valid", () => {
    render(<ThemeColorEditor value={ENHANCE} onChange={vi.fn()} />);
    const field = screen.getByLabelText("Primary buttons and accents hex");

    fireEvent.change(field, { target: { value: "#12" } });
    fireEvent.change(field, { target: { value: "#C99521" } });

    expect(screen.queryByText("Use a 6-digit hex colour, like #C99520")).toBeNull();
    expect(field).not.toHaveAttribute("aria-describedby");
  });

  it("shows no warning for a readable theme", () => {
    render(<ThemeColorEditor value={ENHANCE} onChange={vi.fn()} />);
    expect(screen.queryByText(/hard to read/)).toBeNull();
  });
});
