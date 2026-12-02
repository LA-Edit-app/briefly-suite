import { describe, expect, it } from "vitest";
import { DEFAULT_COLUMNS } from "@/hooks/useColumnSchemas";
import type { ColumnDefinition } from "@/hooks/useColumnSchemas";
import { IMPORT_TEMPLATE_HEADERS, parseImportRow } from "./campaignImport";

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
