// src/api/reports.js
//
// Business reports. Every call takes { date_from, date_to, outlet_id } where
// the dates are YYYY-MM-DD store-local calendar days.
import http from "./http";

const get = (path) => (params) => http.get(`/reports/${path}`, { params, timeout: 60000 }).then((r) => r.data);

export const getProfitLoss = get("profit-loss");
export const getSalesSummary = get("sales-summary");
export const getItemSales = get("item-sales");
export const getExpensesReport = get("expenses");
export const getPurchasesReport = get("purchases");
