"use client"

import { useEffect, useMemo, useState } from "react"
import { RefreshCw } from "lucide-react"
import fleetBudget from "./fleet-budget-2569.json"
import { FragmentRows, NoFleetBudgetYear, PivotHead, PivotLine, sumCell, type Cell } from "./PivotLine"
import { fleetPivot, type FleetBudgetFile, type FleetCellIn, type FleetPivotRow } from "@/lib/budget-check"
import { OWNERS, ownerOf } from "@/lib/fleet-owners"
import { OwnerEditor, type Owner } from "./OwnerEditor"
import VsDocs, { type VsLines } from "./VsDocs"

// ตาม VS: company fleets (ML / MS ลาดกระบัง) grouped by the VS person who looks after them. Same columns and maths
// as ตามฟลีท, but ซ่อม/อะไหล่ only: PM and tyres are left out of the VS view (user 3/12/69), same as the 07:00 LINE pictures.
// Owners are edited in OwnerEditor above the table and saved to analytics.fleet_owners (BI only).
// Click a person or a fleet: VsDocs below lists every document behind its WD / DD / PR อนุมัติ / PR รออนุมัติ (user 3/12/69).
const NOBODY = "ยังไม่มีคนดูแล"
const cellOf = (r: FleetPivotRow): Cell => sumCell([r.cats.ซ่อม])
/** Starting list from lib/fleet-owners, used read-only when the saved list can't be loaded. */
const fallbackOwners = (): Owner[] => OWNERS.map((o) => ({ nick: o.nick, fleets: [...o.fleets] }))

