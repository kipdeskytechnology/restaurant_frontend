<!-- src/views/reports/ItemSales.vue -->
<script setup>
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";
import ReportShell from "../../components/reports/ReportShell.vue";
import ReportTable from "../../components/reports/ReportTable.vue";
import { getItemSales } from "../../api/reports";
import { exportPdf, exportXlsx } from "../../utils/reportExport";
import { exportFilename, fmtInt, fmtMoney, fmtPct, fmtQty, reportSubtitle } from "../../components/reports/reportUtils";

const toast = useToast();
const loading = ref(false);
const exporting = ref(false);
const data = ref(null);
const tab = ref("items");
const search = ref("");

const meta = computed(() => data.value?.meta || null);
const t = computed(() => data.value?.totals || null);
const sym = computed(() => meta.value?.currency_symbol || "K");

async function load(params) {
  loading.value = true;
  try {
    data.value = await getItemSales(params);
  } catch (e) {
    toast.error(e?.response?.data?.detail || "Failed to load the item sales report");
  } finally {
    loading.value = false;
  }
}

const itemCols = [
  { label: "Item", key: "name" },
  { label: "Category", key: "category", muted: true },
  { label: "Qty sold", key: "qty", type: "qty" },
  { label: "Avg price", key: "avg_price", type: "money" },
  { label: "Net sales", key: "net_sales", type: "money" },
  { label: "Unit cost", key: "unit_cost", type: "money" },
  { label: "Total cost", key: "cost", type: "money" },
  { label: "Profit", key: "profit", type: "money" },
  { label: "Margin", key: "margin_pct", type: "pct" },
  { label: "Share of sales", key: "share_pct", type: "pct", bar: true },
];

const categoryCols = [
  { label: "Category", key: "category" },
  { label: "Items", key: "items", type: "int" },
  { label: "Qty sold", key: "qty", type: "qty" },
  { label: "Net sales", key: "net_sales", type: "money" },
  { label: "Cost", key: "cost", type: "money" },
  { label: "Profit", key: "profit", type: "money" },
  { label: "Margin", key: "margin_pct", type: "pct" },
  { label: "Share of sales", key: "share_pct", type: "pct", bar: true },
];

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  const rows = data.value?.items || [];
  if (!q) return rows;
  return rows.filter((i) => `${i.name} ${i.category}`.toLowerCase().includes(q));
});

const totalsRow = computed(() => t.value && { name: "Total", category: "", ...t.value, share_pct: null, avg_price: null, unit_cost: null });
const catTotals = computed(() => t.value && { category: "Total", ...t.value, share_pct: null });

function marginTone(m) {
  if (m === null || m === undefined) return "";
  if (m < 30) return "danger";
  if (m < 55) return "warning";
  return "success";
}

const topChart = computed(() => {
  const rows = (data.value?.items || []).slice(0, 10);
  return {
    series: [
      { name: "Cost", data: rows.map((r) => r.cost) },
      { name: "Profit", data: rows.map((r) => Math.max(0, r.profit)) },
    ],
    options: {
      chart: { type: "bar", stacked: true, toolbar: { show: false }, fontFamily: 'Inter, "Plus Jakarta Sans", system-ui, sans-serif' },
      colors: ["#f59e0b", "#10b981"],
      plotOptions: { bar: { horizontal: true, barHeight: "65%", borderRadius: 3 } },
      dataLabels: { enabled: false },
      xaxis: { categories: rows.map((r) => r.name), labels: { formatter: (v) => fmtInt(v) } },
      tooltip: { y: { formatter: (v) => `${sym.value} ${fmtMoney(v)}` } },
      legend: { position: "top", horizontalAlign: "right" },
      grid: { borderColor: "rgba(100,116,139,0.15)" },
    },
  };
});

