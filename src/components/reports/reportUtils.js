// Period presets and number formatting shared by the Reports pages.

const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export const PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "last_30", label: "Last 30 days" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
  { value: "last_year", label: "Last year" },
  { value: "custom", label: "Custom range" },
];

// Returns { from, to } as YYYY-MM-DD for a preset, relative to `now`.
// Weeks start on Monday.
export function presetRange(preset, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const y = today.getFullYear();
  const m = today.getMonth();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const r = (from, to) => ({ from: isoDate(from), to: isoDate(to) });

  switch (preset) {
    case "today": return r(today, today);
    case "yesterday": return r(addDays(today, -1), addDays(today, -1));
    case "this_week": return r(monday, today);
    case "last_week": return r(addDays(monday, -7), addDays(monday, -1));
    case "last_month": return r(new Date(y, m - 1, 1), new Date(y, m, 0));
    case "last_30": return r(addDays(today, -29), today);
    case "this_quarter": return r(new Date(y, m - (m % 3), 1), today);
    case "this_year": return r(new Date(y, 0, 1), today);
    case "last_year": return r(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31));
    case "this_month":
    default:
      return r(new Date(y, m, 1), today);
  }
}

export function fmtMoney(v) {
  const n = Number(v ?? 0);
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtInt(v) {
  return Math.round(Number(v ?? 0)).toLocaleString();
}

export function fmtQty(v) {
  return (+Number(v ?? 0).toFixed(3)).toLocaleString();
}

export function fmtPct(v) {
  return v === null || v === undefined ? "—" : `${Number(v).toFixed(1)}%`;
}

function parseDay(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function fmtDay(iso, opts = { day: "numeric", month: "short", year: "numeric" }) {
  return iso ? parseDay(iso).toLocaleDateString(undefined, opts) : "—";
}

export function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export function periodLabel(from, to) {
  if (!from) return "";
  return from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`;
}

// Report subtitle used on screen and in exports.
export function reportSubtitle(meta) {
  if (!meta) return "";
  const parts = [periodLabel(meta.date_from, meta.date_to), meta.outlet_name || "All outlets"];
  if (meta.store_name) parts.unshift(meta.store_name);
  return parts.join(" · ");
}

// % change from `prev` to `cur`; null when there's no base to compare with.
export function changePct(cur, prev) {
  const c = Number(cur ?? 0);
  const p = Number(prev ?? 0);
  if (!p) return null;
  return ((c - p) / Math.abs(p)) * 100;
}

export function exportFilename(slug, meta) {
  return meta ? `${slug}_${meta.date_from}_${meta.date_to}` : slug;
}
