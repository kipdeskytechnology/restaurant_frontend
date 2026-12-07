import { describe, expect, it } from "vitest";
import { cellValue, formatCell, sectionAoa, sheetName } from "../reportExport";
import { changePct, periodLabel, presetRange } from "../../components/reports/reportUtils";

describe("presetRange", () => {
  // Thursday 16 Oct 2026
  const now = new Date(2026, 9, 16, 15, 30);

  it.each([
    ["today", "2026-10-16", "2026-10-16"],
    ["yesterday", "2026-10-15", "2026-10-15"],
    ["this_week", "2026-10-12", "2026-10-16"],
    ["last_week", "2026-10-05", "2026-10-11"],
    ["this_month", "2026-10-01", "2026-10-16"],
    ["last_month", "2026-09-01", "2026-09-30"],
    ["last_30", "2026-09-17", "2026-10-16"],
    ["this_quarter", "2026-10-01", "2026-10-16"],
    ["this_year", "2026-01-01", "2026-10-16"],
    ["last_year", "2025-01-01", "2025-12-31"],
  ])("%s", (preset, from, to) => {
    expect(presetRange(preset, now)).toEqual({ from, to });
  });

  it("last month handles January", () => {
    expect(presetRange("last_month", new Date(2026, 0, 10))).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("this week on a Sunday starts the previous Monday", () => {
    expect(presetRange("this_week", new Date(2026, 9, 18))).toEqual({ from: "2026-10-12", to: "2026-10-18" });
  });
});

describe("changePct / periodLabel", () => {
  it("computes change against the previous value", () => {
    expect(changePct(110, 100)).toBeCloseTo(10);
    expect(changePct(-50, -100)).toBeCloseTo(50); // a smaller loss is an improvement
    expect(changePct(5, 0)).toBeNull();
  });

  it("collapses single-day periods", () => {
    expect(periodLabel("2026-10-16", "2026-10-16")).not.toContain("–");
    expect(periodLabel("2026-10-01", "2026-10-16")).toContain("–");
  });
});

describe("report export helpers", () => {
  const columns = [
    { label: "Item", key: "name" },
    { label: "Sales", key: "sales", type: "money" },
    { label: "Margin", key: "margin", type: "pct" },
    { label: "Label", value: (r) => `#${r.id}` },
  ];

  it("reads numeric cells as numbers and missing ones as null", () => {
    expect(cellValue(columns[1], { sales: "12.5" })).toBe(12.5);
    expect(cellValue(columns[2], { margin: null })).toBeNull();
    expect(cellValue(columns[3], { id: 7 })).toBe("#7");
  });

  it("formats cells for display", () => {
    expect(formatCell(columns[2], 45.678)).toBe("45.7%");
    expect(formatCell(columns[2], null)).toBe("—");
    expect(formatCell({ type: "qty" }, 2.5)).toBe("2.5");
  });

  it("builds a sheet with header rows, typed numbers and a totals row", () => {
    const aoa = sectionAoa(
      { title: "Report", subtitle: "Oct" },
      { title: "Items", columns, rows: [{ name: "Burger", sales: 100, margin: 50, id: 1 }], totals: { name: "Total", sales: 100 } },
    );
    expect(aoa[0]).toEqual(["Report — Items"]);
    expect(aoa[3]).toEqual(["Item", "Sales", "Margin", "Label"]);
    expect(aoa[4][1]).toEqual({ t: "n", v: 100, z: "#,##0.00" });
    expect(aoa[5][0]).toBe("Total");
    expect(aoa[5][2]).toBe(""); // no total for margin
  });

  it("keeps sheet names valid and unique", () => {
    const used = new Set();
    expect(sheetName("By category", used)).toBe("By category");
    expect(sheetName("By category", used)).toBe("By category (2)");
    expect(sheetName("A/B: [x]", used)).toBe("A B   x");
    expect(sheetName("x".repeat(40), used)).toHaveLength(31);
  });
});
