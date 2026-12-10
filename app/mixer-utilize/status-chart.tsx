"use client"

import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { STATUS_LINES, ddmm, fmtNum, type StatusPoint } from "@/lib/lkb-delivery"
import { useChartHover } from "./use-chart-hover"

/**
 * จำนวนรถรายวันแยกตามสถานะ (user 6/12/69). วิ่งงาน (~480) and the other statuses (0–40) can't share one axis — the small
 * ones flatten at zero — so the card has two panels on one date axis: วิ่งงาน as a line with its average dashed, then the
 * trucks that did not run stacked by reason (ซ่อม, ลา, …) on their own scale. Counts the trucks the filters leave.
 * ไม่ได้วิ่ง (the sum of the reasons) gets its own up-and-down line too (user 10/12/69: "อยากให้มีเส้นที่บ่งบอกการขึ้นลง");
 * a bare 113.7 said nothing about the trend. Its scale is its own, like วิ่งงาน.
 */
const OFF_COLOR = "#6b7280"
// trucks that did not run, a straight line per row with the day's change written at each point: ▲3 red when the count
// rose from the day before, ▼2 green when it fell (user 10/12/69: "line เหมือนเดิม แต่มีลูกศรและจำนวนการเปลี่ยนแปลง").
// More trucks off the road is the bad direction. Every point is labelled up to MAX_LABELS days; a longer range would
// overlap, so it keeps the last day only.
const UP = "#DC2626", DOWN = "#16A34A"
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
const RUN = STATUS_LINES[0]
const OFF = STATUS_LINES.slice(1)
const GRID = "grid grid-cols-[76px_44px_minmax(0,1fr)_72px] gap-2"
const NO_TIP = <Tooltip content={() => null} cursor={false} isAnimationActive={false} />
/** ต่ำ–สูง as a range bar in the row's colour (user 6/12/69: "ออกแบบให้ดูดีมีสีหน่อย"): grey track 0 → scale, the
 * coloured band from the lowest to the highest day, a dot at the average; numbers above, high in the row's colour */
function MinMax({ v, avg, max, color }: { v: [number, number]; avg: number; max: number; color: string }) {
  const at = (n: number) => `${Math.min(100, Math.max(0, (n / Math.max(max, 1)) * 100))}%`
  return (
    <span className="flex flex-col gap-0.5" title={`ต่ำสุด ${fmtNum(v[0])} · เฉลี่ย ${fmtNum(avg, 1)} · สูงสุด ${fmtNum(v[1])} คัน/วัน`}>
      <span className="flex justify-between whitespace-nowrap text-[11px] leading-none">
        <span className="text-gray-500">{fmtNum(v[0])}</span>
        <span className="font-semibold" style={{ color }}>{fmtNum(v[1])}</span>
      </span>
      <span className="relative h-1.5 rounded-full bg-gray-100 dark:bg-white/10">
        <span className="absolute inset-y-0 rounded-full" style={{ left: at(v[0]), right: `calc(100% - ${at(v[1])})`, background: color, opacity: 0.75 }} />
        <span className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-1" style={{ left: at(avg), ["--tw-ring-color" as string]: color }} />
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
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 dark:border-white/8 dark:bg-[#0d0f18]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[13px] font-medium">จำนวนรถรายวัน แยกตามสถานะ</h2>
        <span className="text-[12px] text-gray-500">{fmtNum(trucks)} คัน</span>
      </div>
      {points.length ? (
        // one grid for every row (user 6/12/69: "ปรับช่วงเวลาให้ตรงกัน"): label · เฉลี่ย · chart · ต่ำ–สูง, so each day sits
        // at the same x in วิ่งงาน and in every reason below; "เพิ่ม Min/Max" → the last column
        <div className="mt-2 text-[12px]" style={{ fontVariantNumeric: "tabular-nums" }}>
          <div className={`${GRID} text-[10px] text-gray-400`}>
            <span /><span className={`text-right ${h.date ? "font-medium text-gray-700 dark:text-gray-200" : ""}`}>{h.date ? ddmm(h.date) : "เฉลี่ย"}</span><span /><span className="text-right">ต่ำ–สูง</span>
          </div>
          <div className={`${GRID} items-center`}>
            <span className="flex flex-col">
              <span className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
                <span className="inline-block h-0.5 w-3 rounded" style={{ background: RUN.color }} />{RUN.label}
              </span>
              <span className="text-[11px] text-gray-500">{(share * 100).toFixed(1)}% ของรถ</span>
            </span>
            <span className="text-right text-[15px] font-semibold text-blue-800 dark:text-blue-200">{fmtNum(val(RUN.k), h.point ? 0 : 1)}</span>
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

          <div className={`${GRID} mt-2 items-center border-t border-gray-100 pt-2 dark:border-white/6`}>
            <span className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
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
          <div className="divide-y divide-gray-100 dark:divide-white/6">
            {[...OFF].sort((x, y) => (avg[y.k] ?? 0) - (avg[x.k] ?? 0)).map((l) => {
              const r = range(l.k)
              const none = !r[1]
              return (
                <div key={l.k} className={`${GRID} items-center py-1`}>
                  <span className={`flex items-center gap-1.5 truncate ${none ? "text-gray-400" : "text-gray-700 dark:text-gray-300"}`}>
                    <span className="inline-block size-2 shrink-0 rounded-sm" style={{ background: none ? "#d1d5db" : l.color }} />{l.label}
                  </span>
                  <span className={`text-right ${none ? "text-gray-400" : "font-semibold"}`}>{fmtNum(val(l.k), h.point ? 0 : 1)}</span>
                  <div className="h-[46px]">
                    {none ? <div className="mt-[20px] border-t border-dashed border-gray-200 dark:border-white/10" /> : (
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
          <div className={`${GRID} mt-0.5 text-[10px] text-gray-400`}>
            <span>คัน/วัน</span><span />
            <span className="flex justify-between px-0.5">
              <span>{ddmm(points[0].date)}</span>
              {points.length > 2 && <span>{ddmm(points[Math.floor(points.length / 2)].date)}</span>}
              <span>{ddmm(points[points.length - 1].date)}</span>
            </span>
            <span />
          </div>
          <div className="mt-1 text-[10px] text-gray-400">▲ แดง = เพิ่มจากวันก่อน กี่คัน · ▼ เขียว = ลดลง · แต่ละสาเหตุใช้สเกลเดียวกัน · วิ่งงานและไม่ได้วิ่งรวมใช้สเกลของตัวเอง · เส้นประ = ค่าเฉลี่ย</div>
        </div>
      ) : (
        <div className="flex h-[200px] items-center justify-center text-[12px] text-gray-500">ยังไม่มีสถานะรายวัน (รอคำนวณรอบถัดไป)</div>
      )}
    </div>
  )
}
