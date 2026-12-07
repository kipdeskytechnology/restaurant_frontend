// Builds the Orders → Excel report from the /orders/export payload.
//
// Row building is kept free of SheetJS so it can be unit-tested without the
// library; `buildWorkbook` takes the XLSX module as an argument so the caller
// keeps control of the dynamic import (SheetJS is ~500 kB).

const MONEY = "#,##0.00";
const COUNT = "#,##0"; // whole things — orders, distinct items
// Quantities can be fractional (weight-sold items), but a fixed-decimal format
// renders a whole 3 as "3." in Excel. General shows 3 as "3" and 2.5 as "2.5".
const QTY = "General";
const DATE = "yyyy-mm-dd";
const DATETIME = "yyyy-mm-dd hh:mm";

const TYPE_LABELS = {
  DINE_IN: "Dine In",
  TAKEAWAY: "Takeaway",
  DELIVERY: "Delivery",
};

export function typeLabel(t) {
  return TYPE_LABELS[t] || t || "";
}

function toDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Midnight-stamped copy, so Excel sees a pure date it can group and pivot on.
function dayOf(d) {
  return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : "";
}

function hhmm(d) {
  if (!d) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function num(v) {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

// A one-cell digest of what was actually sold: "2 x Nshima & Chicken; 1 x Coke".
// Repeated appearances of the same item on one ticket are merged.
export function itemsDigest(lines, max = 6) {
  const merged = new Map();
  for (const l of lines || []) {
    const key = l.item_name || "";
    merged.set(key, (merged.get(key) || 0) + num(l.qty));
  }
  const parts = [...merged.entries()].map(([name, qty]) => `${+qty.toFixed(3)} x ${name}`);
  if (parts.length <= max) return parts.join("; ");
  return `${parts.slice(0, max).join("; ")} … +${parts.length - max} more`;
}

/* ------------------------------------------------------------------ *
 * Sheet 1 — Summary
 * ------------------------------------------------------------------ */

export function buildSummary(payload, meta = {}) {
  const orders = payload.orders || [];

  const byStatus = {};
  const byType = {};
  const byPayment = {};
  let subtotal = 0, discount = 0, tax = 0, tip = 0, total = 0, units = 0;

  for (const o of orders) {
    byStatus[o.status || "—"] = (byStatus[o.status || "—"] || 0) + 1;
    const t = typeLabel(o.order_type) || "—";
    byType[t] = (byType[t] || 0) + 1;
    const p = o.payment_method || "—";
    byPayment[p] = (byPayment[p] || 0) + 1;

    subtotal += num(o.subtotal);
    discount += num(o.discount_total);
    tax += num(o.tax_total);
    tip += num(o.tip_total);
    total += num(o.total);
    for (const l of o.lines || []) units += num(l.qty);
  }

  const rows = [
    ["Orders Report", ""],
    ["Date range", `${payload.date_from} to ${payload.date_to}`],
    ["Generated", meta.generatedAt || ""],
    ["Outlet filter", meta.outlet || "All outlets"],
    ["Status filter", meta.status || "All"],
    ["Type filter", meta.orderType || "All types"],
    ["Search filter", meta.search || "—"],
    ["", ""],
    ["Totals", ""],
    ["Orders", orders.length],
    ["Items sold (units)", units],
    ["Subtotal", num(subtotal)],
    ["Discounts", num(discount)],
    ["Tax", num(tax)],
    ["Tips", num(tip)],
    ["Total", num(total)],
    ["Average order value", orders.length ? total / orders.length : 0],
  ];

  const pushGroup = (title, obj) => {
    rows.push(["", ""], [title, "Orders"]);
    for (const [k, v] of Object.entries(obj).sort((a, b) => b[1] - a[1])) rows.push([k, v]);
  };
  pushGroup("By status", byStatus);
  pushGroup("By order type", byType);
  pushGroup("By payment method", byPayment);

  if (payload.truncated) {
    rows.push(
      ["", ""],
      ["WARNING", "Result was truncated by the server row limit — this report is incomplete. Narrow the date range."]
    );
  }

  // Money rows are the contiguous Subtotal..Average block above.
  const firstMoney = rows.findIndex((r) => r[0] === "Subtotal");
  const lastMoney = rows.findIndex((r) => r[0] === "Average order value");
  const moneyRows = [];
  for (let i = firstMoney; i <= lastMoney; i++) moneyRows.push(i);

  return { rows, moneyRows, cols: [34, 46] };
}

/* ------------------------------------------------------------------ *
 * Sheet 2 — Daily Sales (one row per calendar day in the range)
 * ------------------------------------------------------------------ */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The date an order belongs to is the STORE's calendar date. opened_at already
// arrives with the store's UTC offset applied, so the leading YYYY-MM-DD is that
// date by construction — reading it as text avoids re-deriving it through the
// browser's timezone, which would shift late-night orders into the wrong day
// (and could even land them outside the requested range).
export function storeDateKey(iso) {
  return typeof iso === "string" && iso.length >= 10 ? iso.slice(0, 10) : "";
}

// Every day in the range, including days with no trade — a sales-by-day report
// has to show the zeroes, otherwise a dead Monday just silently disappears.
export function eachDay(fromStr, toStr, maxDays = 1500) {
  const out = [];
  if (!fromStr || !toStr) return out;
  const [fy, fm, fd] = fromStr.split("-").map(Number);
  const [ty, tm, td] = toStr.split("-").map(Number);
  let cur = Date.UTC(fy, fm - 1, fd);
  const end = Date.UTC(ty, tm - 1, td);
  while (cur <= end && out.length < maxDays) {
    const d = new Date(cur);
    out.push({
      key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`,
      weekday: WEEKDAYS[d.getUTCDay()],
    });
    cur += 86400000;
  }
  return out;
}

function emptyDay(key, weekday) {
  return {
    key, weekday,
    orders: 0, cancelled: 0, units: 0,
    subtotal: 0, discount: 0, tax: 0, tips: 0, total: 0, net: 0,
    dineIn: 0, takeaway: 0, delivery: 0,
  };
}

export function aggregateDaily(payload) {
  const days = eachDay(payload.date_from, payload.date_to);
  const byKey = new Map(days.map((d) => [d.key, emptyDay(d.key, d.weekday)]));

  for (const o of payload.orders || []) {
    const key = storeDateKey(o.opened_at);
    let d = byKey.get(key);
    // An order outside the enumerated range shouldn't happen, but if the server
    // ever returns one, give it its own row rather than dropping the money.
    if (!d) {
      d = emptyDay(key, "");
      byKey.set(key, d);
    }

    const isCancelled = String(o.status || "").toUpperCase() === "CANCELLED";
    d.orders += 1;
    if (isCancelled) d.cancelled += 1;

    for (const l of o.lines || []) d.units += num(l.qty);

    d.subtotal += num(o.subtotal);
    d.discount += num(o.discount_total);
    d.tax += num(o.tax_total);
    d.tips += num(o.tip_total);
    d.total += num(o.total);

    // Cancelled/voided tickets are reversed money — they inflate "Total" but
    // must not count as sold.
    if (!isCancelled) {
      d.net += num(o.total);
      if (o.order_type === "DINE_IN") d.dineIn += num(o.total);
      else if (o.order_type === "TAKEAWAY") d.takeaway += num(o.total);
      else if (o.order_type === "DELIVERY") d.delivery += num(o.total);
    }
  }

  return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

function dateFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Number.isFinite(y) ? new Date(y, m - 1, d) : "";
}

export const DAILY_COLUMNS = [
  { header: "Date",        width: 12, fmt: DATE,  get: (d) => dateFromKey(d.key) },
  { header: "Day",         width: 7,              get: (d) => d.weekday },
  { header: "Orders",      width: 9,  fmt: COUNT, get: (d) => d.orders },
  { header: "Cancelled",   width: 10, fmt: COUNT, get: (d) => d.cancelled },
  { header: "Units Sold",  width: 11, fmt: QTY,   get: (d) => d.units },
  { header: "Subtotal",    width: 13, fmt: MONEY, get: (d) => d.subtotal },
  { header: "Discount",    width: 12, fmt: MONEY, get: (d) => d.discount },
  { header: "Tax",         width: 12, fmt: MONEY, get: (d) => d.tax },
  { header: "Tips",        width: 11, fmt: MONEY, get: (d) => d.tips },
  { header: "Total",       width: 13, fmt: MONEY, get: (d) => d.total },
  { header: "Net Sales",   width: 14, fmt: MONEY, get: (d) => d.net },
  { header: "Avg Order",   width: 12, fmt: MONEY, get: (d) => (d.orders - d.cancelled > 0 ? d.net / (d.orders - d.cancelled) : 0) },
  { header: "Dine In",     width: 12, fmt: MONEY, get: (d) => d.dineIn },
  { header: "Takeaway",    width: 12, fmt: MONEY, get: (d) => d.takeaway },
  { header: "Delivery",    width: 12, fmt: MONEY, get: (d) => d.delivery },
];

// Grand total pinned under the day rows. Sums the columns rather than
// re-deriving from orders, so the row always ties out to what is displayed.
export function dailyTotalsRow(daily) {
  const sum = (f) => daily.reduce((a, d) => a + f(d), 0);
  const orders = sum((d) => d.orders);
  const cancelled = sum((d) => d.cancelled);
  const net = sum((d) => d.net);
  return [
    "TOTAL", "", orders, cancelled, sum((d) => d.units),
    sum((d) => d.subtotal), sum((d) => d.discount), sum((d) => d.tax),
    sum((d) => d.tips), sum((d) => d.total), net,
    orders - cancelled > 0 ? net / (orders - cancelled) : 0,
    sum((d) => d.dineIn), sum((d) => d.takeaway), sum((d) => d.delivery),
  ];
}

/* ------------------------------------------------------------------ *
 * Sheet 3 — Orders (one row per ticket)
 * ------------------------------------------------------------------ */

export const ORDER_COLUMNS = [
  { header: "Order No",       width: 16, get: (o) => o.order_no || "" },
  { header: "Date",           width: 12, fmt: DATE,     get: (o) => dayOf(toDate(o.opened_at)) },
  { header: "Time",           width: 8,               get: (o) => hhmm(toDate(o.opened_at)) },
  { header: "Outlet",         width: 20, get: (o) => o.outlet_name || "" },
  { header: "Type",           width: 11, get: (o) => typeLabel(o.order_type) },
  { header: "Status",         width: 11, get: (o) => o.status || "" },
  { header: "Table",          width: 9,  get: (o) => o.table_no || "" },
  { header: "Customer",       width: 20, get: (o) => o.customer_name || "" },
  { header: "Phone",          width: 15, get: (o) => o.customer_phone || "" },
  { header: "Served By",      width: 18, get: (o) => o.served_by || "" },
  { header: "Items Sold",     width: 46, get: (o) => itemsDigest(o.lines) },
  { header: "Distinct Items", width: 13, fmt: COUNT,   get: (o) => new Set((o.lines || []).map((l) => l.item_name)).size },
  { header: "Units",          width: 9,  fmt: QTY,   get: (o) => (o.lines || []).reduce((a, l) => a + num(l.qty), 0) },
  { header: "Subtotal",       width: 12, fmt: MONEY, get: (o) => num(o.subtotal) },
  { header: "Discount",       width: 12, fmt: MONEY, get: (o) => num(o.discount_total) },
  { header: "Tax",            width: 12, fmt: MONEY, get: (o) => num(o.tax_total) },
  { header: "Tip",            width: 10, fmt: MONEY, get: (o) => num(o.tip_total) },
  { header: "Total",          width: 13, fmt: MONEY, get: (o) => num(o.total) },
  { header: "Payment Method", width: 16, get: (o) => o.payment_method || "" },
  { header: "Reference",      width: 18, get: (o) => o.reference || "" },
  { header: "Closed At",      width: 18, fmt: DATETIME, get: (o) => toDate(o.closed_at) || "" },
  { header: "Note",           width: 26, get: (o) => o.note || "" },
  { header: "Void Reason",    width: 26, get: (o) => o.void_reason || "" },
];

/* ------------------------------------------------------------------ *
 * Sheet 3 — Order Items (one row per sold line)
 * ------------------------------------------------------------------ */

export const ITEM_COLUMNS = [
  { header: "Order No",     width: 16, get: (r) => r.o.order_no || "" },
  { header: "Date",         width: 12, fmt: DATE, get: (r) => dayOf(toDate(r.o.opened_at)) },
  { header: "Time",         width: 8,  get: (r) => hhmm(toDate(r.o.opened_at)) },
  { header: "Outlet",       width: 20, get: (r) => r.o.outlet_name || "" },
  { header: "Order Type",   width: 11, get: (r) => typeLabel(r.o.order_type) },
  { header: "Order Status", width: 11, get: (r) => r.o.status || "" },
  { header: "Category",     width: 18, get: (r) => r.l.category || "" },
  { header: "Item",         width: 30, get: (r) => r.l.item_name || "" },
  { header: "SKU",          width: 12, get: (r) => r.l.sku || "" },
  { header: "Qty",          width: 9,  fmt: QTY,   get: (r) => num(r.l.qty) },
  { header: "Unit Price",   width: 12, fmt: MONEY, get: (r) => num(r.l.unit_price) },
  { header: "Modifiers",    width: 28, get: (r) => r.l.modifiers || "" },
  { header: "Item Note",    width: 22, get: (r) => r.l.note || "" },
  { header: "Line Subtotal",width: 13, fmt: MONEY, get: (r) => num(r.l.subtotal) },
  { header: "Line Discount",width: 13, fmt: MONEY, get: (r) => num(r.l.discount_total) },
  { header: "Line Tax",     width: 12, fmt: MONEY, get: (r) => num(r.l.tax_total) },
  { header: "Line Total",   width: 13, fmt: MONEY, get: (r) => num(r.l.total) },
  { header: "Table",        width: 9,  get: (r) => r.o.table_no || "" },
  { header: "Customer",     width: 20, get: (r) => r.o.customer_name || "" },
  { header: "Served By",    width: 18, get: (r) => r.o.served_by || "" },
  { header: "Payment Method", width: 16, get: (r) => r.o.payment_method || "" },
];

export function flattenLines(orders) {
  const out = [];
  for (const o of orders || []) for (const l of o.lines || []) out.push({ o, l });
  return out;
}

/* ------------------------------------------------------------------ *
 * Sheet 4 — Item Sales Summary (what actually sold, best first)
 * ------------------------------------------------------------------ */

export const ITEM_SUMMARY_COLUMNS = [
  { header: "Category",   width: 18, get: (r) => r.category },
  { header: "Item",       width: 30, get: (r) => r.item },
  { header: "SKU",        width: 12, get: (r) => r.sku },
  { header: "Orders",     width: 9,  fmt: COUNT, get: (r) => r.orders },
  { header: "Qty Sold",   width: 11, fmt: QTY,   get: (r) => r.qty },
  { header: "Gross",      width: 13, fmt: MONEY, get: (r) => r.gross },
  { header: "Discount",   width: 12, fmt: MONEY, get: (r) => r.discount },
  { header: "Tax",        width: 12, fmt: MONEY, get: (r) => r.tax },
  { header: "Net Total",  width: 13, fmt: MONEY, get: (r) => r.net },
  { header: "Avg Price",  width: 12, fmt: MONEY, get: (r) => (r.qty ? r.net / r.qty : 0) },
];

export function aggregateItems(orders) {
  const map = new Map();
  for (const o of orders || []) {
    for (const l of o.lines || []) {
      const key = `${l.category || ""}||${l.item_name || ""}||${l.sku || ""}`;
      let e = map.get(key);
      if (!e) {
        e = {
          category: l.category || "",
          item: l.item_name || "",
          sku: l.sku || "",
          qty: 0, gross: 0, discount: 0, tax: 0, net: 0,
          orderNos: new Set(),
        };
        map.set(key, e);
      }
      e.qty += num(l.qty);
      e.gross += num(l.subtotal);
      e.discount += num(l.discount_total);
      e.tax += num(l.tax_total);
      e.net += num(l.total);
      e.orderNos.add(o.order_no);
    }
  }
  return [...map.values()]
    .map((e) => ({ ...e, orders: e.orderNos.size }))
    .sort((a, b) => b.net - a.net || b.qty - a.qty);
}

/* ------------------------------------------------------------------ *
 * Workbook assembly
 * ------------------------------------------------------------------ */

function addTableSheet(XLSX, wb, name, columns, records, opts = {}) {
  const header = columns.map((c) => c.header);
  const body = records.map((rec) => columns.map((c) => c.get(rec)));
  const aoa = [header, ...body];
  if (opts.totalsRow) aoa.push(opts.totalsRow);
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });

  ws["!cols"] = columns.map((c) => ({ wch: c.width }));
  // Filter spans the data rows only — a totals row swept into the range would
  // vanish the moment anyone filters, or get sorted into the middle.
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max(body.length, 1), c: columns.length - 1 },
    }),
  };

  const lastRow = body.length + (opts.totalsRow ? 1 : 0);
  columns.forEach((c, ci) => {
    if (!c.fmt) return;
    for (let ri = 1; ri <= lastRow; ri++) {
      const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })];
      if (cell && (cell.t === "n" || cell.t === "d")) cell.z = c.fmt;
    }
  });

  XLSX.utils.book_append_sheet(wb, ws, name);
  return ws;
}

export function buildWorkbook(XLSX, payload, meta = {}) {
  const orders = payload.orders || [];
  const wb = XLSX.utils.book_new();

  // --- Summary ---
  const summary = buildSummary(payload, meta);
  const sws = XLSX.utils.aoa_to_sheet(summary.rows, { cellDates: true });
  sws["!cols"] = summary.cols.map((w) => ({ wch: w }));
  for (const ri of summary.moneyRows) {
    const cell = sws[XLSX.utils.encode_cell({ r: ri, c: 1 })];
    if (cell && cell.t === "n") cell.z = MONEY;
  }
  XLSX.utils.book_append_sheet(wb, sws, "Summary");

  const daily = aggregateDaily(payload);
  addTableSheet(XLSX, wb, "Daily Sales", DAILY_COLUMNS, daily, {
    totalsRow: dailyTotalsRow(daily),
  });

  addTableSheet(XLSX, wb, "Orders", ORDER_COLUMNS, orders);
  addTableSheet(XLSX, wb, "Order Items", ITEM_COLUMNS, flattenLines(orders));
  addTableSheet(XLSX, wb, "Item Sales Summary", ITEM_SUMMARY_COLUMNS, aggregateItems(orders));

  return wb;
}

export function exportFilename(payload) {
  const { date_from: f, date_to: t } = payload;
  return f === t ? `orders_report_${f}.xlsx` : `orders_report_${f}_to_${t}.xlsx`;
}
