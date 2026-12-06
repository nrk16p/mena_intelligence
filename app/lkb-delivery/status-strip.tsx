"use client"

import { MIX_STRIP, fmtNum, type StripCell } from "@/lib/lkb-delivery"

/**
 * สถานะรถ 5 ช่อง (user 6/12/69, from the monthly delivery decks): share of truck-days and average trucks a day.
 * The month-before comparison was dropped ("ไม่ต้องมีเทียบก็ได้").
 */
export function StatusStrip({ cells, total }: { cells: StripCell[]; total: number }) {
  return (
    <div className="mb-3" style={{ fontVariantNumeric: "tabular-nums" }}>
      <div className="grid grid-cols-3 gap-2 @sm:grid-cols-5">
        {cells.map((c) => {
          const m = MIX_STRIP.find((x) => x.k === c.k)!
          const lead = c.k === "run"
          return (
            <div key={c.k} className={`rounded-xl border px-3 py-2 ${lead ? "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30" : "border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]"}`}
              title={lead ? "Truck Avail" : "hint" in m ? m.hint : undefined}>
              <div className="text-[12px] text-gray-600 dark:text-gray-400">{c.label}</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span className={`text-[20px] font-semibold leading-none ${lead ? "text-blue-800 dark:text-blue-200" : ""}`}>{(c.share * 100).toFixed(1)}%</span>
                <span className="text-[12px] text-gray-500">{fmtNum(c.trucks, 1)} คัน</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-1 text-[11px] text-gray-500">% = สัดส่วนคัน·วันในช่วงนี้ · เฉลี่ย {fmtNum(total, 1)} คันต่อวัน</div>
    </div>
  )
}
