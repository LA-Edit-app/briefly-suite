import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COLUMNS } from "@/hooks/useColumnSchemas";
import type { ColumnDefinition } from "@/hooks/useColumnSchemas";
import { IMPORT_TEMPLATE_HEADERS, parseImportRow } from "./campaignImport";

// Importing useColumnSchemas loads the real Supabase client, which needs env vars that CI does not set.
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

const columns = DEFAULT_COLUMNS;

describe("parseImportRow", () => {
  it("uses the Title column when given", () => {
    const r = parseImportRow({ Brand: "Zara", Title: "Zara Spring" }, columns);
    expect(r.kind).toBe("insert");
    if (r.kind === "insert") {
      expect(r.values.brand).toBe("Zara");
      expect(r.values.title).toBe("Zara Spring");
      expect(r.values).not.toHaveProperty("brand_id");
    }
  });

  it("defaults the title to the brand", () => {
    const r = parseImportRow({ Brand: "Zara" }, columns);
    expect(r.kind === "insert" && r.values.title).toBe("Zara");
  });

  it.each([[{ Brand: "  " }], [{}], [{ Brand: "untitled campaign" }]])(
    "skips rows without a real brand: %j",
    (row) => {
      expect(parseImportRow(row, columns)).toEqual({ kind: "skip", reason: "no brand" });
    },
  );

  it("keeps existing field mappings", () => {
    const r = parseImportRow(
      { Brand: "Zara", "AG Price": "100", Currency: "EUR", Status: "Active" },
      columns,
    );
    expect(r.kind).toBe("insert");
    if (r.kind === "insert") {
      expect(r.values.ag_price).toBe(100);
      expect(r.values.currency).toBe("EUR");
      expect(r.values.campaign_status).toBe("active");
    }
  });

  const relabel = (labels: Record<string, string>): ColumnDefinition[] =>
    columns.map((c) => (labels[c.key] ? { ...c, label: labels[c.key] } : c));

  it("reads a renamed Brand column by its label", () => {
    const r = parseImportRow({ Client: "Zara" }, relabel({ brand: "Client" }));
    expect(r.kind).toBe("insert");
    if (r.kind === "insert") {
      expect(r.values.brand).toBe("Zara");
      expect(r.values.title).toBe("Zara");
    }
  });

  it("reads a renamed Title column by its label", () => {
    const r = parseImportRow(
      { Title: "", "Campaign name": "Zara Spring", Brand: "Zara" },
      relabel({ title: "Campaign name" }),
    );
    expect(r.kind === "insert" && r.values.title).toBe("Zara Spring");
  });

  it("reads other renamed system columns by their labels", () => {
    const r = parseImportRow(
      { Brand: "Zara", State: "Active", Fee: "250", Money: "EUR" },
      relabel({ complete: "State", agPrice: "Fee", currency: "Money" }),
    );
    expect(r.kind).toBe("insert");
    if (r.kind === "insert") {
      expect(r.values.campaign_status).toBe("active");
      expect(r.values.ag_price).toBe(250);
      expect(r.values.currency).toBe("EUR");
    }
  });

  it("does not put Title in custom_fields but keeps custom columns", () => {
    const cols: ColumnDefinition[] = [
      ...columns,
      { key: "region", label: "Region", type: "text", order: 99, active: true },
    ];
    const r = parseImportRow({ Brand: "Zara", Title: "T", Region: "EU" }, cols);
    expect(r.kind === "insert" && r.values.custom_fields).toEqual({ region: "EU" });
  });
});

describe("IMPORT_TEMPLATE_HEADERS", () => {
  it("starts with Title", () => {
    expect(IMPORT_TEMPLATE_HEADERS[0]).toBe("Title");
  });
});
