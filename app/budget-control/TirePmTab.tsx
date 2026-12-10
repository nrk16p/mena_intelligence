"use client"

import { useState } from "react"
import PrListTab, { type ApprovedPr, type PendingPr } from "./PrListTab"
import type { Ytd } from "@/lib/budget-ytd"
import { FragmentRows, PivotHead, PivotLine, sumCell, type Cell } from "./PivotLine"

type Row = { group: string; category: string; budget: number; wd: number; dd_open: number; pr_open: number; pr_pending: number; pr_carry?: number; out?: number }
const cell = (r: Row): Cell => ({ budget: r.budget, wd: r.wd, dd: r.dd_open, pr: r.pr_open + (r.pr_carry ?? 0), pend: r.pr_pending, carry: r.pr_carry ?? 0, out: r.out ?? 0 })

/** Heading of a สะสมทั้งปี table: the span it covers, and the months that have no snapshot yet (so nobody reads a
 *  partial sum as the whole year). */
export function YtdTitle({ ytd, label, prefix = "" }: { ytd: Ytd; label: (m: string) => string; prefix?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">{prefix}สะสม {ytd.from === ytd.to ? label(ytd.to) : `${label(ytd.from).split(" ")[0]} – ${label(ytd.to)}`}</h2>
      <span className="text-[13px] text-gray-500 dark:text-gray-400">งบกับตัดจ่ายรวมทุกเดือน · ของค้างนับเฉพาะเดือนล่าสุด</span>
      {ytd.missing.length > 0 && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[13px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">ยังไม่มีข้อมูล {ytd.missing.map((m) => label(m).split(" ")[0]).join(" ")}</span>}
    </div>
  )
}

/** ยาง and PM each on its own table (user 9/12/69): per budget group บริษัท / ร่วม / รวม, then the branch total.
 *  ร่วม has no budget of its own, so the รวม rows put partner spend against the company budget (whole-fleet view);
 *  the งบคงเหลือ tab counts company trucks only, so its numbers differ on purpose. */
export default function TirePmTab({ rows, groupIds, groupName, pending, approved, next, ytd, monthLabel }: {
  rows: Row[]; groupIds: string[]; groupName: (g: string) => string
  pending: PendingPr[] | undefined; approved: ApprovedPr[] | undefined; next: string | null
  ytd?: Ytd | null; monthLabel?: (m: string) => string
}) {
  const ids = groupIds.filter((g) => rows.some((r) => r.group.startsWith(`${g}|`)))
  const [cat, setCat] = useState<"ยาง" | "PM">("ยาง")
  const label = (g: string) => { const [id, own] = g.split("|"); return `${groupName(id)} ${own ?? ""}`.trim() }
  return (
    <div className="grid gap-6">
      <div role="radiogroup" aria-label="ประเภท" className="inline-flex w-fit gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
        {(["ยาง", "PM"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={cat === k} onClick={() => setCat(k)}
            className={`min-h-[34px] rounded-lg px-5 text-[14px] ${cat === k ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{k}</button>
        ))}
      </div>
      {([["month", rows], ...(ytd && ytd.months.length && monthLabel ? [["ytd", ytd.rows as Row[]]] : [])] as [string, Row[]][]).map(([kind, src]) => {
        const sum = (pred: (r: Row) => boolean) => sumCell(src.filter((r) => r.category === cat && pred(r)).map(cell))
        return (
          <section key={kind} aria-label={kind === "ytd" ? `${cat} สะสมทั้งปี` : cat} className="grid gap-2">
            {kind === "ytd" && ytd && monthLabel ? <YtdTitle ytd={ytd} label={monthLabel} prefix={`${cat} `} /> : <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">{cat}</h2>}
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
              <table className="w-full min-w-[1200px] border-collapse text-[14px]">
                <PivotHead first="กลุ่ม" remainTip="งบ − ตัดจ่ายแล้ว − รับของแล้วรอเบิก − PR อนุมัติ (รวม PR 3 เดือนก่อนที่ยังไม่รับของ) · แถวรวมเอายอดรถร่วมหักจากงบรถบริษัท" />
                <tbody>
                  {ids.map((g) => (
                    <FragmentRows key={g}>
                      <PivotLine label={`${groupName(g)} บริษัท`} c={sum((r) => r.group === `${g}|บริษัท`)} kind="group" />
                      <PivotLine label={`${groupName(g)} ร่วม`} c={sum((r) => r.group === `${g}|ร่วม`)} kind="child" />
                      <PivotLine label={`${groupName(g)} รวม`} c={sum((r) => r.group.startsWith(`${g}|`))} kind="child" />
                    </FragmentRows>
                  ))}
                  <PivotLine label={`รวม ${ids.length > 2 ? "ทุกกลุ่ม" : ids.join("+")}`} c={sum((r) => ids.some((g) => r.group.startsWith(`${g}|`)))} kind="total" />
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
      {/* the PRs behind PR รออนุมัติ / PR อนุมัติ above, this category only (user 9/12/69: เช็คยอดจาก PR ได้) */}
      <PrListTab key={cat} pending={pending?.filter((p) => p.category === cat)} approved={approved?.filter((p) => p.category === cat)} groupLabel={label} next={next} />
    </div>
  )
}
