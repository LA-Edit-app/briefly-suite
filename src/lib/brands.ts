import { errorMessage } from "@/lib/errors";

const PLACEHOLDER_BRAND = "untitled campaign";

/** The form brand names are matched on (case and surrounding spaces ignored). */
export function normalizeBrandName(name: string): string {
  return name.trim().toLowerCase();
}

/** True for a brand that has no real name yet: blank, or the "Untitled campaign" placeholder. */
export function isPlaceholderBrand(name: string | null | undefined): boolean {
  const normalized = normalizeBrandName(name ?? "");
  return normalized === "" || normalized === PLACEHOLDER_BRAND;
}

export const PLACEHOLDER_BRAND_MESSAGE = "Choose a real brand name.";
export const BRAND_IN_USE_MESSAGE =
  "This brand is still used by campaigns. Use Merge into… to move them to another brand.";

export function brandNameTakenMessage(name: string): string {
  return `A brand called "${name.trim()}" already exists.`;
}

/** Friendly text for a failed create, rename or delete of a brand (#58). */
export function brandNameError(error: unknown, name: string): string {
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  const message = errorMessage(error);
  if (code === "23505" || message.includes("brands_agency_name_unique")) return brandNameTakenMessage(name);
  if (code === "23503") return BRAND_IN_USE_MESSAGE;
  if (code === "23514" || message.includes("brands_name_not_placeholder")) return PLACEHOLDER_BRAND_MESSAGE;
  return message;
}

export function campaignsCountLabel(n: number): string {
  return n === 1 ? "1 campaign" : `${n} campaigns`;
}

/** A live campaign's label: its title, followed by the creator when there is one. */
export function liveCampaignLabel(title: string, creatorName: string | null): string {
  return creatorName ? `${title} · ${creatorName}` : title;
}
