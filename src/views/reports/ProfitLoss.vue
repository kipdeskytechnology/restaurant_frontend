<!-- src/views/reports/ProfitLoss.vue -->
<script setup>
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";
import ReportShell from "../../components/reports/ReportShell.vue";
import { getProfitLoss } from "../../api/reports";
import { exportPdf, exportXlsx } from "../../utils/reportExport";
import {
  changePct, exportFilename, fmtInt, fmtMoney, fmtPct, periodLabel, reportSubtitle,
} from "../../components/reports/reportUtils";

const toast = useToast();
const loading = ref(false);
const exporting = ref(false);
const data = ref(null);

const meta = computed(() => data.value?.meta || null);
const cur = computed(() => data.value?.current || null);
const prev = computed(() => data.value?.previous || null);
const sym = computed(() => meta.value?.currency_symbol || "K");
const prevLabel = computed(() => (prev.value ? periodLabel(prev.value.date_from, prev.value.date_to) : ""));

async function load(params) {
  loading.value = true;
  try {
    data.value = await getProfitLoss(params);
  } catch (e) {
    toast.error(e?.response?.data?.detail || "Failed to load the profit & loss report");
  } finally {
    loading.value = false;
  }
}

// ---------- statement ----------
// kind: section (heading) | line | subtotal | total. `deduct` lines are shown
// in brackets because they reduce the figure above them.
const statement = computed(() => {
  const c = cur.value;
  const p = prev.value;
  if (!c || !p) return [];

  const categories = new Map();
  for (const r of c.expenses_by_category) categories.set(r.category, { cur: r.amount, prev: 0 });
  for (const r of p.expenses_by_category) {
    const row = categories.get(r.category) || { cur: 0, prev: 0 };
    row.prev = r.amount;
    categories.set(r.category, row);
  }

  const rows = [
    { kind: "section", label: "Income" },
    { kind: "line", label: "Gross sales", cur: c.gross_sales, prev: p.gross_sales },
    { kind: "line", label: "Less: discounts given", cur: c.discounts, prev: p.discounts, deduct: true },
  ];
  if (c.tax || p.tax) {
    rows.push({ kind: "line", label: "Less: tax collected (owed to tax authority)", cur: c.tax, prev: p.tax, deduct: true });
  }
  rows.push(
    { kind: "subtotal", label: "Net sales", cur: c.net_sales, prev: p.net_sales },
    { kind: "section", label: "Cost of sales" },
    { kind: "line", label: "Cost of food & drinks sold (recipe cost)", cur: c.cogs, prev: p.cogs, deduct: true },
    { kind: "subtotal", label: "Gross profit", cur: c.gross_profit, prev: p.gross_profit, margin: [c.gross_margin_pct, p.gross_margin_pct] },
    { kind: "section", label: "Operating expenses" },
  );
  if (!categories.size) {
    rows.push({ kind: "line", label: "No posted expenses in this period", cur: 0, prev: 0, deduct: true, muted: true });
  }
  for (const [label, v] of [...categories.entries()].sort((a, b) => b[1].cur - a[1].cur)) {
    rows.push({ kind: "line", label, cur: v.cur, prev: v.prev, deduct: true });
  }
  rows.push(
    { kind: "subtotal", label: "Total operating expenses", cur: c.expenses_total, prev: p.expenses_total, deduct: true },
    { kind: "total", label: c.net_profit < 0 ? "Net loss" : "Net profit", cur: c.net_profit, prev: p.net_profit, margin: [c.net_margin_pct, p.net_margin_pct] },
  );
  return rows;
});

const plural = (n, word) => `${fmtInt(n)} ${word}${Number(n) === 1 ? "" : "s"}`;

function money(v, deduct = false) {
  const n = Number(v || 0);
  if (deduct && n) return `(${fmtMoney(n)})`;
  if (n < 0) return `-${fmtMoney(-n)}`;
  return fmtMoney(n);
}

// For cost lines, going up is bad — flip the colour, not the number.
function delta(row) {
  const pct = changePct(row.cur, row.prev);
  if (pct === null) return null;
  const good = row.deduct ? pct <= 0 : pct >= 0;
  return { pct, cls: Math.abs(pct) < 0.05 ? "flat" : good ? "up" : "down" };
}

const kpis = computed(() => {
  const c = cur.value;
  const p = prev.value;
  if (!c) return [];
  return [
    { label: "Net sales", value: c.net_sales, prev: p.net_sales, hint: plural(c.orders_count, "order"), tone: "" },
    { label: "Gross profit", value: c.gross_profit, prev: p.gross_profit, hint: `${fmtPct(c.gross_margin_pct)} margin`, tone: "tone-success" },
    { label: "Operating expenses", value: c.expenses_total, prev: p.expenses_total, hint: `${c.expenses_by_category.length} ${c.expenses_by_category.length === 1 ? "category" : "categories"}`, tone: "tone-warning", deduct: true },
    {
      label: c.net_profit < 0 ? "Net loss" : "Net profit",
      value: c.net_profit,
      prev: p.net_profit,
      hint: `${fmtPct(c.net_margin_pct)} of net sales`,
      tone: c.net_profit < 0 ? "tone-danger" : "tone-success",
    },
  ].map((k) => ({ ...k, delta: delta({ cur: k.value, prev: k.prev, deduct: k.deduct }) }));
});

