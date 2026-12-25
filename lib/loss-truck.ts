import { z } from "zod"

/**
 * รถขาดทุน (Loss-Making Truck) — หมวดผู้บริหาร.
 * Data is a monthly snapshot built offline from the GPM file + ATMS + WD (master_data/gpm/etl/truck_reasons/work/build_lm_snapshot.py)
 * and stored in analytics.loss_truck_review (one doc per month) and analytics.loss_truck_review_truck (one doc per truck).
 * Notes from the meeting live in analytics.loss_truck_notes. Nothing here is computed from live ATMS.
 */
export const LT_PERM = "budget"
export const DB = "analytics"
export const COL_MAIN = "loss_truck_review"
export const COL_TRUCK = "loss_truck_review_truck"
export const COL_NOTES = "loss_truck_notes"

export type Repair = { y67: number | null; y68: number | null; y69: number | null; total: number | null; per_m: number | null; mr: number | null; top: string | null }
export type Atms = { status: string | null; sub: string | null; cust: string | null; plant: string | null; moved: boolean; driver: string | null; garage: string | null; expect: string | null }
export type Truck = {
  k: string; no: string; fleet: string; size: string; plant: string; brand: string | null; age: number | null; unit: string | null
  ebit: number; prev_ebit: number | null; streak: number; loss_n: number; n_m: number; ebit_ytd: number; chronic: boolean
  dept: string | null; cause: string | null; reason: string | null; why: string | null; action: string | null; tstatus: string | null
  rep: Repair; atms: Atms; plant_key: string | null; plant_src: string | null; plant_use: string | null; n_props: number
  /** ATMS status days per month ("2026-11" → {work: 27, repair: 1, …}); months after the GPM month have no money yet */
  atms_m?: Record<string, Partial<Record<Bucket, number>>>
  /** Estimate for the latest ATMS month that has no GPM yet (ประมาณการ); absent when the last 3 GPM months had no revenue */
  est?: Estimate | null
  /** latest GPM month: operating result before allocation (GPM), allocated SG&A, depreciation (non-cash); EBIT = GPM − SG&A */
  gpm?: number | null; sga?: number | null; dep?: number | null
  /** maintenance agent's proposal type for this truck, if any */
  rep_kind?: "ขาย/ตัด" | "ด่านงบซ่อม" | "ซ่อมให้จบ" | "ย้ายแพล้นท์" | "ติดตาม" | "อื่นๆ" | null
}
/**
 * ประมาณการ: revenue = ATMS working days × revenue per GPM working day (last 3 GPM months);
 * EBIT = revenue − trip pay & fuel at the same share − monthly fixed costs (people, จป., other, depreciation, SG&A) − WD repair of that month.
 * Back-tested on Oct (snapshot.sources.est_backtest).
 */
export type Estimate = { month: string; work_days: number; rev_per_day: number; rev: number; var_cost: number; fixed: number; repair: number; ebit: number }

