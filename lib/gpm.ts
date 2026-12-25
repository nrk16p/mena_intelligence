/**
 * ภาพรวมกำไรรถโม่ (GPM) — the numbers behind /gpm, shared by the API (pack) and the page (unpack + every aggregate).
 * Source: mena-bi.truckPL, one doc per company mixer truck per month (truck_reasons/load_truck_pl_mongo.py).
 * Checked on the data of ม.ค.–ต.ค. 69: gpm = revenue − the ten cost-of-sales lines · ebit = gpm − sga ·
 * the nine `effects` add up to ebit − bench.ebit, on every row.
 * Nothing here touches the network or the DOM, so vitest covers it.
 */

export const GPM_DB = "mena-bi"
export const GPM_COL = "truckPL"
export const GPM_RUNS = "truckPL_runs"
/** `budget` = ผู้บริหาร · `gpm` = ผู้จัดการฟลีท (admins hold every group) */
export const GPM_PERMS: readonly string[] = ["budget", "gpm"]
export const canSeeGpm = (groups: readonly string[]) => groups.some((g) => GPM_PERMS.includes(g))

export const TH_MONTH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

// ── the lines of the statement ──
/** eleven cost lines of a truck-month in the order of the GPM file: ten of cost of sales, then SG&A */
export const COSTS = [
  { k: "tripPay", label: "ค่าเที่ยว", note: "ค่าเที่ยวพนักงานขับรถ" },
  { k: "fuel", label: "น้ำมัน", note: "น้ำมันวิ่งงานและน้ำมันโอนย้าย" },
  { k: "parts", label: "อะไหล่", note: "อะไหล่และค่าแรงซ่อม" },
  { k: "tires", label: "ยาง", note: "" },
  { k: "pm", label: "PM", note: "บำรุงรักษาตามระยะ" },
  { k: "accident", label: "อุบัติเหตุ", note: "ค่าซ่อมจากอุบัติเหตุ" },
  { k: "jp", label: "จป.", note: "เคลมคอนกรีต ค่าเสียหาย ใบสั่ง safety GPS" },
  { k: "salary", label: "เงินเดือน", note: "เงินเดือน พขร. และ OP โบนัส ค่าเช่าบ้าน" },
  { k: "other", label: "ค่าใช้จ่ายอื่น", note: "" },
  { k: "depreciation", label: "ค่าเสื่อม", note: "ค่าเสื่อมราคารถ" },
  { k: "sga", label: "SG&A", note: "ค่าใช้จ่ายขายและบริหาร ปันส่วนเท่ากันต่อคันตามขนาดโม่" },
] as const
export type CostKey = (typeof COSTS)[number]["k"]
export const N_COGS = 10
export const I_SGA = 10
export const I_DEP = 9
/** ค่ายานยนต์ = อะไหล่ + ยาง + PM + อุบัติเหตุ, the same four the `yan` effect is built from */
export const YAN_IDX = [2, 3, 4, 5]
/** cost of sales in six groups, for the short views; SG&A always stands alone */
export const COST_GROUPS = [
  { k: "trip", label: "ค่าเที่ยว", idx: [0] },
  { k: "fuel", label: "น้ำมัน", idx: [1] },
  { k: "yan", label: "ยานยนต์", idx: YAN_IDX },
  { k: "salary", label: "เงินเดือน", idx: [7] },
  { k: "dep", label: "ค่าเสื่อม", idx: [I_DEP] },
  { k: "other", label: "อื่น ๆ", idx: [6, 8] },
] as const

/** days a truck did not run, from ATMS (already fitted to the GPM working days by the ETL); `owner` = who can fix it */
export const OFFS = [
  { k: "repair", label: "จอดซ่อม", owner: "ยานยนต์" },
  { k: "pm", label: "เข้า PM", owner: "ยานยนต์" },
  { k: "accident", label: "จอดอุบัติเหตุ", owner: "ยานยนต์" },
  { k: "nodriver", label: "รอคนขับ", owner: "HR" },
  { k: "leave", label: "คนขับลา/ขาด", owner: "จัดส่ง" },
  { k: "noqueue", label: "วันหยุด/ไม่มีงาน", owner: "" },
] as const

