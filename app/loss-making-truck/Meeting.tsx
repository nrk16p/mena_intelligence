"use client"

import { useRef, useState } from "react"
import { ClipboardCopy, Download } from "lucide-react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import { DEPTS, deptKey, deptSheets, kpis, reportText, sortNotes, type Note, type Snapshot } from "@/lib/loss-truck"
import { clsMuted, clsPanel, summaryRows } from "./helpers"
import { NoteRow } from "./NoteForm"
import { EmptyBox } from "./ui"

function download(name: string, sheets: { name: string; rows: (string | number | null)[][] }[]) {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows)
    ws["!cols"] = s.rows[0]?.map((_, i) => ({ wch: Math.min(48, Math.max(8, ...s.rows.slice(0, 60).map((r) => String(r[i] ?? "").length * 1.2))) }))
    XLSX.utils.book_append_sheet(wb, ws, s.name)
  }
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
  saveAs(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name)
}

export function Meeting({ snap, notes, onStatus, onDeleted }: { snap: Snapshot; notes: Note[]; onStatus: (id: string, s: Note["status"]) => void; onDeleted: (id: string) => void }) {
  const [copied, setCopied] = useState<"" | "ok" | "manual">("")
  const ta = useRef<HTMLTextAreaElement>(null)
  const sorted = sortNotes(notes)
  const text = reportText(snap.month_th, kpis(snap.trucks), sorted)
  const withTrucks = new Set(snap.trucks.filter((t) => t.streak >= 2).map((t) => deptKey(t.dept)))
  const depts = (DEPTS as readonly string[]).filter((d) => sorted.some((n) => n.dept === d) || withTrucks.has(d))

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied("ok") }
    catch { ta.current?.focus(); ta.current?.select(); setCopied("manual") }
    setTimeout(() => setCopied(""), 3000)
  }
  const fileName = (who: string) => `Loss-Making Truck ${snap.month_th} มติประชุม ${who}.xlsx`
  const exportAll = () => download(fileName("ทุกแผนก"), [{ name: "สรุปมติ", rows: summaryRows(sorted) }, ...depts.flatMap((d) => deptSheets(d, snap.trucks, notes))])
  const exportOne = (d: string) => download(fileName(d), deptSheets(d, snap.trucks, notes))

  return (
    <section aria-labelledby="mt-h" className={`${clsPanel} p-4`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 id="mt-h" className="text-[17px] font-semibold">มติประชุมเดือนนี้</h2><p className={`text-[12px] ${clsMuted}`}>{sorted.length} มติ · {new Set(sorted.map((n) => n.k)).size} คัน</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[13px] font-medium hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5"><ClipboardCopy className="size-4" aria-hidden />{copied === "ok" ? "คัดลอกแล้ว" : copied === "manual" ? "เลือกข้อความไว้แล้ว กด Ctrl+C" : "คัดลอกสรุป"}</button>
          <button type="button" onClick={exportAll} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-emerald-700"><Download className="size-4" aria-hidden />Excel ทุกแผนก</button>
        </div>
      </div>
      {depts.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className={`text-[12px] ${clsMuted}`}>Excel แยกแผนก</span>
          {depts.map((d) => <button key={d} type="button" onClick={() => exportOne(d)} className="rounded-md border border-gray-200 px-2 py-0.5 text-[12px] hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5">{d}</button>)}
        </div>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {sorted.length === 0 ? <EmptyBox>ยังไม่มีมติ เลือกรถในตารางแล้วบันทึกได้เลย</EmptyBox> :
            [...new Set(sorted.map((n) => n.dept))].map((d) => (
              <div key={d}><h3 className="mb-1.5 text-[14px] font-semibold">{d} <span className={`font-normal ${clsMuted}`}>{sorted.filter((n) => n.dept === d).length}</span></h3>
                <ul className="space-y-2">{sorted.filter((n) => n.dept === d).map((n) => <NoteRow key={n._id} note={n} showTruck onStatus={onStatus} onDeleted={onDeleted} />)}</ul></div>
            ))}
        </div>
        <label className={`block text-[12px] ${clsMuted}`}>ข้อความสำหรับส่งไลน์
          <textarea ref={ta} readOnly value={text} rows={14} onFocus={(e) => e.currentTarget.select()} className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50 p-2.5 text-[13px] text-gray-800 dark:border-white/10 dark:bg-white/5 dark:text-gray-200" />
        </label>
      </div>
    </section>
  )
}