/** ATMS status groups (atms_status.py), in the order they are drawn. */
export const BUCKETS = ["work", "repair", "pm", "accident", "nodriver", "leave", "noqueue", "S", "other"] as const
export type Bucket = (typeof BUCKETS)[number]
export const BUCKET_LABEL: Record<Bucket, string> = { work: "วิ่งงาน", repair: "ซ่อม", pm: "PM", accident: "อุบัติเหตุ", nodriver: "รอคนขับ", leave: "คนขับลา/ขาด/วA", noqueue: "ไม่มีงาน (X)", S: "สถานะ S", other: "อื่นๆ" }
/** Days in each group and the share of days the truck ran; null when ATMS has no row for the truck that month. */
export function atmsMonth(t: Truck, month: string): { days: Partial<Record<Bucket, number>>; total: number; work: number; share: number } | null {
  const d = t.atms_m?.[month]
  if (!d) return null
  const total = BUCKETS.reduce((s, b) => s + (d[b] ?? 0), 0)
  if (!total) return null
  const work = d.work ?? 0
  return { days: d, total, work, share: work / total }
}
export type Plant = { key: string; plant: string; unit: string; q_last: number | null; fc: number | null; trend: number | null; n: number | null; q_truck_m: number | null; q_truck_d: number | null; own_now: number | null }
export type FleetMonth = { m: number; th: string; n: number; rev: number; ebit: number; n_loss: number; ebit_loss: number; gpm_loss?: number; sga_loss?: number }
/** Fleet-level estimate for the latest ATMS month (ประมาณการ). loss_sure/point/maybe = trucks with est EBIT < −err / < 0 / < +err. */
export type EstFleet = { month: string; n_trucks: number; n_all: number; n_short: number; n_none: number; rev: number; ebit: number; loss_sure: number; loss_point: number; loss_maybe: number; band: number; min_days: number; err_baht: number }
export type Insight = { id: string; agent: string; title: string; insights: string[]; meeting_flow?: string[]; n_items: number }
export type Snapshot = {
  _id: string; month: string; month_th: string; prev_th: string; computed_at: string
  sources: Record<string, string>; fleet_month: FleetMonth[]; trucks: Truck[]; plants: Plant[]; insights: Insight[]
  /** ATMS months in the snapshot, last one = latest status month (may be after the GPM month) */
  atms_months?: { month: string; to: string }[]
  est_fleet?: EstFleet | null
}
export type MonthRow = {
  k: string; m: number; no: string; fleet: string; plant: string; unit: string | null
  days: number; qty: number; trips: number | null; km: number | null; revenue: number; pay: number; fuel: number; parts: number; tires: number; pm: number; accident: number
  jp: number; hr: number; other_expense: number; depreciation: number; gpm: number; sga: number; ebit: number; cashflow: number
  st_work_atms: number | null; st_repair: number | null; st_nodriver: number | null; st_noqueue: number | null; st_accident: number | null; st_pm: number | null; st_leave: number | null
  e_days: number | null; e_prod: number | null; e_price: number | null; e_pay: number | null; e_fuel: number | null; e_yan: number | null; e_jp: number | null; e_hr: number | null; e_acct: number | null
  bench_ebit: number | null; tstatus: string | null; cause: string | null; dept: string | null; reason: string | null; why: string | null; action: string | null
}
export type Proposal = { no: string; k: string; agent: string; dept: string; proposal: string; kpi: string; target: string; priority: string; money: string }
export type TruckDetail = { _id: string; month: string; k: string; monthly: MonthRow[]; repair: [number, string, number][]; /** [month, qty, working days summed over trucks, trucks, revenue (company + partner, GPM)] — revenue missing in older snapshots */
  plant_month: [number, number | null, number | null, number, number?][]; proposals: Proposal[] }

export const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

/** Departments a meeting note can be handed to, in report order. */
export const DEPTS = ["ยานยนต์", "จัดส่ง", "HR", "ลูกค้า", "แผนกข้อมูล", "จป.", "SG&A", "ผู้บริหาร"] as const
export type Dept = (typeof DEPTS)[number]
export const DECISIONS = ["ซ่อมให้จบ + วันคาดเสร็จ", "ด่านงบซ่อม", "ตัด/ขาย", "ย้ายแพล้นท์", "หาคนขับ/จัดคนแทน", "คุยราคา/ปริมาณกับลูกค้า", "ตรวจข้อมูล", "ติดตามต่อ"] as const
export const NOTE_STATUS = ["เปิด", "กำลังทำ", "เสร็จ"] as const

/** The snapshot's owning-department names → the meeting's department list. */
export function deptKey(d: string | null | undefined): string {
  if (!d) return "ไม่ระบุ"
  if (d.startsWith("HR")) return "HR"
  if (d.startsWith("ค่าเสื่อม") || d.startsWith("SG&A")) return "SG&A"
  return d
}

export type Scope = "two" | "loss" | "all"
export type Filter = { scope: Scope; dept: string; fleet: string; atms: string; q: string }
export const EMPTY_FILTER: Filter = { scope: "two", dept: "", fleet: "", atms: "", q: "" }

