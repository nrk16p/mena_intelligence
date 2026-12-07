"use client"

import { useState } from "react"
import { fmtNum, pctTone, TRIPS_PER_DAY, type FleetGroup, type FleetRow } from "@/lib/lkb-delivery"

/**
 * ภาพรวมรายฟลีท แยก ML / MS (user 6/12/69). One table, a band per size with its fleets and a total row.
 * Columns follow the cards above: % of target (รายได้ / คิว), per truck per working day (รายได้ / คิว / เที่ยว),
 * average working days, and trucks that pass (ผ่าน / มีเป้า) for รายได้ / คิว / วันทำงาน. Fits the width, no sideways scroll.
 * Each fleet opens to its plants (same columns, indented); "เปิดทั้งหมด" opens every fleet at once.
 */
const TONE = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-red-600 dark:text-red-400", none: "text-gray-400" } as const
const pct = (a: number, t: number) => (t > 0 ? a / t : null)
const Pct = ({ p }: { p: number | null }) => <span className={TONE[pctTone(p)]}>{p == null ? "—" : `${(p * 100).toFixed(1)}%`}</span>
const per = (v: number, d: number, dec = 0) => (d > 0 ? fmtNum(v / d, dec) : "—")

function Pass({ v }: { v: [number, number] }) {
  const [n, of] = v
  if (!of) return <span className="text-gray-400">—</span>
  const p = n / of
  return (
    <span className="inline-flex items-baseline justify-end gap-1 whitespace-nowrap" title={`${Math.round(p * 100)}% ของคันที่มีเป้า`}>
      <b className={`font-semibold ${p >= 0.5 ? "" : "text-red-600 dark:text-red-400"}`}>{fmtNum(n)}</b><span className="text-gray-400">/ {fmtNum(of)}</span>
      {/* the % drops when the card is narrow (≈1100 px screens) so the table still fits without sideways scroll */}
      <span className={`hidden w-9 text-[11px] @3xl:inline ${p >= 0.5 ? "text-gray-500" : "text-red-600 dark:text-red-400"}`}>{Math.round(p * 100)}%</span>
    </span>
  )
}

function Row({ r, total, sub, open, onToggle }: { r: FleetRow; total?: boolean; sub?: boolean; open?: boolean; onToggle?: () => void }) {
  const tripP = pct(r.trips, r.moneyDays * TRIPS_PER_DAY)
  // no tickets yet / all tickets still unpriced: say so in grey instead of a red 0.0% (the fleet isn't at 0, its data isn't in)
  const wait = r.revT > 0 && (!r.trips ? "ไม่มีตั๋ว" : r.unpriced >= r.trips ? "รอราคา" : null)
  const W = <span className="whitespace-nowrap text-gray-400" title={wait === "รอราคา" ? `${fmtNum(r.unpriced)} เที่ยวยังไม่มีราคา` : "ตั๋วของช่วงนี้ยังไม่เข้า"}>{wait}</span>
  return (
    <tr className={total ? "border-t border-gray-300 bg-gray-50 font-medium dark:border-white/15 dark:bg-white/[0.03]" : sub ? "border-t border-gray-100 bg-gray-50/60 text-[12px] text-gray-600 dark:border-white/6 dark:bg-white/[0.02] dark:text-gray-300" : "border-t border-gray-100 dark:border-white/6"}>
      <th scope="row" className={`whitespace-nowrap py-2 pr-3 text-left ${sub ? "pl-9" : "pl-3"} ${total ? "font-semibold" : "font-normal"}`} title={r.fleet}>
        {onToggle ? (
          <button type="button" onClick={onToggle} aria-expanded={open} className="-ml-1 inline-flex items-center gap-1 rounded px-1 hover:bg-gray-100 dark:hover:bg-white/6" title={open ? "ซ่อนแพล้นท์" : "ดูรายแพล้นท์"}>
            <Chevron open={!!open} />{r.fleet.replace(/^\(Mixer S\)\s*/, "")}
          </button>
        ) : sub ? r.fleet : <span className={total ? "" : "pl-5"}>{r.fleet.replace(/^\(Mixer S\)\s*/, "")}</span>}
      </th>
      <td className="px-2 py-2 text-right">{fmtNum(r.trucks)}</td>
      <td className="px-2 py-2 text-right">{wait ? W : <Pct p={pct(r.rev, r.revT)} />}</td>
      <td className="px-2 py-2 text-right">{!r.qTrucks ? <span className="text-gray-400">—</span> : wait && !r.trips ? W : <Pct p={pct(r.q, r.qT)} />}</td>
      <td className="border-l border-gray-100 px-2 py-2 text-right dark:border-white/6">{wait ? <span className="text-gray-400">—</span> : per(r.rev, r.moneyDays)}</td>
      <td className="px-2 py-2 text-right">{r.qTrucks && !(wait && !r.trips) ? per(r.q, r.moneyDays, 1) : <span className="text-gray-400">—</span>}</td>
      <td className="px-2 py-2 text-right">{wait && !r.trips ? <span className="text-gray-400">—</span> : <span className={TONE[pctTone(tripP)]}>{per(r.trips, r.moneyDays, 1)}</span>}</td>
      <td className="px-2 py-2 text-right">{per(r.workDays, r.trucks, 1)}</td>
      <td className="border-l border-gray-100 px-2 py-2 text-right dark:border-white/6">{wait ? <span className="text-gray-400">—</span> : <Pass v={r.pass.rev} />}</td>
      <td className="px-2 py-2 text-right"><Pass v={r.pass.q} /></td>
      <td className="px-3 py-2 text-right"><Pass v={r.pass.days} /></td>
    </tr>
  )
}

