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
  const labelOf = new Map(activeColumns.map((col) => [col.key, col.label]));

  const getField = (...headers: string[]): string => {
    for (const header of headers) {
      const v = row[header] ?? row[header.toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
    return "";
  };

  // A system column is read from the header the template wrote for it (the
  // agency's label for that column, which may be renamed), then the fixed names.
  const systemField = (key: string, ...fixedHeaders: string[]): string => {
    const label = labelOf.get(key);
    return getField(...(label ? [label] : []), ...fixedHeaders);
  };

  const brand = systemField("brand", "Brand", "brand");
  if (isPlaceholderBrand(brand)) return { kind: "skip", reason: "no brand" };

  const status = normalizeCampaignStatus(systemField("complete", "Status", "status", "Complete", "complete") || "Pending");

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
    title: systemField("title", "Title", "title") || brand,
    launch_date: systemField("launchDate", "Launch Date", "launchDate") || null,
    activity: systemField("activity", "Activity", "activity") || null,
    live_date: systemField("liveDate", "Live Date", "liveDate") || null,
    ag_price: parseFloat(systemField("agPrice", "AG Price", "agPrice")) || null,
    creator_fee: parseFloat(systemField("creatorFee", "Creator Fee", "creatorFee")) || null,
    shot: systemField("shot", "Shot", "shot") || null,
    complete: status === "completed",
    campaign_status: status,
    completion_status:
      systemField("detailStatus", "Detail Status", "detailStatus", "Secondary Status").toLowerCase() === "awaiting details"
        ? "awaiting_details"
        : null,
    invoice_no: systemField("invoiceNo", "Invoice No", "invoiceNo") || null,
    paid_date: systemField("paid", "Paid", "Paid Date", "paid") || null,
    includes_vat: systemField("includesVat", "Includes VAT", "includesVat") || null,
    currency: systemField("currency", "Currency", "currency") || "GBP",
    brand_pos: systemField("brandPOs", "Brand POs", "Brand PO", "brandPOs") || null,
    payment_terms: systemField("paymentTerms", "Payment Terms", "paymentTerms") || null,
    notes: getField("Notes", "notes") || null,
  };
  if (Object.keys(customFields).length > 0) values.custom_fields = customFields as Json;

  return { kind: "insert", values };
}
