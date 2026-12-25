"use client"

import { useRef, useState } from "react"
import { ClipboardCopy, Download } from "lucide-react"
import { downloadXlsx as download } from "./excel"
import { DEPTS, decidedKeys, deptKey, deptSheets, kpis, reportText, sortNotes, type Note, type Snapshot } from "@/lib/loss-truck"
import { clsMuted, clsPanel, summaryRows } from "./helpers"
import { NoteRow } from "./NoteForm"
import { EmptyBox, ErrorBox, Skeleton } from "./ui"

export function Meeting({ snap, notes, notesState, notesErr, onRetryNotes, onStatus, onDeleted, onShowUndecided }: {
  snap: Snapshot; notes: Note[]; notesState: "loading" | "error" | "ok"; notesErr: string; onRetryNotes: () => void
  onStatus: (id: string, s: Note["status"]) => void; onDeleted: (id: string) => void; onShowUndecided: () => void
}) {
  const ok = notesState === "ok"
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
  const two = snap.trucks.filter((t) => t.streak >= 2); const done = decidedKeys(notes)
  const nDone = two.filter((t) => done.has(t.k)).length; const nLeft = two.length - nDone
  const fileName = (who: string) => `Loss-Making Truck ${snap.month_th} มติประชุม ${who}.xlsx`
  const exportAll = () => download(fileName("ทุกแผนก"), [{ name: "สรุปมติ", rows: summaryRows(sorted) }, ...depts.flatMap((d) => deptSheets(d, snap.trucks, notes))])
  const exportOne = (d: string) => download(fileName(d), deptSheets(d, snap.trucks, notes))

  return (
    <section id="meeting" aria-labelledby="mt-h" className={`${clsPanel} scroll-mt-14 p-4`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 id="mt-h" className="text-[17px] font-semibold">มติประชุมเดือนนี้</h2><p className={`text-[12px] ${clsMuted}`}>{ok ? `${sorted.length} มติ · ${new Set(sorted.map((n) => n.k)).size} คัน` : notesState === "loading" ? "กำลังโหลดมติ…" : "โหลดมติไม่ได้"}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} disabled={!ok} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[13px] font-medium hover:bg-gray-50 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"><ClipboardCopy className="size-4" aria-hidden />{copied === "ok" ? "คัดลอกแล้ว" : copied === "manual" ? "เลือกข้อความไว้แล้ว กด Ctrl+C" : "คัดลอกสรุป"}</button>
          <button type="button" onClick={exportAll} disabled={!ok} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-emerald-700 disabled:opacity-40"><Download className="size-4" aria-hidden />Excel มติ</button>
        </div>
      </div>
      {notesState === "error" && <div className="mt-3"><ErrorBox msg={`โหลดมติไม่ได้ ยังไม่รู้ว่าคันไหนมีมติแล้ว อย่าเพิ่งบันทึกซ้ำ · ${notesErr}`} onRetry={onRetryNotes} /></div>}
      {notesState === "loading" && <Skeleton className="mt-3 h-16" />}
      {ok && two.length > 0 && (
        <div className="mt-3 rounded-xl bg-gray-50 p-3 dark:bg-white/5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
            <span><b className={`text-[16px] tabular-nums ${nLeft > 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>ยังไม่มีมติ {nLeft}</b> คัน</span>
            <span className="tabular-nums">มีมติพร้อมวันเสร็จ <b>{nDone}/{two.length}</b></span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={two.length} aria-valuenow={nDone} aria-label="มีมติพร้อมวันเสร็จ">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(nDone / two.length) * 100}%` }} />
          </div>
          {nLeft > 0 && <button type="button" onClick={onShowUndecided} className="mt-2 text-[13px] font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400">ดูเฉพาะคันที่ยังไม่มีมติ ในตาราง</button>}
        </div>
      )}
      {ok && depts.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className={`text-[12px] ${clsMuted}`}>Excel แยกแผนก</span>
          {depts.map((d) => <button key={d} type="button" onClick={() => exportOne(d)} className="rounded-md border border-gray-200 px-2 py-0.5 text-[12px] hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5">{d}</button>)}
        </div>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {!ok ? null : sorted.length === 0 ? <EmptyBox>ยังไม่มีมติ เลือกรถในตารางแล้วบันทึกได้เลย</EmptyBox> :
            [...new Set(sorted.map((n) => n.dept))].map((d) => (
              <div key={d}><h3 className="mb-1.5 text-[14px] font-semibold">{d} <span className={`font-normal ${clsMuted}`}>{sorted.filter((n) => n.dept === d).length}</span></h3>
                <ul className="space-y-2">{sorted.filter((n) => n.dept === d).map((n) => <NoteRow key={n._id} note={n} showTruck onStatus={onStatus} onDeleted={onDeleted} />)}</ul></div>
            ))}
        </div>
        <label className={`block text-[12px] ${clsMuted}`}>ข้อความสำหรับส่งไลน์
          <textarea ref={ta} readOnly value={text} rows={14} onFocus={(e) => e.currentTarget.select()} className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50 p-2.5 text-[13px] text-gray-800 dark:border-white/10 dark:bg-white/5 dark:text-gray-200" />
        </label>
      </div>
      {snap.insights.length > 0 && (
        <details className="mt-4 rounded-xl border border-gray-200 dark:border-white/10">
          <summary className="cursor-pointer select-none px-3 py-2 text-[14px] font-medium">ข้อเสนอจาก agent <span className={`text-[12px] font-normal ${clsMuted}`}>{snap.insights.length} agent</span></summary>
          <div className="space-y-2 px-3 pb-3">
            {snap.insights.map((i) => (
              <details key={i.id} className="rounded-xl border border-gray-200 dark:border-white/10">
                <summary className="cursor-pointer select-none px-3 py-2 text-[14px] font-medium">{i.agent} · {i.title} <span className={`text-[12px] font-normal ${clsMuted}`}>{i.n_items} ข้อเสนอ</span></summary>
                <div className="space-y-2 px-3 pb-3 text-[13px]">
                  <ul className="list-disc space-y-1 pl-5">{i.insights.map((b, n) => <li key={n}>{b}</li>)}</ul>
                  {i.meeting_flow && i.meeting_flow.length > 0 && <div><h3 className="mb-1 font-semibold">ลำดับคุยในประชุม</h3><ol className="list-decimal space-y-0.5 pl-5">{i.meeting_flow.map((b, n) => <li key={n}>{b}</li>)}</ol></div>}
                </div>
              </details>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