/** First letter of the ATMS status (A ทำงาน · B ซ่อม · ว ว่าง · อ อุบัติเหตุ) or "-" when ATMS has no status for the truck. */
export const atmsCode = (s: string | null | undefined) => (s && /^[A-Za-zก-๙]/.test(s) && !s.startsWith("ไม่") ? s.split(" ")[0] : "-")

export function filterTrucks(trucks: Truck[], f: Filter): Truck[] {
  const q = f.q.trim().toLowerCase()
  return trucks
    .filter((t) => f.scope === "all" || (f.scope === "loss" ? t.ebit < 0 : t.streak >= 2))
    .filter((t) => !f.dept || deptKey(t.dept) === f.dept)
    .filter((t) => !f.fleet || t.fleet === f.fleet)
    .filter((t) => !f.atms || atmsCode(t.atms.status) === f.atms)
    .filter((t) => !q || [t.no, t.k, t.plant, t.atms.plant ?? ""].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => a.ebit - b.ebit)
}

export type Group = { key: string; n: number; ebit: number }
/** Count and EBIT of the given trucks per key, worst EBIT first. */
export function groupBy(trucks: Truck[], key: (t: Truck) => string): Group[] {
  const m = new Map<string, Group>()
  for (const t of trucks) {
    const k = key(t); const g = m.get(k) ?? { key: k, n: 0, ebit: 0 }
    g.n += 1; g.ebit += t.ebit; m.set(k, g)
  }
  return [...m.values()].sort((a, b) => a.ebit - b.ebit)
}

/** ขาดทุนต่อเนื่อง: losing this month and lost in 5+ of the months with data (not necessarily in a row). Table filter and chip use this. */
export const isChronic = (t: Pick<Truck, "ebit" | "loss_n">) => t.ebit < 0 && t.loss_n >= 5

export function kpis(trucks: Truck[]) {
  const loss = trucks.filter((t) => t.ebit < 0); const two = trucks.filter((t) => t.streak >= 2)
  const sum = (a: Truck[], f: (t: Truck) => number) => a.reduce((s, t) => s + f(t), 0)
  return {
    n: trucks.length, n_loss: loss.length, ebit_loss: sum(loss, (t) => t.ebit), n_two: two.length, ebit_two: sum(two, (t) => t.ebit),
    ebit_two2: sum(two, (t) => t.ebit + (t.prev_ebit ?? 0)), n_chronic: trucks.filter(isChronic).length, ebit_all: sum(trucks, (t) => t.ebit),
  }
}

/** Repair spend per type over 3 years, biggest first. */
export function repairByType(rows: TruckDetail["repair"]): { type: string; amount: number }[] {
  const m = new Map<string, number>()
  for (const [, type, amt] of rows) m.set(type, (m.get(type) ?? 0) + amt)
  return [...m.entries()].map(([type, amount]) => ({ type, amount })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount)
}

/**
 * Work and revenue Jan → latest for one truck. Averages per month count only months the truck has a GPM row;
 * queue/day = total queue ÷ total working days (not the mean of monthly ratios), same for revenue/day.
 */
export function historySummary(rows: MonthRow[]) {
  const months = rows.length
  const sum = (f: (r: MonthRow) => number) => rows.reduce((s, r) => s + (f(r) || 0), 0)
  const qty = sum((r) => r.qty), days = sum((r) => r.days), revenue = sum((r) => r.revenue), ebit = sum((r) => r.ebit)
  return {
    months, qty, days, revenue, ebit,
    rev_per_month: months ? revenue / months : null,
    days_per_month: months ? days / months : null,
    qty_per_day: days ? qty / days : null,
    rev_per_day: days ? revenue / days : null,
    unit: rows.length ? rows[rows.length - 1].unit : null,
  }
}

/**
 * The truck table as one Excel sheet: what the user sees (same filter and order) plus the columns behind it.
 * `am` = latest ATMS month key, `notesByK` = number of meeting notes per truck.
 */