/** the nine reasons a truck-month differs from คันปกติ of its fleet, in baht of EBIT */
export const EFFECTS = [
  { k: "days", label: "วันทำงาน", note: "วิ่งน้อยหรือมากกว่าคันปกติ" },
  { k: "prod", label: "งานต่อวัน", note: "คิวหรือเที่ยวต่อวันวิ่ง เทียบคันปกติ" },
  { k: "price", label: "รายได้ต่อหน่วย", note: "บาทต่อคิวหรือต่อเที่ยว เทียบคันปกติ" },
  { k: "pay", label: "ค่าเที่ยว", note: "" },
  { k: "fuel", label: "น้ำมัน", note: "" },
  { k: "yan", label: "ยานยนต์", note: "อะไหล่ ยาง PM อุบัติเหตุ" },
  { k: "jp", label: "จป.", note: "เคลม ค่าเสียหาย ใบสั่ง" },
  { k: "hr", label: "เงินเดือน", note: "" },
  { k: "acct", label: "ค่าเสื่อม/อื่น", note: "ค่าเสื่อม ค่าใช้จ่ายอื่น SG&A" },
] as const

// ── the Mongo doc (only what the page reads) ──
export type TruckPlDoc = {
  year: number; month: number; plate: string; truckNo?: string | null; fleet: string; plant?: string | null
  size?: string | null; brand?: string | null; age?: number | null; unit?: string | null
  days?: number | null; daysAtms?: number | null; qty?: number | null; trips?: number | null; km?: number | null
  revenue?: number | null; cost?: Partial<Record<CostKey, number | null>> | null; gpm?: number | null; ebit?: number | null
  atmsDays?: Record<string, number | null> | null; lowCause?: string | null; reason?: string | null
  causeDept?: string | null; causeSub?: string | null
  effects?: Record<string, number | null> | null; bench?: { ebit?: number | null; days?: number | null; n?: number | null } | null
}
/** the full doc the truck box reads (one truck, every month) */
export type TruckPlFull = TruckPlDoc & {
  monthLabel?: string; owner?: string; daysCheck?: string | null; qpd?: number | null; tpd?: number | null; rpu?: number | null; rpd?: number | null
  status?: string; dept?: string | null; deptRoot?: string | null; causeGroup?: string | null; causeCond?: string | null
  why?: string | null; cashNote?: string | null; action?: string | null
  bench?: { days?: number | null; qpd?: number | null; rate?: number | null; yan?: number | null; ebit?: number | null; kmPerUnit?: number | null; n?: number | null; src?: string | null } | null
  lossMonths?: number; monthsWithData?: number; chronic?: boolean
}
/** the projection of the list read: numbers and short codes only, no free text */
export const LIST_FIELDS = {
  _id: 0, year: 1, month: 1, plate: 1, truckNo: 1, fleet: 1, plant: 1, size: 1, brand: 1, age: 1, unit: 1, days: 1, daysAtms: 1, qty: 1, trips: 1, km: 1,
  revenue: 1, cost: 1, gpm: 1, ebit: 1, atmsDays: 1, lowCause: 1, reason: 1, causeDept: 1, causeSub: 1, effects: 1, "bench.ebit": 1, "bench.days": 1, "bench.n": 1,
} as const

// ── wire format: one array of numbers per truck-month ──
export const UNITS = ["คิว", "เที่ยว", "วัน"]
export const COLS = [
  "m", "t", "f", "p", "age", "unit", "days", "daysAtms", "qty", "trips", "km", "rev",
  "c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10", "gpm", "ebit",
  "o0", "o1", "o2", "o3", "o4", "o5", "low", "reason", "dept", "sub",
  "e0", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "bEbit", "bDays", "bN",
] as const
export type Meta = { year: number; months: number[]; rows: number; trucks: number; loadedAt: string | null; fixture?: boolean }
export type Payload = {
  meta: Meta
  dims: { fleets: string[]; plants: string[]; brands: string[]; lows: string[]; reasons: string[]; depts: string[]; subs: string[] }
  /** [plate, เบอร์รถ of its latest month, brand index, 1 = โม่เล็ก] */
  trucks: [string, string, number, number][]
  cols: readonly string[]
  rows: (number | null)[][]
}

const n0 = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const nn = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "th"))