const cashRows = computed(() => {
  const c = cur.value;
  if (!c) return [];
  return [
    { label: "Money collected from customers", hint: "Paid orders incl. tax & tips", value: c.collected },
    { label: "Less: stock purchases", hint: plural(c.purchases_count, "receipt"), value: c.purchases_total ? -c.purchases_total : 0 },
    { label: "Less: operating expenses", hint: "Posted expenses", value: c.expenses_total ? -c.expenses_total : 0 },
  ];
});

const otherInfo = computed(() => {
  const c = cur.value;
  if (!c) return [];
  const rows = [
    { label: "Stock purchased (received)", value: `${sym.value} ${fmtMoney(c.purchases_total)}`, hint: `${plural(c.purchases_count, "receipt")} — becomes cost when used in dishes` },
    { label: "Tips collected", value: `${sym.value} ${fmtMoney(c.tips)}`, hint: "Not counted as income" },
    { label: "Orders voided after payment", value: `${sym.value} ${fmtMoney(c.voided_total)}`, hint: `${plural(c.voided_count, "order")} — already left out of sales` },
    { label: "Draft expenses (not approved)", value: `${sym.value} ${fmtMoney(c.draft_expenses_total)}`, hint: `${plural(c.draft_expenses_count, "expense")} — not included until posted`, warn: c.draft_expenses_count > 0 },
  ];
  if (c.stock_adjustment_gain || c.stock_adjustment_loss) {
    rows.push({
      label: "Manual stock adjustments",
      value: `+${fmtMoney(c.stock_adjustment_gain)} / -${fmtMoney(c.stock_adjustment_loss)}`,
      hint: "Counts, wastage & corrections — not included in profit",
    });
  }
  return rows;
});