export function truckListRows(trucks: Truck[], snap: { month_th: string; prev_th: string }, am: string | null, amTh: string, notesByK: Map<string, number>): (string | number | null)[][] {
  const head = ["เบอร์", "ทะเบียน", "ฟลีท", "ขนาด", "อายุ (ปี)", "แพล้นท์ GPM", "แพล้นท์ ATMS ตอนนี้", "ย้ายแพล้นท์", `EBIT ${snap.month_th}`, `EBIT ${snap.prev_th}`,
    "ติดกัน (เดือน)", "ขาดทุน x/N", "EBIT สะสม", "แผนกต้นเหตุ", "สาเหตุ", "ทำไม (เทียบคันปกติ)", "ค่าซ่อม 3 ปี", "จ่ายมากสุด 3 อันดับ", "สถานะ ATMS ตอนนี้", "คนขับ", "อู่",
    `วิ่ง ${amTh} (วัน)`, `วันที่มีสถานะ ${amTh}`, `รายได้ประมาณการ ${amTh}`, `EBIT ประมาณการ ${amTh}`, "มติ"]
  const rows: (string | number | null)[][] = [head]
  for (const t of trucks) {
    const a = am ? atmsMonth(t, am) : null; const n = notesByK.get(t.k) ?? 0
    rows.push([t.no, t.k, t.fleet, t.size, t.age, t.plant, t.atms.plant, t.atms.moved ? "ย้าย" : "", t.ebit, t.prev_ebit, t.streak, `${t.loss_n}/${t.n_m}`, t.ebit_ytd,
      t.ebit < 0 ? deptKey(t.dept) : "", t.cause, t.why, t.rep.total, t.rep.top, t.atms.status, t.atms.driver, t.atms.garage,
      a ? a.work : null, a ? a.total : null, t.est?.rev ?? null, t.est?.ebit ?? null, n ? `มติ ${n}` : t.streak >= 2 ? "ยังไม่มีมติ" : ""])
  }
  return rows
}

// ── notes ──────────────────────────────────────────────────────
export const NoteInput = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  k: z.string().min(1).max(40),
  dept: z.enum(DEPTS),
  decision: z.enum(DECISIONS),
  text: z.string().trim().min(1).max(2000),
  kpi: z.string().trim().max(300).default(""),
  due: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(""),
  src: z.string().trim().max(120).default("พิมพ์ในประชุม"),
})
export type NoteInput = z.infer<typeof NoteInput>
export const NotePatch = z.object({ status: z.enum(NOTE_STATUS) })
export type Note = NoteInput & {
  _id: string; no: string; plate: string; fleet: string; ebit: number; streak: number; cause_dept: string; cause: string
  status: (typeof NOTE_STATUS)[number]; created_by: string; created_at: string; updated_at?: string
}

/** Notes in report order: department, then oldest first. */
export function sortNotes(notes: Note[]): Note[] {
  const rank = (d: string) => { const i = (DEPTS as readonly string[]).indexOf(d); return i < 0 ? 99 : i }
  return [...notes].sort((a, b) => rank(a.dept) - rank(b.dept) || a.created_at.localeCompare(b.created_at))
}

