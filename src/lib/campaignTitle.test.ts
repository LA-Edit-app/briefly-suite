import { describe, it, expect } from "vitest";
import { validateCampaignTitle } from "./campaignTitle";

describe("validateCampaignTitle", () => {
  it("rejects blank titles", () => {
    expect(validateCampaignTitle("  ")).toBe("Title is required");
    expect(validateCampaignTitle("")).toBe("Title is required");
    expect(validateCampaignTitle(null)).toBe("Title is required");
    expect(validateCampaignTitle(undefined)).toBe("Title is required");
  });
  it("accepts a real title", () => {
    expect(validateCampaignTitle("TK MAX Christmas 26")).toBeNull();
  });
});