const Chevron = ({ open, className = "size-3.5" }: { open: boolean; className?: string }) => (
  <svg viewBox="0 0 16 16" className={`${className} shrink-0 text-gray-500 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>
    <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// hidden on every page load until opened (user 6/12/69: "ทำเป็น auto hide ไว้"); the closed header still shows the size totals

export function FleetOverview({ groups }: { groups: FleetGroup[] }) {
  const [open, setOpen] = useState(false)
  const [plants, setPlants] = useState<Set<string>>(new Set()) // "ML|ASIA": fleets opened to their plants
  const toggle = () => setOpen((o) => !o)
  if (!groups.length) return null
  const keys = groups.flatMap((g) => g.rows.filter((r) => (r.plants?.length ?? 0) > 0).map((r) => `${g.size}|${r.fleet}`))
  const allOpen = keys.length > 0 && keys.every((k) => plants.has(k))
  const flip = (k: string) => setPlants((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#14161f]">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-2 rounded-xl px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03]">
        <Chevron open={open} className="size-4" />
        <h2 className="shrink-0 whitespace-nowrap text-[16px] font-semibold">ผลงานรายฟลีท</h2>
        {groups.map((g) => {
          const p = g.total.revT > 0 ? g.total.rev / g.total.revT : null
          return (
            <span key={g.size} className="inline-flex h-6 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 text-[12px] text-slate-600 dark:bg-white/10 dark:text-slate-300" style={{ fontVariantNumeric: "tabular-nums" }}>
              {g.size} {g.rows.length} ฟลีท · {fmtNum(g.total.trucks)} คัน · รายได้ <Pct p={p} />
            </span>
          )
        })}
        <span className="ml-auto shrink-0 text-[13px] font-semibold text-blue-700 dark:text-blue-300">{open ? "ซ่อน" : "ดูตาราง"}</span>
      </button>
      {open && <div className="@container overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr className="text-[11px] text-gray-500">
            <th rowSpan={2} className="px-3 pb-1 text-left align-bottom font-normal">
              Fleet › แพล้นท์
              <button type="button" onClick={() => setPlants(allOpen ? new Set() : new Set(keys))} className="ml-2 text-blue-700 hover:underline dark:text-blue-300">
                {allOpen ? "ปิดทั้งหมด" : "เปิดทั้งหมด"}
              </button>
            </th>
            <th rowSpan={2} className="px-2 pb-1 text-right align-bottom font-normal">คัน</th>
            <th colSpan={2} className="px-2 text-center font-normal">% เป้า</th>
            <th colSpan={4} className="border-l border-gray-100 px-2 text-center font-normal dark:border-white/6">ต่อคันต่อวันวิ่งงาน</th>
            <th colSpan={3} className="border-l border-gray-100 px-2 text-center font-normal dark:border-white/6">คันผ่านเป้า</th>
          </tr>
          <tr className="text-[11px] text-gray-500">
            <th className="px-2 pb-1 text-right font-normal">รายได้</th>
            <th className="px-2 pb-1 text-right font-normal">คิว</th>
            <th className="border-l border-gray-100 px-2 pb-1 text-right font-normal dark:border-white/6">รายได้ บาท</th>
            <th className="px-2 pb-1 text-right font-normal">คิว</th>
            <th className="px-2 pb-1 text-right font-normal" title={`เป้า ${TRIPS_PER_DAY} เที่ยว/วัน`}>เที่ยว</th>
            <th className="px-2 pb-1 text-right font-normal">วันวิ่ง/คัน</th>
            <th className="border-l border-gray-100 px-2 pb-1 text-right font-normal dark:border-white/6">รายได้</th>
            <th className="px-2 pb-1 text-right font-normal">คิว</th>
            <th className="px-3 pb-1 text-right font-normal">วันทำงาน</th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.size}>
            <tr className="border-t border-gray-200 dark:border-white/10">
              <th colSpan={11} scope="rowgroup" className="bg-blue-50/50 px-3 py-1.5 text-left text-[12px] font-medium text-blue-900 dark:bg-blue-500/10 dark:text-blue-200">{g.label}</th>
            </tr>
            {g.rows.map((r) => {
              const k = `${g.size}|${r.fleet}`, on = plants.has(k)
              return [
                <Row key={k} r={r} open={on} onToggle={r.plants?.length ? () => flip(k) : undefined} />,
                ...(on ? (r.plants ?? []).map((p) => <Row key={`${k}|${p.fleet}`} r={p} sub />) : []),
              ]
            })}
            <Row r={g.total} total />
          </tbody>
        ))}
      </table></div>}
    </div>
  )
}
