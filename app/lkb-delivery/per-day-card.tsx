"use client"

import { fmtNum, type PerDay } from "@/lib/lkb-delivery"

/**
 * เฉลี่ยต่อคันต่อวัน — รายได้ / คิว / เที่ยว (user 6/12/69). Per working day of the trucks on screen,
 * goal beside the number: value, target, % and a tick bar (blue at or above 95%, red below).
 */
export function PerDayCard({ items }: { items: PerDay[] }) {
  return (
    <div className="@container rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/8 dark:bg-[#0d0f18]" style={{ fontVariantNumeric: "tabular-nums" }}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[14px] font-medium">เฉลี่ยต่อคันต่อวัน</h2>
        <span className="text-[12px] text-gray-500">นับเฉพาะวันวิ่งงาน</span>
      </div>
      <div className="mt-3 grid gap-4 @2xl:-mx-4 @2xl:grid-cols-3 @2xl:gap-0 @2xl:divide-x @2xl:divide-gray-100 dark:@2xl:divide-white/6">
        {items.map((x) => <Tile key={x.k} x={x} />)}
      </div>
    </div>
  )
}

function Tile({ x }: { x: PerDay }) {
  const d = x.k === "rev" ? 0 : 1
  const p = x.value != null && x.target ? x.value / x.target : null
  const ok = p != null && p >= 0.95
  const color = p == null ? "#8b8d98" : ok ? "#3e63dd" : "#e5484d"
  const scale = Math.max(1.2, (p ?? 0) * 1.05)
  return (
    <section className="min-w-0 @2xl:px-4"
      title={`${fmtNum(x.trucks)} คัน · ${fmtNum(x.days)} วันวิ่งงาน`}>
      <div className="text-[13px] text-gray-600 dark:text-gray-300">{x.label}<span className="text-gray-400"> / คัน / วัน</span></div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="text-[28px] font-semibold leading-none">{x.value != null ? fmtNum(x.value, d) : "—"}</span>
        <span className="text-[13px] text-gray-500">{x.unit}</span>
        {p != null && <span className="ml-auto rounded-full px-2 py-0.5 text-[12px] font-medium" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>{(p * 100).toFixed(1)}%</span>}
      </div>
      <div className="relative mt-2.5 h-2 rounded-full bg-gray-100 dark:bg-white/6">
        {p != null && <div className="h-full rounded-full" style={{ width: `${Math.min(100, (p / scale) * 100)}%`, background: color }} />}
        {x.target != null && <div className="absolute -top-1 h-4 w-0.5 rounded bg-gray-700 dark:bg-gray-200" style={{ left: `${(1 / scale) * 100}%` }} />}
      </div>
      <div className="mt-1.5 text-[12px] text-gray-500">
        เป้า {x.target != null ? fmtNum(x.target, d) : "—"}
        {x.value != null && x.target != null && <> · {x.value >= x.target ? "เกิน" : "ขาด"} {fmtNum(Math.abs(x.value - x.target), d)}</>}
      </div>
    </section>
  )
}
