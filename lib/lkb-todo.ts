/**
 * "วันนี้ต้องทำอะไร" of /mixer-utilize (user 13/12/69: "เป้าหมายคือ OP จัดส่งรู้สถานการณ์ และได้ข้อสรุปว่าต้องทำอะไร"): the trucks
 * someone has to act on now, longest first. Read from the newest status day, not from the round on screen.
 * Repair is in since 14/12/69 (user: "แยกสถานะ B/BA"): BA has a driver with no truck to drive, which is delivery's to use;
 * the repair itself stays ฝ่ายยานยนต์'s.
 */
import { NO_TARGET, countsDay, ddmm, dropMissingStatus, isJunkPlate, lagOf, repairKind, type DailyDoc, type Lag, type Meta, type MissingStatus, type RoundDoc } from "./lkb-delivery"
import type { LiveStatus } from "./lkb-live-status"

export const TODO_DAYS = 3
export const TODO_WINDOW = 31
export const TODO_FIELDS = ["plate", "date", "day_type", "work_frac", "fleet", "truck_type", "plant", "owner", "truck_no", "trips", "tickets", "status"] as const
export type TodoDay = Pick<DailyDoc, Exclude<(typeof TODO_FIELDS)[number], "status">> & { status?: string | null }
export type TodoKind = "idle" | "leave" | "recruit" | "silent" | "repairBA" | "repairB" | "repairRO"
/** `short` is what the trucks have in common, `act` what to do, `who` does it */
export const TODO: { k: TodoKind; short: string; act: string; who: string; days: string; live?: LiveStatus["k"] }[] = [
  { k: "idle", short: "ว่าง OP", act: "จ่ายงาน หรือย้ายไปแพล้นท์ที่งานแน่น", who: "จัดส่ง", days: "ว่างมาแล้ว", live: "I" },
  { k: "leave", short: "คนขับลา", act: "จัดคนขับแทน", who: "จัดส่ง", days: "ลามาแล้ว", live: "L" },
  { k: "silent", short: "วิ่งแต่ไม่มีตั๋ว", act: "เช็กตั๋วใน ATMS ว่าลงครบไหม", who: "จัดส่ง", days: "วิ่งไปแล้ว" },
  { k: "repairBA", short: "ซ่อม BA (มีพจส.)", act: "ให้พจส.ไปขับคันอื่นระหว่างรอซ่อม", who: "จัดส่ง", days: "ซ่อมมาแล้ว", live: "R" },
  { k: "recruit", short: "รอสรรหาคนขับ", act: "ตามกำหนดได้คนขับ", who: "ตาม HR", days: "รอมาแล้ว", live: "S" },
  { k: "repairB", short: "ซ่อม B (ไม่มีพจส.)", act: "ตามกำหนดซ่อมเสร็จ", who: "ตามยานยนต์", days: "ซ่อมมาแล้ว", live: "R" },
  { k: "repairRO", short: "บำรุงรักษา/อุบัติเหตุ", act: "ตามกำหนดซ่อมเสร็จ", who: "ตามยานยนต์", days: "ซ่อมมาแล้ว", live: "R" },
]
export type TodoItem = {
  kind: TodoKind; plate: string; truck_no: string | null; fleet: string; plant: string; size: "ML" | "MS"; owner: "company" | "partner"
  /** days in a row (silent: days worked this month); `more` = it started before the days read */
  days: number; more: boolean
}
export type Todo = { asOf: string; items: TodoItem[]; missing: MissingStatus[] }

const before = (d: string) => new Date(Date.parse(d) - 86400_000).toISOString().slice(0, 10)

