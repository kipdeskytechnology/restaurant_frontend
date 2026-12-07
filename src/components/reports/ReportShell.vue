<!-- src/components/reports/ReportShell.vue
     Page frame shared by every report: title, period presets, date range,
     outlet picker and Excel/PDF export. The chosen filters live in the URL
     (?preset=&from=&to=&outlet=) so a report can be refreshed or bookmarked.
     Emits `apply` with API params whenever the filters are applied. -->
<script setup>
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import DefaultLayout from "../../layouts/DefaultLayout.vue";
import SearchSelect from "../SearchSelect.vue";
import { listOutlets } from "../../api/systemOutlets";
import { PRESETS, presetRange, reportSubtitle } from "./reportUtils";
import "../../styles/reports.css";

const props = defineProps({
  title: { type: String, required: true },
  description: { type: String, default: "" },
  icon: { type: String, default: "ri-file-chart-line" },
  meta: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  exporting: { type: Boolean, default: false },
  canExport: { type: Boolean, default: true },
});

const emit = defineEmits(["apply", "export"]);

const route = useRoute();
const router = useRouter();

const q = route.query;
const preset = ref(PRESETS.some((p) => p.value === q.preset) ? q.preset : q.from ? "custom" : "this_month");
const initial = preset.value === "custom" ? { from: q.from, to: q.to || q.from } : presetRange(preset.value);
const from = ref(initial.from);
const to = ref(initial.to);
const outletId = ref(q.outlet ? Number(q.outlet) : null);

const outlets = ref([]);
const outletOptions = computed(() => outlets.value.map((o) => ({ label: o.name ?? `Outlet #${o.id}`, value: o.id })));

const rangeError = computed(() => {
  if (!from.value || !to.value) return "Pick both dates";
  if (from.value > to.value) return "Start date is after end date";
  return "";
});

function onPreset() {
  if (preset.value === "custom") return;
  const r = presetRange(preset.value);
  from.value = r.from;
  to.value = r.to;
  apply();
}

function onDateEdit() {
  preset.value = "custom";
}

function apply() {
  if (rangeError.value) return;
  const query = { ...route.query, preset: preset.value };
  if (preset.value === "custom") Object.assign(query, { from: from.value, to: to.value });
  else { delete query.from; delete query.to; }
  if (outletId.value) query.outlet = String(outletId.value);
  else delete query.outlet;
  router.replace({ query });

  emit("apply", {
    date_from: from.value,
    date_to: to.value,
    outlet_id: outletId.value ?? undefined,
  });
}

onMounted(async () => {
  apply();
  try {
    outlets.value = (await listOutlets()) || [];
  } catch {
    outlets.value = []; // no outlet access → the API pins the user to their own outlet
  }
});

defineExpose({ apply });
</script>

<template>
  <DefaultLayout>
    <div class="rpt-page" style="zoom: 80%">
      <div class="rpt-head">
        <div class="d-flex align-items-center gap-3">
          <router-link to="/reports" class="rpt-back" title="All reports">
            <i class="ri-arrow-left-line"></i>
          </router-link>
          <div class="rpt-head-icon"><i :class="icon"></i></div>
          <div>
            <h2 class="rpt-title">{{ title }}</h2>
            <div class="rpt-sub">{{ meta ? reportSubtitle(meta) : description }}</div>
          </div>
        </div>
        <div v-if="canExport" class="d-flex gap-2 rpt-no-print">
          <button class="btn btn-light" :disabled="loading || exporting || !meta" @click="emit('export', 'xlsx')">
            <i class="ri-file-excel-2-line me-1 text-success"></i> Excel
          </button>
          <button class="btn btn-light" :disabled="loading || exporting || !meta" @click="emit('export', 'pdf')">
            <i class="ri-file-pdf-2-line me-1 text-danger"></i> PDF
          </button>
        </div>
      </div>

      <div class="card rpt-toolbar mb-3 rpt-no-print">
        <div class="card-body py-2">
          <div class="row g-2 align-items-end">
            <div class="col-12 col-md-3 col-xl-2">
              <label class="form-label small mb-1 text-muted">Period</label>
              <select v-model="preset" class="form-select" @change="onPreset">
                <option v-for="p in PRESETS" :key="p.value" :value="p.value">{{ p.label }}</option>
              </select>
            </div>
            <div class="col-6 col-md-2">
              <label class="form-label small mb-1 text-muted">From</label>
              <input v-model="from" type="date" class="form-control" @input="onDateEdit" />
            </div>
            <div class="col-6 col-md-2">
              <label class="form-label small mb-1 text-muted">To</label>
              <input v-model="to" type="date" class="form-control" @input="onDateEdit" />
            </div>
            <div v-if="outletOptions.length > 1" class="col-12 col-md-3">
              <label class="form-label small mb-1 text-muted">Outlet</label>
              <SearchSelect
                v-model="outletId"
                :options="outletOptions"
                placeholder="All outlets"
                :nullLabel="'All outlets'"
                :clearable="true"
              />
            </div>
            <slot name="filters" />
            <div class="col-12 col-md-auto d-flex align-items-center gap-2">
              <button class="btn btn-primary" :disabled="loading || !!rangeError" @click="apply">
                <span v-if="loading" class="spinner-border spinner-border-sm me-1"></span>
                <i v-else class="ri-play-line me-1"></i> Run report
              </button>
              <span v-if="rangeError" class="small text-danger">{{ rangeError }}</span>
            </div>
          </div>
        </div>
      </div>

      <slot />
    </div>
  </DefaultLayout>
</template>