async function onExport(kind) {
  if (!data.value) return;
  exporting.value = true;
  try {
    const report = {
      title: "Menu Item Performance",
      subtitle: reportSubtitle(meta.value),
      filename: exportFilename("item-sales", meta.value),
      sections: [
        { title: "Items", columns: itemCols, rows: data.value.items, totals: totalsRow.value },
        { title: "Categories", columns: categoryCols, rows: data.value.by_category, totals: catTotals.value },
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
    title="Menu Item Performance"
    description="What sold, how much it earned and what it cost to make"
    icon="ri-restaurant-2-line"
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
          <div class="rpt-kpi-label">Net sales</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.net_sales) }}</div>
          <div class="rpt-kpi-hint">{{ fmtInt(t.items) }} different items</div>
        </div>
        <div class="rpt-kpi tone-success">
          <div class="rpt-kpi-label">Quantity sold</div>
          <div class="rpt-kpi-value">{{ fmtQty(t.qty) }}</div>
          <div class="rpt-kpi-hint">portions / units</div>
        </div>
        <div class="rpt-kpi tone-warning">
          <div class="rpt-kpi-label">Ingredient cost</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.cost) }}</div>
          <div class="rpt-kpi-hint">{{ fmtPct(t.net_sales ? (t.cost / t.net_sales) * 100 : null) }} food cost</div>
        </div>
        <div class="rpt-kpi tone-success">
          <div class="rpt-kpi-label">Gross profit</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.profit) }}</div>
          <div class="rpt-kpi-hint">{{ fmtPct(t.margin_pct) }} margin</div>
        </div>
      </div>

      <div v-if="t.without_recipe" class="alert alert-warning py-2 small d-flex gap-2 align-items-center">
        <i class="ri-error-warning-line"></i>
        {{ t.without_recipe }} item{{ t.without_recipe === 1 ? "" : "s" }} sold without a recipe — their cost shows as zero, so
        profit for them is overstated. Add recipes under Menu → Recipes.
      </div>

      <div v-if="data.items.length" class="rpt-card">
        <div class="rpt-card-head">
          <div>
            <h5 class="rpt-card-title">Top 10 items by sales</h5>
            <div class="rpt-card-sub">Each bar is the item's sales, split into ingredient cost and profit</div>
          </div>
        </div>
        <div class="rpt-card-body">
          <apexchart height="340" :options="topChart.options" :series="topChart.series" />
        </div>
      </div>

      <div class="rpt-card">
        <div class="rpt-card-head">
          <div class="rpt-tabs">
            <button :class="{ active: tab === 'items' }" @click="tab = 'items'">Items ({{ data.items.length }})</button>
            <button :class="{ active: tab === 'categories' }" @click="tab = 'categories'">Categories ({{ data.by_category.length }})</button>
          </div>
          <div v-if="tab === 'items'" class="position-relative" style="min-width: 240px">
            <input v-model="search" type="search" class="form-control form-control-sm" placeholder="Search item or category…" />
          </div>
        </div>

        <ReportTable v-if="tab === 'items'" :columns="itemCols" :rows="filteredItems" :totals="search ? null : totalsRow" max-height="560px">
          <template #cell-name="{ row }">
            <span class="fw-semibold">{{ row.name }}</span>
            <span v-if="!row.has_recipe" class="rpt-pill warning ms-1" title="No recipe — cost unknown">No recipe</span>
          </template>
          <template #cell-margin_pct="{ row }">
            <span v-if="row.has_recipe" class="rpt-pill" :class="marginTone(row.margin_pct)">{{ fmtPct(row.margin_pct) }}</span>
            <span v-else class="muted">—</span>
          </template>
        </ReportTable>

        <ReportTable v-else :columns="categoryCols" :rows="data.by_category" :totals="catTotals" max-height="560px">
          <template #cell-margin_pct="{ row }">
            <span class="rpt-pill" :class="marginTone(row.margin_pct)">{{ fmtPct(row.margin_pct) }}</span>
          </template>
        </ReportTable>
      </div>

      <div class="rpt-note mb-3">
        <i class="ri-information-line"></i>
        <span>Net sales exclude tax. Cost is the item's recipe at current ingredient average cost; modifier extras are counted in sales but not in cost.</span>
      </div>
    </template>
  </ReportShell>
</template>