/** docs of one year → the payload the page loads once */
export function pack(docs: TruckPlDoc[], loadedAt: string | null, fixture = false): Payload {
  const sorted = [...docs].sort((a, b) => a.month - b.month || a.fleet.localeCompare(b.fleet, "th") || a.plate.localeCompare(b.plate, "th"))
  const dims = {
    fleets: uniq(sorted.map((d) => d.fleet)), plants: uniq(sorted.map((d) => d.plant)), brands: uniq(sorted.map((d) => d.brand)),
    lows: uniq(sorted.map((d) => d.lowCause)), reasons: uniq(sorted.map((d) => d.reason)), depts: uniq(sorted.map((d) => d.causeDept)), subs: uniq(sorted.map((d) => d.causeSub)),
  }
  const at = (list: string[]) => { const m = new Map(list.map((x, i) => [x, i])); return (v: string | null | undefined) => (v ? m.get(v) ?? -1 : -1) }
  const fleetAt = at(dims.fleets), plantAt = at(dims.plants), brandAt = at(dims.brands), lowAt = at(dims.lows), reasonAt = at(dims.reasons), deptAt = at(dims.depts), subAt = at(dims.subs)
  const truckAt = new Map<string, number>()
  const trucks: Payload["trucks"] = []
  for (const d of sorted) {
    // rows are in month order, so the last write is the latest month's เบอร์รถ
    const i = truckAt.get(d.plate)
    const rec: Payload["trucks"][number] = [d.plate, d.truckNo ?? "", brandAt(d.brand), d.size === "โม่เล็ก" ? 1 : 0]
    if (i == null) { truckAt.set(d.plate, trucks.length); trucks.push(rec) } else trucks[i] = rec
  }
  const rows = sorted.map((d): (number | null)[] => [
    d.month, truckAt.get(d.plate)!, fleetAt(d.fleet), plantAt(d.plant), n0(d.age), Math.max(0, UNITS.indexOf(d.unit ?? "คิว")),
    n0(d.days), n0(d.daysAtms), n0(d.qty), nn(d.trips), nn(d.km), n0(d.revenue),
    ...COSTS.map((c) => n0(d.cost?.[c.k])), n0(d.gpm), n0(d.ebit),
    ...OFFS.map((o) => n0(d.atmsDays?.[o.k])), lowAt(d.lowCause), reasonAt(d.reason), deptAt(d.causeDept), subAt(d.causeSub),
    ...EFFECTS.map((e) => n0(d.effects?.[e.k])), n0(d.bench?.ebit), n0(d.bench?.days), n0(d.bench?.n),
  ])
  const months = [...new Set(sorted.map((d) => d.month))].sort((a, b) => a - b)
  return { meta: { year: sorted[0]?.year ?? 0, months, rows: rows.length, trucks: trucks.length, loadedAt, ...(fixture ? { fixture: true } : {}) }, dims, trucks, cols: COLS, rows }
}

// ── what the page works with ──
export type Row = {
  m: number; t: number; fleet: string; plant: string; age: number; unit: number
  /** วันทำงานตาม GPM · วันทำงานตาม ATMS · วันในเดือนนั้น */
  days: number; daysAtms: number; cal: number
  qty: number; trips: number | null; km: number | null
  rev: number; cost: number[]; gpm: number; ebit: number
  off: number[]; low: string | null; reason: string | null; dept: string | null; sub: string | null
  eff: number[]; bEbit: number; bDays: number; bN: number
}
export type Truck = { plate: string; no: string; brand: string; small: boolean }
export type Data = { meta: Meta; trucks: Truck[]; rows: Row[]; fleets: string[] }

export const daysInMonth = (year: number, m: number) => new Date(Date.UTC(year, m, 0)).getUTCDate()

export function unpack(p: Payload): Data {
  const c = Object.fromEntries(p.cols.map((k, i) => [k, i])) as Record<(typeof COLS)[number], number>
  const pick = (list: string[], i: number | null) => (i == null || i < 0 ? null : list[i] ?? null)
  const rows = p.rows.map((r): Row => ({
    m: r[c.m]!, t: r[c.t]!, fleet: p.dims.fleets[r[c.f]!] ?? "ไม่ระบุฟลีท", plant: pick(p.dims.plants, r[c.p]) ?? "ไม่ระบุแพล้นท์", age: r[c.age] ?? 0, unit: r[c.unit] ?? 0,
    days: r[c.days] ?? 0, daysAtms: r[c.daysAtms] ?? 0, cal: daysInMonth(p.meta.year, r[c.m]!),
    qty: r[c.qty] ?? 0, trips: r[c.trips], km: r[c.km],
    rev: r[c.rev] ?? 0, cost: COSTS.map((_, i) => r[c.c0 + i] ?? 0), gpm: r[c.gpm] ?? 0, ebit: r[c.ebit] ?? 0,
    off: OFFS.map((_, i) => r[c.o0 + i] ?? 0), low: pick(p.dims.lows, r[c.low]), reason: pick(p.dims.reasons, r[c.reason]), dept: pick(p.dims.depts, r[c.dept]), sub: pick(p.dims.subs, r[c.sub]),
    eff: EFFECTS.map((_, i) => r[c.e0 + i] ?? 0), bEbit: r[c.bEbit] ?? 0, bDays: r[c.bDays] ?? 0, bN: r[c.bN] ?? 0,
  }))
  const trucks = p.trucks.map(([plate, no, b, s]): Truck => ({ plate, no, brand: p.dims.brands[b] ?? "", small: s === 1 }))
  // fleets by revenue of the year, biggest first: the order every fleet list on the page uses
  const rev = new Map<string, number>()
  for (const r of rows) rev.set(r.fleet, (rev.get(r.fleet) ?? 0) + r.rev)
  const fleets = [...rev.keys()].sort((a, b) => rev.get(b)! - rev.get(a)! || a.localeCompare(b, "th"))
  return { meta: p.meta, trucks, rows, fleets }
}

