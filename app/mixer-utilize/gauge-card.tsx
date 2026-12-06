"use client"

import { PCT_GOOD, PCT_WARN, fmtMoney, fmtNum, pctTone, type GaugeSum } from "@/lib/lkb-delivery"

type Sum = GaugeSum & { budgetTrucks?: number }

/**
 * ภาพรวมเป้า / จริง as gauges (user 6/12/69: "เพิ่มภาพรวม Target/Actual ใช้เป็น chart เกจวัด").
 * Semicircle 0–120%, the arc coloured by the page's ▼◆● bands (<80 / 80–95 / 95+), a tick at 100% = เป้า.
 * Totals over the trucks the filters leave, trucks with a target only.
 */
const MAX = 1.2
const TONE_HEX = { good: "#30a46c", warn: "#f76b15", bad: "#e5484d", none: "#8b8d98" } as const
const TONE_TXT = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-orange-700 dark:text-orange-400", bad: "text-red-600 dark:text-red-400", none: "text-gray-500" } as const
const CX = 100, CY = 96, R = 78, W = 14

/** point on the arc for a share 0..MAX of the scale, left (0) → right (MAX) */
const pt = (v: number, r = R) => {
  const a = Math.PI * (1 - Math.min(Math.max(v, 0), MAX) / MAX)
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const
}
const arc = (from: number, to: number) => {
  const [x1, y1] = pt(from), [x2, y2] = pt(to)
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`
}

function Gauge({ title, unit, s, money }: { title: string; unit: string; s: Sum; money?: boolean }) {
  const p = s.target ? s.actual / s.target : null
  const tone = pctTone(p)
  const fmt = (v: number) => (money ? fmtMoney(v) : fmtNum(v))
  const gap = s.actual - s.target
  const [t1x, t1y] = pt(1, R - W / 2 - 3), [t2x, t2y] = pt(1, R + W / 2 + 3), [lx, ly] = pt(1, R + W / 2 + 12)
  return (
    <div className="min-w-0" style={{ fontVariantNumeric: "tabular-nums" }}>
      <div className="text-[12px] leading-tight">
        <div className="font-medium text-gray-700 dark:text-gray-300">{title}</div>
        <div className="text-[11px] text-gray-500">{s.budgetTrucks != null ? `งบ ${fmtNum(s.budgetTrucks)} คัน · รถจริง ${fmtNum(s.trucks)} คัน` : `${fmtNum(s.trucks)} คัน`}</div>
      </div>
      <svg viewBox="0 0 200 112" className="mx-auto block w-full max-w-[220px]" role="img"
        aria-label={`${title} จริง ${fmt(s.actual)} จากเป้า ${fmt(s.target)} ${unit}${p == null ? "" : ` = ${(p * 100).toFixed(1)}%`}`}>
        {/* bands, faint: ▼ <80 · ◆ 80–95 · ● 95+ */}
        <path d={arc(0, PCT_WARN)} stroke={TONE_HEX.bad} strokeOpacity={0.14} strokeWidth={W} fill="none" />
        <path d={arc(PCT_WARN, PCT_GOOD)} stroke={TONE_HEX.warn} strokeOpacity={0.16} strokeWidth={W} fill="none" />
        <path d={arc(PCT_GOOD, MAX)} stroke={TONE_HEX.good} strokeOpacity={0.14} strokeWidth={W} fill="none" />
        {p != null && p > 0 && <path d={arc(0, Math.min(p, MAX))} stroke={TONE_HEX[tone]} strokeWidth={W} fill="none" />}
        <line x1={t1x} y1={t1y} x2={t2x} y2={t2y} stroke="currentColor" strokeWidth={2} className="text-gray-700 dark:text-gray-200" />
        <text x={lx} y={ly} textAnchor="middle" fontSize={9} className="fill-gray-500">เป้า</text>
        <text x={CX} y={CY - 14} textAnchor="middle" fontSize={26} fontWeight={600} fill={TONE_HEX[tone]}>{p == null ? "—" : `${(p * 100).toFixed(1)}%`}</text>
        <text x={CX} y={CY + 4} textAnchor="middle" fontSize={10} className="fill-gray-500">{fmt(s.actual)} / {fmt(s.target)}</text>
      </svg>
      <div className={`text-center text-[12px] ${p == null ? "text-gray-400" : TONE_TXT[tone]}`}>
        {p == null ? (s.trucks ? "ไม่มีเป้า" : "ไม่มีรถที่นับ Q") : gap >= 0 ? `เกินเป้า ${fmt(gap)} ${unit}` : `ขาด ${fmt(-gap)} ${unit}`}
      </div>
    </div>
  )
}

export function GaugeCard({ rev, q, budget }: { rev: Sum; q: Sum; budget: boolean }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 dark:border-white/8 dark:bg-[#0d0f18]">
      <h2 className="text-[13px] font-medium">ภาพรวม เป้า / จริง</h2>
      <div className="mt-2 grid grid-cols-2 gap-4 @4xl:grid-cols-1 @4xl:gap-2">
        <Gauge title="รายได้" unit="บาท" s={rev} money />
        <Gauge title="Q" unit="คิว" s={q} />
      </div>
      <div className="mt-2 text-[11px] text-gray-500" title={budget
        ? "เป้า = ยอดรวมแต่ละแถวในชีตงบ 2026 (รวมแถวรถใหม่) เฉลี่ยตามจำนวนวันในช่วงนี้ · จริง = รถทุกคันในขอบเขตเดียวกัน"
        : "งบไม่ได้แยกตามบริษัท/ร่วม แพล้นท์ สถานะ หรือคำค้น ตอนกรองพวกนี้จึงใช้เป้าต่อคัน × รถที่มีจริง"}>
        {budget ? "เป้าตามงบ 2026 · " : "เป้าต่อคัน × รถจริง · "}Q ไม่นับโม่เล็กกับ UMO
      </div>
    </div>
  )
}
