import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  itemsDigest,
  aggregateItems,
  aggregateDaily,
  dailyTotalsRow,
  eachDay,
  storeDateKey,
  flattenLines,
  buildSummary,
  buildWorkbook,
  exportFilename,
  ORDER_COLUMNS,
  ITEM_COLUMNS,
  DAILY_COLUMNS,
} from "../ordersExport";

const payload = {
  date_from: "2026-07-15",
  date_to: "2026-07-15",
  truncated: false,
  orders: [
    {
      order_no: "20260715-001",
      outlet_name: "Main Branch",
      order_type: "DINE_IN",
      status: "PAID",
      table_no: "T12",
      customer_name: "J. Banda",
      customer_phone: "0977123456",
      served_by: "Shadrick Kipamba",
      opened_at: "2026-07-15T12:00:00+02:00",
      closed_at: "2026-07-15T12:45:00+02:00",
      subtotal: "200.00", discount_total: "0.00", tax_total: "32.00",
      tip_total: "0.00", total: "232.00",
      payment_method: "CASH", reference: null, note: null, void_reason: null,
      lines: [
        { item_name: "Nshima & Chicken", category: "Main Course", sku: "NC1",
          qty: "2.000", unit_price: "85.00", modifiers: "Extra gravy, No salt",
          note: null, subtotal: "170.00", discount_total: "0.00",
          tax_total: "0.00", total: "170.00" },
        { item_name: "Coke 500ml", category: "Drinks", sku: "CK5",
          qty: "2.000", unit_price: "15.00", modifiers: null, note: null,
          subtotal: "30.00", discount_total: "0.00", tax_total: "0.00", total: "30.00" },
      ],
    },
    {
      order_no: "20260715-002",
      outlet_name: "Cairo Rd",
      order_type: "TAKEAWAY",
      status: "PAID",
      table_no: null, customer_name: null, customer_phone: null,
      served_by: "Shadrick Kipamba",
      opened_at: "2026-07-15T18:00:00+02:00",
      closed_at: null,
      subtotal: "85.00", discount_total: "0.00", tax_total: "0.00",
      tip_total: "0.00", total: "85.00",
      payment_method: "MOBILE_MONEY", reference: null, note: null, void_reason: null,
      lines: [
        { item_name: "Nshima & Chicken", category: "Main Course", sku: "NC1",
          qty: "1.000", unit_price: "85.00", modifiers: null, note: null,
          subtotal: "85.00", discount_total: "0.00", tax_total: "0.00", total: "85.00" },
      ],
    },
  ],
};

describe("itemsDigest", () => {
  it("merges repeats of the same item on one ticket", () => {
    expect(itemsDigest([
      { item_name: "Coke 500ml", qty: "1" },
      { item_name: "Coke 500ml", qty: "2" },
    ])).toBe("3 x Coke 500ml");
  });

  it("truncates long tickets with a remainder count", () => {
    const lines = Array.from({ length: 9 }, (_, i) => ({ item_name: `Item ${i}`, qty: "1" }));
    expect(itemsDigest(lines, 6)).toContain("+3 more");
  });

  it("survives an order with no lines", () => {
    expect(itemsDigest([])).toBe("");
    expect(itemsDigest(undefined)).toBe("");
  });
});

describe("aggregateItems", () => {
  const agg = aggregateItems(payload.orders);

  it("rolls the same item up across separate orders", () => {
    const nshima = agg.find((r) => r.item === "Nshima & Chicken");
    expect(nshima.qty).toBe(3);
    expect(nshima.net).toBe(255);
    expect(nshima.orders).toBe(2); // appeared on two distinct tickets
  });

  it("keeps distinct items separate and sorts by net desc", () => {
    expect(agg).toHaveLength(2);
    expect(agg[0].item).toBe("Nshima & Chicken");
    expect(agg[1].item).toBe("Coke 500ml");
  });
});

describe("buildSummary", () => {
  const { rows } = buildSummary(payload, { generatedAt: "now" });
  const val = (label) => rows.find((r) => r[0] === label)?.[1];

  it("totals money across all orders", () => {
    expect(val("Orders")).toBe(2);
    expect(val("Total")).toBe(317);
    expect(val("Subtotal")).toBe(285);
    expect(val("Tax")).toBe(32);
    expect(val("Items sold (units)")).toBe(5);
    expect(val("Average order value")).toBeCloseTo(158.5);
  });

  it("flags a truncated payload loudly", () => {
    const { rows: r } = buildSummary({ ...payload, truncated: true }, {});
    expect(r.some((x) => x[0] === "WARNING")).toBe(true);
  });
});

describe("flattenLines", () => {
  it("yields one record per sold line", () => {
    expect(flattenLines(payload.orders)).toHaveLength(3);
  });
});