// ── period and scope ──
export type Period = { from: number; to: number }
export type PeriodOpt = { id: string; label: string; kind: "month" | "quarter" | "year"; p: Period }
const be = (year: number) => String((year + 543) % 100).padStart(2, "0")
export const monthLabel = (m: number, year?: number) => `${TH_MONTH[m] ?? m}${year ? ` ${be(year)}` : ""}`
export const periodLabel = (p: Period, year?: number) => (p.from === p.to ? monthLabel(p.from, year) : `${TH_MONTH[p.from]}–${monthLabel(p.to, year)}`)
export const periodLen = (p: Period) => p.to - p.from + 1
export const inPeriod = (m: number, p: Period) => m >= p.from && m <= p.to

/** ทั้งปี, the full quarters, then each month newest first */
export function periodOptions(months: number[], year: number): PeriodOpt[] {
  if (!months.length) return []
  const lo = months[0], hi = months[months.length - 1]
  const out: PeriodOpt[] = [{ id: "y", kind: "year", p: { from: lo, to: hi }, label: `ทั้งปี (${periodLabel({ from: lo, to: hi }, year)})` }]
  for (let q = 4; q >= 1; q--) {
    const from = q * 3 - 2, to = q * 3
    if (from >= lo && to <= hi) out.push({ id: `q${q}`, kind: "quarter", p: { from, to }, label: `ไตรมาส ${q} (${periodLabel({ from, to })})` })
  }
  for (const m of [...months].reverse()) out.push({ id: `m${m}`, kind: "month", p: { from: m, to: m }, label: monthLabel(m, year) })
  return out
}
/** the same number of months right before; null when the data does not go back that far */
export function prevPeriod(p: Period, months: number[]): Period | null {
  const len = periodLen(p), from = p.from - len
  return months.length && from >= months[0] ? { from, to: p.from - 1 } : null
}

/** year to date as of the period picked: from the first month with data to the period's last month */
export const ytdPeriod = (p: Period, months: number[]): Period => ({ from: months.length ? Math.min(months[0], p.from) : p.from, to: p.to })

export type Size = "all" | "L" | "S"
export const SIZE_LABEL: Record<Size, string> = { all: "ทุกขนาด", L: "โม่ใหญ่", S: "โม่เล็ก" }
export function scopeRows(d: Data, fleet: string, size: Size): Row[] {
  return d.rows.filter((r) => (!fleet || r.fleet === fleet) && (size === "all" || d.trucks[r.t].small === (size === "S")))
}
export const periodRows = (rows: Row[], p: Period | null) => (p ? rows.filter((r) => inPeriod(r.m, p)) : [])

// ── sums ──
export type Sum = {
  /** คัน·เดือน (rows) · distinct trucks */
  n: number; trucks: number
  rev: number; cost: number[]; gpm: number; ebit: number
  days: number; cal: number; qty: number
  off: number[]; eff: number[]; bench: number
  /** truck-months with EBIT < 0 and their EBIT · truck-months with no working day and their EBIT */
  lossN: number; lossEbit: number; parked: number; parkedEbit: number
}
export function sumRows(rows: readonly Row[]): Sum {
  const s: Sum = { n: 0, trucks: 0, rev: 0, cost: COSTS.map(() => 0), gpm: 0, ebit: 0, days: 0, cal: 0, qty: 0, off: OFFS.map(() => 0), eff: EFFECTS.map(() => 0), bench: 0, lossN: 0, lossEbit: 0, parked: 0, parkedEbit: 0 }
  const seen = new Set<number>()
  for (const r of rows) {
    s.n++; seen.add(r.t)
    s.rev += r.rev; s.gpm += r.gpm; s.ebit += r.ebit; s.days += r.days; s.cal += r.cal; s.qty += r.qty; s.bench += r.bEbit
    for (let i = 0; i < r.cost.length; i++) s.cost[i] += r.cost[i]
    for (let i = 0; i < r.off.length; i++) s.off[i] += r.off[i]
    for (let i = 0; i < r.eff.length; i++) s.eff[i] += r.eff[i]
    if (r.ebit < 0) { s.lossN++; s.lossEbit += r.ebit }
    if (r.days === 0) { s.parked++; s.parkedEbit += r.ebit }
  }
  s.trucks = seen.size
  return s
}
export const pick = (v: number[], idx: readonly number[]) => idx.reduce((t, i) => t + v[i], 0)
export const yanOf = (s: Pick<Sum, "cost">) => pick(s.cost, YAN_IDX)
export const cogsOf = (s: Pick<Sum, "cost">) => s.cost.slice(0, N_COGS).reduce((a, b) => a + b, 0)
/** a share needs a base worth dividing by: under 100,000 baht of revenue a margin is noise, so it is not shown */
export const MIN_REV = 100_000
export const share = (v: number, rev: number, min = MIN_REV) => (rev >= min ? v / rev : null)
export const div = (a: number, b: number) => (b > 0 ? a / b : null)
export const ebitPct = (s: Sum) => share(s.ebit, s.rev)
export const gpmPct = (s: Sum) => share(s.gpm, s.rev)
export const daysPerTruck = (s: Sum) => div(s.days, s.n)
export const revPerDay = (s: Sum) => div(s.rev, s.days)
export const ebitPerTruck = (s: Sum) => div(s.ebit, s.n)
export const lostVsBench = (s: Sum) => s.ebit - s.bench

