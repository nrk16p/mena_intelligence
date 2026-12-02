import * as XLSX from "xlsx"
import { saveAs } from "file-saver"

export type Sheet = { name: string; rows: (string | number | null)[][] }

/** Build an .xlsx in the browser and hand it to the user (column widths from the first 60 rows). */
export function downloadXlsx(name: string, sheets: Sheet[]) {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows)
    ws["!cols"] = s.rows[0]?.map((_, i) => ({ wch: Math.min(48, Math.max(8, ...s.rows.slice(0, 60).map((r) => String(r[i] ?? "").length * 1.2))) }))
    if (s.rows.length > 1) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s.rows.length - 1, c: (s.rows[0]?.length ?? 1) - 1 } }) }
    XLSX.utils.book_append_sheet(wb, ws, s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31))
  }
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
  saveAs(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name)
}