describe("buildWorkbook", () => {
  const wb = buildWorkbook(XLSX, payload, { generatedAt: "now", outlet: "All outlets" });

  it("emits the five report sheets", () => {
    expect(wb.SheetNames).toEqual([
      "Summary", "Daily Sales", "Orders", "Order Items", "Item Sales Summary",
    ]);
  });

  it("has no Order ID column", () => {
    const headers = ORDER_COLUMNS.map((c) => c.header);
    expect(headers).not.toContain("Order ID");
    expect(headers).toContain("Order No");
  });

  it("carries the outlet name through to the sheet", () => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Orders"]);
    expect(rows.map((r) => r.Outlet)).toEqual(["Main Branch", "Cairo Rd"]);
  });

  it("includes what was sold on each order", () => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Orders"]);
    expect(rows[0]["Items Sold"]).toBe("2 x Nshima & Chicken; 2 x Coke 500ml");
    expect(rows[0].Units).toBe(4);
    expect(rows[0]["Distinct Items"]).toBe(2);
  });

  it("breaks each order out into its line items with category and modifiers", () => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Order Items"]);
    expect(rows).toHaveLength(3);
    expect(rows[0].Category).toBe("Main Course");
    expect(rows[0].Modifiers).toBe("Extra gravy, No salt");
    expect(rows[0].Item).toBe("Nshima & Chicken");
  });

  it("writes money as summable numbers, not text", () => {
    const ws = wb.Sheets["Orders"];
    const col = ORDER_COLUMNS.findIndex((c) => c.header === "Total");
    const cell = ws[XLSX.utils.encode_cell({ r: 1, c: col })];
    expect(cell.t).toBe("n");
    expect(cell.v).toBe(232);
    expect(cell.z).toBe("#,##0.00");
  });

  it("writes Date as a real date cell Excel can group on", () => {
    const ws = wb.Sheets["Orders"];
    const col = ORDER_COLUMNS.findIndex((c) => c.header === "Date");
    const cell = ws[XLSX.utils.encode_cell({ r: 1, c: col })];
    expect(cell.t).toBe("d");
    expect(cell.z).toBe("yyyy-mm-dd");
  });

  it("leaves a blank closed_at empty rather than writing a bogus date", () => {
    const ws = wb.Sheets["Orders"];
    const col = ORDER_COLUMNS.findIndex((c) => c.header === "Closed At");
    const cell = ws[XLSX.utils.encode_cell({ r: 2, c: col })];
    expect(cell === undefined || cell.v === "").toBe(true);
  });

  it("round-trips through a real xlsx buffer with numeric date serials", () => {
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true });
    const back = XLSX.read(buf, { cellNF: true });
    const ws = back.Sheets["Orders"];
    const col = ORDER_COLUMNS.findIndex((c) => c.header === "Date");
    const cell = ws[XLSX.utils.encode_cell({ r: 1, c: col })];
    // Serial, not an ECMA-376 t="d" ISO string — that is what Excel understands.
    expect(cell.t).toBe("n");
    expect(cell.z).toBe("yyyy-mm-dd");
  });

  it("keeps Order Items column headers aligned with their getters", () => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Order Items"]);
    expect(Object.keys(rows[0]).length).toBeLessThanOrEqual(ITEM_COLUMNS.length);
    expect(rows[0]["Order No"]).toBe("20260715-001");
  });
});

