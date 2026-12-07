<!-- src/views/reports/ExpensesReport.vue -->
<script setup>
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";
import ReportShell from "../../components/reports/ReportShell.vue";
import ReportTable from "../../components/reports/ReportTable.vue";
import { getExpensesReport } from "../../api/reports";
import { exportPdf, exportXlsx } from "../../utils/reportExport";
import { exportFilename, fmtDay, fmtInt, fmtMoney, reportSubtitle } from "../../components/reports/reportUtils";

const toast = useToast();
const shell = ref(null);
const loading = ref(false);
const exporting = ref(false);
const data = ref(null);
const status = ref("posted");

const STATUS_LABELS = { posted: "Posted (approved)", draft: "Draft (not approved)", all: "Posted + draft" };

const meta = computed(() => data.value?.meta || null);
const t = computed(() => data.value?.totals || null);
const sym = computed(() => meta.value?.currency_symbol || "K");

async function load(params) {
  loading.value = true;
  try {
    data.value = await getExpensesReport({ ...params, status: status.value });
  } catch (e) {
    toast.error(e?.response?.data?.detail || "Failed to load the expenses report");
  } finally {
    loading.value = false;
  }
}

const groupCols = (label, key) => [
  { label, key },
  { label: "Count", key: "count", type: "int" },
  { label: "Total", key: "total", type: "money" },
  { label: "Share", key: "share_pct", type: "pct", bar: true },
];
const categoryCols = groupCols("Category", "category");
const vendorCols = groupCols("Vendor", "vendor");
const outletCols = groupCols("Outlet", "outlet");

const listCols = [
  { label: "Date", key: "expense_date", value: (r) => fmtDay(r.expense_date) },
  { label: "Title", key: "title" },
  { label: "Category", key: "category" },
  { label: "Vendor", key: "vendor", value: (r) => r.vendor || "—" },
  { label: "Ref no.", key: "reference_no", value: (r) => r.reference_no || "—", muted: true },
  { label: "Outlet", key: "outlet", muted: true },
  { label: "Status", key: "status" },
  { label: "Amount", key: "amount", type: "money" },
  { label: "Tax", key: "tax", type: "money" },
  { label: "Total", key: "total", type: "money" },
];
const listTotals = computed(() => t.value && { title: `${t.value.count} expenses`, amount: t.value.amount, tax: t.value.tax, total: t.value.total });

const donut = computed(() => {
  const rows = data.value?.by_category || [];
  return {
    series: rows.map((r) => r.total),
    options: {
      chart: { type: "donut", fontFamily: 'Inter, "Plus Jakarta Sans", system-ui, sans-serif' },
      labels: rows.map((r) => r.category),
      colors: ["#6366f1", "#10b981", "#f59e0b", "#06b6d4", "#ef4444", "#8b5cf6", "#ec4899", "#84cc16", "#64748b"],
      stroke: { width: 0 },
      legend: { position: "bottom" },
      dataLabels: { enabled: false },
      tooltip: { y: { formatter: (v) => `${sym.value} ${fmtMoney(v)}` } },
      plotOptions: { pie: { donut: { size: "70%", labels: { show: true, total: { show: true, label: "Total", formatter: () => `${sym.value} ${fmtMoney(t.value?.total)}` } } } } },
    },
  };
});

const statusTone = (s) => ({ POSTED: "success", DRAFT: "warning" }[s] || "");

async function onExport(kind) {
  if (!data.value) return;
  exporting.value = true;
  try {
    const report = {
      title: "Expenses Report",
      subtitle: `${reportSubtitle(meta.value)} · ${STATUS_LABELS[status.value]}`,
      filename: exportFilename("expenses", meta.value),
      sections: [
        { title: "By category", columns: categoryCols, rows: data.value.by_category, totals: { category: "Total", count: t.value.count, total: t.value.total } },
        { title: "By vendor", columns: vendorCols, rows: data.value.by_vendor },
        { title: "By outlet", columns: outletCols, rows: data.value.by_outlet },
        { title: "Expense list", columns: listCols, rows: data.value.expenses, totals: listTotals.value },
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
    ref="shell"
    title="Expenses Report"
    description="Where the money went, by category, vendor and outlet"
    icon="ri-wallet-3-line"
    :meta="meta"
    :loading="loading"
    :exporting="exporting"
    @apply="load"
    @export="onExport"
  >
    <template #filters>
      <div class="col-6 col-md-2">
        <label class="form-label small mb-1 text-muted">Status</label>
        <select v-model="status" class="form-select" @change="shell?.apply()">
          <option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>
    </template>

    <div v-if="loading && !data" class="rpt-empty"><span class="spinner-border"></span></div>

    <template v-else-if="t">
      <div class="rpt-kpis">
        <div class="rpt-kpi tone-warning">
          <div class="rpt-kpi-label">Total expenses</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.total) }}</div>
          <div class="rpt-kpi-hint">Tax included {{ fmtMoney(t.tax) }}</div>
        </div>
        <div class="rpt-kpi">
          <div class="rpt-kpi-label">Number of expenses</div>
          <div class="rpt-kpi-value">{{ fmtInt(t.count) }}</div>
          <div class="rpt-kpi-hint">Average {{ sym }} {{ fmtMoney(t.count ? t.total / t.count : 0) }}</div>
        </div>
        <div class="rpt-kpi tone-muted">
          <div class="rpt-kpi-label">Biggest category</div>
          <div class="rpt-kpi-value text-truncate">{{ data.by_category[0]?.category || "—" }}</div>
          <div class="rpt-kpi-hint">{{ data.by_category[0] ? `${sym} ${fmtMoney(data.by_category[0].total)}` : "No expenses" }}</div>
        </div>
        <div class="rpt-kpi tone-muted">
          <div class="rpt-kpi-label">Per day</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(meta.days ? t.total / meta.days : 0) }}</div>
          <div class="rpt-kpi-hint">over {{ meta.days }} days</div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-7">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By category</h5></div>
            <ReportTable :columns="categoryCols" :rows="data.by_category" :totals="{ category: 'Total', count: t.count, total: t.total }" />
          </div>
        </div>
        <div class="col-12 col-lg-5">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">Category split</h5></div>
            <div class="rpt-card-body">
              <apexchart v-if="data.by_category.length" height="300" :options="donut.options" :series="donut.series" />
              <div v-else class="rpt-empty"><i class="ri-pie-chart-line"></i>No expenses</div>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By vendor</h5></div>
            <ReportTable :columns="vendorCols" :rows="data.by_vendor" max-height="360px" />
          </div>
        </div>
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By outlet</h5></div>
            <ReportTable :columns="outletCols" :rows="data.by_outlet" max-height="360px" />
          </div>
        </div>
      </div>

      <div class="rpt-card">
        <div class="rpt-card-head">
          <h5 class="rpt-card-title">Expense list</h5>
          <div class="rpt-card-sub">{{ STATUS_LABELS[status] }}<template v-if="data.truncated"> · showing first {{ data.expenses.length }}</template></div>
        </div>
        <ReportTable :columns="listCols" :rows="data.expenses" :totals="listTotals" max-height="520px">
          <template #cell-title="{ row }">
            <router-link :to="`/cash/expenses/${row.id}`" class="fw-semibold">{{ row.title }}</router-link>
          </template>
          <template #cell-status="{ row }">
            <span class="rpt-pill" :class="statusTone(row.status)">{{ row.status }}</span>
          </template>
        </ReportTable>
      </div>
    </template>
  </ReportShell>
</template>
