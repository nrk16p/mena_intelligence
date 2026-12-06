/**
 * ผลงานจัดส่งลาดกระบัง (LKB Delivery Scorecard) — shared types and the Excel-style table rows.
 * The snapshot is built by mena-backend-services `lkb_delivery` (analytics.lkb_delivery_round / _meta); nothing is computed
 * on prod at page load. Design: docs/projects/lkb-delivery-scorecard/02-design.md.
 */

export const DB = "analytics"
export const COL_ROUND = "lkb_delivery_round"
export const COL_META = "lkb_delivery_meta"
/** staff see the scorecard; `budget` (managers) too */
export const LKB_PERMS = ["lkb_delivery", "budget"]
export const canSee = (groups: string[]) => LKB_PERMS.some((g) => groups.includes(g))
export const ROUNDS = ["r1", "r2", "r3", "r4"] as const
export type Round = (typeof ROUNDS)[number]
export const ROUND_LABEL: Record<Round, string> = { r1: "รอบ 1 (1–7)", r2: "รอบ 2 (1–15)", r3: "รอบ 3 (1–22)", r4: "ทั้งเดือน" }
export type OwnerScope = "all" | "company" | "partner"
export const OWNER_LABEL: Record<string, string> = { company: "บริษัท", partner: "ร่วม" }

export type Days = { work: number; lost: number; repair: number; leave: number; idle: number; recruit: number; no_status: number }
export type RoundDoc = {
  _id: string
  month: string
  round: Round
  level: "truck" | "plant" | "fleet" | "team"
  owner_scope: OwnerScope
  key: string
  start: string
  end: string
  data_until: string
  complete: boolean
  plate?: string
  truck_no?: string | null
  owner?: "company" | "partner"
  fleet?: string
  plant?: string
  truck_type?: string | null
  trucks: number
  cal_days: number
  days: Days
  actual: { rev: number; q: number; trips: number; tickets: number; unpriced_trips: number }
  target: { rev_round: number; q_round: number; rev_work: number; q_work: number }
  pct: { rev_cum: number | null; q_cum: number | null; rev_day: number | null; q_day: number | null }
  main_cause: string | null
  closed_at?: string
  closed_by?: "complete" | "timeout"
  revised_after_close?: boolean
}
export type Meta = {
  _id: string
  built_at: string
  ticket_until: string
  status_until: string | null
  warnings?: Record<string, number>
  stale_reason?: string
  dev_fixture?: string
  trucks: number
}
export type Scorecard = { month: string; round: Round; owner: OwnerScope; meta: Meta | null; rows: RoundDoc[] }

/** Only these keys leave the API (no GPM / EBIT / profit ever reaches a staff page or the Excel file). */
const ALLOWED = new Set(["_id", "month", "round", "level", "owner_scope", "key", "start", "end", "data_until", "complete", "plate", "truck_no",
  "owner", "fleet", "plant", "truck_type", "trucks", "cal_days", "days", "actual", "target", "pct", "main_cause", "closed_at", "closed_by",
  "revised_after_close"])
export function allowlist<T extends object>(d: T): T {
  return Object.fromEntries(Object.entries(d).filter(([k]) => ALLOWED.has(k))) as T
}

// ── Excel-style table ──
export const HEADS = ["Fleet", "แพล้นท์", "เลขรถ", "ทะเบียน", "บริษัท/ร่วม", "Target (฿)", "Actual (฿)", "% Target", "Volume Q Actual",
  "Volume Q Target", "Working Days", "Trips", "Lost Days", "ซ่อม", "ลา", "ว่าง OP", "รอสรรหา", "ไม่ลงสถานะ", "Main Cause"] as const
export type Kind = "truck" | "plant" | "fleet" | "team"
export type Cell = string | number | null
export type TableRow = { kind: Kind; plate?: string; pct: number | null; cells: Cell[]; unpriced: number; owner?: string }

const isSmall = (d: Pick<RoundDoc, "truck_type" | "fleet">) => d.truck_type === "MIXS" || !!d.fleet?.startsWith("(Mixer S)")
const NO_TARGET = "ไม่มีเป้า"

function cells(d: RoundDoc, fleet: string, plant: string, no: string, plate: string, owner: string): Cell[] {
  const small = isSmall(d)
  const hasT = d.target.rev_round > 0
  const z = (v: number) => (v ? v : null)
  return [fleet, plant, no, plate, owner, hasT ? d.target.rev_round : null, d.actual.rev, d.pct.rev_cum, small ? null : d.actual.q,
    small || !d.target.q_round ? null : d.target.q_round, d.days.work, d.actual.trips, d.days.lost, z(d.days.repair), z(d.days.leave),
    z(d.days.idle), z(d.days.recruit), z(d.days.no_status), d.main_cause]
}

const fleetOrder = (f: string) => (f === NO_TARGET ? "3" : f.startsWith("(Mixer S)") ? "2" : "1") + f

const CAUSE: [keyof Days, string][] = [["repair", "ซ่อม"], ["leave", "ลา"], ["idle", "ว่าง OP"], ["recruit", "รอสรรหา"], ["no_status", "ไม่ลงสถานะ"]]