/** Money for text people read: "−1.23 ล้านบาท" from 1 million up, else "−450,000 บาท". */
export function bahtText(n: number): string {
  return Math.abs(n) >= 1e6 ? `${n < 0 ? "−" : ""}${(Math.abs(n) / 1e6).toFixed(2)} ล้านบาท` : `${fmt(n)} บาท`
}
/** "2027-01-07" → "7/1/70" (day/month/Buddhist year, 2 digits); anything else is returned as is. */
export function thDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${Number(m[3])}/${Number(m[2])}/${String(Number(m[1]) + 543).slice(2)}` : iso
}
/** ISO time (UTC, as notes are saved) → "2026-12-02 09:30" in Bangkok time. A string without a zone is read as UTC. */
export function bkkTime(iso: string): string {
  const d = new Date(/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return iso
  return new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ")
}

/** Plain text summary to paste into LINE or email (no markdown). */
export function reportText(monthTh: string, k: ReturnType<typeof kpis>, notes: Note[]): string {
  const ns = sortNotes(notes); const lines = [`สรุปประชุมรถขาดทุน ${monthTh}`]
  lines.push(`รถบริษัทขาดทุน ${k.n_loss} จาก ${k.n} คัน ขาดทุนติดกัน 2 เดือน ${k.n_two} คัน EBIT เดือนนี้ของกลุ่มนี้ ${bahtText(k.ebit_two)}`)
  lines.push(`ที่ประชุมลงมติ ${ns.length} รายการ รวม ${new Set(ns.map((n) => n.k)).size} คัน`)
  for (const d of [...new Set(ns.map((n) => n.dept))]) {
    const v = ns.filter((n) => n.dept === d); lines.push("", `${d} (${v.length} รายการ)`)
    for (const n of v) lines.push(`- ${n.no} ${n.plate}: ${n.decision} ${n.text}${n.kpi ? ` วัดผล ${n.kpi}` : ""}${n.due ? ` ภายใน ${thDate(n.due)}` : ""}`)
  }
  if (!ns.length) lines.push("ยังไม่มีมติ")
  return lines.join("\n")
}

/** Sheets for one department's Excel file: meeting decisions, then its trucks with the numbers behind them. */
export function deptSheets(dept: string, trucks: Truck[], notes: Note[]): { name: string; rows: (string | number | null)[][] }[] {
  const ns = sortNotes(notes).filter((n) => n.dept === dept)
  const noteRows: (string | number | null)[][] = [["เบอร์", "ทะเบียน", "ฟลีท", "EBIT เดือนล่าสุด", "ขาดทุนติดกัน (เดือน)", "ต้นเหตุ (แผนก)", "สาเหตุหลัก", "มติ", "รายละเอียด", "ตัววัดผล / เป้า", "กำหนดเสร็จ", "สถานะ", "ที่มา", "ผู้บันทึก", "บันทึกเมื่อ", "ผลติดตาม (แผนกกรอก)"]]
  for (const n of ns) noteRows.push([n.no, n.plate, n.fleet, n.ebit, n.streak, n.cause_dept, n.cause, n.decision, n.text, n.kpi, n.due, n.status, n.src, n.created_by, bkkTime(n.created_at), ""])
  const keys = new Set(ns.map((n) => n.k))
  const ts = trucks.filter((t) => t.ebit < 0 && (deptKey(t.dept) === dept || keys.has(t.k))).sort((a, b) => a.ebit - b.ebit)
  const tRows: (string | number | null)[][] = [["เบอร์", "ทะเบียน", "ฟลีท", "แพล้นท์ GPM", "อายุ (ปี)", "EBIT เดือนล่าสุด", "EBIT เดือนก่อน", "ขาดทุนติดกัน", "ขาดทุน x/N", "EBIT สะสม", "แผนกต้นเหตุ", "สาเหตุหลัก", "ทำไม (เทียบคันปกติ)", "สถานะ ATMS", "แพล้นท์ ATMS", "คนขับ", "อู่", "คาดเสร็จ", "ค่าซ่อมรวม 3 ปี", "จ่ายมากสุด 3 อันดับ", "มติที่ประชุม"]]
  for (const t of ts) tRows.push([t.no, t.k, t.fleet, t.plant, t.age, t.ebit, t.prev_ebit, t.streak, `${t.loss_n}/${t.n_m}`, t.ebit_ytd, deptKey(t.dept), t.cause, t.why, t.atms.status, t.atms.plant, t.atms.driver, t.atms.garage, t.atms.expect, t.rep.total, t.rep.top,
    ns.filter((n) => n.k === t.k).map((n) => `${n.decision}: ${n.text}`).join("\n")])
  const safe = (s: string) => s.replace(/[[\]:*?/\\]/g, " ").slice(0, 31)
  return [{ name: safe(`${dept} มติประชุม`), rows: noteRows }, { name: safe(`${dept} รายคัน`), rows: tRows }]
}

export const fmt = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toLocaleString("en-US"))
export function short(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—"
  const a = Math.abs(n), s = n < 0 ? "−" : ""
  return a >= 1e6 ? `${s}${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${s}${Math.round(a / 1e3)}k` : `${s}${Math.round(a)}`
}

// ── redesign helpers (pure) ────────────────────────────────────
/** A note counts as a decision only when it has an owner, a decision, and a finish date (or the decision is "ติดตามต่อ"). */
export function isDecided(n: Pick<Note, "dept" | "decision" | "due">): boolean {
  return !!n.dept && !!n.decision && (!!n.due || n.decision === "ติดตามต่อ")
}
/** Truck keys that have at least one complete decision. */
export function decidedKeys(notes: Note[]): Set<string> {
  return new Set(notes.filter(isDecided).map((n) => n.k))
}
/** yyyy-mm-dd of a date in local time, `days` after it (for the default due date). */
export function isoDatePlus(from: Date, days: number): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** GPM / SG&A of a truck for the latest GPM month. Missing GPM is backed out of EBIT = GPM − SG&A. */
export function gpmSga(t: Pick<Truck, "ebit" | "gpm" | "sga">): { gpm: number; sga: number } {
  const sga = t.sga ?? 0
  return { gpm: t.gpm ?? t.ebit + sga, sga }
}
export type SplitGroup = Group & { gpm: number; sga: number }
/** Like groupBy, plus the GPM and SG&A parts (EBIT = GPM − SG&A), worst EBIT first. */
export function groupSplit(trucks: Truck[], key: (t: Truck) => string): SplitGroup[] {
  const m = new Map<string, SplitGroup>()
  for (const t of trucks) {
    const k = key(t); const g = m.get(k) ?? { key: k, n: 0, ebit: 0, gpm: 0, sga: 0 }
    const s = gpmSga(t)
    g.n += 1; g.ebit += t.ebit; g.gpm += s.gpm; g.sga += s.sga; m.set(k, g)
  }
  return [...m.values()].sort((a, b) => a.ebit - b.ebit)
}
/**
 * "back" = worked < minDays in `prev` and ≥ minDays in `cur`; "stuck" = < minDays in both.
 * null when ATMS has no status row for the truck in `cur`, or the truck already worked ≥ minDays in `prev`.
 */
export function resumeGroup(t: Truck, prev: string, cur: string, minDays = 20): "back" | "stuck" | null {
  if (!atmsMonth(t, cur)) return null
  if ((t.atms_m?.[prev]?.work ?? 0) >= minDays) return null
  return (t.atms_m?.[cur]?.work ?? 0) >= minDays ? "back" : "stuck"
}
/** Days in repair + PM in one ATMS month (null when no row). */
export function repairDays(t: Truck, month: string): number | null {
  const a = atmsMonth(t, month)
  return a ? (a.days.repair ?? 0) + (a.days.pm ?? 0) : null
}
/** Expected-finish text from ATMS ("15/07/26" = dd/mm/yy, CE) → Date at local midnight, or null. */
export function parseExpect(s: string | null | undefined): Date | null {
  const m = s?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (!m) return null
  const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])
  return new Date(y, Number(m[2]) - 1, Number(m[1]))
}
/** Garage status of a truck's expected finish: late, no date although it is in a garage, or fine/none. */
export function expectState(t: Truck, today: Date): "late" | "missing" | "ok" | "none" {
  const d = parseExpect(t.atms.expect)
  if (d) return d < new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? "late" : "ok"
  if (t.atms.expect) return "ok"
  return t.atms.garage ? "missing" : "none"
}
/** Signed money like "+0.53M" / "−4.57M" (plus sign for ≥ 0) — for estimates, where no colour is used. */
export function shortSigned(n: number): string {
  return `${n >= 0 ? "+" : ""}${short(n)}`
}
