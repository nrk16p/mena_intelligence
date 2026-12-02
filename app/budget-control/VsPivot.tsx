"use client"

import { useEffect, useMemo, useState } from "react"
import fleetBudget from "./fleet-budget-2569.json"
import { CarryTH, FragmentRows, PivotLine, TH, sumCell, type Cell } from "./PivotLine"
import { CATEGORIES, fleetPivot, type Category, type FleetBudgetFile, type FleetCellIn, type FleetPivotRow } from "@/lib/budget-check"
import { ownerOf } from "@/lib/fleet-owners"
import { OwnerEditor, type Owner } from "./OwnerEditor"

// ตาม VS: company fleets (ML / MS ลาดกระบัง) grouped by the VS person who looks after them. Same columns and maths
// as ตามฟลีท. Owners are edited in OwnerEditor above the table and saved to analytics.fleet_owners (BI only while in preview).
const CAT_LABEL: Record<Category, string> = { ซ่อม: "ซ่อม/อะไหล่", PM: "PM", ยาง: "ยาง" }
const NOBODY = "ยังไม่มีคนดูแล"
const cellOf = (r: FleetPivotRow): Cell => sumCell(CATEGORIES.map((c) => r.cats[c]))

export default function VsPivot({ cells, month }: { cells: FleetCellIn[] | undefined; month: string }) {
  const rows = useMemo(() => fleetPivot(cells ?? [], fleetBudget as FleetBudgetFile, month, false, ["ML", "MS"]), [cells, month])
  const [saved, setSaved] = useState<Owner[] | null>(null)
  const [draft, setDraft] = useState<Owner[]>([])
  const [meta, setMeta] = useState<{ source: string; updatedAt: string | null; warn?: string }>({ source: "default", updatedAt: null })
  const [load, setLoad] = useState<"loading" | "ok" | "error">("loading")
  const [loadErr, setLoadErr] = useState("")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let alive = true
    fetch("/api/budget-control/fleet-owners", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null)
        if (!j?.success) throw new Error(`${r.status} ${j?.error ?? ""}`.trim())
        return j
      })
      .then((j) => {
        if (!alive) return
        const list = (j.owners as Owner[]).map((o) => ({ nick: o.nick, fleets: [...o.fleets] }))
        setSaved(list); setDraft(list); setMeta({ source: j.source, updatedAt: j.updatedAt, warn: j.warn }); setLoad("ok")
      })
      .catch((e) => { if (alive) { setLoadErr(e instanceof Error ? e.message : ""); setLoad("error") } })
    return () => { alive = false }
  }, [])

  if (!cells) {
    return <p className="rounded-xl border border-gray-200 bg-white p-4 text-[14px] text-gray-700 dark:border-white/8 dark:bg-[#0d0f18] dark:text-gray-300">ยอดรายฟลีทยังไม่พร้อม รอรอบคำนวณถัดไป (ทุกชั่วโมง 07:25–20:25)</p>
  }
  if (load === "loading") return <div aria-busy="true" className="h-80 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />
  if (load === "error") return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-[14px] text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">โหลดรายชื่อผู้ดูแลไม่ได้ ลองรีเฟรชหน้าอีกครั้ง{loadErr && <span className="ml-1 text-[12px] opacity-70">({loadErr})</span>}</p>

  const move = (atms: string, to: number | null) => {
    setMsg(null)
    setDraft((d) => d.map((o, j) => ({ ...o, fleets: j === to ? [...o.fleets.filter((f) => f !== atms), atms] : o.fleets.filter((f) => f !== atms) })))
  }
  const rename = (i: number, nick: string) => { setMsg(null); setDraft((d) => d.map((o, j) => (j === i ? { ...o, nick } : o))) }
  const remove = (i: number) => { setMsg(null); setDraft((d) => d.filter((_, j) => j !== i)) }
  const add = (raw: string) => {
    const nick = raw.trim()
    if (!nick) return false
    if (draft.some((o) => o.nick.trim() === nick)) { setMsg({ ok: false, text: `มีชื่อ ${nick} อยู่แล้ว` }); return false }
    setDraft((d) => [...d, { nick, fleets: [] }]); setMsg(null)
    return true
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
  const when = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null

  return (
    <div className="grid gap-3">
      <OwnerEditor draft={draft} saved={saved ?? []} rows={rows} source={meta.source} warn={meta.warn} when={when} saving={saving} msg={msg}
        onRename={rename} onRemove={remove} onAdd={add} onMove={move} onReset={() => { setDraft(saved ?? []); setMsg(null) }} onSave={save} />

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
        <table className="w-full min-w-[1200px] border-collapse text-[14px]">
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
              <CarryTH />
              <th scope="col" className={TH}>ใช้ไป</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <FragmentRows key={g.key}>
                <PivotLine kind="owner" carry c={sumCell(g.rows.map(cellOf))}
                  label={g.nick === null ? NOBODY : <>คุณ{g.nick || "…"} <span className="font-normal text-gray-500 dark:text-gray-400">{g.rows.length} ฟลีท</span></>} />
                {g.rows.map((r) => {
                  const k = `${r.groupId}|${r.fleet}`
                  return (
                    <FragmentRows key={k}>
                      <PivotLine label={r.fleet} c={cellOf(r)} kind="group" open={!!open[k]} onToggle={() => setOpen({ ...open, [k]: !open[k] })} carry />
                      {open[k] && CATEGORIES.map((c) => <PivotLine key={c} label={CAT_LABEL[c]} c={r.cats[c]} kind="child" carry />)}
                    </FragmentRows>
                  )
                })}
              </FragmentRows>
            ))}
            <PivotLine label="รวมรถบริษัท ML+MS" c={sumCell(rows.map(cellOf))} kind="total" carry />
          </tbody>
        </table>
      </div>
    </div>
  )
}
