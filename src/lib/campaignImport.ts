import type { Database, Json } from "@/integrations/supabase/types";
import { SYSTEM_COLUMN_KEYS } from "@/hooks/useColumnSchemas";
import type { ColumnDefinition } from "@/hooks/useColumnSchemas";
import { isPlaceholderBrand } from "@/lib/brands";

export type CampaignInsertInput = Omit<
  Database["public"]["Tables"]["campaigns"]["Insert"],
  "creator_id"
>;

export type ImportRowResult =
  | { kind: "insert"; values: CampaignInsertInput }
  | { kind: "skip"; reason: "no brand" };

export const IMPORT_TEMPLATE_HEADERS = ["Title"] as const;

const normalizeCampaignStatus = (value: string): "pending" | "active" | "completed" => {
  const normalized = value.trim().toLowerCase();
  if (normalized === "active") return "active";
  if (normalized === "completed") return "completed";
  return "pending";
};

/**
 * Maps one spreadsheet row to a campaign insert. Brand is sent as text only:
 * the database trigger finds or creates the brand and sets brand_id.
 */
export function parseImportRow(
  row: Record<string, unknown>,
  activeColumns: ColumnDefinition[],
): ImportRowResult {
  const labelToKey: Record<string, string> = {};
  for (const col of activeColumns) labelToKey[col.label.toLowerCase()] = col.key;

  const getField = (...labels: string[]): string => {
    for (const label of labels) {
      const v = row[label] ?? row[label.toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
      const colKey = labelToKey[label.toLowerCase()];
      if (colKey) {
        const v2 = row[colKey];
        if (v2 !== undefined && v2 !== null && String(v2).trim() !== "") return String(v2).trim();
      }
    }
    return "";
  };

  const brand = getField("Brand", "brand");
  if (isPlaceholderBrand(brand)) return { kind: "skip", reason: "no brand" };

  const status = normalizeCampaignStatus(getField("Status", "status", "Complete", "complete") || "Pending");

  const customFields: Record<string, unknown> = {};
  for (const col of activeColumns) {
    if (SYSTEM_COLUMN_KEYS.has(col.key)) continue;
    const val = getField(col.label, col.key);
    if (val !== "") {
      customFields[col.key] =
        col.type === "number" || col.type === "currency" ? parseFloat(val) || null : val;
    }
  }

  const values: CampaignInsertInput = {
    brand,
    title: getField("Title", "title") || brand,
    launch_date: getField("Launch Date", "launchDate") || null,
    activity: getField("Activity", "activity") || null,
    live_date: getField("Live Date", "liveDate") || null,
    ag_price: parseFloat(getField("AG Price", "agPrice")) || null,
    creator_fee: parseFloat(getField("Creator Fee", "creatorFee")) || null,
    shot: getField("Shot", "shot") || null,
    complete: status === "completed",
    campaign_status: status,
    completion_status:
      getField("Detail Status", "detailStatus", "Secondary Status").toLowerCase() === "awaiting details"
        ? "awaiting_details"
        : null,
    invoice_no: getField("Invoice No", "invoiceNo") || null,
    paid_date: getField("Paid", "Paid Date", "paid") || null,
    includes_vat: getField("Includes VAT", "includesVat") || null,
    currency: getField("Currency", "currency") || "GBP",
    brand_pos: getField("Brand POs", "Brand PO", "brandPOs") || null,
    payment_terms: getField("Payment Terms", "paymentTerms") || null,
    notes: getField("Notes", "notes") || null,
  };
  if (Object.keys(customFields).length > 0) values.custom_fields = customFields as Json;

  return { kind: "insert", values };
}
