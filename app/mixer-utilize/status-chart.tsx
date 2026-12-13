"use client"

import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { STATUS_LINES, ddmm, fmtNum, type StatusPoint } from "@/lib/lkb-delivery"
import { STATUS_HEX } from "./ui"
import { ChartLegend, DashCard } from "./dash"
import { useChartHover } from "./use-chart-hover"

/**
 * จำนวนรถรายวันแยกตามสถานะ (user 6/12/69). วิ่งงาน (~480) and the other statuses (0–40) can't share one axis — the small
 * ones flatten at zero — so the card has two panels on one date axis: วิ่งงาน as a line with its average dashed, then the
 * trucks that did not run stacked by reason (ซ่อม, ลา, …) on their own scale. Counts the trucks the filters leave.
 * ไม่ได้วิ่ง (the sum of the reasons) gets its own up-and-down line too (user 10/12/69: "อยากให้มีเส้นที่บ่งบอกการขึ้นลง");
 * a bare 113.7 said nothing about the trend. Its scale is its own, like วิ่งงาน.
 */
const OFF_COLOR = "var(--dash-ink-2)"
// trucks that did not run, a straight line per row with the day's change written at each point: ▲3 red when the count
// rose from the day before, ▼2 green when it fell (user 10/12/69: "line เหมือนเดิม แต่มีลูกศรและจำนวนการเปลี่ยนแปลง").
// More trucks off the road is the bad direction. Every point is labelled up to MAX_LABELS days; a longer range would
// overlap, so it keeps the last day only.
const UP = "var(--dash-down)", DOWN = "var(--dash-up)"
const MAX_LABELS = 16
const trendLabels = (v: number[]) => (
  <LabelList dataKey="date" content={(p) => {
    const i = Number(p.index), x = Number(p.x), y = Number(p.y)
    if (!i || !Number.isFinite(x + y) || (v.length > MAX_LABELS && i !== v.length - 1)) return null
    const d = Math.round(v[i] - v[i - 1])
    if (!d) return null
    const last = i === v.length - 1
    return <text x={x} y={y - 5} textAnchor={last ? "end" : "middle"} fontSize={10} fontWeight={600} fill={d > 0 ? UP : DOWN}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</text>
  }} />
)
// the page's own series colours (dash.css), not the shared hexes
const LINES = STATUS_LINES.map((l) => ({ ...l, color: STATUS_HEX[l.k] }))
const RUN = LINES[0]
const OFF = LINES.slice(1)
const GRID = "grid grid-cols-[76px_44px_minmax(0,1fr)_72px] gap-2"
const NO_TIP = <Tooltip content={() => null} cursor={false} isAnimationActive={false} />
/** ต่ำ–สูง as a range bar in the row's colour (user 6/12/69: "ออกแบบให้ดูดีมีสีหน่อย"): grey track 0 → scale, the
 * coloured band from the lowest to the highest day, a dot at the average; numbers above, high in the row's colour */
function MinMax({ v, avg, max, color }: { v: [number, number]; avg: number; max: number; color: string }) {
  const at = (n: number) => `${Math.min(100, Math.max(0, (n / Math.max(max, 1)) * 100))}%`
  return (
    <span className="flex flex-col gap-0.5" title={`ต่ำสุด ${fmtNum(v[0])} · เฉลี่ย ${fmtNum(avg, 1)} · สูงสุด ${fmtNum(v[1])} คัน/วัน`}>
      <span className="flex justify-between whitespace-nowrap text-[11px] leading-none">
        <span className="text-(--dash-mut)">{fmtNum(v[0])}</span>
        <span className="font-semibold" style={{ color }}>{fmtNum(v[1])}</span>
      </span>
      <span className="relative h-1.5 rounded-full bg-(--dash-mid)">
        <span className="absolute inset-y-0 rounded-full" style={{ left: at(v[0]), right: `calc(100% - ${at(v[1])})`, background: color, opacity: 0.75 }} />
        <span className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-(--dash-surface) ring-1" style={{ left: at(avg), ["--tw-ring-color" as string]: color }} />
      </span>
    </span>
  )
}