/** Sum of group docs (every field is additive; % = sum ÷ sum). Used for the totals of one plant. */
export function sumDocs(docs: RoundDoc[], key: string): RoundDoc | null {
  if (!docs.length) return null
  const add = <T extends Record<string, number>>(f: (d: RoundDoc) => T) =>
    docs.map(f).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])) as T)
  const actual = add((d) => d.actual)
  const target = add((d) => d.target)
  const days = add((d) => d.days)
  const top = CAUSE.reduce((a, b) => (days[b[0]] > days[a[0]] ? b : a))
  return {
    ...docs[0], _id: key, key, level: "team", trucks: docs.reduce((a, d) => a + d.trucks, 0), cal_days: docs.reduce((a, d) => a + d.cal_days, 0),
    actual, target, days,
    pct: { rev_cum: target.rev_round ? actual.rev / target.rev_round : null, q_cum: target.q_round ? actual.q / target.q_round : null,
      rev_day: target.rev_work ? actual.rev / target.rev_work : null, q_day: target.q_work ? actual.q / target.q_work : null },
    main_cause: days.lost >= 0.5 && days[top[0]] > 0 ? top[1] : null,
  }
}

/** Plants that have at least one truck row, Thai order. */
export const plantsOf = (rows: RoundDoc[]) =>
  [...new Set(rows.filter((d) => d.level === "truck" && d.plant).map((d) => d.plant!))].sort((a, b) => a.localeCompare(b, "th"))

/**
 * Fleet › แพล้นท์ › คัน (worst % first) with plant / fleet subtotals, then รวมโม่ใหญ่ / รวมโม่เล็ก.
 * With a plant picked: only that plant; the fleet subtotal equals the plant one so it is left out, and the
 * โม่ใหญ่ / โม่เล็ก totals are summed from that plant's subtotals.
 */
export function tableRows(rows: RoundDoc[], owner: OwnerScope, q = "", plant = ""): TableRow[] {
  const needle = q.trim().toLowerCase()
  const trucks = rows.filter((d) => d.level === "truck" && (owner === "all" || d.owner === owner) && (!plant || d.plant === plant))
  const hit = (d: RoundDoc) => !needle || `${d.truck_no ?? ""} ${d.plate ?? ""}`.toLowerCase().includes(needle)
  const groups = rows.filter((d) => d.level !== "truck" && d.owner_scope === owner)
  const find = (level: Kind, key: string) => groups.find((d) => d.level === level && d.key === key)
  const out: TableRow[] = []
  const fleets = [...new Set(trucks.map((d) => d.fleet ?? NO_TARGET))].sort((a, b) => fleetOrder(a).localeCompare(fleetOrder(b), "th"))
  for (const fl of fleets) {
    const ft = trucks.filter((d) => (d.fleet ?? NO_TARGET) === fl)
    const plants = [...new Set(ft.map((d) => d.plant ?? "—"))].sort((a, b) => a.localeCompare(b, "th"))
    let shown = false
    for (const pl of plants) {
      const pt = ft.filter((d) => (d.plant ?? "—") === pl && hit(d))
      if (!pt.length) continue
      shown = true
      pt.sort((a, b) => (a.pct.rev_cum ?? 9) - (b.pct.rev_cum ?? 9) || (a.truck_no ?? "").localeCompare(b.truck_no ?? ""))
      for (const t of pt) out.push({ kind: "truck", plate: t.plate, pct: t.pct.rev_cum, unpriced: t.actual.unpriced_trips, owner: t.owner,
        cells: cells(t, fl, pl, t.truck_no ?? "", t.plate ?? "", OWNER_LABEL[t.owner ?? ""] ?? "") })
      const g = find("plant", `${fl}|${pl}`)
      if (g && !needle) out.push({ kind: "plant", pct: g.pct.rev_cum, unpriced: g.actual.unpriced_trips, cells: cells(g, fl, `${pl} รวม`, "", "", "") })
    }
    const g = find("fleet", fl)
    if (g && shown && !needle && !plant) out.push({ kind: "fleet", pct: g.pct.rev_cum, unpriced: g.actual.unpriced_trips, cells: cells(g, `${fl} รวม`, "", "", "", "") })
  }
  if (!needle) {
    for (const [ty, label] of [["MIXB", "รวมโม่ใหญ่"], ["MIXS", "รวมโม่เล็ก"]] as const) {
      const g = plant
        ? sumDocs(groups.filter((d) => d.level === "plant" && d.plant === plant && d.fleet !== NO_TARGET && isSmall(d) === (ty === "MIXS")), `${plant}|${ty}`)
        : find("team", ty)
      if (g) out.push({ kind: "team", pct: g.pct.rev_cum, unpriced: g.actual.unpriced_trips, cells: cells({ ...g, truck_type: ty }, label, "", "", "", "") })
    }
  }
  return out
}

export const PCT_GOOD = 0.95
export const PCT_WARN = 0.8
export const pctTone = (p: number | null) => (p == null ? "none" : p >= PCT_GOOD ? "good" : p >= PCT_WARN ? "warn" : "bad")

export const fmtNum = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d })
export function fmtCell(i: number, v: Cell): string {
  if (v == null || v === "") return ""
  if (typeof v === "string") return v
  if (i === 7) return `${(v * 100).toFixed(1)}%`
  if (i === 8 || i === 10 || i === 12 || (i >= 13 && i <= 17)) return fmtNum(v, v % 1 ? 1 : 0)
  return fmtNum(v)
}

/** "2026-11-30" → "30/11" · "2026-12-06T03:41:10+07:00" → "6/12 03:41" */
export const ddmm = (s?: string | null) => {
  const m = s?.match(/^\d{4}-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/)
  return m ? `${Number(m[2])}/${Number(m[1])}${m[3] ? ` ${m[3]}` : ""}` : "—"
}
export const TH_MONTH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
export const monthLabel = (ym: string) => `${TH_MONTH[Number(ym.slice(5, 7))]} ${ym.slice(0, 4)}`
/** nightly build: older than 26 h means last night's run didn't land */
export const isStale = (builtAt: string | undefined, now: number) => !builtAt || now - Date.parse(builtAt) > 26 * 3600_000
