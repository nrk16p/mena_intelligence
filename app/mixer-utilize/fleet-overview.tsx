"use client"

import { DashCard } from "./dash"

import { useState } from "react"
import { fmtNum, pctTone, TRIPS_PER_DAY, type FleetGroup, type FleetRow } from "@/lib/lkb-delivery"

/**
 * ภาพรวมรายฟลีท แยก ML / MS (user 6/12/69). One table, a band per size with its fleets and a total row.
 * Columns follow the cards above: % of target (รายได้ / คิว), per truck per working day (รายได้ / คิว / เที่ยว),
 * average working days, and trucks that pass (ผ่าน / มีเป้า) for รายได้ / คิว / วันทำงาน. Fits the width, no sideways scroll.
 * Each fleet opens to its plants (same columns, indented); "เปิดทั้งหมด" opens every fleet at once.
 */
const TONE = { good: "text-(--dash-up)", warn: "text-(--dash-warn)", bad: "text-(--dash-down)", none: "text-(--dash-mut)" } as const
const pct = (a: number, t: number) => (t > 0 ? a / t : null)
const BAR = { good: "var(--dash-up)", warn: "var(--s4)", bad: "var(--dash-down)", none: "var(--dash-axis)" } as const

/** one target for one fleet: % of target, a slim bar to 100%, and trucks that pass */
function Cell({ p, pass, wait }: { p: number | null; pass: [number, number]; wait?: React.ReactNode }) {
  if (wait) return <td className="px-3 py-2 text-right align-top">{wait}</td>
  const tone = pctTone(p)
  return (
    <td className="px-3 py-2 align-top">
      <div className="ml-auto flex w-full max-w-[120px] flex-col gap-1 text-right">
        <span className={`font-semibold ${TONE[tone]}`}>{p == null ? "—" : `${(p * 100).toFixed(1)}%`}</span>
        <span className="block h-1 rounded-full bg-(--dash-mid)"><span className="block h-1 rounded-full" style={{ width: `${Math.min(1, p ?? 0) * 100}%`, background: BAR[tone] }} /></span>
        <span className="whitespace-nowrap text-[11px] text-(--dash-mut)">{pass[1] ? `ผ่าน ${fmtNum(pass[0])} / ${fmtNum(pass[1])}` : "—"}</span>
      </div>
    </td>
  )
}

function Row({ r, total, sub, open, onToggle }: { r: FleetRow; total?: boolean; sub?: boolean; open?: boolean; onToggle?: () => void }) {
  // no tickets yet / all tickets still unpriced: say so in grey instead of a red 0.0% (the fleet isn't at 0, its data isn't in)
  const wait = (r.revT > 0 || !!r.noTicket) && (!r.trips ? "ตั๋วยังไม่เข้า" : r.unpriced >= r.trips ? "รอคิดราคา" : null)
  const W = <span className="whitespace-nowrap text-(--dash-mut)" title={wait === "รอคิดราคา" ? `${fmtNum(r.unpriced)} เที่ยวยังไม่มีราคา` : "ตั๋วของช่วงนี้ยังไม่เข้า"}>{wait}</span>
  const none = <span className="text-(--dash-mut)">—</span>
  const noTicket = !!wait && !r.trips
  return (
    <tr className={total ? "border-t border-(--dash-axis) bg-(--mp-total) font-semibold" : sub ? "border-t border-(--dash-grid) bg-(--dash-hover) text-[12px] text-(--dash-ink-2)" : "border-t border-(--dash-grid)"}>
      <th scope="row" className={`whitespace-nowrap py-2 pr-3 text-left align-top ${sub ? "pl-9" : "pl-3"} ${total ? "font-semibold" : "font-normal"}`} title={r.fleet}>
        {onToggle ? (
          <button type="button" onClick={onToggle} aria-expanded={open} className="-ml-1 inline-flex items-center gap-1 rounded px-1 hover:bg-(--dash-mid)" title={open ? "ซ่อนแพล้นท์" : "ดูรายแพล้นท์"}>
            <Chevron open={!!open} />{r.fleet.replace(/^\(Mixer S\)\s*/, "")}
          </button>
        ) : sub ? r.fleet : <span className={total ? "" : "pl-5"}>{r.fleet.replace(/^\(Mixer S\)\s*/, "")}</span>}
      </th>
      <td className="px-2 py-2 text-right align-top">{fmtNum(r.trucks)}</td>
      <Cell p={pct(r.rev, r.revT)} pass={r.pass.rev} wait={wait ? W : r.revT > 0 ? undefined : none} />
      <Cell p={pct(r.q, r.qT)} pass={r.pass.q} wait={!r.qTrucks ? none : noTicket ? W : !(r.qT > 0) ? none : undefined} />
      <Cell p={pct(r.trips, r.tripT)} pass={r.pass.trips} wait={noTicket ? W : undefined} />
      <Cell p={pct(r.workDays, r.workT)} pass={r.pass.days} />
    </tr>
  )
}