export function groupRows<K>(rows: readonly Row[], key: (r: Row) => K): Map<K, Row[]> {
  const m = new Map<K, Row[]>()
  for (const r of rows) { const k = key(r); const a = m.get(k); if (a) a.push(r); else m.set(k, [r]) }
  return m
}
/** one Sum per month of `months` (a month with no row sums to zero) */
export function byMonth(rows: readonly Row[], months: number[]): Sum[] {
  const g = groupRows(rows, (r) => r.m)
  return months.map((m) => sumRows(g.get(m) ?? []))
}

// ── trucks ──
/** where a truck loses in the period: before depreciation already (cash) · once depreciation is in · only after SG&A is shared out */
export type LossClass = "profit" | "cash" | "dep" | "sga"
export const CLASS_LABEL: Record<LossClass, string> = { profit: "กำไร", cash: "ขาดทุนตั้งแต่ค่าใช้จ่ายวิ่งงาน", dep: "ขาดทุนเมื่อรวมค่าเสื่อม", sga: "ขาดทุนเฉพาะหลังปัน SG&A" }
export const CHRONIC_MONTHS = 7
export type TruckRow = {
  t: number; plate: string; no: string; brand: string; small: boolean
  /** of the truck's latest month in the period */
  fleet: string; plant: string; age: number
  n: number; days: number; cal: number; rev: number; gpm: number; ebit: number; yan: number; dep: number; sga: number; bench: number
  /** loss months and parked months inside the period */
  lossN: number; parkedN: number
  /** of the whole year, whatever the filters: months with data, loss months, EBIT of each month of `months` (null = no row) */
  yearN: number; yearLoss: number; chronic: boolean; strip: (number | null)[]; moved: boolean
  dept: string | null; sub: string | null; cls: LossClass; off: number[]
}
export function truckRows(period: readonly Row[], all: readonly Row[], trucks: Truck[], months: number[]): TruckRow[] {
  const year = groupRows(all, (r) => r.t)
  const out: TruckRow[] = []
  for (const [t, rs] of groupRows(period, (r) => r.t)) {
    const s = sumRows(rs)
    const last = rs.reduce((a, b) => (b.m > a.m ? b : a))
    const yr = year.get(t) ?? rs
    const byM = new Map(yr.map((r) => [r.m, r.ebit]))
    // main cause = the (ฝ่าย, เรื่อง) that lost the most over the loss months of the period
    const cause = new Map<string, number>()
    for (const r of rs) if (r.ebit < 0 && r.dept) cause.set(`${r.dept}|${r.sub ?? ""}`, (cause.get(`${r.dept}|${r.sub ?? ""}`) ?? 0) + r.ebit)
    const top = [...cause].sort((a, b) => a[1] - b[1])[0]?.[0].split("|")
    const dep = s.cost[I_DEP], pre = s.gpm + dep
    const k = trucks[t]
    out.push({
      t, plate: k.plate, no: k.no, brand: k.brand, small: k.small, fleet: last.fleet, plant: last.plant, age: last.age,
      n: s.n, days: s.days, cal: s.cal, rev: s.rev, gpm: s.gpm, ebit: s.ebit, yan: yanOf(s), dep, sga: s.cost[I_SGA], bench: s.bench,
      lossN: s.lossN, parkedN: s.parked,
      yearN: yr.length, yearLoss: yr.filter((r) => r.ebit < 0).length, chronic: yr.filter((r) => r.ebit < 0).length >= CHRONIC_MONTHS,
      strip: months.map((m) => byM.get(m) ?? null), moved: new Set(yr.map((r) => r.fleet)).size > 1,
      dept: s.ebit < 0 || s.lossN ? top?.[0] ?? null : null, sub: s.ebit < 0 || s.lossN ? top?.[1] || null : null,
      cls: s.ebit >= 0 ? "profit" : pre < 0 ? "cash" : s.gpm < 0 ? "dep" : "sga", off: s.off,
    })
  }
  return out.sort((a, b) => a.ebit - b.ebit || byPlate(a, b))
}
/** plates in code order: the tie-break that keeps every ranking the same on every run */
const byPlate = (a: { plate: string }, b: { plate: string }) => (a.plate < b.plate ? -1 : a.plate > b.plate ? 1 : 0)
export type ClassRow = { k: LossClass; n: number; ebit: number }
export function lossClasses(trucks: readonly TruckRow[]): ClassRow[] {
  return (["cash", "dep", "sga", "profit"] as const).map((k) => {
    const x = trucks.filter((t) => t.cls === k)
    return { k, n: x.length, ebit: x.reduce((a, t) => a + t.ebit, 0) }
  })
}

