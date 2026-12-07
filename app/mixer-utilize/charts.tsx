"use client"

// The two chart rows of the design canvas (7/12/69): trucks per day stacked by status + how trucks spread against target,
// then target vs actual per fleet + why trucks did not run. Built from the same docs as the table below.
import { useState } from "react"
import { STATUS_LINES, ddmm, fmtMoney, fmtNum, pctTone, type BandsResult, type FleetGroup, type PerDay, type StatusPoint } from "@/lib/lkb-delivery"
import { dayTotal, type StatusStat } from "@/lib/lkb-delivery-view"
import { Card, CardHead, MUTED, NUM, Seg, STATUS_HEX, TONE_HEX, TONE_TXT, pctTxt } from "./ui"

const nice = (v: number) => { const e = 10 ** Math.floor(Math.log10(Math.max(v, 1))); const f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e }

/** จำนวนรถรายวัน แยกตามสถานะ: one stacked bar a day, คัน or % of the day's trucks, hover for the day's numbers */
export function DailyStatus({ points, stats }: { points: StatusPoint[]; stats: StatusStat[] }) {
  const [unit, setUnit] = useState<"n" | "p">("n")
  const [hover, setHover] = useState<number | null>(null)
  const totals = points.map(dayTotal)
  const avgTotal = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0
  const top = unit === "p" ? 1 : nice(Math.max(1, ...totals))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top)
  const H = 240
  const val = (p: StatusPoint, k: string, i: number) => (unit === "p" ? (totals[i] ? (p[k] ?? 0) / totals[i] : 0) : p[k] ?? 0)
  const fmtT = (v: number) => (unit === "p" ? `${Math.round(v * 100)}%` : fmtNum(v))
  const h = hover != null ? points[hover] : null
  const few = points.length <= 10
  return (
    <Card aria-labelledby="t-trend" className="flex min-w-0 flex-[2_1_560px] flex-col gap-4 p-5">
      <CardHead id="t-trend" title="จำนวนรถรายวัน แยกตามสถานะ"
        sub={points.length ? `เฉลี่ย ${fmtNum(avgTotal, 0)} คันต่อวัน · ${ddmm(points[0].date)}–${ddmm(points[points.length - 1].date)}` : undefined}
        right={<Seg label="หน่วยแกน" size="sm" value={unit} set={setUnit} items={[["n", "คัน"], ["p", "%"]]} />} />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[1_1_300px] gap-2 pt-5">
          <div aria-hidden className="relative w-[34px] shrink-0" style={{ height: H }}>
            {ticks.map((t) => <span key={t} className={`absolute right-0 translate-y-1/2 text-[11px] ${MUTED}`} style={{ bottom: (t / top) * H, ...NUM }}>{fmtT(t)}</span>)}
          </div>
          <div className="relative min-w-0 flex-1 border-b border-slate-300 dark:border-white/20" style={{ height: H }} onMouseLeave={() => setHover(null)}>
            {ticks.slice(1).map((t) => <div key={t} className="absolute inset-x-0 border-t border-dashed border-slate-200 dark:border-white/10" style={{ bottom: (t / top) * H }} />)}
            <div className="absolute inset-0 flex">
              {points.map((p, i) => {
                let acc = 0
                return (
                  <div key={p.date} className={`relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center ${hover === i ? "bg-slate-100/70 dark:bg-white/5" : ""}`}
                    onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${ddmm(p.date)} ${STATUS_LINES.map((s) => `${s.label} ${p[s.k] ?? 0}`).join(" ")}`}>
                    {few && <span className="absolute inset-x-0 text-center text-[12px] font-semibold" style={{ bottom: ((unit === "p" ? 1 : totals[i]) / top) * H + 2, ...NUM }}>{unit === "p" ? "100%" : fmtNum(totals[i])}</span>}
                    <div className="relative w-[70%] max-w-[44px]" style={{ height: H }}>
                      {STATUS_LINES.map((s) => {
                        const v = val(p, s.k, i)
                        const b = acc; acc += v
                        return v > 0 ? <span key={s.k} className="absolute inset-x-0" style={{ bottom: (b / top) * H, height: Math.max(0.5, (v / top) * H), background: STATUS_HEX[s.k] }} /> : null
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
            {h && hover != null && (
              <div className="pointer-events-none absolute top-2 z-10 w-[170px] rounded-lg bg-slate-900 px-3 py-2 text-[12px] text-white shadow-lg"
                style={{ left: `clamp(0px, calc(${((hover + 0.5) / points.length) * 100}% - 85px), calc(100% - 170px))`, ...NUM }}>
                <div className="mb-1 flex justify-between font-semibold"><span>{ddmm(h.date)}</span><span>{fmtNum(totals[hover])} คัน</span></div>
                {STATUS_LINES.map((s) => (
                  <div key={s.k} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: STATUS_HEX[s.k] }} />{s.label}<span className="ml-auto">{fmtNum(h[s.k] ?? 0)}</span></div>
                ))}
              </div>
            )}
            <div className={`absolute inset-x-0 -bottom-5 flex text-[11px] ${MUTED}`}>
              {points.map((p, i) => <span key={p.date} className="min-w-0 flex-1 text-center" style={NUM}>{few || i % Math.ceil(points.length / 8) === 0 ? ddmm(p.date).split("/")[0] : ""}</span>)}
            </div>
          </div>
        </div>
        <table className="w-full max-w-[300px] flex-[1_1_220px] border-collapse text-[13px]" style={NUM}>
          <thead><tr className={`text-[12px] ${MUTED}`}><th className="pb-1.5 text-left font-medium">สถานะ</th><th className="pb-1.5 text-right font-medium">เฉลี่ย</th><th className="pb-1.5 text-right font-medium">ต่ำ–สูง</th></tr></thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.k} className="border-t border-slate-100 dark:border-white/5">
                <td className="py-1.5"><span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: STATUS_HEX[s.k] }} />{s.label}</span></td>
                <td className="py-1.5 text-right font-semibold">{fmtNum(s.avg, 1)}</td>
                <td className={`py-1.5 text-right ${MUTED}`}>{fmtNum(s.min)}–{fmtNum(s.max)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

type Metric = "rev" | "q" | "days"
/** การกระจายผลงานรายคัน: the five ranges of targetBands, three that miss and two that pass, as horizontal bars */
export function Distribution({ bands }: { bands: Record<Metric, BandsResult> }) {
  const [m, setM] = useState<Metric>("rev")
  const b = bands[m]
  const max = Math.max(1, ...b.bands.map((x) => x.count))
  const shown = b.pass + b.fail
  const COLORS = ["#DC2626", "#F87171", "#FCA5A5", "#4ADE80", "#16A34A"]
  return (
    <Card aria-labelledby="t-dist" className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-5">
      <CardHead id="t-dist" title="การกระจายผลงานรายคัน" sub={`${fmtNum(shown)} คันมีเป้า${b.noTarget ? ` · ${fmtNum(b.noTarget)} คันไม่มีเป้า` : ""}`}
        right={<Seg label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "คิว"], ["days", "วันทำงาน"]]} />} />
      <div className="flex gap-3" style={NUM}>
        <div className="flex-1 rounded-lg bg-green-50 px-3 py-2 dark:bg-green-500/10"><div className="text-[12px] text-green-800 dark:text-green-300">ผ่าน</div><div className="text-[20px] font-bold text-green-700 dark:text-green-400">{fmtNum(b.pass)} <span className="text-[12px] font-medium">คัน</span></div></div>
        <div className="flex-1 rounded-lg bg-red-50 px-3 py-2 dark:bg-red-500/10"><div className="text-[12px] text-red-800 dark:text-red-300">ไม่ผ่าน</div><div className="text-[20px] font-bold text-red-700 dark:text-red-400">{fmtNum(b.fail)} <span className="text-[12px] font-medium">คัน</span></div></div>
      </div>
      <div className="flex flex-col gap-2" style={NUM}>
        {b.bands.map((x, i) => (
          <div key={x.k} className="grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-2 text-[12px]">
            <span className={`truncate ${MUTED}`} title={x.label}>{x.label || "—"}</span>
            <span className="h-3.5 rounded bg-slate-100 dark:bg-white/10"><span className="block h-3.5 rounded" style={{ width: `${(x.count / max) * 100}%`, background: COLORS[i] }} /></span>
            <span className="text-right font-semibold">{fmtNum(x.count)}</span>
          </div>
        ))}
      </div>
      <p className={`mt-auto text-[12px] ${MUTED}`}>
        {b.target != null ? `เป้าเฉลี่ย ${b.exact ? "" : "~"}${m === "rev" ? fmtMoney(b.target) : fmtNum(b.target, m === "days" ? 1 : 0)} ${b.unit}/คัน · ผ่าน = ${m === "days" ? "ถึงเป้า" : "95% ขึ้นไป"}` : "ไม่มีเป้า"}
      </p>
    </Card>
  )
}

const BULLET_MAX = 1.2
function Bullet({ v, big }: { v: number | null; big?: boolean }) {
  return (
    <span className={`relative block w-full rounded bg-slate-100 dark:bg-white/10 ${big ? "h-4" : "h-3"}`}>
      <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(1, (v ?? 0) / BULLET_MAX) * 100}%`, background: TONE_HEX[pctTone(v)] }} />
      {[0.8, 0.95, 1].map((t) => <span key={t} aria-hidden className={`absolute -inset-y-0.5 w-px ${t === 1 ? "bg-slate-800 dark:bg-white" : "bg-slate-400/70"}`} style={{ left: `${(t / BULLET_MAX) * 100}%` }} />)}
    </span>
  )
}

/** เป้า vs จริง รายฟลีท: a bullet bar per fleet (0–120%, ticks at 80 / 95 / 100), the size total on top */
export function FleetTarget({ groups }: { groups: FleetGroup[] }) {
  const sizes = groups.map((g) => g.size)
  const [size, setSize] = useState<"ML" | "MS">("ML")
  const [m, setM] = useState<"rev" | "q">("rev")
  const g = groups.find((x) => x.size === size) ?? groups[0]
  if (!g) return null
  const metric = g.size === "MS" ? "rev" : m
  const p = (r: { rev: number; revT: number; q: number; qT: number }) => (metric === "rev" ? (r.revT ? r.rev / r.revT : null) : r.qT ? r.q / r.qT : null)
  const rows = g.rows.filter((r) => (metric === "rev" ? r.revT : r.qT) > 0)
  return (
    <Card aria-labelledby="t-fleet" className="flex min-w-0 flex-[1_1_420px] flex-col gap-4 p-5">
      <CardHead id="t-fleet" title="เป้า vs จริง รายฟลีท" sub="เส้นดำ = เป้า 100% · เส้นเทา = 80% และ 95%"
        right={<div className="flex flex-wrap gap-2">
          {sizes.length > 1 && <Seg label="ขนาดโม่" size="sm" value={g.size} set={setSize} items={sizes.map((s) => [s, s])} />}
          {g.size === "ML" && <Seg label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "Q"]]} />}
        </div>} />
      <div className="flex flex-col gap-1.5 rounded-lg bg-slate-50 p-3 dark:bg-white/[0.03]" style={NUM}>
        <div className="flex items-baseline justify-between text-[13px]"><span className="font-semibold">รวม {g.size} · {fmtNum(g.total.trucks)} คัน</span>
          <span className={`font-bold ${TONE_TXT[pctTone(p(g.total))]}`}>{pctTxt(p(g.total))}</span></div>
        <Bullet v={p(g.total)} big />
        <div className={`text-[12px] ${MUTED}`}>{metric === "rev" ? `${fmtMoney(g.total.rev)} / ${fmtMoney(g.total.revT)} บาท` : `${fmtNum(g.total.q)} / ${fmtNum(g.total.qT)} คิว`}</div>
      </div>
      <div className="flex flex-col gap-2.5" style={NUM}>
        {rows.map((r) => (
          <div key={r.fleet} className="grid grid-cols-[minmax(70px,120px)_minmax(0,1fr)_56px] items-center gap-3 text-[13px]">
            <span className="truncate" title={r.fleet}>{r.fleet.replace(/^\(Mixer S\)\s*/, "")} <span className={`text-[11px] ${MUTED}`}>{fmtNum(r.trucks)}</span></span>
            <Bullet v={p(r)} />
            <span className={`text-right font-semibold ${TONE_TXT[pctTone(p(r))]}`}>{pctTxt(p(r))}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

/** สาเหตุที่รถไม่ได้วิ่ง: the last day's split as one share bar, then each reason's average, range and last day vs the day before */
export function Causes({ points, stats }: { points: StatusPoint[]; stats: StatusStat[] }) {
  const last = points[points.length - 1]
  if (!last) return null
  const total = dayTotal(last)
  const off = stats.filter((s) => s.k !== "W")
  const max = Math.max(1, ...off.map((s) => s.max))
  const top = [...off].sort((a, b) => b.avg - a.avg)[0]
  return (
    <Card aria-labelledby="t-cause" className="flex min-w-0 flex-[1_1_420px] flex-col gap-4 p-5">
      <CardHead id="t-cause" title="สาเหตุที่รถไม่ได้วิ่ง" sub={`วันล่าสุด ${ddmm(last.date)} · วิ่งงาน ${fmtNum(last.W ?? 0)} / ${fmtNum(total)} คัน`} />
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" role="img" aria-label="สัดส่วนสถานะวันล่าสุด">
        {STATUS_LINES.map((s) => (last[s.k] ?? 0) > 0 && <span key={s.k} title={`${s.label} ${last[s.k]}`} style={{ width: `${(last[s.k] / Math.max(total, 1)) * 100}%`, background: STATUS_HEX[s.k] }} />)}
      </div>
      <table className="w-full border-collapse text-[13px]" style={NUM}>
        <thead><tr className={`text-[12px] ${MUTED}`}>
          <th className="pb-1.5 text-left font-medium">สาเหตุ</th><th className="pb-1.5 font-medium" /><th className="pb-1.5 text-right font-medium">เฉลี่ย</th>
          <th className="pb-1.5 text-right font-medium">ต่ำ–สูง</th><th className="pb-1.5 text-right font-medium">ล่าสุด</th>
        </tr></thead>
        <tbody>
          {off.map((s) => {
            const d = s.prev == null ? null : s.latest - s.prev
            return (
              <tr key={s.k} className="border-t border-slate-100 dark:border-white/5">
                <td className="whitespace-nowrap py-2 pr-2"><span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: STATUS_HEX[s.k] }} />{s.label}</span></td>
                <td className="w-[35%] py-2"><span className="block h-2 rounded bg-slate-100 dark:bg-white/10"><span className="block h-2 rounded" style={{ width: `${(s.avg / max) * 100}%`, background: STATUS_HEX[s.k] }} /></span></td>
                <td className="py-2 pl-2 text-right font-semibold">{fmtNum(s.avg, 1)}</td>
                <td className={`py-2 pl-2 text-right ${MUTED}`}>{fmtNum(s.min)}–{fmtNum(s.max)}</td>
                <td className="whitespace-nowrap py-2 pl-2 text-right">{fmtNum(s.latest)}
                  {d != null && d !== 0 && <span className={`ml-1 text-[11px] font-semibold ${d > 0 ? "text-red-700 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{d > 0 ? "▲" : "▼"}{fmtNum(Math.abs(d))}</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {top && top.avg > 0 && <p className={`mt-auto text-[12px] ${MUTED}`}>มากสุด: {top.label} เฉลี่ย {fmtNum(top.avg, 1)} คัน/วัน</p>}
    </Card>
  )
}

/** ผลิตภาพต่อคันต่อวัน: revenue, Q and trips per truck per working day against the same per-day target */
export function Productivity({ items }: { items: PerDay[] }) {
  return (
    <Card aria-labelledby="t-prod" className="flex flex-col gap-4 p-5">
      <CardHead id="t-prod" title="ผลิตภาพต่อคันต่อวัน" sub="ต่อวันที่รถวิ่งงาน · เทียบเป้าต่อวัน" />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]" style={NUM}>
        {items.map((it) => {
          const p = it.value != null && it.target ? it.value / it.target : null
          const tone = pctTone(p)
          const dec = it.k === "rev" ? 0 : 1
          const gap = it.value != null && it.target != null ? it.value - it.target : null
          return (
            <div key={it.k} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-4 dark:border-white/10">
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-[12px] font-medium ${MUTED}`}>{it.label} / คัน / วัน</span>
                <span className={`text-[12px] font-semibold ${TONE_TXT[tone]}`}>{pctTxt(p)}</span>
              </div>
              <div className="flex items-baseline gap-1.5"><span className="text-[24px] font-bold leading-tight">{it.value == null ? "—" : fmtNum(it.value, dec)}</span>
                <span className={`text-[13px] ${MUTED}`}>{it.unit}</span></div>
              <span className="relative block h-2 rounded-full bg-slate-100 dark:bg-white/10">
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, (p ?? 0) / 1.2) * 100}%`, background: TONE_HEX[tone] }} />
                <span aria-hidden className="absolute -inset-y-0.5 w-px bg-slate-800 dark:bg-white" style={{ left: `${100 / 1.2}%` }} />
              </span>
              <div className={`flex justify-between text-[12px] ${MUTED}`}>
                <span>เป้า {it.target == null ? "—" : fmtNum(it.target, dec)}</span>
                {gap != null && <span className={gap < 0 ? "font-semibold text-red-700 dark:text-red-400" : "font-semibold text-green-700 dark:text-green-400"}>{gap < 0 ? "ขาด" : "เกิน"} {fmtNum(Math.abs(gap), dec)}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
