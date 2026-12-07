<!-- src/views/reports/SalesSummary.vue -->
<script setup>
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";
import ReportShell from "../../components/reports/ReportShell.vue";
import ReportTable from "../../components/reports/ReportTable.vue";
import { getSalesSummary } from "../../api/reports";
import { exportPdf, exportXlsx } from "../../utils/reportExport";
import { exportFilename, fmtDay, fmtInt, fmtMoney, fmtQty, reportSubtitle } from "../../components/reports/reportUtils";

const toast = useToast();
const loading = ref(false);
const exporting = ref(false);
const data = ref(null);

const meta = computed(() => data.value?.meta || null);
const t = computed(() => data.value?.totals || null);
const sym = computed(() => meta.value?.currency_symbol || "K");

async function load(params) {
  loading.value = true;
  try {
    data.value = await getSalesSummary(params);
  } catch (e) {
    toast.error(e?.response?.data?.detail || "Failed to load the sales report");
  } finally {
    loading.value = false;
  }
}

const TYPE_LABELS = { DINE_IN: "Dine in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" };
const pretty = (s) => TYPE_LABELS[s] || String(s || "").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const hourLabel = (h) => `${String(h).padStart(2, "0")}:00`;

const withShare = (rows, key = "total") => {
  const sum = rows.reduce((a, r) => a + Number(r[key] || 0), 0);
  return rows.map((r) => ({ ...r, share_pct: sum ? (Number(r[key] || 0) / sum) * 100 : null }));
};

// ---------- column sets (shared by tables and exports) ----------
const moneyCols = [
  { label: "Orders", key: "orders", type: "int" },
  { label: "Gross", key: "gross", type: "money" },
  { label: "Discounts", key: "discounts", type: "money" },
  { label: "Tax", key: "tax", type: "money" },
  { label: "Total", key: "total", type: "money" },
  { label: "Avg order", key: "avg_order", type: "money" },
];

const dailyCols = [{ label: "Date", key: "date", value: (r) => fmtDay(r.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }), sortable: false }, ...moneyCols];
const paymentCols = [
  { label: "Method", key: "method", value: (r) => pretty(r.method) },
  { label: "Payments", key: "count", type: "int" },
  { label: "Amount", key: "total", type: "money" },
  { label: "Share", key: "share_pct", type: "pct", bar: true },
];
const typeCols = [
  { label: "Order type", key: "order_type", value: (r) => pretty(r.order_type) },
  { label: "Orders", key: "orders", type: "int" },
  { label: "Total", key: "total", type: "money" },
  { label: "Avg order", key: "avg_order", type: "money" },
  { label: "Share", key: "share_pct", type: "pct", bar: true },
];
const weekdayCols = [
  { label: "Day", key: "weekday", sortable: false },
  { label: "Orders", key: "orders", type: "int" },
  { label: "Total", key: "total", type: "money" },
  { label: "Avg per day", key: "avg_per_day", type: "money" },
];
const hourCols = [
  { label: "Hour", key: "hour", value: (r) => hourLabel(r.hour) },
  { label: "Orders", key: "orders", type: "int" },
  { label: "Total", key: "total", type: "money" },
];
const staffCols = [{ label: "Staff member", key: "name" }, ...moneyCols.filter((c) => ["orders", "total", "avg_order"].includes(c.key)), { label: "Share", key: "share_pct", type: "pct", bar: true }];
const outletCols = [{ label: "Outlet", key: "outlet" }, ...moneyCols, { label: "Share", key: "share_pct", type: "pct", bar: true }];

const payments = computed(() => withShare(data.value?.by_payment || []));
const types = computed(() => withShare(data.value?.by_type || []));
const staff = computed(() => withShare(data.value?.by_staff || []));
const outlets = computed(() => withShare(data.value?.by_outlet || []));
const busyHours = computed(() => (data.value?.by_hour || []).filter((h) => h.orders > 0));
const totalsRow = computed(() => t.value && { date: "Total", ...t.value });

// ---------- charts ----------
const singleDay = computed(() => (data.value?.daily || []).length === 1);
const fontFamily = 'Inter, "Plus Jakarta Sans", system-ui, sans-serif';