/** ten groups of trucks from the best EBIT down, each with its EBIT and the running share of the total */
export type Decile = { i: number; n: number; ebit: number; cum: number; best: number; worst: number }
export function deciles(trucks: readonly TruckRow[], groups = 10): Decile[] {
  const s = [...trucks].sort((a, b) => b.ebit - a.ebit || byPlate(a, b)), n = s.length
  if (n < groups * 2) return []
  let cum = 0
  return Array.from({ length: groups }, (_, i) => {
    const part = s.slice(Math.floor((i * n) / groups), Math.floor(((i + 1) * n) / groups))
    const ebit = part.reduce((a, t) => a + t.ebit, 0)
    cum += ebit
    return { i, n: part.length, ebit, cum, best: part[0].ebit, worst: part[part.length - 1].ebit }
  })
}

// ── fleets and plants ──
/** a fleet under five trucks a month is too small to rank or colour (TN, RP บางละมุง, JRC, Acon) */
export const TINY_TRUCKS = 5
export type FleetRow = {
  fleet: string; sum: Sum; prev: Sum | null
  /** trucks a month on average · true under TINY_TRUCKS · trucks whose EBIT in this fleet over the period is negative */
  perMonth: number; tiny: boolean; lossTrucks: number
  /** one Sum per month of the year (null = the fleet had no truck that month) */
  series: (Sum | null)[]
}
const lossTruckCount = (rows: readonly Row[]) => { let n = 0; for (const rs of groupRows(rows, (r) => r.t).values()) if (rs.reduce((a, r) => a + r.ebit, 0) < 0) n++; return n }
export function fleetRows(period: readonly Row[], prev: readonly Row[] | null, yearRows: readonly Row[], months: number[], order: string[]): FleetRow[] {
  const cur = groupRows(period, (r) => r.fleet), before = prev ? groupRows(prev, (r) => r.fleet) : null, year = groupRows(yearRows, (r) => r.fleet)
  const rank = new Map(order.map((f, i) => [f, i]))
  return [...cur.keys()].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99)).map((fleet) => {
    const rs = cur.get(fleet)!, sum = sumRows(rs)
    const perMonth = sum.n / Math.max(1, new Set(rs.map((r) => r.m)).size)
    const ym = groupRows(year.get(fleet) ?? [], (r) => r.m)
    return { fleet, sum, prev: before ? sumRows(before.get(fleet) ?? []) : null, perMonth, tiny: perMonth < TINY_TRUCKS, lossTrucks: lossTruckCount(rs), series: months.map((m) => (ym.has(m) ? sumRows(ym.get(m)!) : null)) }
  })
}

/** one month of a fleet in the year-to-date picture: its own numbers, and the running total from the first month */
export type FleetMonth = { m: number; has: boolean; seen: boolean; inP: boolean; n: number; ebit: number; rev: number; cumEbit: number; cumRev: number }
export type FleetYtd = { months: FleetMonth[]; ran: number; lossMonths: number; avg: number; last: number | null }
/**
 * A fleet's year to date, month by month. `has` = it had trucks that month · `seen` = it has had trucks by then (a month without
 * trucks carries the running total forward) · `inP` = inside the period `p`.
 * `ran` · `lossMonths` · `avg` count only the months inside the period that had trucks; `last` = EBIT of the period's last month,
 * null when the fleet had no trucks then.
 */