const Chevron = ({ open, className = "size-3.5" }: { open: boolean; className?: string }) => (
  <svg viewBox="0 0 16 16" className={`${className} shrink-0 text-(--dash-mut) transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>
    <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// hidden on every page load until opened (user 6/12/69: "ทำเป็น auto hide ไว้"); the closed header still shows the size totals

export function FleetOverview({ groups }: { groups: FleetGroup[] }) {
  const [open, setOpen] = useState(true) // open by default: the fleet picture sits with the four targets (user 10/12/69)
  const [plants, setPlants] = useState<Set<string>>(new Set()) // "ML|ASIA": fleets opened to their plants
  const toggle = () => setOpen((o) => !o)
  if (!groups.length) return null
  const keys = groups.flatMap((g) => g.rows.filter((r) => (r.plants?.length ?? 0) > 0).map((r) => `${g.size}|${r.fleet}`))
  const allOpen = keys.length > 0 && keys.every((k) => plants.has(k))
  const flip = (k: string) => setPlants((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  return (
    <DashCard no="3.1" tone="force" full title="ผลงานรายฟลีท › แพล้นท์" sub="กดแถวฟลีทเพื่อดูรายแพล้นท์ · % = ทำได้ ÷ เป้า · ผ่าน = จำนวนคันที่ถึงเป้า"
      action={<>
        {groups.map((g) => {
          const p = g.total.revT > 0 ? g.total.rev / g.total.revT : null
          return (
            <span key={g.size} className="hidden h-6 items-center gap-1.5 rounded-full bg-white/10 px-2.5 text-[11.5px] text-white/90 ring-1 ring-white/20 ring-inset sm:inline-flex" style={{ fontVariantNumeric: "tabular-nums" }}>
              {g.size} {g.rows.length} ฟลีท · {fmtNum(g.total.trucks)} คัน · รายได้ {p == null ? "—" : `${(p * 100).toFixed(1)}%`}
            </span>
          )
        })}
        <button type="button" onClick={toggle} aria-expanded={open} className="h-6 cursor-pointer rounded-md bg-white/10 px-2 text-[11.5px] text-white ring-1 ring-white/20 ring-inset hover:bg-white/20">{open ? "ซ่อนตาราง" : "ดูตาราง"}</button>
      </>}>
      {open && <div className="@container -mx-3 -my-2.5 overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr className="text-[11.5px] text-(--dash-mut) [&>th]:border-b [&>th]:border-(--dash-grid) [&>th]:bg-(--dash-sunken) [&>th]:py-2 [&>th]:font-semibold">
            <th className="px-3 pb-2 text-left align-bottom font-normal">
              Fleet › แพล้นท์
              <button type="button" onClick={() => setPlants(allOpen ? new Set() : new Set(keys))} className="ml-2 text-(--s1) hover:underline">
                {allOpen ? "ปิดทั้งหมด" : "เปิดทั้งหมด"}
              </button>
            </th>
            <th className="px-2 pb-2 text-right align-bottom font-normal">คัน</th>
            <th className="px-3 pb-2 text-right font-medium text-(--dash-ink-2)">รายได้</th>
            <th className="px-3 pb-2 text-right font-medium text-(--dash-ink-2)">คิว</th>
            <th className="px-3 pb-2 text-right font-medium text-(--dash-ink-2)" title={`เป้า ${TRIPS_PER_DAY} เที่ยว/วัน × วันในช่วง`}>เที่ยว</th>
            <th className="px-3 pb-2 text-right font-medium text-(--dash-ink-2)">วันทำงาน</th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.size}>
            <tr className="border-t border-(--dash-ring)">
              <th colSpan={6} scope="rowgroup" className="bg-[color-mix(in_oklab,var(--mp-c1),var(--dash-surface)_92%)] px-3 py-1.5 text-left text-[12px] font-semibold text-(--mp-c1)">{g.label}</th>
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
    </DashCard>
  )
}
