"use client"

import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"
import { DECISIONS, DEPTS, NOTE_STATUS, deptKey, isoDatePlus, thDate, type Note, type Truck } from "@/lib/loss-truck"
import { createNote, deleteNote, patchNote } from "./NotesApi"
import { Chip, ErrorBox } from "./ui"

export type Draft = { id: number; dept: string; text: string; kpi: string; src: string }
const inp = "w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-400 dark:border-white/10 dark:bg-[#14161f] dark:text-gray-100"

export function NoteForm({ truck, month, draft, onCreated, compact }: { truck: Truck; month: string; draft: Draft | null; onCreated: (n: Note) => void; compact?: boolean }) {
  // owner starts empty on purpose: the room has to pick it. The suggestion is one click away.
  const suggest = (DEPTS as readonly string[]).includes(deptKey(truck.dept)) ? deptKey(truck.dept) : ""
  const [dept, setDept] = useState<string>("")
  const [decision, setDecision] = useState<string>(DECISIONS[0])
  const [text, setText] = useState(""); const [kpi, setKpi] = useState(""); const [due, setDue] = useState(() => isoDatePlus(new Date(), 14)); const [src, setSrc] = useState("พิมพ์ในประชุม")
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("")
  useEffect(() => {
    if (!draft) return
    setDept(draft.dept); setText(draft.text); setKpi(draft.kpi); setSrc(draft.src)
  }, [draft])

  const needDue = decision !== "ติดตามต่อ"
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!dept) { setErr("เลือกแผนกที่รับไปทำก่อน"); return }
    if (!text.trim()) { setErr("พิมพ์รายละเอียดก่อนบันทึก"); return }
    if (needDue && !due) { setErr("ใส่วันที่ต้องเสร็จ (ถ้ายังไม่รู้ ให้เลือกมติ ติดตามต่อ)"); return }
    setBusy(true); setErr("")
    try {
      const n = await createNote({ month, k: truck.k, dept: dept as never, decision: decision as never, text: text.trim(), kpi: kpi.trim(), due, src: src.trim() || "พิมพ์ในประชุม" })
      onCreated(n); setText(""); setKpi(""); setDue(isoDatePlus(new Date(), 14)); setSrc("พิมพ์ในประชุม")
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[12px] text-gray-500 dark:text-gray-400">แผนกที่รับไปทำ
            <select value={dept} onChange={(e) => setDept(e.target.value)} className={inp}><option value="" disabled>เลือกแผนก</option>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select></label>
          {suggest && dept !== suggest && <button type="button" onClick={() => setDept(suggest)} className="mt-1 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[12px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50">เสนอ: {suggest}</button>}
        </div>
        <label className="text-[12px] text-gray-500 dark:text-gray-400">มติ
          <select value={decision} onChange={(e) => setDecision(e.target.value)} className={inp}>{DECISIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
      </div>
      <label className="block text-[12px] text-gray-500 dark:text-gray-400">ทำอะไร
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={compact ? 2 : 3} maxLength={2000} className={inp} placeholder="เช่น ซ่อมให้เสร็จภายใน 7 วัน" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[12px] text-gray-500 dark:text-gray-400">วัดผลยังไง (ไม่บังคับ)
          <input value={kpi} onChange={(e) => setKpi(e.target.value)} maxLength={300} className={inp} /></label>
        <label className="text-[12px] text-gray-500 dark:text-gray-400">ต้องเสร็จวันที่{needDue ? " *" : " (ไม่บังคับ)"}
          <input type="date" required={needDue} value={due} onChange={(e) => setDue(e.target.value)} className={inp} /></label>
      </div>
      {src !== "พิมพ์ในประชุม" && <p className="text-[12px] text-gray-500 dark:text-gray-400">ที่มา: {src}</p>}
      {err && <ErrorBox msg={err} />}
      <button type="submit" disabled={busy || !dept} title={!dept ? "เลือกแผนกก่อน" : undefined} className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึกมติ"}</button>
    </form>
  )
}

/** One saved note: status select + two-click delete. */
export function NoteRow({ note, onStatus, onDeleted, showTruck }: { note: Note; onStatus: (id: string, s: Note["status"]) => void; onDeleted: (id: string) => void; showTruck?: boolean }) {
  const [confirm, setConfirm] = useState(false); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false)
  useEffect(() => { if (!confirm) return; const t = setTimeout(() => setConfirm(false), 4000); return () => clearTimeout(t) }, [confirm])
  async function status(s: string) {
    setErr(""); setBusy(true)
    try { await patchNote(note._id, s); onStatus(note._id, s as Note["status"]) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  async function del() {
    if (!confirm) { setConfirm(true); return }
    setBusy(true); setErr("")
    try { await deleteNote(note._id); onDeleted(note._id) } catch (x) { setErr((x as Error).message); setConfirm(false) } finally { setBusy(false) }
  }
  return (
    <li className="rounded-xl border border-gray-200 p-2.5 text-[13px] dark:border-white/10">
      <div className="flex flex-wrap items-center gap-1.5">
        {showTruck && <b className="tabular-nums">{note.no}</b>}
        <Chip tone="emerald">{note.dept}</Chip><Chip>{note.decision}</Chip>
        {note.due && <span className="text-[12px] text-gray-500 tabular-nums dark:text-gray-400">ภายใน {thDate(note.due)}</span>}
        {note.due && note.status !== "เสร็จ" && note.due < isoDatePlus(new Date(), 0) && <Chip tone="rose">เลยกำหนด</Chip>}
      </div>
      <p className="mt-1 whitespace-pre-wrap">{note.text}</p>
      {note.kpi && <p className="text-[12px] text-gray-500 dark:text-gray-400">วัดผล: {note.kpi}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <select aria-label="สถานะ" value={note.status} disabled={busy} onChange={(e) => status(e.target.value)} className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[12px] dark:border-white/10 dark:bg-[#14161f]">
          {NOTE_STATUS.map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="flex-1 truncate text-[12px] text-gray-400" title={note.created_by}>{note.created_by}</span>
        <button type="button" onClick={del} disabled={busy} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] ${confirm ? "bg-rose-600 font-medium text-white" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-white/8"}`}>
          <Trash2 className="size-3.5" aria-hidden />{confirm ? "กดอีกครั้งเพื่อลบ" : "ลบ"}
        </button>
      </div>
      {err && <div className="mt-1.5"><ErrorBox msg={err} /></div>}
    </li>
  )
}