const trendChart = computed(() => {
  const rows = singleDay.value ? data.value.by_hour : data.value?.daily || [];
  const labels = rows.map((r) => (singleDay.value ? hourLabel(r.hour) : fmtDay(r.date, { day: "numeric", month: "short" })));
  return {
    series: [
      { name: "Sales", type: "column", data: rows.map((r) => r.total) },
      { name: "Orders", type: "line", data: rows.map((r) => r.orders) },
    ],
    options: {
      chart: { toolbar: { show: false }, fontFamily, zoom: { enabled: false } },
      colors: ["#6366f1", "#10b981"],
      stroke: { width: [0, 2.5], curve: "smooth" },
      plotOptions: { bar: { columnWidth: rows.length > 60 ? "90%" : "55%", borderRadius: 3 } },
      dataLabels: { enabled: false },
      labels,
      xaxis: { labels: { rotate: -45, hideOverlappingLabels: true }, tickAmount: Math.min(rows.length, 31) },
      yaxis: [
        { title: { text: `Sales (${sym.value})` }, labels: { formatter: (v) => fmtInt(v) } },
        { opposite: true, title: { text: "Orders" }, labels: { formatter: (v) => fmtInt(v) } },
      ],
      tooltip: { shared: true, y: { formatter: (v, { seriesIndex }) => (seriesIndex === 0 ? `${sym.value} ${fmtMoney(v)}` : fmtInt(v)) } },
      legend: { position: "top", horizontalAlign: "right" },
      grid: { borderColor: "rgba(100,116,139,0.15)" },
    },
  };
});

const hourChart = computed(() => {
  const rows = data.value?.by_hour || [];
  return {
    series: [{ name: "Sales", data: rows.map((r) => r.total) }],
    options: {
      chart: { type: "bar", toolbar: { show: false }, fontFamily },
      colors: ["#8b5cf6"],
      plotOptions: { bar: { columnWidth: "70%", borderRadius: 3 } },
      dataLabels: { enabled: false },
      xaxis: { categories: rows.map((r) => String(r.hour).padStart(2, "0")), title: { text: "Hour of day" } },
      yaxis: { labels: { formatter: (v) => fmtInt(v) } },
      tooltip: { y: { formatter: (v) => `${sym.value} ${fmtMoney(v)}` } },
      grid: { borderColor: "rgba(100,116,139,0.15)" },
    },
  };
});

