"use client"

import { useEffect, useMemo, useState } from "react"
import { Download, Search } from "lucide-react"
import { HEADS, ROUNDS, ROUND_LABEL, ddmm, fmtCell, isStale, monthLabel, pctTone, plantsOf, tableRows, type OwnerScope, type Round, type Scorecard, type TableRow } from "@/lib/lkb-delivery"
import { downloadXlsx } from "@/app/loss-making-truck/excel"

/**
 * ผลงานจัดส่งลาดกระบัง — one plain table (user 6/12/69: "แค่เป็น table พอ", not a spreadsheet look): Fleet › แพล้นท์ ›
 * คัน with subtotals, columns as docs/projects/lkb-delivery-scorecard/table.html. Pivot, day grid, gap view and charts
 * come after this page is accepted.
 */
type Api = { success: boolean; months: string[]; data: Scorecard | null; error?: string }

const ROW_BG: Record<TableRow["kind"], string> = {
  truck: "hover:bg-gray-50 dark:hover:bg-white/5",
  plant: "bg-gray-50 font-medium dark:bg-white/[0.03]",
  fleet: "bg-gray-100 font-semibold dark:bg-white/[0.07]",
  team: "bg-blue-50 font-semibold dark:bg-blue-950/40",
}
const PCT_TXT = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-red-600 dark:text-red-400", none: "" }
const sel = "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[13px] dark:border-white/10 dark:bg-[#14161f]"
const OWNER_TAG: Record<string, string> = {
  บริษัท: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  ร่วม: "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300",
}

