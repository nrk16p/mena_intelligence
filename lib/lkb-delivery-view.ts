// Numbers the redesigned /mixer-utilize page derives on the client (design canvas 7/12/69): the "ต้องดูวันนี้" checks,
// the status table (average, low–high, latest day vs the day before).
// Pure functions over the round docs on screen, so the cards and the table always agree.
import { NO_TARGET, STATUS_LINES, TRIPS_PER_DAY, moneyWork, workDayTarget, type FleetGroup, type FleetRow, type PerDay, type RoundDoc, type StatusPoint } from "./lkb-delivery"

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

export type Focus = "lowwork" | "lowtrips" | "driver" | "leave" | "recruit" | "idle"
export const FOCUS_LABEL: Record<Focus, string> = { lowwork: "วันทำงานไม่ถึงเป้า", lowtrips: `เที่ยว/วันต่ำกว่า ${TRIPS_PER_DAY}`, driver: "คนขับลา/รอสรรหา", leave: "คนขับลา", recruit: "รอสรรหาคนขับ", idle: "ว่าง OP" }
const r3 = (v: number) => Math.round(v * 1000) / 1000
/** trucks a "ต้องดูวันนี้" link leaves in the table */
export function inFocus(d: RoundDoc, f: Focus): boolean {
  const w = d.days.work ?? 0
  if (f === "lowwork") { const t = workDayTarget(d); return t > 0 && r3(w / t) < 1 }
  if (f === "lowtrips") { const m = moneyWork(d); return m > 0 && d.actual.trips / m < TRIPS_PER_DAY }
  if (f === "driver") return (d.days.leave ?? 0) + (d.days.recruit ?? 0) > 0
  // split (user 13/12/69: "แยกคนขับไม่พร้อมกับรอสรรหา"): leave is delivery's to cover, recruiting is HR's
  if (f === "leave") return (d.days.leave ?? 0) > 0
  if (f === "recruit") return (d.days.recruit ?? 0) > 0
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

// ── plant view and the situation reading (user 13/12/69: "จำนวนเที่ยวงานเฉลี่ยเทียบเป้า · ภาพรวมรายแพล้นท์ · เฉลี่ยรายคัน ·
//    อะไรถึงเป้าแล้ว อะไรยัง ยังเพราะอะไร · ควรทำอะไรต่อ") ──
const div = (a: number, b: number) => (b > 0 ? a / b : null)
/** why a row has no result to judge yet: no ticket at all, or tickets with no price (revenue only) */
export const waitOf = (r: Pick<FleetRow, "trips" | "unpriced">, rev = false) => (!r.trips ? "ตั๋วยังไม่เข้า" : rev && r.unpriced >= r.trips ? "รอคิดราคา" : null)
/** trips a truck a working day, over the trucks that have tickets: one that ran with no ticket at all is missing data, not zero trips */
const dayRate = (r: FleetRow) => (r.trips ? div(r.trips, r.moneyDays - (r.silent?.days ?? 0)) : null)
/** "ME202, ME207" · past 4 names "ME202, … อีก 9 คัน" */
const names = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 3).join(", ")} และอีก ${xs.length - 3} คัน` : xs.join(", "))
const short = (fleet: string) => fleet.replace(/^\(Mixer S\)\s*/, "")

export type PlantRow = {
  key: string; fleet: string; plant: string; size: "ML" | "MS"; trucks: number
  /** trips per truck per working day, against TRIPS_PER_DAY */
  tripsDay: number | null
  /** per truck in the period: done and target */
  rev: number | null; revT: number | null; q: number | null; qT: number | null; work: number | null; workT: number | null
  pRev: number | null; pQ: number | null; pTrips: number | null; pDays: number | null
  /** the one thing to look at first; null = at target */
  look: string | null
}
/** what holds a row back most: data not in, then the working days lost, then trips a day */
export function lookAt(r: FleetRow): string | null {
  if (!r.trucks) return null
  if (r.fleet === NO_TARGET) return "จอดซ่อม (ยานยนต์)"
  const w = waitOf(r)
  if (w) return r.workDays > 0 ? `${w} (รถวิ่ง ${Math.round(r.workDays * 10) / 10} คัน·วัน)` : r.workT > 0 ? "ไม่ได้วิ่งเลย" : w
  const pDays = div(r.workDays, r.workT), day = dayRate(r), pRev = div(r.rev, r.revT)
  const out: string[] = []
  if (waitOf(r, true)) out.push("รอคิดราคา")
  if (r.silent?.names.length) out.push(`ไม่มีตั๋ว ${names(r.silent.names)}`)
  if (pDays != null && pDays < 0.9) out.push(`วันทำงานขาด ${Math.round((r.workT - r.workDays) * 10) / 10} คัน·วัน`)
  if (day != null && day < TRIPS_PER_DAY * 0.9) out.push(`เที่ยว ${day.toFixed(1)}/คัน/วัน`)
  if (!out.length && pRev != null && pRev < 1 && !waitOf(r, true)) out.push("รายได้ต่อเที่ยวต่ำกว่าเป้า")
  return out.length ? out.join(" · ") : null
}
/** every plant of every fleet, worst trips-a-day first; rows with nothing to judge go last */
export function plantRows(groups: FleetGroup[]): PlantRow[] {
  const rows = groups.flatMap((g) => g.rows.flatMap((f) => (f.plants ?? []).map((r): PlantRow => ({
    key: `${g.size}|${f.fleet}|${r.fleet}`, fleet: short(f.fleet), plant: r.fleet, size: g.size, trucks: r.trucks,
    tripsDay: dayRate(r),
    rev: div(r.rev, r.trucks), revT: div(r.revT, r.trucks), q: r.qTrucks ? r.q / r.qTrucks : null, qT: r.qTrucks ? r.qT / r.qTrucks : null,
    work: div(r.workDays, r.trucks), workT: div(r.workT, r.trucks),
    pRev: waitOf(r, true) ? null : div(r.rev, r.revT), pQ: waitOf(r) ? null : div(r.q, r.qT), pTrips: waitOf(r) ? null : div(r.trips, r.tripT), pDays: div(r.workDays, r.workT),
    look: lookAt(r),
  }))))
  return rows.sort((a, b) => (a.tripsDay == null ? 1 : 0) - (b.tripsDay == null ? 1 : 0) || (a.tripsDay ?? 0) - (b.tripsDay ?? 0) || b.trucks - a.trucks)
}

type Cell = { pct: number | null; wait: string | null; reached: boolean }
export type FleetSit = {
  /** a truck's average in the period, [done, target] (user 13/12/69: "อยากเห็นเที่ยวเฉลี่ย เที่ยวต่อวันต่อคัน คิวเฉลี่ย คิวต่อคันต่อวัน วันทำงานเฉลี่ยต่อคัน").
   *  Over every truck, as the % are; a day = a working day, trucks that ran with no ticket left out (as `tripsDay`) */
  avg: { trips: [number, number] | null; q: [number, number] | null; qDay: number | null; days: [number, number] | null }
  key: string; name: string; size: "ML" | "MS"; trucks: number; parked: boolean
  rev: Cell; q: Cell; trips: Cell; days: Cell
  /** trips per truck per working day */
  tripsDay: number | null
  /** why not at target, biggest first; empty = every target reached */
  why: string[]
  /** what the delivery team does itself (user 13/12/69: "แยกเป็นสิ่งที่จัดส่งต้องทำเอง และต้องไปตามต่อกับแผนกอื่น") */
  own: string[]
  /** what it has to chase with another department: ยานยนต์ for repair, HR for recruiting, whoever prices tickets */
  follow: { dept: string; text: string }[]
  /** the same reading for each plant of the fleet, fewest trips a day first (user 13/12/69: "ดูรายแพล้นท์ได้ในแต่ละฟลีท") */
  plants: FleetSit[]
}
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("th-TH")
const hit = (p: number | null) => p != null && Math.round(p * 1000) / 1000 >= 1
const slow = (r: FleetRow) => (dayRate(r) ?? TRIPS_PER_DAY) < TRIPS_PER_DAY * 0.9
const tripDays = (r: FleetRow) => r.moneyDays - (r.silent?.days ?? 0)

/** one row read: `plants` given = a fleet (names the plants that pull it down), missing = a plant */
function read(r: FleetRow, key: string, name: string, size: "ML" | "MS", parked: boolean, plants?: FleetRow[]): FleetSit {
  const wait = waitOf(r), waitRev = waitOf(r, true)
  const cell = (a: number, t: number, w: string | null): Cell => { const pct = w ? null : div(a, t); return { pct, wait: t > 0 || r.noTicket ? w : null, reached: hit(pct) } }
  const perTruck: FleetSit["avg"] = {
    trips: r.trips ? [r.trips / r.trucks, r.tripT / r.trucks] : null,
    q: r.trips && r.qTrucks ? [r.q / r.qTrucks, r.qT / r.qTrucks] : null,
    qDay: r.trips && r.qTrucks ? div(r.q, r.qDays ?? 0) : null,
    days: r.workT > 0 ? [r.workDays / r.trucks, r.workT / r.trucks] : null,
  }
  const base = { key, name, size, trucks: r.trucks, parked,
    rev: cell(r.rev, r.revT, waitRev), q: cell(r.q, r.qT, wait), trips: cell(r.trips, r.tripT, wait), days: cell(r.workDays, r.workT, null),
    avg: perTruck,
    tripsDay: dayRate(r),
    plants: (plants ?? []).filter((p) => p.trucks > 0).map((p) => read(p, `${key}|${p.fleet}`, p.fleet, size, parked))
      .sort((a, b) => (a.tripsDay == null ? 1 : 0) - (b.tripsDay == null ? 1 : 0) || (a.tripsDay ?? 0) - (b.tripsDay ?? 0) || b.trucks - a.trucks) }
  const l = r.lost ?? { repair: 0, leave: 0, idle: 0, recruit: 0, no_status: 0 }
  // days in the period that have a status (the trip target stops earlier, at the fleet's last ticket day); truck·days read better as trucks a day
  // (user 13/12/69: "ตามรถซ่อม 193 คัน·วัน → เฉลี่ยต่อคันต่อวัน")
  const days = r.trucks > 0 ? (r.calDays ?? r.tripT / TRIPS_PER_DAY) / r.trucks : 0
  const avg = (v: number) => (days ? `เฉลี่ย ${n1(v / days)} คัน/วัน` : `${n1(v)} คัน·วัน`)
  if (parked) return { ...base, why: ["รถจอดซ่อม ยังไม่มีงานให้วิ่ง"], own: [], follow: [{ dept: "ยานยนต์", text: `ตามกำหนดซ่อมเสร็จ ${avg(l.repair || r.workT - r.workDays)}` }] }
  const why: string[] = [], own: string[] = [], follow: FleetSit["follow"] = []
  if (wait) {
    why.push(r.workDays > 0 ? `ตั๋วยังไม่เข้า ทั้งที่รถวิ่ง ${n1(r.workDays)} คัน·วัน` : "ตั๋วยังไม่เข้า")
    own.push("ตามตั๋วให้ลง ATMS")
  } else if (waitRev) {
    why.push(`รอคิดราคา ${r.unpriced.toLocaleString("th-TH")} เที่ยว รายได้ยังเป็น 0`)
    follow.push({ dept: "ผู้ลงราคาใน ATMS", text: `ตามให้ลงราคาตั๋ว ${r.unpriced.toLocaleString("th-TH")} เที่ยว` })
  }
  if (!wait && r.silent?.names.length) {
    why.push(`${r.silent.names.length} คันวิ่ง ${n1(r.silent.days)} คัน·วัน แต่ไม่มีตั๋วส่งของเลย: ${names(r.silent.names)} · % เป้าอาจต่ำกว่าจริง`)
    own.push(`เช็กตั๋วของ ${names(r.silent.names)} ใน ATMS`)
  }
  const day = base.tripsDay
  if (day != null && day < TRIPS_PER_DAY * 0.9) {
    why.push(`เที่ยว ${day.toFixed(1)}/คัน/วันวิ่ง เป้า ${TRIPS_PER_DAY}`)
    const low = (plants ?? []).filter(slow).sort((x, y) => (tripDays(y) * TRIPS_PER_DAY - y.trips) - (tripDays(x) * TRIPS_PER_DAY - x.trips)).slice(0, 3)
    if (low.length) {
      why.push(`แพล้นท์ที่ดึงลงมากสุด: ${low.map((p) => `${p.fleet} ${dayRate(p)!.toFixed(1)} (${p.trucks} คัน)`).join(" · ")}`)
      own.push(`ดูงานของ ${low.map((p) => p.fleet).join(", ")}: จ่ายงานเพิ่ม หรือย้ายรถไปแพล้นท์ที่งานแน่น`)
    } else if (!plants) own.push("จ่ายงานเพิ่ม หรือย้ายรถไปแพล้นท์ที่งานแน่น")
  }
  if (!base.days.reached && r.workT > 0) {
    const parts = ([["ซ่อม", l.repair], ["ลา", l.leave], ["รอสรรหา", l.recruit], ["ว่าง OP", l.idle], ["ไม่ลงสถานะ", l.no_status]] as const).filter(([, v]) => v > 0)
    why.push(`วันทำงานขาดเป้า ${n1(r.workT - r.workDays)} คัน·วัน${parts.length ? ` · ไม่ได้วิ่ง${days ? "เฉลี่ย คัน/วัน" : ""}: ${parts.map(([k, v]) => `${k} ${n1(days ? v / days : v)}`).join(" · ")}` : ""}`)
    if (l.idle > 0) own.push(`จ่ายงานให้รถว่าง OP ${avg(l.idle)}`)
    if (l.leave > 0) own.push(`จัดคนขับแทนคันที่ลา ${avg(l.leave)}`)
    if (l.no_status > 0) own.push(`ลงสถานะให้ครบ ${avg(l.no_status)}`)
    if (l.repair > 0) follow.push({ dept: "ยานยนต์", text: `ตามรถซ่อม ${avg(l.repair)}` })
    if (l.recruit > 0) follow.push({ dept: "HR", text: `ตามสรรหาคนขับ ${avg(l.recruit)}` })
  }
  if (!why.length && !base.rev.reached && base.rev.pct != null) why.push("เที่ยวและวันทำงานถึงเกณฑ์ แต่รายได้ต่อเที่ยวต่ำกว่าเป้า")
  return { ...base, why, own, follow }
}

/**
 * One reading per fleet, with its plants under it: where each of the four targets stands, why not, and what to do next,
 * split by who does it. Rules on the row's own numbers, no model: tickets not in or not priced first (nothing else can be
 * judged without them), then trips a working day, then the working days lost by cause.
 */
export function fleetSituation(groups: FleetGroup[]): FleetSit[] {
  return groups.flatMap((g) => g.rows.filter((r) => r.trucks > 0).map((r) => read(r, `${g.size}|${r.fleet}`, short(r.fleet), g.size, r.fleet === NO_TARGET, r.plants ?? [])))
    .sort((a, b) => Number(a.parked) - Number(b.parked))
}

// ── the one-page tiles (user 14/12/69: the layout of HR's MANPOWER REPORT) ──
export type GapRow = { key: string; name: string; fleet: string; plant: string | null; size: "ML" | "MS"; trucks: number; gap: number; pct: number; cum: number }
/**
 * Revenue still missing against the per-truck targets, biggest first, with the running share of all that is missing.
 * Rows at target, and rows whose tickets or prices are not in yet, have no gap to show. `rest` = rows past `top`.
 */
export function gapPareto(groups: FleetGroup[], by: "fleet" | "plant", top = 10): { rows: GapRow[]; total: number; of: number; rest: number } {
  const all = groups.flatMap((g) => g.rows.filter((f) => f.fleet !== NO_TARGET).flatMap((f) => (by === "fleet" ? [{ r: f, plant: null as string | null }] : (f.plants ?? []).map((r) => ({ r, plant: r.fleet as string | null })))
    .filter(({ r }) => r.revT > r.rev && !waitOf(r, true))
    .map(({ r, plant }) => ({ key: `${g.size}|${f.fleet}|${plant ?? ""}`, name: plant ?? `${short(f.fleet)} ${g.size}`, fleet: f.fleet, plant, size: g.size, trucks: r.trucks, gap: r.revT - r.rev, pct: r.rev / r.revT }))))
    .sort((a, b) => b.gap - a.gap)
  const total = all.reduce((s, x) => s + x.gap, 0)
  let run = 0
  return { total, of: all.length, rest: Math.max(0, all.length - top), rows: all.slice(0, top).map((x) => ({ ...x, cum: (run += x.gap) / total })) }
}

/** why a truck did not run, ซ่อม split by its ATMS code (user 14/12/69: "แยกเป็นสาเหตุ … แยกสถานะ B/BA") */
export type OffCause = "BA" | "B" | "RO" | "S" | "L" | "I" | "N"
export const OFF_CAUSES: { k: OffCause; label: string; hint: string }[] = [
  { k: "BA", label: "ซ่อม BA", hint: "ซ่อม มีพจส.ประจำ" }, { k: "B", label: "ซ่อม B", hint: "ซ่อม ไม่มีพจส.ประจำ" }, { k: "RO", label: "บำรุงรักษา/อุบัติเหตุ", hint: "PM, BY, อ" },
  { k: "S", label: "รอสรรหา", hint: "รอสรรหาคนขับ" }, { k: "L", label: "ลา", hint: "คนขับลา" }, { k: "I", label: "ว่าง OP", hint: "ว่างรองาน" }, { k: "N", label: "ไม่ลงสถานะ", hint: "ยังไม่ลงสถานะใน ATMS" },
]
/** the causes in three groups people talk about (user 14/12/69: "ทำให้ดูง่าย จัดกลุ่มสถานะได้") */
export type OffGroup = "repair" | "driver" | "idle"
export const OFF_GROUPS: { k: OffGroup; label: string; causes: OffCause[] }[] = [
  { k: "repair", label: "ซ่อม", causes: ["BA", "B", "RO"] },
  { k: "driver", label: "ไม่มีคนขับ", causes: ["L", "S"] },
  { k: "idle", label: "ว่าง / ไม่ลงสถานะ", causes: ["I", "N"] },
]
export const offIn = (r: Pick<OffRow, "by">, g: OffGroup) => OFF_GROUPS.find((x) => x.k === g)!.causes.reduce((s, c) => s + r.by[c], 0)
export type OffRow = { key: string; name: string; trucks: number; total: number; own: number; by: Record<OffCause, number> }
/** trucks a day that did not run, per fleet and cause; `own` = what delivery fixes itself (ว่าง OP, ลา, ไม่ลงสถานะ).
 *  A truck parked for repair with no fleet is ยานยนต์'s whatever its letter says, as in `read`.
 *  Counted from the same day letters as the status strip, so the rows add up to it. `days` = days in the period */
export function offByFleet<T extends Pick<RoundDoc, "seq" | "rep"> & { fleet?: RoundDoc["fleet"] }>(trucks: T[], days: number, name: (t: T) => string): OffRow[] {
  const m = new Map<string, OffRow>()
  for (const t of trucks) {
    const k = name(t)
    const r = m.get(k) ?? m.set(k, { key: k, name: k, trucks: 0, total: 0, own: 0, by: { BA: 0, B: 0, RO: 0, S: 0, L: 0, I: 0, N: 0 } }).get(k)!
    r.trucks++
    if (days) [...(t.seq ?? "")].forEach((c, i) => {
      const cause = c === "R" ? (t.rep?.[i] === "A" ? "BA" : t.rep?.[i] === "B" ? "B" : "RO") : c
      if (!(cause in r.by)) return
      r.by[cause as OffCause] += 1 / days; r.total += 1 / days
      if ("LIN".includes(c) && t.fleet !== NO_TARGET) r.own += 1 / days
    })
  }
  return [...m.values()].filter((r) => r.total > 0).sort((a, b) => b.total - a.total)
}
