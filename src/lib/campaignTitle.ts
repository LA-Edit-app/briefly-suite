export const TITLE_REQUIRED_MESSAGE = "Title is required";

/** Returns an error message for a blank campaign title, otherwise null. */
export function validateCampaignTitle(value: string | null | undefined): string | null {
  return (value ?? "").trim() === "" ? TITLE_REQUIRED_MESSAGE : null;
}