export default function Page() {
  const [month, setMonth] = useState<string | null>(null)
  const [round, setRound] = useState<Round>("r4")
  const [owner, setOwner] = useState<OwnerScope>("all")
  const [q, setQ] = useState("")
  const [plant, setPlant] = useState("")
  const [res, setRes] = useState<Api | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [doneKey, setDoneKey] = useState("")
  const [loadedAt, setLoadedAt] = useState(0)

  const key = `${month}|${round}|${owner}`
  useEffect(() => {
    const ac = new AbortController()
    const p = new URLSearchParams({ round, owner, ...(month ? { month } : {}) })
    fetch(`/api/lkb-delivery?${p}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((j: Api) => { if (!j.success) throw new Error(j.error ?? "โหลดไม่ได้"); setRes(j); setErr(null); setLoadedAt(Date.now()) })
      .catch((e) => { if (!ac.signal.aborted) setErr(e.message) })
      .finally(() => { if (!ac.signal.aborted) setDoneKey(key) })
    return () => ac.abort()
  }, [key, month, round, owner])
  const loading = doneKey !== key

  const card = res?.data ?? null
  const plants = useMemo(() => (card ? plantsOf(card.rows) : []), [card])
  const pl = plants.includes(plant) ? plant : "" // a plant missing from this month counts as "all"
  const rows = useMemo(() => (card ? tableRows(card.rows, owner, q, pl) : []), [card, owner, q, pl])
  const stale = card ? isStale(card.meta?.built_at, loadedAt) : false
  const first = card?.rows[0]
  const roundText = first ? `${ddmm(first.start)}–${ddmm(first.end)}` : ""
  const partial = first && !first.complete

  const exportXlsx = () => {
    if (!card) return
    downloadXlsx(`ผลงานจัดส่งลาดกระบัง_${card.month}_${card.round}${pl ? `_${pl}` : ""}.xlsx`, [{
      name: `${monthLabel(card.month)} ${ROUND_LABEL[card.round]}`,
      rows: [[...HEADS], ...rows.map((r) => r.cells.map((v) => (v == null ? null : v)))],
    }])
  }

  return (
    <div className="min-h-screen p-4 text-gray-900 dark:text-gray-100">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
        <h1 className="mr-2 text-[18px] font-semibold">ผลงานจัดส่งลาดกระบัง</h1>
        <select aria-label="เดือน" className={sel} value={card?.month ?? month ?? ""} onChange={(e) => setMonth(e.target.value)}>
          {(res?.months ?? []).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <div role="tablist" aria-label="รอบ" className="inline-flex overflow-hidden rounded-lg border border-gray-200 dark:border-white/10">
          {ROUNDS.map((r) => (
            <button key={r} role="tab" aria-selected={round === r} onClick={() => setRound(r)}
              className={`px-2.5 py-1 ${round === r ? "bg-blue-600 text-white" : "bg-white hover:bg-gray-50 dark:bg-[#14161f] dark:hover:bg-white/5"}`}>{ROUND_LABEL[r]}</button>
          ))}
        </div>
        <select aria-label="บริษัท/ร่วม" className={sel} value={owner} onChange={(e) => setOwner(e.target.value as OwnerScope)}>
          <option value="all">บริษัท + ร่วม</option>
          <option value="company">รถบริษัท</option>
          <option value="partner">รถร่วม</option>
        </select>
        <select aria-label="แพล้นท์" className={sel} value={pl} onChange={(e) => setPlant(e.target.value)}>
          <option value="">ทุกแพล้นท์</option>
          {plants.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <label className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-gray-400" />
          <input aria-label="ค้นเลขรถ/ทะเบียน" placeholder="ค้นเลขรถ / ทะเบียน" value={q} onChange={(e) => setQ(e.target.value)}
            className={`${sel} w-48 pl-7`} />
        </label>
        <button onClick={exportXlsx} disabled={!card} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40 dark:border-white/10 dark:bg-[#14161f] dark:hover:bg-white/5">
          <Download className="size-3.5" /> Excel
        </button>
        <span className="flex-1" />
        {card?.meta && (
          <span title={card.meta.stale_reason ?? undefined}
            className={`rounded-full border px-2.5 py-0.5 text-[12px] ${stale ? "border-gray-300 bg-gray-100 text-gray-500 dark:bg-white/5" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
            <span className={`mr-1.5 inline-block size-1.5 rounded-full align-middle ${stale ? "bg-gray-400" : "bg-emerald-500"}`} />
            ตั๋วถึง {ddmm(card.meta.ticket_until)} · อัปเดต {ddmm(card.meta.built_at)}{stale ? " · ข้อมูลเก่า" : ""}
          </span>
        )}
      </div>

      {card && (
        <div className="mb-1.5 text-[13px]">
          {monthLabel(card.month)} · {ROUND_LABEL[card.round]} {roundText}
          {partial && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[12px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title="เป้าคิดถึงวันที่มีข้อมูลเท่านั้น">รอบยังไม่ครบ · ข้อมูลถึง {ddmm(first?.data_until)}</span>}
          {card.meta?.dev_fixture && <span className="ml-2 rounded bg-yellow-100 px-1.5 py-0.5 text-[12px] text-yellow-900">ข้อมูลทดสอบ</span>}
        </div>
      )}

      {err && <div className="rounded border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">โหลดไม่ได้ · {err}</div>}
      {!err && loading && !card && <div className="p-6 text-[13px] text-gray-500">กำลังโหลด…</div>}
      {!err && !loading && !card && <div className="p-6 text-[13px] text-gray-500">ยังไม่มีข้อมูลเดือนนี้</div>}

      {card && (
        <div className={`overflow-auto rounded-2xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18] ${loading ? "opacity-60" : ""}`} style={{ maxHeight: "calc(100vh - 150px)" }}>
          <table className="w-full border-collapse text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <thead className="sticky top-0 z-10 bg-gray-50 text-[12px] text-gray-500 dark:bg-[#14161f] dark:text-gray-400">
              <tr>
                {HEADS.map((h, c) => <th key={h} scope="col" className={`whitespace-nowrap border-b border-gray-200 px-2.5 py-2 font-medium dark:border-white/10 ${c >= 5 && c <= 17 ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={`border-b border-gray-100 dark:border-white/6 ${ROW_BG[r.kind]}`}>
                  {r.cells.map((v, c) => (
                    <td key={c} title={c === 6 && r.unpriced ? `รอคิดราคา ${r.unpriced} เที่ยว` : undefined}
                      className={`whitespace-nowrap px-2.5 py-1.5 ${c >= 5 && c <= 17 ? "text-right" : ""} ${c === 7 ? PCT_TXT[pctTone(r.pct)] : ""} ${r.kind === "truck" && (c === 0 || c === 1) ? "text-gray-400 dark:text-gray-500" : ""}`}>
                      {c === 4 && typeof v === "string" && OWNER_TAG[v]
                        ? <span className={`rounded border px-1.5 py-px text-[11px] ${OWNER_TAG[v]}`}>{v}</span>
                        : fmtCell(c, v)}
                      {c === 6 && r.unpriced > 0 && r.kind === "truck" ? <span className="ml-1 text-[11px] text-amber-700">*</span> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {card && (
          <div className="mt-2 text-[12px] text-gray-500">
            % Target = Actual ÷ Target (รายได้สะสมในรอบ) · Lost Days = วันในรอบ − Working Days · * มีเที่ยวรอคิดราคา · เขียว ≥95% · เหลือง 80–94% · แดงต่ำกว่า 80%
          </div>
      )}
    </div>
  )
}