// ---------- export ----------
async function onExport(kind) {
  if (!data.value) return;
  exporting.value = true;
  try {
    const c = cur.value;
    const report = {
      title: "Profit & Loss Statement",
      subtitle: `${reportSubtitle(meta.value)} · compared with ${prevLabel.value}`,
      filename: exportFilename("profit-and-loss", meta.value),
      sections: [
        {
          title: "Statement",
          columns: [
            { label: "", key: "label" },
            { label: "This period", key: "cur", type: "money" },
            { label: "Previous period", key: "prev", type: "money" },
            { label: "Change %", key: "change", type: "pct" },
          ],
          rows: statement.value.map((r) => ({
            ...r,
            label: r.kind === "line" ? `    ${r.label}` : r.kind === "section" ? r.label.toUpperCase() : r.label,
            change: changePct(r.cur, r.prev), // before costs are flipped negative
            cur: r.deduct && r.cur ? -r.cur : r.cur,
            prev: r.deduct && r.prev ? -r.prev : r.prev,
            _heading: r.kind === "section",
            _emphasis: r.kind !== "line",
          })),
        },
        {
          title: "Cash view",
          columns: [{ label: "", key: "label" }, { label: "Amount", key: "value", type: "money" }],
          rows: cashRows.value,
          totals: { label: "Net cash result", value: c.cash_result },
        },
        {
          title: "Other information",
          columns: [{ label: "", key: "label" }, { label: "Value", key: "value" }, { label: "Note", key: "hint" }],
          rows: otherInfo.value,
        },
      ],
    };
    if (kind === "pdf") await exportPdf(report);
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
    title="Profit & Loss"
    description="Income, cost of sales and expenses for the period"
    icon="ri-scales-3-line"
    :meta="meta"
    :loading="loading"
    :exporting="exporting"
    @apply="load"
    @export="onExport"
  >
    <div v-if="loading && !data" class="rpt-empty"><span class="spinner-border"></span></div>

    <template v-else-if="cur">
      <div class="rpt-kpis">
        <div v-for="k in kpis" :key="k.label" class="rpt-kpi" :class="k.tone">
          <div class="rpt-kpi-label">{{ k.label }}</div>
          <div class="rpt-kpi-value">{{ sym }} {{ money(k.value) }}</div>
          <div class="rpt-kpi-hint d-flex align-items-center gap-2 flex-wrap">
            <span>{{ k.hint }}</span>
            <span v-if="k.delta" class="rpt-delta" :class="k.delta.cls" :title="`Previous: ${sym} ${money(k.prev)}`">
              <i :class="k.delta.pct >= 0 ? 'ri-arrow-up-line' : 'ri-arrow-down-line'"></i>
              {{ Math.abs(k.delta.pct).toFixed(1) }}%
            </span>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-xl-8">
          <div class="rpt-card">
            <div class="rpt-card-head">
              <div>
                <h5 class="rpt-card-title">Statement</h5>
                <div class="rpt-card-sub">Compared with {{ prevLabel }}</div>
              </div>
            </div>
            <div class="table-responsive">
              <table class="rpt-table pl-table">
                <thead>
                  <tr>
                    <th></th>
                    <th class="num">This period</th>
                    <th class="num">Previous</th>
                    <th class="num">Change</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(r, i) in statement" :key="i" :class="`pl-${r.kind}`">
                    <template v-if="r.kind === 'section'">
                      <td colspan="4">{{ r.label }}</td>
                    </template>
                    <template v-else>
                      <td :class="{ muted: r.muted }">
                        {{ r.label }}
                        <span v-if="r.margin" class="pl-margin">{{ fmtPct(r.margin[0]) }} margin</span>
                      </td>
                      <td class="num" :class="{ 'text-danger': r.kind === 'total' && r.cur < 0 }">
                        {{ r.kind === 'total' ? sym + ' ' : '' }}{{ money(r.cur, r.deduct) }}
                      </td>
                      <td class="num muted">{{ money(r.prev, r.deduct) }}</td>
                      <td class="num">
                        <span v-if="delta(r)" class="rpt-delta" :class="delta(r).cls">
                          {{ delta(r).pct >= 0 ? '+' : '' }}{{ delta(r).pct.toFixed(1) }}%
                        </span>
                        <span v-else class="muted">—</span>
                      </td>
                    </template>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-xl-4">
          <div class="rpt-card">
            <div class="rpt-card-head">
              <div>
                <h5 class="rpt-card-title">Cash view</h5>
                <div class="rpt-card-sub">Money in vs money out this period</div>
              </div>
            </div>
            <div class="rpt-card-body">
              <div v-for="r in cashRows" :key="r.label" class="cash-row">
                <div>
                  <div class="cash-label">{{ r.label }}</div>
                  <div class="cash-hint">{{ r.hint }}</div>
                </div>
                <div class="cash-val" :class="{ neg: r.value < 0 }">{{ money(Math.abs(r.value), r.value < 0) }}</div>
              </div>
              <div class="cash-row cash-total">
                <div class="cash-label">Net cash result</div>
                <div class="cash-val" :class="{ 'text-danger': cur.cash_result < 0 }">{{ sym }} {{ money(cur.cash_result) }}</div>
              </div>
              <div class="rpt-note mt-2">
                <i class="ri-information-line"></i>
                <span>Differs from net profit because stock bought is paid for now but only becomes a cost when it is used.</span>
              </div>
            </div>
          </div>

          <div class="rpt-card">
            <div class="rpt-card-head"><h5 class="rpt-card-title">Other information</h5></div>
            <div class="rpt-card-body">
              <div v-for="r in otherInfo" :key="r.label" class="cash-row">
                <div>
                  <div class="cash-label">
                    {{ r.label }}
                    <span v-if="r.warn" class="rpt-pill warning ms-1">Check</span>
                  </div>
                  <div class="cash-hint">{{ r.hint }}</div>
                </div>
                <div class="cash-val">{{ r.value }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="rpt-note mb-3">
        <i class="ri-information-line"></i>
        <span>
          Sales are paid orders by the day they were opened. Cost of sales is each dish's recipe ingredients at
          current average cost — dishes without a recipe count as zero cost. Expenses include posted expenses only.
          <template v-if="meta.outlet_id"> Store-wide expenses not assigned to an outlet are left out when an outlet is selected.</template>
        </span>
      </div>
    </template>
  </ReportShell>
</template>

<style scoped>
.pl-table td:first-child { padding-left: 1.75rem; }
.pl-section td {
  padding-left: 0.75rem !important;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--ct-primary, #6366f1);
  background: rgba(99, 102, 241, 0.04);
}
.pl-subtotal td { font-weight: 700; background: var(--ct-tertiary-bg, #f8fafc); }
.pl-subtotal td:first-child { padding-left: 0.75rem; }
.pl-total td {
  font-family: "Plus Jakarta Sans", sans-serif;
  font-weight: 800;
  font-size: 1rem;
  background: rgba(16, 185, 129, 0.08);
  border-top: 2px solid var(--ct-body-color, #0f172a);
  border-bottom: 3px double var(--ct-body-color, #0f172a);
}
.pl-total td:first-child { padding-left: 0.75rem; }
.pl-margin {
  margin-left: 0.4rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ct-secondary-color, #64748b);
}

.cash-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.55rem 0;
  border-bottom: 1px dashed var(--ct-border-color, #e6e9ef);
}
.cash-label { font-weight: 600; font-size: 0.88rem; color: var(--ct-body-color, #1e293b); }
.cash-hint { font-size: 0.74rem; color: var(--ct-secondary-color, #64748b); }
.cash-val { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cash-val.neg { color: var(--ct-secondary-color, #64748b); }
.cash-total { border-bottom: 0; border-top: 2px solid var(--ct-body-color, #0f172a); margin-top: 0.25rem; }
.cash-total .cash-label, .cash-total .cash-val { font-weight: 800; font-size: 1rem; }
</style>
