import { describe, expect, it } from "vitest";
import {
  brandNameError,
  brandNameTakenMessage,
  campaignsCountLabel,
  isPlaceholderBrand,
  liveCampaignLabel,
  normalizeBrandName,
} from "./brands";

describe("brand helpers (#58)", () => {
  it("normalizes brand names for matching", () => {
    expect(normalizeBrandName("  TK Max ")).toBe("tk max");
  });

  it("treats blank and 'Untitled campaign' as placeholders", () => {
    expect(isPlaceholderBrand(" Untitled campaign ")).toBe(true);
    expect(isPlaceholderBrand("")).toBe(true);
    expect(isPlaceholderBrand(null)).toBe(true);
    expect(isPlaceholderBrand("Untitled Co")).toBe(false);
  });

  it("explains a duplicate brand name using the trimmed name", () => {
    expect(brandNameTakenMessage(" TK MAX ")).toBe('A brand called "TK MAX" already exists.');
    expect(brandNameError({ code: "23505", message: "x" }, " TK MAX ")).toBe('A brand called "TK MAX" already exists.');
    expect(
      brandNameError(new Error('duplicate key value violates unique constraint "brands_agency_name_unique"'), "Zara"),
    ).toBe('A brand called "Zara" already exists.');
  });

  it("explains deleting a brand still used by campaigns", () => {
    expect(brandNameError({ code: "23503", message: "fk" }, "Zara")).toBe(
      "This brand is still used by campaigns. Use Merge into… to move them to another brand.",
    );
  });

  it("explains the placeholder-name check", () => {
    expect(brandNameError({ code: "23514", message: "x" }, "untitled campaign")).toBe("Choose a real brand name.");
    expect(
      brandNameError(new Error('new row violates check constraint "brands_name_not_placeholder"'), "x"),
    ).toBe("Choose a real brand name.");
  });

  it("passes other brand errors through", () => {
    expect(brandNameError(new Error("permission denied"), "Zara")).toBe("permission denied");
  });

  it("labels campaign counts", () => {
    expect(campaignsCountLabel(1)).toBe("1 campaign");
    expect(campaignsCountLabel(3)).toBe("3 campaigns");
  });

  it("labels a live campaign with its creator", () => {
    expect(liveCampaignLabel("TK MAX Christmas 26", "Lauren Arthurs")).toBe("TK MAX Christmas 26 · Lauren Arthurs");
    expect(liveCampaignLabel("TK MAX Christmas 26", null)).toBe("TK MAX Christmas 26");
  });
});