describe("eachDay", () => {
  it("enumerates an inclusive range with weekday labels", () => {
    const days = eachDay("2026-07-01", "2026-07-05");
    expect(days.map((d) => d.key)).toEqual([
      "2026-07-01", "2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05",
    ]);
    expect(days[0].weekday).toBe("Wed"); // 2026-07-01 is a Wednesday
  });

  it("spans month and year boundaries", () => {
    expect(eachDay("2026-01-30", "2026-02-02").map((d) => d.key))
      .toEqual(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
    expect(eachDay("2026-12-31", "2027-01-01")).toHaveLength(2);
  });

  it("covers a leap day", () => {
    expect(eachDay("2028-02-28", "2028-03-01").map((d) => d.key))
      .toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
  });

  it("handles a single day and refuses to run away", () => {
    expect(eachDay("2026-07-15", "2026-07-15")).toHaveLength(1);
    expect(eachDay("2026-07-16", "2026-07-15")).toHaveLength(0);
    expect(eachDay("2000-01-01", "2099-01-01").length).toBeLessThanOrEqual(1500);
  });
});

describe("storeDateKey", () => {
  it("takes the store-local date off the wire without a timezone round trip", () => {
    // 23:30 with a +02:00 offset is still July 15 at the store, even though the
    // same instant is July 15 21:30 UTC — and would be July 16 in some browsers.
    expect(storeDateKey("2026-07-15T23:30:00+02:00")).toBe("2026-07-15");
    expect(storeDateKey("2026-07-15T00:30:00+02:00")).toBe("2026-07-15");
    expect(storeDateKey(null)).toBe("");
  });
});

describe("aggregateDaily", () => {
  const range = {
    date_from: "2026-07-14",
    date_to: "2026-07-16",
    truncated: false,
    orders: [
      ...payload.orders, // both on 2026-07-15: totals 232 + 85
      {
        order_no: "20260716-001", outlet_name: "Main Branch", order_type: "DELIVERY",
        status: "PAID", opened_at: "2026-07-16T09:00:00+02:00",
        subtotal: "50.00", discount_total: "0.00", tax_total: "0.00",
        tip_total: "10.00", total: "60.00",
        lines: [{ item_name: "Coke 500ml", qty: "1", subtotal: "50.00",
                  discount_total: "0", tax_total: "0", total: "50.00" }],
      },
      {
        order_no: "20260716-002", outlet_name: "Main Branch", order_type: "DINE_IN",
        status: "CANCELLED", opened_at: "2026-07-16T20:00:00+02:00",
        subtotal: "500.00", discount_total: "0.00", tax_total: "0.00",
        tip_total: "0.00", total: "500.00",
        lines: [{ item_name: "Nshima & Chicken", qty: "5", subtotal: "500.00",
                  discount_total: "0", tax_total: "0", total: "500.00" }],
      },
    ],
  };
  const daily = aggregateDaily(range);

  it("emits one row per day in the range, including days with no trade", () => {
    expect(daily.map((d) => d.key)).toEqual(["2026-07-14", "2026-07-15", "2026-07-16"]);
    const quiet = daily[0];
    expect(quiet.orders).toBe(0);
    expect(quiet.total).toBe(0);
    expect(quiet.net).toBe(0);
  });

  it("sums each day's takings", () => {
    const jul15 = daily[1];
    expect(jul15.orders).toBe(2);
    expect(jul15.total).toBe(317);
    expect(jul15.net).toBe(317);
    expect(jul15.units).toBe(5);
    expect(jul15.dineIn).toBe(232);
    expect(jul15.takeaway).toBe(85);
  });

  it("keeps cancelled money out of Net Sales but visible in Total", () => {
    const jul16 = daily[2];
    expect(jul16.orders).toBe(2);
    expect(jul16.cancelled).toBe(1);
    expect(jul16.total).toBe(560);   // includes the cancelled 500
    expect(jul16.net).toBe(60);      // excludes it
    expect(jul16.delivery).toBe(60);
    expect(jul16.dineIn).toBe(0);    // the cancelled dine-in must not count
    expect(jul16.tips).toBe(10);
  });

  it("buckets a late-night order by the store's date, not the browser's", () => {
    const late = aggregateDaily({
      date_from: "2026-07-15", date_to: "2026-07-16",
      orders: [{ order_no: "x", status: "PAID", order_type: "DINE_IN",
                 opened_at: "2026-07-15T23:45:00+02:00",
                 subtotal: "10", discount_total: "0", tax_total: "0",
                 tip_total: "0", total: "10", lines: [] }],
    });
    expect(late.find((d) => d.key === "2026-07-15").net).toBe(10);
    expect(late.find((d) => d.key === "2026-07-16").net).toBe(0);
  });

  it("totals row ties out to the day rows", () => {
    const row = dailyTotalsRow(daily);
    const idx = (h) => DAILY_COLUMNS.findIndex((c) => c.header === h);
    expect(row[0]).toBe("TOTAL");
    expect(row[idx("Orders")]).toBe(4);
    expect(row[idx("Cancelled")]).toBe(1);
    expect(row[idx("Total")]).toBe(877);      // 317 + 560
    expect(row[idx("Net Sales")]).toBe(377);  // 317 + 60
    expect(row[idx("Avg Order")]).toBeCloseTo(377 / 3);
  });
});

describe("Daily Sales sheet", () => {
  const wb = buildWorkbook(XLSX, payload, {});
  const ws = wb.Sheets["Daily Sales"];

  it("sits right after Summary in the workbook", () => {
    expect(wb.SheetNames).toEqual([
      "Summary", "Daily Sales", "Orders", "Order Items", "Item Sales Summary",
    ]);
  });

  it("writes the date as a real date cell", () => {
    const cell = ws[XLSX.utils.encode_cell({ r: 1, c: 0 })];
    expect(cell.t).toBe("d");
    expect(cell.z).toBe("yyyy-mm-dd");
  });

  it("formats the totals row's money too", () => {
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    const totalRow = rows[rows.length - 1];
    expect(totalRow[0]).toBe("TOTAL");
    const netCol = DAILY_COLUMNS.findIndex((c) => c.header === "Net Sales");
    const cell = ws[XLSX.utils.encode_cell({ r: rows.length - 1, c: netCol })];
    expect(cell.t).toBe("n");
    expect(cell.z).toBe("#,##0.00");
  });

  it("leaves the totals row outside the autofilter range", () => {
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    const dataRows = rows.length - 2; // minus header, minus TOTAL
    expect(ws["!autofilter"].ref).toBe(
      XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: dataRows, c: DAILY_COLUMNS.length - 1 },
      })
    );
  });
});

describe("exportFilename", () => {
  it("collapses a single-day range", () => {
    expect(exportFilename(payload)).toBe("orders_report_2026-07-15.xlsx");
  });

  it("spells out a multi-day range", () => {
    expect(exportFilename({ date_from: "2026-07-01", date_to: "2026-07-31" }))
      .toBe("orders_report_2026-07-01_to_2026-07-31.xlsx");
  });
});