export function fleetYtd(f: FleetRow, months: number[], p: Period): FleetYtd {
  let e = 0, r = 0, seen = false, ran = 0, loss = 0, tot = 0, last: number | null = null
  const out = months.map((m, i) => {
    const s = f.series[i], has = !!s && s.n > 0, inP = inPeriod(m, p)
    if (has) { e += s.ebit; r += s.rev; seen = true }
    if (has && inP) { ran++; tot += s.ebit; if (s.ebit < 0) loss++ }
    if (has && m === p.to) last = s.ebit
    return { m, has, seen, inP, n: has ? s.n : 0, ebit: has ? s.ebit : 0, rev: has ? s.rev : 0, cumEbit: e, cumRev: r }
  })
  return { months: out, ran, lossMonths: loss, avg: ran ? tot / ran : 0, last }
}
export type PlantRow = { plant: string; sum: Sum; lossTrucks: number }
export function plantRows(rows: readonly Row[]): PlantRow[] {
  return [...groupRows(rows, (r) => r.plant)].map(([plant, rs]) => ({ plant, sum: sumRows(rs), lossTrucks: lossTruckCount(rs) })).sort((a, b) => a.sum.ebit - b.sum.ebit)
}

// ── statement, drivers ──
export type Line = { k: string; label: string; v: number; kind: "rev" | "cost" | "sub"; note?: string }
/** รายได้ → six cost groups → GPM → SG&A → EBIT; costs are positive amounts */
export function statement(s: Sum): Line[] {
  return [
    { k: "rev", label: "รายได้", v: s.rev, kind: "rev" },
    ...COST_GROUPS.map((g): Line => ({ k: g.k, label: g.label, v: pick(s.cost, g.idx), kind: "cost", note: g.idx.length > 1 ? g.idx.map((i) => COSTS[i].label).join(" + ") : COSTS[g.idx[0]].note })),
    { k: "gpm", label: "GPM", v: s.gpm, kind: "sub" },
    { k: "sga", label: "SG&A", v: s.cost[I_SGA], kind: "cost", note: COSTS[I_SGA].note },
    { k: "ebit", label: "EBIT", v: s.ebit, kind: "sub" },
  ]
}
/** every line of the file, for the month-by-month table */
export function statementFull(s: Sum): Line[] {
  return [
    { k: "rev", label: "รายได้", v: s.rev, kind: "rev" },
    ...COSTS.slice(0, N_COGS).map((c, i): Line => ({ k: c.k, label: c.label, v: s.cost[i], kind: "cost", note: c.note })),
    { k: "gpm", label: "GPM", v: s.gpm, kind: "sub" },
    { k: "sga", label: "SG&A", v: s.cost[I_SGA], kind: "cost", note: COSTS[I_SGA].note },
    { k: "ebit", label: "EBIT", v: s.ebit, kind: "sub" },
  ]
}
export type Driver = { k: string; label: string; v: number; note?: string }
/** EBIT had every truck matched คันปกติ of its fleet → the nine reasons → EBIT; the parts add up exactly */
export function benchDrivers(s: Sum): { from: number; items: Driver[]; to: number } {
  return { from: s.bench, items: EFFECTS.map((e, i) => ({ k: e.k, label: e.label, v: s.eff[i], note: e.note })), to: s.ebit }
}
/**
 * Why EBIT moved between two periods, each part as its effect on EBIT and adding up exactly:
 * revenue split into trucks × days a truck × revenue a running day (in that order), then each cost group and SG&A.
 */
export function changeDrivers(a: Sum, b: Sum): { from: number; rev: Driver[]; cost: Driver[]; to: number } {
  const d0 = div(a.days, a.n), d1 = div(b.days, b.n), y0 = div(a.rev, a.days), y1 = div(b.rev, b.days)
  const rev: Driver[] = d0 == null || d1 == null || y0 == null || y1 == null
    ? [{ k: "rev", label: "รายได้", v: b.rev - a.rev }]
    : [
      { k: "n", label: "จำนวนรถ", v: (b.n - a.n) * d0 * y0, note: "คัน·เดือน เพิ่มหรือลด คิดที่วันและรายได้ต่อวันของช่วงก่อน" },
      { k: "d", label: "วันทำงานต่อคัน", v: b.n * (d1 - d0) * y0, note: "วันวิ่งต่อคันเพิ่มหรือลด" },
      { k: "y", label: "รายได้ต่อวันวิ่ง", v: b.n * d1 * (y1 - y0), note: "งานต่อวันและราคารวมกัน" },
    ]
  const cost: Driver[] = [
    ...COST_GROUPS.map((g): Driver => ({ k: g.k, label: g.label, v: -(pick(b.cost, g.idx) - pick(a.cost, g.idx)) })),
    { k: "sga", label: "SG&A", v: -(b.cost[I_SGA] - a.cost[I_SGA]) },
  ]
  return { from: a.ebit, rev, cost, to: b.ebit }
}

