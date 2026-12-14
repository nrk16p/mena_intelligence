"use client"

import { useState } from "react"
import { fmtMoney, fmtNum, type BandsResult } from "@/lib/lkb-delivery"
import { MUTED, NUM, Seg } from "./ui"

export type BandMetric = "rev" | "q" | "days"
const COLORS = ["var(--dash-down)", "color-mix(in srgb, var(--dash-down) 62%, var(--dash-surface))", "color-mix(in srgb, var(--dash-down) 34%, var(--dash-surface))", "color-mix(in srgb, var(--dash-up) 50%, var(--dash-surface))", "var(--dash-up)"]
/** การกระจายผลงานรายคัน: the five ranges of targetBands, three that miss and two that pass, as horizontal bars */
export function BandBars({ bands }: { bands: Record<BandMetric, BandsResult> }) {
  const [m, setM] = useState<BandMetric>("rev")
  const b = bands[m]
  const max = Math.max(1, ...b.bands.map((x) => x.count))
  return (
    <div className="flex flex-1 flex-col gap-3" style={NUM}>
      <span><Seg label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "คิว"], ["days", "วันทำงาน"]]} /></span>
      <div className="flex gap-2">
        <p className="flex-1 rounded-lg bg-(--dash-up-bg) px-3 py-1.5 text-[12px] text-(--dash-up)">ผ่าน <b className="text-[16px]">{fmtNum(b.pass)}</b> คัน</p>
        <p className="flex-1 rounded-lg bg-(--dash-down-bg) px-3 py-1.5 text-[12px] text-(--dash-down)">ไม่ผ่าน <b className="text-[16px]">{fmtNum(b.fail)}</b> คัน</p>
      </div>
      {b.bands.map((x, i) => (
        <div key={x.k} className="grid grid-cols-[92px_minmax(0,1fr)_36px] items-center gap-2 text-[12px]">
          <span className={`truncate ${MUTED}`} title={x.label}>{x.label || "—"}</span>
          <span className="h-3.5 rounded bg-(--dash-mid)"><span className="block h-3.5 rounded" style={{ width: `${(x.count / max) * 100}%`, background: COLORS[i] }} /></span>
          <span className="text-right font-semibold">{fmtNum(x.count)}</span>
        </div>
      ))}
      <p className={`mt-auto text-[11.5px] ${MUTED}`}>{b.target != null ? `เป้าเฉลี่ย ${b.exact ? "" : "~"}${m === "rev" ? fmtMoney(b.target) : fmtNum(b.target, m === "days" ? 1 : 0)} ${b.unit}/คัน` : "ไม่มีเป้า"}{b.noTarget ? ` · ไม่มีเป้า ${fmtNum(b.noTarget)} คัน` : ""}</p>
    </div>
  )
}