export function StatusChart({ points, avg }: { points: StatusPoint[]; avg: Record<string, number> }) {
  const last = points[points.length - 1]
  const trucks = last ? STATUS_LINES.reduce((s, l) => s + last[l.k], 0) : 0
  const offAvg = OFF.reduce((s, l) => s + (avg[l.k] ?? 0), 0)
  const share = trucks ? (avg[RUN.k] ?? 0) / trucks : 0
  // one scale for every reason so a taller hill really is more trucks
  const offMax = Math.max(1, ...points.flatMap((p) => OFF.map((l) => p[l.k] ?? 0)))
  const range = (k: string): [number, number] => {
    const v = points.map((p) => p[k] ?? 0)
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 0]
  }
  const offDay = points.map((p) => OFF.reduce((t, l) => t + (p[l.k] ?? 0), 0))
  const offRange: [number, number] = offDay.length ? [Math.min(...offDay), Math.max(...offDay)] : [0, 0]
  const offPoints = points.map((p, i) => ({ date: p.date, off: offDay[i] }))
  const h = useChartHover(points)
  // hovering a day turns the "เฉลี่ย" column into that day's numbers (one readout, never a box over the charts)
  const val = (k: string) => (h.point ? h.point[k] ?? 0 : avg[k] ?? 0)
  const offVal = h.point ? OFF.reduce((t, l) => t + (h.point![l.k] ?? 0), 0) : offAvg
  const cursor = h.date ? <ReferenceLine x={h.date} stroke="currentColor" strokeOpacity={0.35} /> : null
  if (!points.length) return <div className="rounded-xl border border-(--dash-ring) bg-(--dash-surface) py-16 md:col-span-2 xl:col-span-4 text-center text-[12.5px] text-(--dash-mut)">ยังไม่มีสถานะรายวัน (รอคำนวณรอบถัดไป)</div>
  const wrap = "text-[12px]"
  const day = (d: string) => ddmm(d)
  return (
    <>
      <DashCard no="2.1" tone="move" wide title="วิ่งงาน เทียบ ไม่ได้วิ่ง · รายวัน" sub={`${fmtNum(trucks)} คัน · เส้นประ = ค่าเฉลี่ยของช่วง · แต่ละแถวใช้สเกลของตัวเอง`}
        legend={<ChartLegend items={[{ label: RUN.label, color: RUN.color }, { label: "ไม่ได้วิ่ง", color: OFF_COLOR }]} />}
        table={{ columns: [{ label: "วันที่" }, { label: "วิ่งงาน", num: true }, { label: "ไม่ได้วิ่ง", num: true }], rows: [...points].reverse().map((p, i) => [day(p.date), p[RUN.k] ?? 0, offDay[points.length - 1 - i]]) }}>
        <div className={wrap} style={{ fontVariantNumeric: "tabular-nums" }}>
          <div className={`${GRID} text-[10px] text-(--dash-mut)`}>
            <span /><span className={`text-right ${h.date ? "font-medium text-(--dash-ink-2)" : ""}`}>{h.date ? ddmm(h.date) : "เฉลี่ย"}</span><span /><span className="text-right">ต่ำ–สูง</span>
          </div>
          <div className={`${GRID} items-center`}>
            <span className="flex flex-col">
              <span className="flex items-center gap-1.5 text-(--dash-ink-2)">
                <span className="inline-block h-0.5 w-3 rounded" style={{ background: RUN.color }} />{RUN.label}
              </span>
              <span className="text-[11px] text-(--dash-mut)">{(share * 100).toFixed(1)}% ของรถ</span>
            </span>
            <span className="text-right text-[15px] font-semibold text-(--s1)">{fmtNum(val(RUN.k), h.point ? 0 : 1)}</span>
            <div className="h-[90px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} {...h.bind} margin={{ top: 6, right: 2, bottom: 6, left: 2 }}>
                  <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                  <XAxis dataKey="date" hide />
                  <YAxis hide domain={[(lo: number) => Math.floor(lo * 0.98), (hi: number) => Math.ceil(hi * 1.01)]} />
                  {NO_TIP}
                  {cursor}
                  <ReferenceLine y={avg[RUN.k]} stroke={RUN.color} strokeDasharray="4 4" strokeOpacity={0.6} />
                  <Line type="linear" dataKey={RUN.k} stroke={RUN.color} strokeWidth={2} dot={points.length <= 7} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <MinMax v={range(RUN.k)} avg={avg[RUN.k] ?? 0} max={trucks} color={RUN.color} />
          </div>

          <div className={`${GRID} mt-2 items-center border-t border-(--dash-grid) pt-2`}>
            <span className="flex items-center gap-1.5 text-(--dash-ink-2)">
              <span className="inline-block h-0.5 w-3 rounded" style={{ background: OFF_COLOR }} />ไม่ได้วิ่ง
            </span>
            <span className="text-right text-[15px] font-semibold">{fmtNum(offVal, h.point ? 0 : 1)}</span>
            <div className="h-[64px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={offPoints} {...h.bind} margin={{ top: 16, right: 4, bottom: 6, left: 10 }}>
                  <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                  <XAxis dataKey="date" hide />
                  <YAxis hide domain={[(lo: number) => Math.floor(lo * 0.95), (hi: number) => Math.ceil(hi * 1.03)]} />
                  {NO_TIP}
                  {cursor}
                  <ReferenceLine y={offAvg} stroke={OFF_COLOR} strokeDasharray="4 4" strokeOpacity={0.6} />
                  <Line type="linear" dataKey="off" stroke={OFF_COLOR} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false}>{trendLabels(offDay)}</Line>
                </LineChart>
              </ResponsiveContainer>
            </div>
            <MinMax v={offRange} avg={offAvg} max={Math.max(offRange[1], 1)} color={OFF_COLOR} />
          </div>
          <div className={`${GRID} mt-0.5 text-[10px] text-(--dash-mut)`}>
            <span>คัน/วัน</span><span />
            <span className="flex justify-between px-0.5">
              <span>{ddmm(points[0].date)}</span>
              {points.length > 2 && <span>{ddmm(points[Math.floor(points.length / 2)].date)}</span>}
              <span>{ddmm(points[points.length - 1].date)}</span>
            </span>
            <span />
          </div>
        </div>
      </DashCard>
      <DashCard no="2.2" tone="move" wide title="ไม่ได้วิ่ง แยกสาเหตุ · รายวัน" sub="▲ = เพิ่มจากวันก่อน กี่คัน · ▼ = ลดลง · ทุกสาเหตุใช้สเกลเดียวกัน"
        legend={<ChartLegend items={OFF.map((l) => ({ label: l.label, color: l.color }))} />}
        table={{ columns: [{ label: "วันที่" }, ...OFF.map((l) => ({ label: l.label, num: true }))], rows: [...points].reverse().map((p) => [day(p.date), ...OFF.map((l) => p[l.k] ?? 0)]) }}>
        <div className={wrap} style={{ fontVariantNumeric: "tabular-nums" }}>
          <div className={`${GRID} text-[10px] text-(--dash-mut)`}>
            <span /><span className={`text-right ${h.date ? "font-medium text-(--dash-ink-2)" : ""}`}>{h.date ? ddmm(h.date) : "เฉลี่ย"}</span><span /><span className="text-right">ต่ำ–สูง</span>
          </div>
          <div className="divide-y divide-(--dash-grid)">
            {[...OFF].sort((x, y) => (avg[y.k] ?? 0) - (avg[x.k] ?? 0)).map((l) => {
              const r = range(l.k)
              const none = !r[1]
              return (
                <div key={l.k} className={`${GRID} items-center py-1`}>
                  <span className={`flex items-center gap-1.5 truncate ${none ? "text-(--dash-mut)" : "text-(--dash-ink-2)"}`}>
                    <span className="inline-block size-2 shrink-0 rounded-sm" style={{ background: none ? "var(--dash-axis)" : l.color }} />{l.label}
                  </span>
                  <span className={`text-right ${none ? "text-(--dash-mut)" : "font-semibold"}`}>{fmtNum(val(l.k), h.point ? 0 : 1)}</span>
                  <div className="h-[46px]">
                    {none ? <div className="mt-[20px] border-t border-dashed border-(--dash-ring)" /> : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={points} {...h.bind} margin={{ top: 16, right: 4, bottom: 3, left: 10 }}>
                          <XAxis dataKey="date" hide />
                          <YAxis hide domain={[0, offMax]} />
                          {NO_TIP}
                          {cursor}
                          <Line type="linear" dataKey={l.k} stroke={l.color} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false}>{trendLabels(points.map((p) => p[l.k] ?? 0))}</Line>
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                  {none ? <span /> : <MinMax v={r} avg={avg[l.k] ?? 0} max={offMax} color={l.color} />}
                </div>
              )
            })}
          </div>
          <div className={`${GRID} mt-0.5 text-[10px] text-(--dash-mut)`}>
            <span>คัน/วัน</span><span />
            <span className="flex justify-between px-0.5">
              <span>{ddmm(points[0].date)}</span>
              {points.length > 2 && <span>{ddmm(points[Math.floor(points.length / 2)].date)}</span>}
              <span>{ddmm(points[points.length - 1].date)}</span>
            </span>
            <span />
          </div>
        </div>
      </DashCard>
    </>
  )
}