// ── loss causes, days, age ──
export type DeptRow = { dept: string; n: number; trucks: number; ebit: number; subs: { sub: string; n: number; ebit: number }[] }
/** loss truck-months by the department that has to fix them, worst first */
export function lossByDept(rows: readonly Row[]): DeptRow[] {
  const loss = rows.filter((r) => r.ebit < 0)
  return [...groupRows(loss, (r) => r.dept ?? "ไม่ระบุ")].map(([dept, rs]) => ({
    dept, n: rs.length, trucks: new Set(rs.map((r) => r.t)).size, ebit: rs.reduce((a, r) => a + r.ebit, 0),
    subs: [...groupRows(rs, (r) => r.sub ?? "ไม่ระบุ")].map(([sub, x]) => ({ sub, n: x.length, ebit: x.reduce((a, r) => a + r.ebit, 0) })).sort((a, b) => a.ebit - b.ebit),
  })).sort((a, b) => a.ebit - b.ebit)
}
export const DAY_BUCKETS = [
  { k: "d25", label: "25 วันขึ้นไป", min: 25, max: Infinity },
  { k: "d20", label: "20–24 วัน", min: 20, max: 25 },
  { k: "d10", label: "10–19 วัน", min: 10, max: 20 },
  { k: "d1", label: "1–9 วัน", min: 0.0001, max: 10 },
  { k: "d0", label: "จอดทั้งเดือน", min: -Infinity, max: 0.0001 },
] as const
export type BucketRow = { k: string; label: string; sum: Sum }
/** truck-months by working days: under 20 days a truck rarely covers its fixed costs */
export function dayBuckets(rows: readonly Row[]): BucketRow[] {
  return DAY_BUCKETS.map((b) => ({ k: b.k, label: b.label, sum: sumRows(rows.filter((r) => r.days >= b.min && r.days < b.max)) }))
}
export const AGE_BANDS = [
  { k: "a3", label: "ไม่เกิน 3 ปี", max: 3 }, { k: "a6", label: "3–6 ปี", max: 6 }, { k: "a9", label: "6–9 ปี", max: 9 },
  { k: "a12", label: "9–12 ปี", max: 12 }, { k: "a15", label: "12–15 ปี", max: 15 }, { k: "a99", label: "เกิน 15 ปี", max: Infinity },
] as const
export function ageBands(rows: readonly Row[]): BucketRow[] {
  return AGE_BANDS.map((b, i) => ({ k: b.k, label: b.label, sum: sumRows(rows.filter((r) => r.age <= b.max && (i === 0 || r.age > AGE_BANDS[i - 1].max))) }))
}

// ── formatting ──
export const fmtNum = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d })
const MINUS = "−"
const signed = (v: number, s: string) => (v < 0 ? `${MINUS}${s}` : s)
/** 36.04M · 0.19M · 4,570 (under 100,000 the whole number is short enough) */
export function fmtBaht(v: number): string {
  const a = Math.abs(v)
  return signed(v, a >= 1e5 ? `${(a / 1e6).toFixed(2)}M` : fmtNum(Math.round(a)))
}
/** for marks with little room (a bar of a small chart): 1.73M · 0.66M · 18K · −31K · 402; `digits` 1 when there is even less: 1.7M */
export function fmtShort(v: number, digits = 2): string {
  const a = Math.abs(v)
  if (a >= 1e5) return signed(v, `${(a / 1e6).toFixed(digits)}M`)
  if (a >= 1000) return signed(v, `${Math.round(a / 1000)}K`)
  const r = Math.round(a)
  return r === 0 ? "0" : signed(v, String(r))
}
/** the whole number with a real minus sign, for tables and tooltips */
export const fmtFull = (v: number) => signed(v, fmtNum(Math.round(Math.abs(v))))
export const fmtPct = (p: number | null | undefined, d = 1) => (p == null || !Number.isFinite(p) ? "—" : signed(p, `${(Math.abs(p) * 100).toFixed(d)}%`))
/** a change with its sign always written: +0.19M · −2.1 จุด */
export const fmtDelta = (v: number, f: (x: number) => string) => (v > 0 ? `+${f(v)}` : f(v))
export const fmtPts = (p: number, d = 1) => `${p > 0 ? "+" : p < 0 ? MINUS : ""}${(Math.abs(p) * 100).toFixed(d)} จุด`