export function buildTodo(raw: TodoDay[], meta: Meta): Todo | null {
  const lag = lagOf([meta]), counts = countsDay(lag)
  const { daily, missing } = dropMissingStatus(raw.filter((d) => !isJunkPlate(d.plate)), lag)
  if (!daily.some((d) => d.date.startsWith(meta._id))) return null
  const dates = daily.map((d) => d.date), asOf = dates.reduce((a, b) => (b > a ? b : a)), first = dates.reduce((a, b) => (b < a ? b : a))
  const by = new Map<string, TodoDay[]>()
  for (const d of daily) (by.get(d.plate) ?? by.set(d.plate, []).get(d.plate)!).push(d)
  const stale = new Date(Date.parse(asOf) - TODO_DAYS * 86400_000).toISOString().slice(0, 10)
  const items: TodoItem[] = []
  for (const [plate, g] of by) {
    g.sort((a, b) => b.date.localeCompare(a.date))
    const last = g[0]
    // gone from the fleet, or parked with no fleet: nobody in delivery can act on it
    if (last.date < stale || last.fleet === "ไม่มีเป้า" || last.fleet === NO_TARGET) continue
    const item = { plate, truck_no: g.find((d) => d.truck_no)?.truck_no ?? null, fleet: last.fleet, plant: last.plant, size: (last.truck_type === "MIXS" || last.fleet.startsWith("(Mixer S)") ? "MS" : "ML") as "ML" | "MS", owner: last.owner ?? "company" }
    if (last.day_type === "idle" || last.day_type === "leave" || last.day_type === "recruit" || last.day_type === "repair") {
      let n = 1
      while (n < g.length && g[n].day_type === last.day_type && g[n].date === before(g[n - 1].date)) n++
      if (n >= TODO_DAYS) items.push({ ...item, kind: last.day_type === "repair" ? `repair${repairKind(last.status)}` : last.day_type, days: n, more: g[n - 1].date === first })
    }
    const month = g.filter((d) => d.date.startsWith(meta._id) && counts(d))
    const ran = month.reduce((s, d) => s + (d.work_frac || 0), 0)
    if (ran >= TODO_DAYS && !month.some((d) => d.trips > 0)) items.push({ ...item, kind: "silent", days: ran, more: false })
  }
  return { asOf, items: items.sort((a, b) => b.days - a.days || (a.truck_no ?? "").localeCompare(b.truck_no ?? "")), missing }
}

/** one line per thing that has not come in, for the trucks on screen (user 13/12/69: gap 1) */
export function dataNotes(trucks: Pick<RoundDoc, "fleet" | "no_ticket">[], lag: Lag | undefined, period: { from: string; to: string }, missing: MissingStatus[], dayUntil?: string | null): string[] {
  const n = new Map<string, number>(), name = (f: string) => (f.startsWith("(Mixer S)") ? `${f.replace(/^\(Mixer S\)\s*/, "")} MS` : `${f} ML`)
  for (const t of trucks) if (t.fleet) n.set(t.fleet, (n.get(t.fleet) ?? 0) + 1)
  const none = new Map<string, number>()
  for (const t of trucks) if (t.no_ticket && t.fleet) none.set(t.fleet, (none.get(t.fleet) ?? 0) + 1)
  const out: string[] = [], until = lag?.[period.to.slice(0, 7)] ?? {}
  if (none.size) out.push(`ยังไม่มีตั๋ว: ${[...none].map(([f, c]) => `${name(f)} ${c} คัน`).join(", ")} (ยังไม่นับเป้าในยอดรวม)`)
  // late = behind the other fleets, not behind a range picked past the last ticket day
  const newest = Object.values(until).reduce((a, b) => (b > a ? b : a), ""), end = newest && newest < period.to ? newest : period.to
  const late = Object.entries(until).filter(([f, d]) => n.has(f) && d >= period.from && d < end).sort((a, b) => a[1].localeCompare(b[1]))
  if (late.length) out.push(`ตั๋วมาช้ากว่าฟลีทอื่น: ${late.map(([f, d]) => `${name(f)} ถึง ${ddmm(d)}`).join(", ")} (เป้านับถึงวันนั้น)`)
  for (const m of missing) if (n.has(m.fleet)) out.push(`สถานะ ${ddmm(m.date)} ของ ${name(m.fleet)} ยังไม่ลง ${m.trucks} คัน (ไม่นับเป็นวันเสีย)`)
  if (dayUntil && dayUntil > period.to && Object.keys(until).length) out.push(`วันทำงานนับถึง ${ddmm(period.to)} เท่ากับวันที่มีตั๋ว`)
  return out
}

/** ATMS right now says the truck has moved on from what the list says: it is no longer waiting */
export function stillOpen(item: TodoItem, live: LiveStatus | null): boolean {
  const want = TODO.find((t) => t.k === item.kind)?.live
  return !want || !live || live.k === want
}
