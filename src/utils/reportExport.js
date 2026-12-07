// Shared Excel / PDF export for the Reports pages.
//
// A report is described once as a list of sections, and both exporters render
// from that description:
//
//   {
//     title: "Profit & Loss",
//     subtitle: "1 Sep 2026 – 30 Sep 2026 · All outlets",
//     filename: "profit-loss_2026-09-01_2026-09-30",
//     sections: [{
//       title: "By category",            // heading in the PDF, sheet name in Excel
//       columns: [{ label: "Category", key: "category" },
//                 { label: "Sales", key: "net_sales", type: "money" }],
//       rows: [...],                     // objects read via column.key / column.value(row)
//       totals: { category: "Total", net_sales: 123 },   // optional footer row
//     }],
//   }
//
// Column types: text (default) | money | int | qty | pct. SheetJS and jsPDF are
// loaded on demand — both are large and most visits never export.

const XLSX_FORMATS = {
  money: "#,##0.00",
  int: "#,##0",
  qty: "General",
  pct: '0.0"%"',
};

const NUMERIC = new Set(["money", "int", "qty", "pct"]);

// Totals rows are read by key only: a column's `value` formatter (dates,
// labels) is meant for data rows and would garble "Total" or a missing cell.
export function cellValue(col, row, isTotal = false) {
  if (!row) return "";
  if (row._heading && NUMERIC.has(col.type)) return ""; // section heading rows carry a label only
  const v = !isTotal && typeof col.value === "function" ? col.value(row) : row[col.key];
  if (NUMERIC.has(col.type)) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return v ?? "";
}

export function formatCell(col, v) {
  if (!NUMERIC.has(col.type) || v === "") return String(v ?? "");
  if (v === null || v === undefined) return "—";
  if (col.type === "money") return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (col.type === "pct") return `${v.toFixed(1)}%`;
  if (col.type === "int") return Math.round(v).toLocaleString();
  return v.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

// Excel sheet names: max 31 chars, no []:*?/\ and unique within the workbook.
export function sheetName(title, used) {
  const base = String(title || "Sheet").replace(/[[\]:*?/\\]/g, " ").slice(0, 31).trim() || "Sheet";
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) {
    const suffix = ` (${i})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

// Array-of-arrays for one section, with a report header above the table.
export function sectionAoa(report, section) {
  const aoa = [
    [report.title + (section.title ? ` — ${section.title}` : "")],
    [report.subtitle || ""],
    [],
    section.columns.map((c) => c.label),
  ];
  const toRow = (row, isTotal = false) =>
    section.columns.map((c) => {
      const v = cellValue(c, row, isTotal);
      if (!NUMERIC.has(c.type)) return v;
      return v === null || v === "" ? "" : { t: "n", v, z: XLSX_FORMATS[c.type] };
    });
  for (const row of section.rows || []) aoa.push(toRow(row));
  if (section.totals) aoa.push(toRow(section.totals, true));
  return aoa;
}

export async function exportXlsx(report) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const used = new Set();
  for (const section of report.sections) {
    const ws = XLSX.utils.aoa_to_sheet(sectionAoa(report, section));
    ws["!cols"] = section.columns.map((c) => ({ wch: NUMERIC.has(c.type) ? 14 : Math.max(12, c.label.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName(section.sheet || section.title || report.title, used));
  }
  XLSX.writeFile(wb, `${report.filename}.xlsx`, { compression: true });
}

export async function exportPdf(report, { orientation = "portrait" } = {}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation, unit: "pt", format: "a4" });
  const margin = 36;

  doc.setFont(undefined, "bold");
  doc.setFontSize(15);
  doc.text(report.title, margin, 40);
  doc.setFont(undefined, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100);
  doc.text(report.subtitle || "", margin, 56);
  doc.text(`Generated ${new Date().toLocaleString()}`, margin, 69);
  doc.setTextColor(0);

  let y = 88;
  for (const section of report.sections) {
    if (section.pdf === false) continue;
    if (y > doc.internal.pageSize.getHeight() - 90) {
      doc.addPage();
      y = 40;
    }
    if (section.title) {
      doc.setFont(undefined, "bold");
      doc.setFontSize(11);
      doc.text(section.title, margin, y);
      doc.setFont(undefined, "normal");
      y += 6;
    }
    const fmtRow = (row) => section.columns.map((c) => formatCell(c, cellValue(c, row)));
    const columnStyles = {};
    section.columns.forEach((c, i) => {
      if (NUMERIC.has(c.type)) columnStyles[i] = { halign: "right" };
    });
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [section.columns.map((c) => c.label)],
      body: (section.rows || []).map(fmtRow),
      foot: section.totals
        ? [section.columns.map((c) => {
            const v = cellValue(c, section.totals, true);
            return v === null ? "" : formatCell(c, v);
          })]
        : undefined,
      showFoot: "lastPage",
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 4, lineColor: [226, 232, 240], lineWidth: 0.5 },
      headStyles: { fillColor: [99, 102, 241], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: "bold" },
      columnStyles,
      didParseCell: (data) => {
        const row = section.rows?.[data.row.index];
        if (data.section === "body" && row?._emphasis) data.cell.styles.fontStyle = "bold";
        if (data.section !== "body" && NUMERIC.has(section.columns[data.column.index]?.type)) {
          data.cell.styles.halign = "right";
        }
      },
    });
    y = doc.lastAutoTable.finalY + 22;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    doc.text(report.title, margin, h - 18);
    doc.text(`Page ${i} of ${pages}`, w - margin, h - 18, { align: "right" });
  }
  doc.save(`${report.filename}.pdf`);
}
