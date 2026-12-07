<!-- src/views/reports/ReportsHome.vue -->
<script setup>
import DefaultLayout from "../../layouts/DefaultLayout.vue";
import "../../styles/reports.css";

const reports = [
  {
    to: "/reports/profit-loss",
    icon: "ri-scales-3-line",
    title: "Profit & Loss",
    text: "Sales, cost of food sold, expenses and net profit for any period — compared with the period before. Includes a cash view with stock purchases.",
    tags: ["Sales", "Cost of sales", "Expenses", "Purchases"],
    tone: "indigo",
  },
  {
    to: "/reports/sales",
    icon: "ri-line-chart-line",
    title: "Sales Summary",
    text: "Daily sales, payment methods, order types, busiest hours and days, and sales per staff member and outlet.",
    tags: ["Daily", "Payments", "Hours", "Staff"],
    tone: "green",
  },
  {
    to: "/reports/items",
    icon: "ri-restaurant-2-line",
    title: "Menu Item Performance",
    text: "Best and worst sellers with quantity, sales, recipe cost, profit and margin for every dish and category.",
    tags: ["Best sellers", "Margins", "Categories"],
    tone: "amber",
  },
  {
    to: "/reports/expenses",
    icon: "ri-wallet-3-line",
    title: "Expenses Report",
    text: "Expenses by category, vendor and outlet with a full list you can export for your accountant.",
    tags: ["Categories", "Vendors", "Detail"],
    tone: "rose",
  },
  {
    to: "/reports/purchases",
    icon: "ri-truck-line",
    title: "Purchases Report",
    text: "Stock received by supplier and by item, with average unit cost and every receipt in the period.",
    tags: ["Suppliers", "Items", "Receipts"],
    tone: "cyan",
  },
];
</script>

<template>
  <DefaultLayout>
    <div class="rpt-page" style="zoom: 80%">
      <div class="rpt-head">
        <div class="d-flex align-items-center gap-3">
          <div class="rpt-head-icon"><i class="ri-file-chart-line"></i></div>
          <div>
            <h2 class="rpt-title">Reports</h2>
            <div class="rpt-sub">Pick a report, choose a period, then export to Excel or PDF.</div>
          </div>
        </div>
      </div>

      <div class="hub-grid">
        <router-link v-for="r in reports" :key="r.to" :to="r.to" class="hub-card" :class="`tone-${r.tone}`">
          <div class="hub-icon"><i :class="r.icon"></i></div>
          <div class="hub-body">
            <h5 class="hub-title">{{ r.title }} <i class="ri-arrow-right-line hub-arrow"></i></h5>
            <p class="hub-text">{{ r.text }}</p>
            <div class="d-flex flex-wrap gap-1">
              <span v-for="tag in r.tags" :key="tag" class="rpt-pill">{{ tag }}</span>
            </div>
          </div>
        </router-link>
      </div>
    </div>
  </DefaultLayout>
</template>

<style scoped>
.hub-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 1rem;
}
.hub-card {
  display: flex;
  gap: 1rem;
  padding: 1.15rem;
  background: var(--ct-card-bg, #fff);
  border: 1px solid var(--ct-border-color, #e6e9ef);
  border-radius: 16px;
  color: inherit;
  text-decoration: none;
  transition: box-shadow 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
}
.hub-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
  border-color: rgba(99, 102, 241, 0.35);
}
.hub-icon {
  width: 50px;
  height: 50px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  font-size: 1.4rem;
  color: #fff;
  flex-shrink: 0;
}
.tone-indigo .hub-icon { background: linear-gradient(135deg, #6366f1, #8b5cf6); }
.tone-green  .hub-icon { background: linear-gradient(135deg, #10b981, #06b6d4); }
.tone-amber  .hub-icon { background: linear-gradient(135deg, #f59e0b, #f97316); }
.tone-rose   .hub-icon { background: linear-gradient(135deg, #ef4444, #ec4899); }
.tone-cyan   .hub-icon { background: linear-gradient(135deg, #06b6d4, #3b82f6); }
.hub-title {
  font-family: "Plus Jakarta Sans", sans-serif;
  font-weight: 800;
  font-size: 1.05rem;
  margin: 0 0 0.3rem;
  color: var(--ct-body-color, #0f172a);
}
.hub-arrow { font-size: 0.95rem; opacity: 0; transition: opacity 0.15s ease, transform 0.15s ease; }
.hub-card:hover .hub-arrow { opacity: 1; transform: translateX(3px); }
.hub-text {
  font-size: 0.85rem;
  color: var(--ct-secondary-color, #64748b);
  margin-bottom: 0.6rem;
}
</style>
