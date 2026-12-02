"use client"

import { ChevronRight, Info } from "lucide-react"
import { UsageMeter } from "./UsageMeter"

// One row of the งบคงเหลือ tables (ตามกลุ่ม / ตามฟลีท / ตาม VS). Same columns everywhere. `pr` already includes
// `carry` (approved PRs of the 3 months before, goods not all in): it counts in this month until it becomes DD or WD
// (user 2/12/69). The carry column only shows how much of PR อนุมัติ came from earlier months.
export type Cell = { budget: number; wd: number; dd: number; pr: number; pend: number; carry?: number }

export const TH = "px-3.5 py-2.5 text-right font-semibold"
const TD = "px-3.5 py-2 text-right"
const neg = (v: number) => (v < 0 ? "text-red-700 dark:text-red-400" : "")
const fmt = (n: number) => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toLocaleString("en-US")

export const sumCell = (cells: Cell[]): Cell =>
  cells.reduce((a, x) => ({ budget: a.budget + x.budget, wd: a.wd + x.wd, dd: a.dd + x.dd, pr: a.pr + x.pr, pend: a.pend + x.pend, carry: (a.carry ?? 0) + (x.carry ?? 0) }), { budget: 0, wd: 0, dd: 0, pr: 0, pend: 0, carry: 0 })

/** Header cell of the carry column, same words on every table. */
export function CarryTH() {
  return (
    <th scope="col" className={TH}>
      <span title="PR ที่อนุมัติใน 3 เดือนก่อน ของยังมาไม่ครบ · รวมอยู่ในช่อง PR อนุมัติแล้ว หักคงเหลือเดือนนี้จนกว่าจะรับของ (DD) หรือตัดจ่าย (WD)" className="inline-flex items-center gap-1">
        ในนั้น ยกมาจากเดือนก่อน <Info size={12} aria-hidden="true" />
      </span>
    </th>
  )
}

export function PivotLine({ label, c, kind, open, onToggle, carry = false, extra }: {
  label: React.ReactNode; c: Cell; kind: "owner" | "group" | "child" | "total"; open?: boolean; onToggle?: () => void; carry?: boolean; extra?: React.ReactNode
}) {
  const hasB = c.budget !== 0
  const used = c.wd + c.dd + c.pr
  const rem = c.budget - used
  const pct = hasB ? (used / c.budget) * 100 : null
  const rowCls =
    kind === "owner" ? "border-t-2 border-gray-300 bg-gray-100 font-semibold dark:border-white/15 dark:bg-white/6"
      : kind === "group" ? "border-t-2 border-gray-200 bg-gray-50 font-semibold dark:border-white/10 dark:bg-white/3"
        : kind === "total" ? "border-t-2 border-gray-200 bg-emerald-50/60 font-bold dark:border-white/10 dark:bg-emerald-950/20"
          : "border-t border-gray-100 dark:border-white/5"
  return (
    <tr className={`${rowCls} hover:bg-gray-50 dark:hover:bg-white/5`}>
      <th scope="row" className={`px-3.5 py-1.5 text-left ${kind === "child" ? "pl-11 font-normal text-gray-600 dark:text-gray-300" : ""}`}>
        <span className="inline-flex flex-wrap items-center gap-2">
          {onToggle ? (
            <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex min-h-[32px] items-center gap-1.5">
              <ChevronRight size={14} aria-hidden="true" className={`text-gray-400 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
              {label}
            </button>
          ) : label}
          {extra}
        </span>
      </th>
      <td className={TD}>{hasB ? fmt(c.budget) : "—"}</td>
      <td className={TD}>{fmt(c.wd)}</td>
      <td className={TD}>{fmt(c.dd)}</td>
      <td className={TD}>{fmt(c.pr)}</td>
      <td className={`${TD} bg-emerald-50/50 font-semibold dark:bg-emerald-950/20 ${hasB ? neg(rem) : ""}`}>{hasB ? fmt(rem) : "—"}</td>
      <td className={`${TD} text-amber-700 dark:text-amber-400`}>{c.pend ? fmt(c.pend) : "—"}</td>
      <td className={`${TD} ${hasB ? neg(rem - c.pend) : ""}`}>{hasB ? fmt(rem - c.pend) : "—"}</td>
      {carry && <td className={`${TD} text-gray-600 dark:text-gray-400`}>{Math.round(c.carry ?? 0) ? fmt(c.carry ?? 0) : "—"}</td>}
      <td className={TD}><UsageMeter pct={pct} /></td>
    </tr>
  )
}

export function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
