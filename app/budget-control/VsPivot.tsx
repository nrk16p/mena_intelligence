"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, Plus, X } from "lucide-react"
import fleetBudget from "./fleet-budget-2569.json"
import { FragmentRows, PivotLine, TH, sumCell, type Cell } from "./PivotLine"
import { CATEGORIES, fleetPivot, type Category, type FleetBudgetFile, type FleetCellIn, type FleetPivotRow } from "@/lib/budget-check"
import { ownerOf } from "@/lib/fleet-owners"

// ตาม VS: company fleets (ML / MS ลาดกระบัง) grouped by the VS person who looks after them. Same columns and maths
// as ตามฟลีท. Owners are edited here and saved to analytics.fleet_owners (BI only while in preview).
type Owner = { nick: string; fleets: string[] }
const CAT_LABEL: Record<Category, string> = { ซ่อม: "ซ่อม/อะไหล่", PM: "PM", ยาง: "ยาง" }
const NOBODY = "ยังไม่มีคนดูแล"
const cellOf = (r: FleetPivotRow): Cell => sumCell(CATEGORIES.map((c) => r.cats[c]))
const same = (a: Owner[], b: Owner[]) => JSON.stringify(a) === JSON.stringify(b)

export default function VsPivot({ cells, month }: { cells: FleetCellIn[] | undefined; month: string }) {
  const rows = useMemo(() => fleetPivot(cells ?? [], fleetBudget as FleetBudgetFile, month, false, ["ML", "MS"]), [cells, month])
  const [saved, setSaved] = useState<Owner[] | null>(null)
  const [draft, setDraft] = useState<Owner[]>([])
  const [meta, setMeta] = useState<{ source: string; updatedAt: string | null }>({ source: "default", updatedAt: null })
  const [load, setLoad] = useState<"loading" | "ok" | "error">("loading")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [newNick, setNewNick] = useState("")

  useEffect(() => {
    let alive = true
    fetch("/api/budget-control/fleet-owners", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return
        if (!j.success) throw new Error(j.error)
        const list = (j.owners as Owner[]).map((o) => ({ nick: o.nick, fleets: [...o.fleets] }))
        setSaved(list); setDraft(list); setMeta({ source: j.source, updatedAt: j.updatedAt }); setLoad("ok")
      })
      .catch(() => { if (alive) setLoad("error") })
    return () => { alive = false }
  }, [])

  if (!cells) {
    return <p className="rounded-xl border border-gray-200 bg-white p-4 text-[14px] text-gray-700 dark:border-white/8 dark:bg-[#0d0f18] dark:text-gray-300">ยอดรายฟลีทยังไม่พร้อม รอรอบคำนวณถัดไป (ทุกชั่วโมง 07:25–20:25)</p>
  }
  if (load === "loading") return <div aria-busy="true" className="h-80 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />
  if (load === "error") return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-[14px] text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">โหลดรายชื่อผู้ดูแลไม่ได้ ลองรีเฟรชหน้าอีกครั้ง</p>

  const dirty = saved !== null && !same(saved, draft)
  const move = (atms: string, to: string) => {
    setMsg(null)
    setDraft((d) => d.map((o) => ({ ...o, fleets: o.nick === to ? [...o.fleets.filter((f) => f !== atms), atms] : o.fleets.filter((f) => f !== atms) })))
  }
  const rename = (i: number, nick: string) => { setMsg(null); setDraft((d) => d.map((o, j) => (j === i ? { ...o, nick } : o))) }
  const remove = (i: number) => { setMsg(null); setDraft((d) => d.filter((_, j) => j !== i)) }
  const add = () => {
    const nick = newNick.trim()
    if (!nick) return
    if (draft.some((o) => o.nick.trim() === nick)) { setMsg({ ok: false, text: `มีชื่อ ${nick} อยู่แล้ว` }); return }
    setDraft((d) => [...d, { nick, fleets: [] }]); setNewNick(""); setMsg(null)
  }
  async function save() {
    setSaving(true); setMsg(null)
    try {
      const res = await fetch("/api/budget-control/fleet-owners", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owners: draft }) })
      const j = await res.json().catch(() => null)
      if (!j?.success) throw new Error(j?.error ?? "บันทึกไม่สำเร็จ ลองกดใหม่อีกครั้ง")
      const list = (j.owners as Owner[]).map((o) => ({ nick: o.nick, fleets: [...o.fleets] }))
      setSaved(list); setDraft(list); setMeta({ source: "saved", updatedAt: j.updatedAt }); setMsg({ ok: true, text: "บันทึกแล้ว" })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ ลองกดใหม่อีกครั้ง" })
    }
    setSaving(false)
  }

  const groups: { key: string; nick: string | null; rows: FleetPivotRow[] }[] = [
    ...draft.map((o, i) => ({ key: `o${i}`, nick: o.nick, rows: rows.filter((r) => r.atms && o.fleets.includes(r.atms)) })),
    { key: "none", nick: null, rows: rows.filter((r) => !ownerOf(draft, r.atms)) },
  ].filter((g) => g.nick !== null || g.rows.length)
  const nicks = draft.map((o) => o.nick)
  const when = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null

  return (
    <div className="grid gap-3">
      <section aria-label="ผู้ดูแลฟลีท" className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-white/8 dark:bg-[#0d0f18]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">ผู้ดูแลฟลีท · ทีม VS</h2>
          <span className="text-[12px] text-gray-500 dark:text-gray-400">{meta.source === "saved" && when ? `บันทึกล่าสุด ${when}` : "ยังเป็นรายชื่อตั้งต้น ยังไม่มีใครบันทึก"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft.map((o, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white pl-2 dark:border-white/15 dark:bg-[#0d0f18]">
              <span className="text-[13px] text-gray-500">คุณ</span>
              <input value={o.nick} onChange={(e) => rename(i, e.target.value)} aria-label={`ชื่อผู้ดูแล ${o.nick}`} maxLength={30}
                className="h-8 w-20 bg-transparent text-[14px] font-semibold text-gray-900 outline-none dark:text-white" />
              <span className="text-[12px] text-gray-500 dark:text-gray-400">{o.fleets.length} ฟลีท</span>
              <button type="button" onClick={() => remove(i)} aria-label={`เอา ${o.nick} ออก ฟลีทที่ดูแลจะไปอยู่ ${NOBODY}`}
                className="grid h-8 w-8 place-items-center rounded-r-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5">
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <input value={newNick} onChange={(e) => setNewNick(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add() }} placeholder="ชื่อเล่นคนใหม่" maxLength={30}
              aria-label="ชื่อเล่นผู้ดูแลคนใหม่"
              className="h-8 w-32 rounded-lg border border-dashed border-gray-300 bg-transparent px-2 text-[14px] outline-none focus:border-emerald-600 dark:border-white/15" />
            <button type="button" onClick={add} disabled={!newNick.trim()}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-300 dark:hover:bg-emerald-950/30">
              <Plus size={14} aria-hidden="true" /> เพิ่มคน
            </button>
          </span>
          <span className="ml-auto inline-flex items-center gap-2">
          {dirty && (
            <button type="button" onClick={() => { setDraft(saved ?? []); setMsg(null) }} disabled={saving}
              className="h-8 rounded-lg px-3 text-[13px] text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5">ยกเลิก</button>
          )}
          <button type="button" onClick={save} disabled={!dirty || saving}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gray-900 px-3 text-[13px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-gray-900">
            {saving && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            บันทึก
          </button>
          </span>
        </div>
        {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{msg.text}</p>}
        {dirty && !msg && <p className="text-[12px] text-amber-700 dark:text-amber-400">ยังไม่ได้บันทึก กดบันทึกแล้วทุกคนจะเห็นรายชื่อใหม่</p>}
      </section>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
        <table className="w-full min-w-[1080px] border-collapse text-[14px]">
          <thead>
            <tr className="bg-gray-50 text-[12px] text-gray-600 dark:bg-white/3 dark:text-gray-400">
              <th scope="col" className="px-3.5 py-2.5 text-left font-semibold">ฟลีท / ประเภท</th>
              <th scope="col" className={TH}>งบ</th>
              <th scope="col" className={TH}>ตัดจ่ายแล้ว (WD)</th>
              <th scope="col" className={TH}>รับของแล้วรอเบิก (DD)</th>
              <th scope="col" className={TH}>PR อนุมัติ</th>
              <th scope="col" className={`${TH} bg-emerald-50/60 dark:bg-emerald-950/20`}>คงเหลือ</th>
              <th scope="col" className={TH}>PR รออนุมัติ</th>
              <th scope="col" className={TH}>ถ้า PR รอผ่าน</th>
              <th scope="col" className={TH}>ใช้ไป</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <FragmentRows key={g.key}>
                <PivotLine kind="owner" c={sumCell(g.rows.map(cellOf))}
                  label={g.nick === null ? NOBODY : <>คุณ{g.nick || "…"} <span className="font-normal text-gray-500 dark:text-gray-400">{g.rows.length} ฟลีท</span></>} />
                {g.rows.map((r) => {
                  const k = `${r.groupId}|${r.fleet}`
                  return (
                    <FragmentRows key={k}>
                      <PivotLine label={r.fleet} c={cellOf(r)} kind="group" open={!!open[k]} onToggle={() => setOpen({ ...open, [k]: !open[k] })}
                        extra={r.atms ? (
                          <select value={g.nick ?? ""} onChange={(e) => move(r.atms, e.target.value)} aria-label={`ย้าย ${r.fleet} ไปให้`}
                            className="h-7 rounded-md border border-gray-200 bg-white px-1.5 text-[12px] font-normal text-gray-600 dark:border-white/10 dark:bg-[#0d0f18] dark:text-gray-300">
                            {nicks.map((n, i) => <option key={i} value={n}>คุณ{n}</option>)}
                            <option value="">{NOBODY}</option>
                          </select>
                        ) : null} />
                      {open[k] && CATEGORIES.map((c) => <PivotLine key={c} label={CAT_LABEL[c]} c={r.cats[c]} kind="child" />)}
                    </FragmentRows>
                  )
                })}
              </FragmentRows>
            ))}
            <PivotLine label="รวมรถบริษัท ML+MS" c={sumCell(rows.map(cellOf))} kind="total" />
          </tbody>
        </table>
      </div>
    </div>
  )
}
