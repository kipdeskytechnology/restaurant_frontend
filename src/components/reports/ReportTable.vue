<!-- src/components/reports/ReportTable.vue
     Sortable table driven by the same column definitions the exporters use
     (see utils/reportExport.js). Columns with `bar: true` draw a share-of-
     total bar under a pct value. Override any cell with a `#cell-<key>` slot. -->
<script setup>
import { computed, ref } from "vue";
import { cellValue, formatCell } from "../../utils/reportExport";

const props = defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, default: () => [] },
  totals: { type: Object, default: null },
  emptyText: { type: String, default: "No data for this period" },
  maxHeight: { type: String, default: "" },
  sortable: { type: Boolean, default: true },
});

const NUMERIC = new Set(["money", "int", "qty", "pct"]);
const isNum = (c) => NUMERIC.has(c.type);

const sortIdx = ref(null);
const sortDir = ref(-1);

function sortBy(i) {
  if (!props.sortable || props.columns[i].sortable === false) return;
  if (sortIdx.value === i) sortDir.value = -sortDir.value;
  else {
    sortIdx.value = i;
    sortDir.value = isNum(props.columns[i]) ? -1 : 1;
  }
}

const sorted = computed(() => {
  if (sortIdx.value === null) return props.rows;
  const col = props.columns[sortIdx.value];
  const dir = sortDir.value;
  return [...props.rows].sort((a, b) => {
    const va = cellValue(col, a);
    const vb = cellValue(col, b);
    if (isNum(col)) return ((va ?? -Infinity) - (vb ?? -Infinity)) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });
});

const keyOf = (c, i) => c.key || `col${i}`;
</script>

<template>
  <div class="rpt-table-wrap" :style="maxHeight ? { maxHeight } : null">
    <table class="rpt-table">
      <thead>
        <tr>
          <th
            v-for="(c, i) in columns"
            :key="keyOf(c, i)"
            :class="{ num: isNum(c), sortable: sortable && c.sortable !== false }"
            @click="sortBy(i)"
          >
            {{ c.label }}
            <i v-if="sortIdx === i" :class="sortDir > 0 ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'"></i>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="!rows.length">
          <td :colspan="columns.length" class="rpt-empty">
            <i class="ri-inbox-line"></i>{{ emptyText }}
          </td>
        </tr>
        <tr v-for="(r, ri) in sorted" :key="ri">
          <td v-for="(c, i) in columns" :key="keyOf(c, i)" :class="{ num: isNum(c), muted: c.muted }">
            <slot :name="`cell-${c.key}`" :row="r" :value="cellValue(c, r)">
              <template v-if="c.bar">
                <div class="d-flex align-items-center gap-2 justify-content-end">
                  <div class="rpt-bar flex-grow-1"><span :style="{ width: `${Math.min(100, cellValue(c, r) || 0)}%` }"></span></div>
                  <span style="min-width: 3.2rem">{{ formatCell(c, cellValue(c, r)) }}</span>
                </div>
              </template>
              <template v-else>{{ formatCell(c, cellValue(c, r)) }}</template>
            </slot>
          </td>
        </tr>
      </tbody>
      <tfoot v-if="totals && rows.length">
        <tr>
          <td v-for="(c, i) in columns" :key="keyOf(c, i)" :class="{ num: isNum(c) }">
            {{ cellValue(c, totals, true) === null ? "" : formatCell(c, cellValue(c, totals, true)) }}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
