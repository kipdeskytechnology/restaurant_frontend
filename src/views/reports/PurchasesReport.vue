<!-- src/views/reports/PurchasesReport.vue -->
<script setup>
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";
import ReportShell from "../../components/reports/ReportShell.vue";
import ReportTable from "../../components/reports/ReportTable.vue";
import { getPurchasesReport } from "../../api/reports";
import { exportPdf, exportXlsx } from "../../utils/reportExport";
import { exportFilename, fmtDateTime, fmtInt, fmtMoney, reportSubtitle } from "../../components/reports/reportUtils";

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
    data.value = await getPurchasesReport(params);
  } catch (e) {
    toast.error(e?.response?.data?.detail || "Failed to load the purchases report");
  } finally {
    loading.value = false;
  }
}

const supplierCols = [
  { label: "Supplier", key: "supplier" },
  { label: "Receipts", key: "receipts", type: "int" },
  { label: "Total", key: "total", type: "money" },
  { label: "Share", key: "share_pct", type: "pct", bar: true },
];

const itemCols = [
  { label: "Item", key: "item" },
  { label: "Category", key: "category", muted: true },
  { label: "Qty", key: "qty", type: "qty" },
  { label: "Unit", key: "uom", value: (r) => r.uom || "", muted: true },
  { label: "Avg unit cost", key: "avg_unit_cost", type: "money" },
  { label: "Receipts", key: "receipts", type: "int" },
  { label: "Total", key: "total", type: "money" },
  { label: "Share", key: "share_pct", type: "pct", bar: true },
];

const receiptCols = [
  { label: "Received", key: "received_at", value: (r) => fmtDateTime(r.received_at), sortable: false },
  { label: "Receipt", key: "id", value: (r) => `#${r.id}` },
  { label: "Supplier", key: "supplier" },
  { label: "PO", key: "po_number", value: (r) => r.po_number || "Direct", muted: true },
  { label: "Outlet", key: "outlet", muted: true },
  { label: "Received by", key: "received_by", muted: true },
  { label: "Lines", key: "lines", type: "int" },
  { label: "Total", key: "total", type: "money" },
];

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  const rows = data.value?.by_item || [];
  return q ? rows.filter((r) => `${r.item} ${r.category} ${r.sku || ""}`.toLowerCase().includes(q)) : rows;
});
const filteredReceipts = computed(() => {
  const q = search.value.trim().toLowerCase();
  const rows = data.value?.receipts || [];
  return q ? rows.filter((r) => `${r.id} ${r.supplier} ${r.po_number || ""} ${r.received_by}`.toLowerCase().includes(q)) : rows;
});

const grand = computed(() => t.value && { total: t.value.total });

const supplierChart = computed(() => {
  const rows = (data.value?.by_supplier || []).slice(0, 8);
  return {
    series: [{ name: "Purchases", data: rows.map((r) => r.total) }],
    options: {
      chart: { type: "bar", toolbar: { show: false }, fontFamily: 'Inter, "Plus Jakarta Sans", system-ui, sans-serif' },
      colors: ["#06b6d4"],
      plotOptions: { bar: { horizontal: true, barHeight: "60%", borderRadius: 3 } },
      dataLabels: { enabled: false },
      xaxis: { categories: rows.map((r) => r.supplier), labels: { formatter: (v) => fmtInt(v) } },
      tooltip: { y: { formatter: (v) => `${sym.value} ${fmtMoney(v)}` } },
      grid: { borderColor: "rgba(100,116,139,0.15)" },
    },
  };
});

async function onExport(kind) {
  if (!data.value) return;
  exporting.value = true;
  try {
    const report = {
      title: "Purchases Report",
      subtitle: reportSubtitle(meta.value),
      filename: exportFilename("purchases", meta.value),
      sections: [
        { title: "By supplier", columns: supplierCols, rows: data.value.by_supplier, totals: { supplier: "Total", receipts: t.value.receipts, total: t.value.total } },
        { title: "By item", columns: itemCols, rows: data.value.by_item, totals: { item: "Total", ...grand.value } },
        { title: "Receipts", columns: receiptCols, rows: data.value.receipts, totals: { supplier: `${t.value.receipts} receipts`, ...grand.value } },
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
    title="Purchases Report"
    description="Stock received from suppliers"
    icon="ri-truck-line"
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
          <div class="rpt-kpi-label">Total purchases</div>
          <div class="rpt-kpi-value">{{ sym }} {{ fmtMoney(t.total) }}</div>
          <div class="rpt-kpi-hint">Voided receipts excluded</div>
        </div>
        <div class="rpt-kpi tone-success">
          <div class="rpt-kpi-label">Receipts</div>
          <div class="rpt-kpi-value">{{ fmtInt(t.receipts) }}</div>
          <div class="rpt-kpi-hint">Average {{ sym }} {{ fmtMoney(t.avg_receipt) }}</div>
        </div>
        <div class="rpt-kpi tone-muted">
          <div class="rpt-kpi-label">Suppliers used</div>
          <div class="rpt-kpi-value">{{ fmtInt(t.suppliers) }}</div>
          <div class="rpt-kpi-hint">{{ data.by_supplier[0] ? `Top: ${data.by_supplier[0].supplier}` : "—" }}</div>
        </div>
        <div class="rpt-kpi tone-muted">
          <div class="rpt-kpi-label">Items bought</div>
          <div class="rpt-kpi-value">{{ fmtInt(t.items) }}</div>
          <div class="rpt-kpi-hint">different stock items</div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">By supplier</h5></div>
            <ReportTable :columns="supplierCols" :rows="data.by_supplier" :totals="{ supplier: 'Total', receipts: t.receipts, total: t.total }" max-height="340px" />
          </div>
        </div>
        <div class="col-12 col-lg-6">
          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">Top suppliers</h5></div>
            <div class="rpt-card-body">
              <apexchart v-if="data.by_supplier.length" height="280" :options="supplierChart.options" :series="supplierChart.series" />
              <div v-else class="rpt-empty"><i class="ri-truck-line"></i>No purchases</div>
            </div>
          </div>
        </div>
      </div>

      <div class="rpt-card">
        <div class="rpt-card-head">
          <div class="rpt-tabs">
            <button :class="{ active: tab === 'items' }" @click="tab = 'items'">By item ({{ data.by_item.length }})</button>
            <button :class="{ active: tab === 'receipts' }" @click="tab = 'receipts'">Receipts ({{ data.receipts.length }})</button>
          </div>
          <input v-model="search" type="search" class="form-control form-control-sm" style="max-width: 260px" placeholder="Search…" />
        </div>
        <ReportTable v-if="tab === 'items'" :columns="itemCols" :rows="filteredItems" :totals="search ? null : { item: 'Total', ...grand }" max-height="520px" />
        <ReportTable v-else :columns="receiptCols" :rows="filteredReceipts" :totals="search ? null : { supplier: `${t.receipts} receipts`, ...grand }" max-height="520px">
          <template #cell-id="{ row }">
            <router-link :to="`/purchasing/receipts/${row.id}`" class="fw-semibold">#{{ row.id }}</router-link>
          </template>
        </ReportTable>
      </div>

      <div class="rpt-note mb-3">
        <i class="ri-information-line"></i>
        <span>Quantities are in the unit the stock was received in. Purchases are shown by the date the goods were received.</span>
      </div>
    </template>
  </ReportShell>
</template>