// ---------- export ----------
async function onExport(kind) {
  if (!data.value) return;
  exporting.value = true;
  try {
    const kpiRows = [
      ["Orders", fmtInt(t.value.orders)],
      ["Gross sales", fmtMoney(t.value.gross)],
      ["Discounts", fmtMoney(t.value.discounts)],
      ["Tax", fmtMoney(t.value.tax)],
      ["Tips", fmtMoney(t.value.tips)],
      ["Total sales", fmtMoney(t.value.total)],
      ["Average order", fmtMoney(t.value.avg_order)],
      ["Items sold", fmtQty(t.value.items_sold)],
      ["Voided after payment", `${fmtMoney(t.value.voided_total)} (${t.value.voided_count} orders)`],
    ].map(([label, value]) => ({ label, value }));
    const report = {
      title: "Sales Summary",
      subtitle: reportSubtitle(meta.value),
      filename: exportFilename("sales-summary", meta.value),
      sections: [
        { title: "Summary", columns: [{ label: "", key: "label" }, { label: `Value (${sym.value})`, key: "value" }], rows: kpiRows },
        { title: "Daily sales", columns: dailyCols, rows: data.value.daily, totals: totalsRow.value },
        { title: "By payment method", columns: paymentCols, rows: payments.value },
        { title: "By order type", columns: typeCols, rows: types.value },
        { title: "By day of week", columns: weekdayCols, rows: data.value.by_weekday },
        { title: "By hour", columns: hourCols, rows: busyHours.value },
        { title: "By staff", columns: staffCols, rows: staff.value },
        { title: "By outlet", columns: outletCols, rows: outlets.value },
      ],
    };
    if (kind === "pdf") await exportPdf(report, { orientation: "landscape" });
    else await exportXlsx(report);
  } catch (e) {
    toast.error(e?.message || "Export failed");
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <ReportShell
    title="Sales Summary"
    description="Sales by day, payment method, order type, hour and staff"
    icon="ri-line-chart-line"
    :meta="meta"
    :loading="loading"
    :exporting="exporting"
    @apply="load"
    @export="onExport"
  >
    <div v-if="loading && !data" class="rpt-empty"><span class="spinner-border"></span></div>

    <template v-else-if="t">
      <div class="rpt-kpis">
        <div class="rpt-kpi">
          <div class="rpt-kpi-label">Total sales</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.total) }}</div>
          <div class="rpt-kpi-hint">Incl. tax {{ fmtMoney(t.tax) }} · tips {{ fmtMoney(t.tips) }}</div>
        </div>
        <div class="rpt-kpi tone-success">
          <div class="rpt-kpi-label">Orders</div>
          <div class="rpt-kpi-value">{{ fmtInt(t.orders) }}</div>
          <div class="rpt-kpi-hint">{{ fmtQty(t.items_sold) }} items sold</div>
        </div>
        <div class="rpt-kpi tone-success">
          <div class="rpt-kpi-label">Average order</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.avg_order) }}</div>
          <div class="rpt-kpi-hint">{{ fmtMoney(meta.days ? t.total / meta.days : 0) }} per day on average</div>
        </div>
        <div class="rpt-kpi tone-warning">
          <div class="rpt-kpi-label">Discounts</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.discounts) }}</div>
          <div class="rpt-kpi-hint">Gross sales {{ fmtMoney(t.gross) }}</div>
        </div>
        <div class="rpt-kpi" :class="t.voided_count ? 'tone-danger' : 'tone-muted'">
          <div class="rpt-kpi-label">Voided after payment</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.voided_total) }}</div>
          <div class="rpt-kpi-hint">{{ fmtInt(t.voided_count) }} orders · not in totals</div>
        </div>
      </div>

      <div class="rpt-card">
        <div class="rpt-card-head">
          <div>
            <h5 class="rpt-card-title">{{ singleDay ? "Sales by hour" : "Daily sales" }}</h5>
            <div class="rpt-card-sub">Sales amount and number of orders</div>
          </div>
        </div>
        <div class="rpt-card-body">
          <apexchart height="320" :options="trendChart.options" :series="trendChart.series" />
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By payment method</h5></div>
            <ReportTable :columns="paymentCols" :rows="payments" />
          </div>
        </div>
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By order type</h5></div>
            <ReportTable :columns="typeCols" :rows="types" />
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-7">
          <div class="rpt-card">
            <div class="rpt-card-head">
              <div>
                <h5 class="rpt-card-title">Busiest hours</h5>
                <div class="rpt-card-sub">Total sales per hour of the day across the period</div>
              </div>
            </div>
            <div class="rpt-card-body">
              <apexchart height="260" :options="hourChart.options" :series="hourChart.series" />
            </div>
          </div>
        </div>
        <div class="col-12 col-lg-5">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By day of week</h5></div>
            <ReportTable :columns="weekdayCols" :rows="data.by_weekday" />
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div :class="outlets.length > 1 ? 'col-12 col-lg-6' : 'col-12'">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By staff member</h5></div>
            <ReportTable :columns="staffCols" :rows="staff" />
          </div>
        </div>
        <div v-if="outlets.length > 1" class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By outlet</h5></div>
            <ReportTable :columns="outletCols.filter((c) => ['outlet', 'orders', 'total', 'share_pct'].includes(c.key))" :rows="outlets" />
          </div>
        </div>
      </div>

      <div class="rpt-card">
        <div class="rpt-card-head">
          <h5 class="rpt-card-title">Daily breakdown</h5>
          <div class="rpt-card-sub">{{ data.daily.length }} days</div>
        </div>
        <ReportTable :columns="dailyCols" :rows="data.daily" :totals="totalsRow" max-height="480px" />
      </div>
    </template>
  </ReportShell>
</template>
