// Numbers the redesigned /mixer-utilize page derives on the client (design canvas 7/12/69): the "ต้องดูวันนี้" checks,
// the status table (average, low–high, latest day vs the day before).
// Pure functions over the round docs on screen, so the cards and the table always agree.
import { STATUS_LINES, TRIPS_PER_DAY, moneyWork, workDayTarget, type FleetGroup, type PerDay, type RoundDoc, type StatusPoint } from "./lkb-delivery"

export type StatusStat = { k: string; label: string; avg: number; min: number; max: number; latest: number; prev: number | null }
/** per status: average trucks a day, lowest and highest day, the last day and the day before */
export function statusStats(points: StatusPoint[]): StatusStat[] {
  return STATUS_LINES.map((s) => {
    const v = points.map((p) => p[s.k] ?? 0)
    const n = v.length
    return {
      k: s.k, label: s.label, avg: n ? v.reduce((a, b) => a + b, 0) / n : 0, min: n ? Math.min(...v) : 0, max: n ? Math.max(...v) : 0,
      latest: n ? v[n - 1] : 0, prev: n > 1 ? v[n - 2] : null,
    }
  })
}
export const dayTotal = (p: StatusPoint) => STATUS_LINES.reduce((s, l) => s + (p[l.k] ?? 0), 0)

export type Focus = "lowwork" | "lowtrips" | "driver" | "idle"
export const FOCUS_LABEL: Record<Focus, string> = { lowwork: "วันทำงานไม่ถึงเป้า", lowtrips: `เที่ยว/วันต่ำกว่า ${TRIPS_PER_DAY}`, driver: "คนขับลา/รอสรรหา", idle: "ว่าง OP" }
const r3 = (v: number) => Math.round(v * 1000) / 1000
/** trucks a "ต้องดูวันนี้" link leaves in the table */
export function inFocus(d: RoundDoc, f: Focus): boolean {
  const w = d.days.work ?? 0
  if (f === "lowwork") { const t = workDayTarget(d); return t > 0 && r3(w / t) < 1 }
  if (f === "lowtrips") { const m = moneyWork(d); return m > 0 && d.actual.trips / m < TRIPS_PER_DAY }
  if (f === "driver") return (d.days.leave ?? 0) + (d.days.recruit ?? 0) > 0
  return (d.days.idle ?? 0) > 0
}

export type Alerts = {
  lowWork: { trucks: number; half: number; target: number; days: number }
  trips: { value: number | null; worst: { name: string; value: number }[] }
  driver: { perDay: number; leave: number; recruit: number; share: number }
  idle: { perDay: number; max: number }
}
export function alerts(trucks: RoundDoc[], stats: StatusStat[], perDay: PerDay[], groups: FleetGroup[]): Alerts {
  let low = 0, half = 0, target = 0, days = 0
  for (const t of trucks) {
    const tg = workDayTarget(t)
    if (tg <= 0) continue
    if (t.cal_days > days) { days = t.cal_days; target = tg }
    const p = r3((t.days.work ?? 0) / tg)
    if (p < 1) low++
    if (p < 0.5) half++
  }
  const s = Object.fromEntries(stats.map((x) => [x.k, x]))
  const total = stats.reduce((a, x) => a + x.avg, 0)
  const L = s.L?.avg ?? 0, S = s.S?.avg ?? 0
  // fleets with the fewest trips per working day, ≥ 5 trucks so one truck can't headline; a fleet with no tickets yet is
  // waiting for data, not at 0 (same rule as the fleet table's "ไม่มีตั๋ว")
  const worst = groups.flatMap((g) => g.rows.filter((r) => r.trucks >= 5 && r.moneyDays > 0 && r.trips > 0)
    .map((r) => ({ name: `${r.fleet.replace(/^\(Mixer S\)\s*/, "")} ${g.size}`, value: r.trips / r.moneyDays })))
    .sort((a, b) => a.value - b.value).slice(0, 2)
  return {
    lowWork: { trucks: low, half, target, days },
    trips: { value: perDay.find((p) => p.k === "trips")?.value ?? null, worst },
    driver: { perDay: L + S, leave: L, recruit: S, share: total ? (L + S) / total : 0 },
    idle: { perDay: s.I?.avg ?? 0, max: s.I?.max ?? 0 },
  }
}

/** the truck's status on the last day it has one (user 7/12/69: "มีสถานะล่าสุดด้วย"): its letter and that day; "-" days are skipped */
export function latestStatus(d: Pick<RoundDoc, "seq" | "start">): { k: string; label: string; date: string } | null {
  const s = d.seq ?? ""
  for (let i = s.length - 1; i >= 0; i--) {
    const line = STATUS_LINES.find((x) => x.k === s[i])
    if (line) return { k: line.k, label: line.label, date: new Date(Date.parse(d.start) + i * 86400_000).toISOString().slice(0, 10) }
  }
  return null
}

/** the same days of the month before (user 10/12/69: "เทียบช่วงเวลาเดียวกันของเดือนที่แล้ว … ตามรอบ"): 1–9 Dec → 1–9 Nov; a day the
 * earlier month doesn't have stops at its last day (1–31 Mar → 1–28 Feb) */
export function prevPeriod(p: { from: string; to: string }): { from: string; to: string } {
  const back = (d: string) => {
    const [y, m, day] = d.split("-").map(Number)
    const first = new Date(Date.UTC(y, m - 2, 1))
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    return `${first.toISOString().slice(0, 8)}${String(Math.min(day, last)).padStart(2, "0")}`
  }
  return { from: back(p.from), to: back(p.to) }
}