export default function VsPivot({ cells, month, lines, closed, truckNos }: { cells: FleetCellIn[] | undefined; month: string; lines: VsLines; closed: boolean; truckNos?: Record<string, string> }) {
  const [pick, setPick] = useState<{ nick: string | null; fleet?: string } | null>(null)
  const rows = useMemo(() => fleetPivot(cells ?? [], fleetBudget as FleetBudgetFile, month, false, ["ML", "MS"]), [cells, month])
  const [saved, setSaved] = useState<Owner[] | null>(null)
  const [draft, setDraft] = useState<Owner[]>([])
  const [meta, setMeta] = useState<{ source: string; updatedAt: string | null; warn?: string }>({ source: "default", updatedAt: null })
  const [canEdit, setCanEdit] = useState(false)
  const [load, setLoad] = useState<"loading" | "ok" | "error">("loading")
  const [ownersTry, setOwnersTry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let alive = true
    fetch("/api/budget-control/fleet-owners", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.success) throw new Error(`${r.status} ${j?.error ?? ""}`.trim())
        return j
      })
      .then((j) => {
        if (!alive) return
        const list = (j.owners as Owner[]).map((o) => ({ nick: o.nick, fleets: [...o.fleets] }))
        setSaved(list); setDraft(list); setMeta({ source: j.source, updatedAt: j.updatedAt, warn: j.warn }); setCanEdit(j.canEdit === true); setLoad("ok")
      })
      .catch(() => {
        // the money table and documents don't need the saved list: show them with the starting list, read-only
        if (!alive) return
        const list = fallbackOwners()
        setSaved(list); setDraft(list); setMeta({ source: "default", updatedAt: null }); setCanEdit(false); setLoad("error")
      })
    return () => { alive = false }
  }, [ownersTry])

  // unsaved owner edits: warn before the tab closes or reloads
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft)
  useEffect(() => {
    if (!dirty) return
    const onLeave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = "" }
    window.addEventListener("beforeunload", onLeave)
    return () => window.removeEventListener("beforeunload", onLeave)
  }, [dirty])

  if (!cells) {
    return <p className="rounded-xl border border-gray-200 bg-white p-4 text-[14px] text-gray-700 dark:border-white/8 dark:bg-[#0d0f18] dark:text-gray-300">ยอดรายฟลีทยังไม่พร้อม รอรอบคำนวณถัดไป (ทุกชั่วโมง 07:25–20:25)</p>
  }
  if (load === "loading") return <div aria-busy="true" className="h-80 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />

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
  // the picked person (default: the first one) or one of their fleets; documents match on the ATMS fleet name
  const g0 = groups.find((g) => g.nick === (pick ? pick.nick : groups[0]?.nick)) ?? groups[0]
  const row = pick?.fleet ? g0?.rows.find((r) => `${r.groupId}|${r.fleet}` === pick.fleet) : undefined
  const sel = g0 && {
    key: g0.key, fleet: row ? pick?.fleet : undefined,
    title: row ? row.fleet : g0.nick === null ? NOBODY : `คุณ${g0.nick}`,
    fleets: [...new Set((row ? [row] : g0.rows).map((r) => r.atms).filter(Boolean))],
  }
  const when = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null

  return (
    <div className="grid gap-3">
      <NoFleetBudgetYear month={month} fileYear={(fleetBudget as FleetBudgetFile).year} />
      {load === "error" && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          โหลดรายชื่อผู้ดูแลล่าสุดไม่ได้ ใช้รายชื่อตั้งต้นไปก่อน
          <button type="button" onClick={() => { setLoad("loading"); setOwnersTry((n) => n + 1) }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-2.5 py-1 text-[12px] dark:border-amber-700"><RefreshCw size={12} aria-hidden="true" /> ลองอีกครั้ง</button>
        </p>
      )}
      {canEdit && <OwnerEditor draft={draft} saved={saved ?? []} rows={rows} source={meta.source} warn={meta.warn} when={when} saving={saving} msg={msg}
        onRename={rename} onRemove={remove} onAdd={add} onMove={move} onReset={() => { setDraft(saved ?? []); setMsg(null) }} onSave={save} />}

      <div role="radiogroup" aria-label="ดูรายการเอกสารของ" className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-gray-500 dark:text-gray-400">ดูเอกสารของ</span>
        {groups.map((g) => {
          const on = sel?.key === g.key && !sel.fleet
          return (
            <button key={g.key} type="button" role="radio" aria-checked={on} onClick={() => setPick({ nick: g.nick })}
              className={`min-h-[34px] rounded-full px-3.5 text-[13px] ring-1 ${on ? "bg-emerald-50 font-semibold text-emerald-800 ring-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-300 dark:ring-emerald-800/60" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 dark:bg-[#0d0f18] dark:text-gray-300 dark:ring-white/10"}`}>
              {g.nick === null ? NOBODY : `คุณ${g.nick}`}
            </button>
          )
        })}
        <span className="text-[12px] text-gray-500 dark:text-gray-400">หรือกดชื่อฟลีทในตาราง</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
        <table className="w-full min-w-[960px] border-collapse text-[14px]">
          <caption className="px-3 py-2 text-left text-[13px] text-gray-500 dark:text-gray-400">ซ่อม/อะไหล่ เท่านั้น ไม่รวม PM และยาง</caption>
          <PivotHead first="ฟลีท" />
          <tbody>
            {groups.map((g) => (
              <FragmentRows key={g.key}>
                <PivotLine kind="owner" c={sumCell(g.rows.map(cellOf))}
                  label={<button type="button" onClick={() => setPick({ nick: g.nick })} className={`min-h-[32px] text-left hover:underline ${sel?.key === g.key && !sel.fleet ? "text-emerald-800 dark:text-emerald-300" : ""}`}>
                    {g.nick === null ? NOBODY : <>คุณ{g.nick || "…"} <span className="font-normal text-gray-500 dark:text-gray-400">{g.rows.length} ฟลีท</span></>}
                  </button>} />
                {g.rows.map((r) => (
                  <PivotLine key={`${r.groupId}|${r.fleet}`} c={cellOf(r)} kind="group"
                    label={<button type="button" onClick={() => setPick({ nick: g.nick, fleet: `${r.groupId}|${r.fleet}` })} className={`min-h-[32px] text-left hover:underline ${sel?.fleet === `${r.groupId}|${r.fleet}` ? "text-emerald-800 dark:text-emerald-300" : ""}`}>{r.fleet}</button>} />
                ))}
              </FragmentRows>
            ))}
            <PivotLine label="รวมรถบริษัท ML+MS" c={sumCell(rows.map(cellOf))} kind="total" />
          </tbody>
        </table>
      </div>

      {sel && <VsDocs key={`${sel.key}|${sel.fleet ?? ""}`} title={sel.title} fleets={sel.fleets} lines={lines} closed={closed} month={month} truckNos={truckNos} />}
    </div>
  )
}
