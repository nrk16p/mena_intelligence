/**
 * ผลงานจัดส่งลาดกระบัง (LKB Delivery Scorecard) — shared types and the Excel-style table rows.
 * The snapshot is built by mena-backend-services `lkb_delivery` (analytics.lkb_delivery_round / _meta); nothing is computed
 * on prod at page load. Design: docs/projects/lkb-delivery-scorecard/02-design.md.
 */

export const DB = "analytics"
export const COL_ROUND = "lkb_delivery_round"
export const COL_META = "lkb_delivery_meta"
export const COL_DAILY = "lkb_delivery_daily"
/** the budget sheet's monthly row totals (load_target.py) — the page's overall target follows these, user 6/12/69 */
export const COL_BUDGET = "lkb_delivery_budget"
export const COL_TICKET = "lkb_delivery_ticket"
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
  /** last day of day status (status updates daily, tickets lag): ≥ data_until. Older builds lack it → data_until */
  status_until?: string
  complete: boolean
  plate?: string
  truck_no?: string | null
  owner?: "company" | "partner"
  fleet?: string
  plant?: string
  truck_type?: string | null
  trucks: number
  cal_days: number
  /** days the revenue / Q / trip target counts (start → data_until); cal_days also counts the status-only days after it */
  target_days?: number
  /** work days up to data_until: the base for revenue / Q / trips per working day. Older builds lack it → days.work */
  target_work?: number
  days: Days
  actual: { rev: number; q: number; trips: number; tickets: number; unpriced_trips: number }
  target: { rev_round: number; q_round: number; rev_work: number; q_work: number }
  pct: { rev_cum: number | null; q_cum: number | null; rev_day: number | null; q_day: number | null }
  main_cause: string | null
  closed_at?: string
  closed_by?: "complete" | "timeout"
  revised_after_close?: boolean
  /** daily revenue and calendar-day target from day 1 of the round (row sparkline) */
  spark?: { rev: number[]; tgt: number[] }
  /** no ticket of this truck's fleet has come in yet: no target is counted for it, it is waiting for data, not at 0% */
  no_ticket?: boolean
  /** truck rows: one status letter per day from start to status_until (W R L I S N, "-" = no row) — the status chart counts these */
  seq?: string
  /** beside `seq`, for its ซ่อม days: B = ซ่อมไม่มีพจส.ประจำ · A = BA ซ่อมมีพจส.ประจำ · O = BY / PM / อุบัติเหตุ · "-" = any other day */
  rep?: string
}
export type Meta = {
  _id: string
  built_at: string
  ticket_until: string
  /** last day the numbers (and the target) run to; older builds lack it → fall back to ticket_until */
  data_until?: string
  /** last ticket day per fleet: a fleet behind ticket_until still has tickets on the way */
  fleet_ticket_until?: Record<string, string>
  rounds?: { round: Round; end: string; ready: string }[]
  status_until: string | null
  /** last day of day status on the page (yesterday at most); older builds lack it → data_until */
  day_until?: string
  warnings?: Record<string, number>
  stale_reason?: string
  dev_fixture?: string
  trucks: number
}
/** one budget-sheet row for one month: "ASIA รถใหม่" has its own row but shows under fleet "ASIA" */
export type BudgetRow = { month: string; row: string; fleet: string; truck_type: "MIXB" | "MIXS"; rev_total: number; trucks: number; q_per_truck: number }
export type Scorecard = { month: string; round: Round; owner: OwnerScope; meta: Meta | null; rows: RoundDoc[]; range?: { from: string; to: string }; budget?: BudgetRow[]; lag?: Lag }

/** Only these keys leave the API (no GPM / EBIT / profit ever reaches a staff page or the Excel file). */
const ALLOWED = new Set(["_id", "month", "round", "level", "owner_scope", "key", "start", "end", "data_until", "status_until", "complete", "plate", "truck_no",
  "owner", "fleet", "plant", "truck_type", "trucks", "cal_days", "target_days", "target_work", "days", "actual", "target", "pct", "main_cause", "closed_at", "closed_by",
  "revised_after_close", "spark", "seq", "rep", "no_ticket"])
export function allowlist<T extends object>(d: T): T {
  return Object.fromEntries(Object.entries(d).filter(([k]) => ALLOWED.has(k))) as T
}

// ── Excel-style table ──
export const HEADS = ["Fleet", "แพล้นท์", "เลขรถ", "ทะเบียน", "บริษัท/ร่วม", "Target (฿)", "Actual (฿)", "% Target", "Volume Q Actual",
  "Volume Q Target", "Working Days", "Trips", "Lost Days", "ซ่อม", "ลา", "ว่าง OP", "รอสรรหา", "ไม่ลงสถานะ", "Main Cause"] as const
export type Kind = "truck" | "plant" | "fleet" | "team"
export type Cell = string | number | null
export type TableRow = { kind: Kind; plate?: string; pct: number | null; cells: Cell[]; unpriced: number; owner?: string }

export const isSmall = (d: Pick<RoundDoc, "truck_type" | "fleet">) => d.truck_type === "MIXS" || !!d.fleet?.startsWith("(Mixer S)")
// trucks the build could not give a fleet (no priced ticket, no fleet last month) come in as "ไม่มีเป้า";
// the page shows them as รถจอดซ่อม (user 6/12/69) — cleanRows renames them
export const NO_TARGET = "รถจอดซ่อม"
const NO_TARGET_IN = "ไม่มีเป้า"
/** placeholder plates from the status system, not trucks: สบ.00-xxxx (user 6/12/69: "เอาออก") and the spare rows C001-01-01,
 *  F001-…, KP001-… that ATMS marks S (user 14/12/69: "เอา S ออก"). Those two shapes are the only plates that ever carry S,
 *  so the plate decides: a spare row's days with no status go too. */
export const isJunkPlate = (plate?: string | null) => !!plate && /^(สบ\.00-|[A-Z]+\d+-\d+-\d+$)/.test(plate.trim())
/** drop junk-plate trucks; rename the no-fleet group; drop the build's no-fleet group docs so their totals are summed again from the trucks left */
export function cleanRows(rows: RoundDoc[]): RoundDoc[] {
  return rows
    .filter((d) => (d.level === "truck" ? !isJunkPlate(d.plate ?? d.key) : d.fleet !== NO_TARGET_IN))
    .map((d) => (d.fleet === NO_TARGET_IN ? { ...d, fleet: NO_TARGET } : d))
}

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
  const sp = docs.every((d) => d.spark && d.spark.rev.length === docs[0].spark!.rev.length)
    ? { rev: docs[0].spark!.rev.map((_, i) => docs.reduce((a, d) => a + d.spark!.rev[i], 0)), tgt: docs[0].spark!.tgt.map((_, i) => docs.reduce((a, d) => a + d.spark!.tgt[i], 0)) }
    : undefined
  return {
    ...docs[0], _id: key, key, level: "team", spark: sp, plate: undefined, truck_no: undefined, owner: undefined, trucks: docs.reduce((a, d) => a + d.trucks, 0), cal_days: docs.reduce((a, d) => a + d.cal_days, 0), target_days: docs.reduce((a, d) => a + (d.target_days ?? d.cal_days), 0), target_work: docs.reduce((a, d) => a + moneyWork(d), 0),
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
  const hit = (d: RoundDoc) => !needle || `${d.truck_no ?? ""} ${d.plate ?? ""} ${d.plant ?? ""} ${d.fleet ?? ""}`.toLowerCase().includes(needle)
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

// pass = 100% for รายได้, คิว and วันทำงาน alike (user 7/12/69: "ทุกอย่างผ่านเมื่อเกิน 100%", was 95%)
export const PCT_GOOD = 1
export const PCT_WARN = 0.8
/** judged on the % as shown (1 decimal) so 99.96% → "100.0%" gets the pass icon */
export const pctTone = (p: number | null) => {
  if (p == null) return "none"
  const r = Math.round(p * 1000) / 1000
  return r >= PCT_GOOD ? "good" : r >= PCT_WARN ? "warn" : "bad"
}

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

// ── matrix (Power BI style: one stepped column, rows fold / unfold) ──
export type MRow = {
  id: string
  kind: Kind
  depth: 0 | 1 | 2
  label: string
  plate?: string
  owner?: string
  kids: boolean
  open: boolean
  doc: RoundDoc
}

/**
 * Totals first (รวมโม่ใหญ่ / รวมโม่เล็ก), then Fleet ▸ แพล้นท์ ▸ คัน. Fleets sit worst % first, plants and trucks too.
 * `open` holds expanded ids ("ASIA", "ASIA|ลาดกระบัง"); search or `expandAll` opens every level.
 * With a plant picked the fleet row is that plant's subtotal and the totals are summed from the plant's rows.
 */
export function matrixRows(rows: RoundDoc[], owner: OwnerScope, q: string, plant: string, open: Set<string>, expandAll = false, fleet = ""): MRow[] {
  const needle = q.trim().toLowerCase()
  const all = expandAll || !!needle
  const trucks = rows.filter((d) => d.level === "truck" && (owner === "all" || d.owner === owner) && (!plant || d.plant === plant)
    && (!fleet || (d.fleet ?? NO_TARGET) === fleet)
    && (!needle || `${d.truck_no ?? ""} ${d.plate ?? ""} ${d.plant ?? ""} ${d.fleet ?? ""}`.toLowerCase().includes(needle)))
  const groups = rows.filter((d) => d.level !== "truck" && d.owner_scope === owner)
  const plantDoc = (fl: string, pl: string) => groups.find((d) => d.level === "plant" && d.key === `${fl}|${pl}`)
  const byPct = (a: RoundDoc, b: RoundDoc) => (a.pct.rev_cum ?? 9) - (b.pct.rev_cum ?? 9)
  const gap = (d: RoundDoc) => (d.target.rev_round ? d.actual.rev - d.target.rev_round : Infinity)
  const byGap = (a: RoundDoc, b: RoundDoc) => gap(a) - gap(b)
  const section = (fl: string, d: RoundDoc) => (fl === NO_TARGET ? 2 : isSmall({ fleet: fl, truck_type: d.truck_type }) ? 1 : 0)
  const out: MRow[] = []
  for (const [ty, label] of [["MIXB", "รวมโม่ใหญ่"], ["MIXS", "รวมโม่เล็ก"]] as const) {
    if (needle || fleet) break
    const g = plant
      ? sumDocs(groups.filter((d) => d.level === "plant" && d.plant === plant && d.fleet !== NO_TARGET && isSmall(d) === (ty === "MIXS")), `${plant}|${ty}`)
      : groups.find((d) => d.level === "team" && d.key === ty)
    if (g) out.push({ id: `team|${ty}`, kind: "team", depth: 0, label, kids: false, open: false, doc: { ...g, truck_type: ty } })
  }
  const fleetNames = [...new Set(trucks.map((d) => d.fleet ?? NO_TARGET))]
  const fleetDocs = fleetNames.map((fl) => {
    // while searching, a fleet row adds up only the trucks found, not the whole fleet
    const d = needle ? undefined : plant ? plantDoc(fl, plant) : groups.find((g) => g.level === "fleet" && g.key === fl)
    return { fl, d: d ?? sumDocs(trucks.filter((t) => (t.fleet ?? NO_TARGET) === fl), fl)! }
  }).sort((a, b) => section(a.fl, a.d) - section(b.fl, b.d) || byGap(a.d, b.d)) // โม่ใหญ่ fleets, then โม่เล็ก, then ไม่มีเป้า; biggest shortfall first
  for (const { fl, d } of fleetDocs) {
    const fOpen = all || open.has(fl)
    out.push({ id: fl, kind: "fleet", depth: 0, label: fl, kids: !needle, open: fOpen, doc: d }) // while searching every row is open, no fold button
    if (!fOpen) continue
    const ft = trucks.filter((t) => (t.fleet ?? NO_TARGET) === fl)
    const pls = [...new Set(ft.map((t) => t.plant ?? "—"))]
      .map((pl) => ({ pl, d: (needle ? undefined : plantDoc(fl, pl)) ?? sumDocs(ft.filter((t) => (t.plant ?? "—") === pl), pl)! }))
      .sort((a, b) => byGap(a.d, b.d))
    for (const { pl, d: pd } of pls) {
      const id = `${fl}|${pl}`
      const pOpen = all || open.has(id) || !!plant
      if (!plant) out.push({ id, kind: "plant", depth: 1, label: pl, kids: !needle, open: pOpen, doc: pd })
      if (!pOpen) continue
      for (const t of ft.filter((x) => (x.plant ?? "—") === pl).sort(byPct)) {
        out.push({ id: `${id}|${t.plate}`, kind: "truck", depth: plant ? 1 : 2, label: t.truck_no || t.plate || "", plate: t.plate,
          owner: OWNER_LABEL[t.owner ?? ""], kids: false, open: false, doc: t })
      }
    }
  }
  return out
}

/** "+1.25M" / "−790k" / "+3,400" — signed variance, compact like the cards in Power BI. */
export function fmtDelta(v: number, compact = true): string {
  const a = Math.abs(v)
  if (Math.round(a) === 0) return "0"
  const s = !compact ? fmtNum(a) : a >= 999_500 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `${(a / 1e3).toFixed(0)}k` : fmtNum(a)
  return `${v < 0 ? "−" : "+"}${s}`
}

/** "38,827,653" → "38.83M" (totals and money columns); under a million stays exact */
export const fmtMoney = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : fmtNum(v))

export type Suggest = { kind: "fleet" | "plant" | "truck"; value: string; label: string; sub: string }
/** Search box suggestions: fleets and plants first, then trucks by เลขรถ / ทะเบียน. */
export function suggestions(rows: RoundDoc[], q: string, limit = 8): Suggest[] {
  const n = q.trim().toLowerCase()
  if (!n) return []
  const trucks = rows.filter((d) => d.level === "truck")
  const count = (f: (d: RoundDoc) => boolean) => trucks.filter(f).length
  const fleets = [...new Set(trucks.map((d) => d.fleet ?? NO_TARGET))].filter((f) => f.toLowerCase().includes(n))
    .map((f): Suggest => ({ kind: "fleet", value: f, label: f, sub: `Fleet · ${count((d) => (d.fleet ?? NO_TARGET) === f)} คัน` }))
  const plants = plantsOf(rows).filter((p) => p.toLowerCase().includes(n))
    .map((p): Suggest => ({ kind: "plant", value: p, label: p, sub: `แพล้นท์ · ${count((d) => d.plant === p)} คัน` }))
  const tr = trucks.filter((d) => `${d.truck_no ?? ""} ${d.plate ?? ""}`.toLowerCase().includes(n))
    .sort((a, b) => (a.truck_no ?? "").localeCompare(b.truck_no ?? ""))
    .map((d): Suggest => ({ kind: "truck", value: d.plate ?? "", label: [d.truck_no, d.plate].filter(Boolean).join(" · "),
      sub: [d.fleet, d.plant, OWNER_LABEL[d.owner ?? ""]].filter(Boolean).join(" · ") }))
  return [...fleets.slice(0, 3), ...plants.slice(0, 3), ...tr].slice(0, limit)
}

export type RoundTab = { round: Round; label: string; disabled: boolean }
/**
 * Round tabs. Past months: รอบ 1–3 + ทั้งเดือน. Current month: rounds already over keep their name, the month tab reads
 * "ถึงล่าสุด (1–4/12) · ตั๋วถึง 3/12" (to the last status day; numbers and target cut at the last ticket day), rounds not reached yet are disabled — they would
 * only repeat the "ถึงล่าสุด" numbers.
 */
export function roundTabs(meta: Meta | null | undefined): RoundTab[] {
  const until = meta?.data_until ?? meta?.ticket_until
  const ends = Object.fromEntries((meta?.rounds ?? []).map((r) => [r.round, r.end]))
  const monthEnd = ends.r4
  const live = !!until && !!monthEnd && until < monthEnd
  // the tab follows the newest day on the page (day status, yesterday at most), and says so when tickets are behind it:
  // revenue, Q, trips and their targets still stop at the last ticket day (user 13/12/69: "ถึงล่าสุดต้องปรับตาม อัปเดต")
  const shown = until && meta?.day_until && meta.day_until > until ? meta.day_until : until
  const late = !!until && shown !== until
  return ROUNDS.map((r) => {
    if (r === "r4") return { round: r, label: live ? `ถึงล่าสุด (1–${ddmm(shown!)})${late ? ` · ตั๋วถึง ${ddmm(until)}` : ""}` : ROUND_LABEL.r4, disabled: false }
    return { round: r, label: ROUND_LABEL[r], disabled: live && !!ends[r] && ends[r] > until! }
  })
}

// ── flat table (user 6/12/69: "ไม่ต้องหุบ เน้นกรอง filter แทน") ──
export type Level = "fleet" | "plant" | "truck"
/** size: ML = โม่ใหญ่, MS = โม่เล็ก (user 6/12/69: "เพิ่ม Filter MS ML") */
export type TruckSize = "all" | "ML" | "MS"
export type Filters = { level: Level; owner: OwnerScope; fleet: string; plant: string; tones: string[]; q: string; size?: TruckSize }
export type FlatRow = { id: string; level: Level; label: string; sub: string; fleet: string; plate?: string; owner?: string; doc: RoundDoc }

const fleetOf = (d: RoundDoc) => d.fleet ?? NO_TARGET
const toneOf = (d: RoundDoc) => pctTone(d.pct.rev_cum)

/** Trucks that pass every filter (owner, fleet, plant, status, search). */
export function filteredTrucks(rows: RoundDoc[], f: Filters): RoundDoc[] {
  const n = f.q.trim().toLowerCase()
  const sz = f.size ?? "all"
  return rows.filter((d) => d.level === "truck" && (f.owner === "all" || d.owner === f.owner) && (!f.fleet || fleetOf(d) === f.fleet)
    && (sz === "all" || isSmall(d) === (sz === "MS"))
    && (!f.plant || d.plant === f.plant) && (!f.tones.length || f.tones.includes(toneOf(d)))
    && (!n || `${d.truck_no ?? ""} ${d.plate ?? ""} ${d.plant ?? ""} ${fleetOf(d)}`.toLowerCase().includes(n)))
}

/**
 * One flat list at the chosen level. Fleet / plant rows use the build's group docs when no truck-level filter
 * (status, search) is on; otherwise they add up only the trucks that pass, so every number matches the trucks behind it.
 */
export function flatRows(rows: RoundDoc[], f: Filters): FlatRow[] {
  const trucks = filteredTrucks(rows, f)
  if (f.level === "truck") {
    return trucks.map((t) => ({ id: t.plate ?? t._id, level: "truck", label: t.truck_no || t.plate || "", plate: t.plate,
      owner: OWNER_LABEL[t.owner ?? ""], fleet: fleetOf(t), sub: t.plant ?? "", doc: t }))
  }
  const exact = !f.tones.length && !f.q.trim()
  const groups = rows.filter((d) => d.level === "plant" && d.owner_scope === f.owner)
  const out: FlatRow[] = []
  const key = (t: RoundDoc) => (f.level === "fleet" ? fleetOf(t) : `${fleetOf(t)}|${t.plant ?? "—"}`)
  for (const k of [...new Set(trucks.map(key))]) {
    const mine = trucks.filter((t) => key(t) === k)
    let doc: RoundDoc | null | undefined
    if (exact && f.level === "plant") doc = groups.find((g) => g.key === k)
    else if (exact && f.level === "fleet") doc = f.plant ? groups.find((g) => g.key === `${k}|${f.plant}`) : rows.find((g) => g.level === "fleet" && g.owner_scope === f.owner && g.key === k)
    doc = doc ?? sumDocs(mine, k)
    if (!doc) continue
    const [fl, pl] = k.split("|")
    out.push({ id: k, level: f.level, label: f.level === "fleet" ? fl : pl, fleet: fl, sub: `${doc.trucks} คัน`, doc: { ...doc, fleet: fl } })
  }
  return out
}

/** รวมโม่ใหญ่ / รวมโม่เล็ก for what is on screen: the build's team rows when nothing is filtered, else the sum of the trucks shown. */
export function totalsFor(rows: RoundDoc[], f: Filters): { label: string; ty: "MIXB" | "MIXS"; doc: RoundDoc }[] {
  const filtered = !!(f.fleet || f.plant || f.tones.length || f.q.trim() || (f.size && f.size !== "all"))
  const trucks = filteredTrucks(rows, f).filter((t) => fleetOf(t) !== NO_TARGET)
  return (([["MIXB", "รวมโม่ใหญ่"], ["MIXS", "รวมโม่เล็ก"]] as const).map(([ty, label]) => {
    const doc = filtered
      ? sumDocs(trucks.filter((t) => isSmall(t) === (ty === "MIXS")), ty)
      : rows.find((d) => d.level === "team" && d.owner_scope === f.owner && d.key === ty) ?? null
    return doc && doc.trucks ? { label, ty, doc: { ...doc, truck_type: ty } } : null
  }).filter(Boolean)) as { label: string; ty: "MIXB" | "MIXS"; doc: RoundDoc }[]
}

export const fleetsOf = (rows: RoundDoc[]) =>
  [...new Set(rows.filter((d) => d.level === "truck").map(fleetOf))].sort((a, b) => fleetOrder(a).localeCompare(fleetOrder(b), "th"))

// ── date range (user 6/12/69: "เพิ่มให้เลือก data range ได้") ──
/** one truck-day from analytics.lkb_delivery_daily (the build writes it; the range view only adds these up) */
export type DailyDoc = {
  plate: string; date: string; month: string; day_type: "work" | "repair" | "leave" | "idle" | "recruit" | "none"; work_frac: number
  fleet: string; truck_type?: string | null; plant: string; owner?: "company" | "partner"; truck_no?: string | null
  trips: number; tickets: number; q: number; rev: number; unpriced_trips: number
  tgt_rev_cal: number; tgt_rev_work: number; tgt_q_cal: number; tgt_q_work: number
  /** monthly ÷ 27 on every day the truck is in, worked or not (user 7/12/69: "วันซ่อมนับเป้าด้วย") · absent before the 7/12 rebuild */
  tgt_rev_day?: number; tgt_q_day?: number
}
export const DAILY_FIELDS = ["plate", "date", "month", "day_type", "work_frac", "fleet", "truck_type", "plant", "owner", "truck_no", "trips",
  "tickets", "q", "rev", "unpriced_trips", "tgt_rev_cal", "tgt_rev_work", "tgt_q_cal", "tgt_q_work", "tgt_rev_day", "tgt_q_day"] as const
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// ── one truck's days and tickets (row detail, user 7/12/69: "คลิกแถวแล้วเห็นข้อมูลรายละเอียดจากตั๋วและวันทำงาน") ──
/** a counted ATMS deliver-result row (analytics.lkb_delivery_ticket, written by the build) */
export type TicketLine = { date: string; ldt?: string | null; shipto?: string | null; province?: string | null; service: string; plant: string | null; weight: number | null; amount: number; kind: "trip" | "lump" | "move_fee"; trip: number; q: number; rev: number; unpriced: number }
export type TruckDay = Pick<DailyDoc, "date" | "day_type" | "work_frac" | "plant" | "trips" | "tickets" | "q" | "rev" | "unpriced_trips"> & { status?: string | null; src?: "gpm" | "atms"; fleet?: string | null }
export type TruckDetail = { plate: string; from: string; to: string; days: TruckDay[]; tickets: TicketLine[] }
export const TRUCK_DAY_FIELDS = ["date", "day_type", "work_frac", "plant", "trips", "tickets", "q", "rev", "unpriced_trips", "status", "src", "fleet"] as const
export const TICKET_FIELDS = ["date", "ldt", "service", "plant", "shipto", "province", "weight", "amount", "kind", "trip", "q", "rev", "unpriced"] as const
export const DAY_TYPE_LABEL: Record<DailyDoc["day_type"], string> = { work: "วิ่งงาน", repair: "ซ่อม", leave: "ลา", idle: "ว่าง OP", recruit: "รอสรรหา", none: "ไม่ลงสถานะ" }

/** days of one truck in [from, to], each with its tickets (sorted by date) */
export function truckDays(d: TruckDetail): (TruckDay & { lines: TicketLine[] })[] {
  const by = new Map<string, TicketLine[]>()
  for (const t of d.tickets) by.set(t.date, [...(by.get(t.date) ?? []), t])
  return [...d.days].sort((a, b) => a.date.localeCompare(b.date)).map((x) => ({ ...x, lines: by.get(x.date) ?? [] }))
}

/**
 * วันโอนย้าย (user 7/12/69: "ขึ้นวันโอนย้ายให้ด้วยเป็นสถานะ"): a day the truck ran for another fleet or plant than its own.
 * Any of: ATMS code Aอ / Aอส (รถโอน, รถโอนสาย) · the day's tickets are another fleet than the truck's main fleet · every ticket
 * line that day is from another plant than the status plant. A label on the day only; the day still counts as worked.
 * null = not a transfer day; otherwise where it went ("KPAC · เขาสวนกวาง 2"), or "" when only the code says so.
 */
export function transferOf(d: Pick<TruckDay, "status" | "plant" | "fleet" | "trips"> & { lines: Pick<TicketLine, "plant">[] }, mainFleet?: string | null): string | null {
  const code = (d.status ?? "").trim().split(/\s+/)[0]
  const fleetMoved = !!(d.trips && d.fleet && mainFleet && d.fleet !== mainFleet)
  const plants = [...new Set(d.lines.map((t) => t.plant).filter((x): x is string => !!x))]
  const plantMoved = !!(d.plant && plants.length && plants.every((x) => x.trim() !== d.plant.trim()))
  if (!fleetMoved && !plantMoved && code !== "Aอ" && code !== "Aอส") return null
  return [fleetMoved ? d.fleet : null, plantMoved ? plants.join(", ") : null].filter(Boolean).join(" · ")
}
/** จำนวนครั้งโอนย้าย for the popup's head (user 13/12/69): one transfer day = one time, and where to, most often first */
export function transferSummary(days: Parameters<typeof transferOf>[0][], mainFleet?: string | null): { times: number; to: string[] } {
  const moved = days.map((d) => transferOf(d, mainFleet)).filter((x): x is string => x != null)
  const by = new Map<string, number>()
  for (const x of moved) if (x) by.set(x, (by.get(x) ?? 0) + 1)
  return { times: moved.length, to: [...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)) }
}
export const RANGE_MAX_DAYS = 62

/** days in [from, to] inclusive; NaN when a date is bad */
export const rangeDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400_000) + 1
/** the months a range touches ("2026-11", "2026-12") */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.slice(0, 7).split("-").map(Number)
  const end = to.slice(0, 7)
  for (let i = 0; i < 24; i++) {
    const k = `${y}-${String(m).padStart(2, "0")}`
    out.push(k)
    if (k >= end) break
    m += 1; if (m > 12) { m = 1; y += 1 }
  }
  return out
}

const CAUSES: [keyof Days, string, DailyDoc["day_type"]][] = [["repair", "ซ่อม", "repair"], ["leave", "ลา", "leave"], ["idle", "ว่าง OP", "idle"],
  ["recruit", "รอสรรหา", "recruit"], ["no_status", "ไม่ลงสถานะ", "none"]]
const r2 = (v: number) => Math.round(v * 100) / 100
const ratio = (a: number, t: number) => (t ? a / t : null)

/** the fleet / plant a truck worked most in the range (ties → the latest day), same rule as the build's main_of */
function mainOf(g: DailyDoc[], col: "fleet" | "plant"): string {
  const w = new Map<string, number>()
  for (const d of g) if (d.day_type === "work") w.set(d[col], (w.get(d[col]) ?? 0) + d.work_frac)
  const byDate = [...g].sort((a, b) => b.date.localeCompare(a.date))
  if (w.size) {
    const top = Math.max(...w.values())
    const hit = byDate.find((d) => w.get(d[col]) === top)
    if (hit) return hit[col]
  }
  return byDate[0][col]
}

// ── each fleet up to its own last data day (user 13/12/69: gap 1 approved) ──
// Fleets' tickets don't land on the same day: on 13/12 ASIA stood at 10/12, UMO at 9/12, KPAC had none, while the target ran
// to 11/12 for all of them, so a fleet waiting for tickets read as a fleet behind. A day counts (target, work days the money
// divides by) only once that fleet's tickets have reached it.
/** month → fleet → last ticket day, only for months whose tickets are still coming in; a fleet missing from it has no ticket yet */
export type Lag = Record<string, Record<string, string>>
export function lagOf(metas: Meta[]): Lag {
  const out: Lag = {}
  for (const m of metas) {
    const ready = m.rounds?.find((r) => r.round === "r4")?.ready
    const until = m.fleet_ticket_until
    if (ready && until && Object.keys(until).length && m.built_at.slice(0, 10) < ready) out[m._id] = until
  }
  return out
}
/** has this fleet's data reached this day? Months past their ready date, and trucks with no fleet, always have */
export function arrived(lag: Lag | undefined, fleet: string | null | undefined, date: string): boolean {
  const u = lag?.[date.slice(0, 7)]
  if (!u || !fleet || fleet === NO_TARGET || fleet === NO_TARGET_IN) return true
  return !!u[fleet] && date <= u[fleet]
}
type Counts = (d: Pick<DailyDoc, "fleet" | "date" | "tickets">) => boolean
/** a day that has a ticket counts whatever the fleet's date says, so no ticket is ever left out of the sums */
export const countsDay = (lag: Lag): Counts => (d) => d.tickets > 0 || arrived(lag, d.fleet, d.date)

/** truck rows of a round: target and money work days added up again over the days that count; rows with every day in are untouched */
export function settleRounds(rows: RoundDoc[], daily: DailyDoc[], lag: Lag): RoundDoc[] {
  if (!Object.keys(lag).length) return rows
  const counts = countsDay(lag), by = new Map<string, DailyDoc[]>()
  for (const d of daily) (by.get(d.plate) ?? by.set(d.plate, []).get(d.plate)!).push(d)
  return rows.map((t) => {
    if (t.level !== "truck") return t
    const g = (by.get(t.plate ?? t.key) ?? []).filter((d) => d.date >= t.start && d.date <= t.data_until)
    const keep = g.filter(counts)
    if (keep.length === g.length) return t
    const sum = (k: keyof DailyDoc) => keep.reduce((s, d) => s + (Number(d[k]) || 0), 0)
    const trw = sum("tgt_rev_work"), tqw = sum("tgt_q_work"), hasDay = keep.some((d) => d.tgt_rev_day != null)
    const tr = hasDay ? sum("tgt_rev_day") : trw, tq = hasDay ? sum("tgt_q_day") : tqw
    return { ...t, target_days: keep.length, target_work: r2(sum("work_frac")), no_ticket: !keep.length || undefined,
      target: { rev_round: r2(tr), q_round: r2(tq), rev_work: r2(trw), q_work: r2(tqw) },
      pct: { rev_cum: ratio(t.actual.rev, tr), q_cum: ratio(t.actual.q, tq), rev_day: ratio(t.actual.rev, trw), q_day: ratio(t.actual.q, tqw) } }
  })
}

export type MissingStatus = { fleet: string; date: string; trucks: number }
/**
 * The newest days of a fleet where most trucks have no status: the status has not been sent in yet, so those trucks' days are
 * left out instead of read as days lost (12/12: 163 of 167 ASIA trucks). Earlier blanks stay, they are real "ไม่ลงสถานะ".
 */
export function dropMissingStatus<T extends Pick<DailyDoc, "fleet" | "date" | "day_type">>(daily: T[], lag: Lag): { daily: T[]; missing: MissingStatus[] } {
  const n = new Map<string, Map<string, [number, number]>>()
  for (const d of daily) {
    const f = n.get(d.fleet) ?? n.set(d.fleet, new Map()).get(d.fleet)!
    const c = f.get(d.date) ?? f.set(d.date, [0, 0]).get(d.date)!
    c[1]++; if (d.day_type === "none") c[0]++
  }
  const missing: MissingStatus[] = []
  for (const [fleet, days] of n) for (const date of [...days.keys()].sort().reverse()) {
    const [none, all] = days.get(date)!
    if (!lag[date.slice(0, 7)] || none * 2 <= all) break
    missing.push({ fleet, date, trucks: none })
  }
  const out = new Set(missing.map((m) => `${m.fleet}|${m.date}`))
  return { daily: out.size ? daily.filter((d) => d.day_type !== "none" || !out.has(`${d.fleet}|${d.date}`)) : daily, missing }
}

/** Truck rows for any date range, added up the same way the build sums a round (summarise in build_lkb_delivery.py). */
export function rangeTrucks(daily: DailyDoc[], from: string, to: string, moneyUntil?: string, counts: Counts = () => true): RoundDoc[] {
  const by = new Map<string, DailyDoc[]>()
  for (const d of daily) if (d.date >= from && d.date <= to) (by.get(d.plate) ?? by.set(d.plate, []).get(d.plate)!).push(d)
  // day status runs to the last daily row; revenue / Q / trips and their target stop at the last ticket day (user 7/12/69)
  const statusUntil = daily.reduce((m, d) => (d.date <= to && d.date > m ? d.date : m), from)
  const cut = moneyUntil && moneyUntil < statusUntil ? moneyUntil : statusUntil
  const until = cut < from ? from : cut
  const out: RoundDoc[] = []
  for (const [plate, g] of by) {
    const n = (k: DailyDoc["day_type"]) => g.filter((d) => d.day_type === k).length
    const gm = g.filter((d) => d.date <= cut && counts(d))
    const waiting = !gm.length && g.some((d) => d.date <= cut)
    const sum = (k: keyof DailyDoc, x: DailyDoc[] = gm) => x.reduce((s, d) => s + (Number(d[k]) || 0), 0)
    const work = sum("work_frac", g), lost = g.length - work
    const days: Days = { work: r2(work), lost: r2(lost), repair: n("repair"), leave: n("leave"), idle: n("idle"), recruit: n("recruit"), no_status: n("none") }
    const cause = CAUSES.reduce((a, c) => (days[c[0]] > days[a[0]] ? c : a))
    // round target = monthly ÷ 27 × every day in the range, repair days too (user 7/12/69), same as the build job
    const rev = sum("rev"), q = sum("q"), trw = sum("tgt_rev_work"), tqw = sum("tgt_q_work")
    const hasDay = gm.some((d) => d.tgt_rev_day != null)
    const tr = hasDay ? sum("tgt_rev_day") : trw, tq = hasDay ? sum("tgt_q_day") : tqw
    const types = g.map((d) => d.truck_type).filter(Boolean) as string[]
    out.push({
      _id: `range|${from}|${to}|${plate}`, month: to.slice(0, 7), round: "r4", level: "truck", owner_scope: "all", key: plate,
      start: from, end: to, data_until: until, status_until: statusUntil, complete: until >= to, plate, truck_no: g[0].truck_no ?? null, owner: g[0].owner ?? "company",
      fleet: mainOf(g, "fleet"), plant: mainOf(g, "plant"),
      truck_type: types.length ? types.sort((a, b) => types.filter((x) => x === b).length - types.filter((x) => x === a).length)[0] : null,
      trucks: 1, no_ticket: waiting || undefined, cal_days: g.length, target_days: gm.length, target_work: r2(sum("work_frac")), days,
      actual: { rev: r2(rev), q: r2(q), trips: sum("trips"), tickets: sum("tickets"), unpriced_trips: sum("unpriced_trips") },
      target: { rev_round: r2(tr), q_round: r2(tq), rev_work: r2(trw), q_work: r2(tqw) },
      pct: { rev_cum: ratio(rev, tr), q_cum: ratio(q, tq), rev_day: ratio(rev, trw), q_day: ratio(q, tqw) },
      main_cause: lost >= 0.5 && days[cause[0]] > 0 ? cause[1] : null,
      seq: Array.from({ length: Math.max(rangeDays(from, statusUntil), 0) }, (_, i) => {
        const d = new Date(Date.parse(from) + i * 86400_000).toISOString().slice(0, 10)
        return SEQ_CODE[g.find((x) => x.date === d)?.day_type ?? ""] ?? "-"
      }).join(""),
    })
  }
  return out
}

// ── trucks by status per day (user 6/12/69: "LineChart จำนวนรถวิ่งงาน แยกเป็นสถานะ รายวัน และเฉลี่ย") ──
const SEQ_CODE: Record<string, string> = { work: "W", repair: "R", leave: "L", idle: "I", recruit: "S", none: "N" }
export const STATUS_LINES = [
  { k: "W", label: "วิ่งงาน", color: "#3e63dd" }, { k: "R", label: "ซ่อม", color: "#e5484d" }, { k: "L", label: "ลา", color: "#f76b15" },
  { k: "I", label: "ว่าง OP", color: "#8e4ec6" }, { k: "S", label: "รอสรรหา", color: "#12a594" }, { k: "N", label: "ไม่ลงสถานะ", color: "#8b8d98" },
] as const
export type StatusPoint = { date: string } & Record<string, number>

/** trucks per status per day for the trucks on screen, plus each status's average per day */
export function statusSeries(trucks: RoundDoc[], start: string): { points: StatusPoint[]; avg: Record<string, number> } {
  const n = Math.max(0, ...trucks.map((t) => t.seq?.length ?? 0))
  const points: StatusPoint[] = Array.from({ length: n }, (_, i) => {
    const p = { date: new Date(Date.parse(start) + i * 86400_000).toISOString().slice(0, 10) } as StatusPoint
    for (const s of STATUS_LINES) p[s.k] = 0
    return p
  })
  for (const t of trucks) [...(t.seq ?? "")].forEach((c, i) => { if (c in points[i]) points[i][c] += 1 })
  const avg = Object.fromEntries(STATUS_LINES.map((s) => [s.k, n ? points.reduce((a, p) => a + p[s.k], 0) / n : 0]))
  return { points, avg }
}

// ── trucks above / at / below target (user 6/12/69) — "at" = 100–105%, so "below" (< 100%) matches the table's ▼ + ◆ ──
export const TARGET_MIX = [
  { k: "over", label: "เกินเป้า", hint: "มากกว่า 105%", color: "#30a46c" },
  { k: "at", label: "ถึงเป้า", hint: "100–105%", color: "#3e63dd" },
  { k: "under", label: "ต่ำกว่าเป้า", hint: "ต่ำกว่า 100%", color: "#e5484d" },
] as const
export type MixKey = (typeof TARGET_MIX)[number]["k"]
/** each group split by the truck's main day status ("แยกสถานะ"): วิ่งครบ = lost under half a day, else its main cause */
export const MIX_CAUSES = ["วิ่งครบ", "ซ่อม", "ลา", "ว่าง OP", "รอสรรหา", "ไม่ลงสถานะ"] as const
// working-day target (user 6/12/69): 27 days a month as in the MM deck, counted day by day up to the data day of the round
// ("ทำเทียบรายวัน ขึ้นอยู่กับวันปัจจุบัน และรอบ") — e.g. 1–15 Nov → 27 × 15/30 = 13.5 days
export const WORK_DAYS_TARGET = 27
const monthDays = (ym: string) => { const [y, m] = ym.split("-").map(Number); return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30 }
type WorkDayDoc = Pick<RoundDoc, "cal_days" | "month"> & Partial<Pick<RoundDoc, "start" | "end" | "data_until" | "status_until">>
export function workDayTarget(d: WorkDayDoc): number {
  const single = (WORK_DAYS_TARGET * Math.min(d.cal_days, monthDays(d.month))) / monthDays(d.month)
  // a range over two months: 27 a month for each month's share of the days covered, so 1/11–31/12 is 54, not 27
  let last = d.status_until ?? d.data_until ?? d.end
  if (last && d.end && last > d.end) last = d.end
  if (!d.start || !last || last < d.start || d.start.slice(0, 7) === last.slice(0, 7)) return single
  const span = rangeDays(d.start, last)
  const months = Object.values(monthShares(d.start, last)).reduce((s, v) => s + v, 0)
  return WORK_DAYS_TARGET * months * Math.min(d.cal_days / span, 1)
}
export type MixMetric = "rev" | "q" | "days"
/** % of target per truck for each metric; null = no target for this truck (โม่เล็ก / UMO have no Q target) */
const mixPct = (t: RoundDoc, m: MixMetric): number | null => {
  if (m === "rev") return t.target.rev_round ? t.pct.rev_cum ?? null : null
  if (m === "q") return !noQTruck(t) && t.target.q_round > 0 ? t.pct.q_cum ?? (t.actual.q / t.target.q_round) : null
  const target = workDayTarget(t)
  return target > 0 ? (t.days.work ?? 0) / target : null
}
export function targetMix(trucks: RoundDoc[], metric: MixMetric = "rev"): { counts: Record<MixKey, number>; noTarget: number; byCause: Record<MixKey, Record<string, number>> } {
  const counts: Record<MixKey, number> = { over: 0, at: 0, under: 0 }
  const byCause = Object.fromEntries(TARGET_MIX.map((m) => [m.k, Object.fromEntries(MIX_CAUSES.map((c) => [c, 0]))])) as Record<MixKey, Record<string, number>>
  let noTarget = 0
  for (const t of trucks) {
    const p = mixPct(t, metric)
    if (p == null) { noTarget++; continue }
    const v = Math.round(p * 1000) / 1000 // same rounding as the % shown (one decimal)
    const k: MixKey = metric === "days" ? (v >= 1 ? "at" : "under") : v > 1.05 ? "over" : v >= PCT_GOOD ? "at" : "under"
    counts[k]++
    const c = t.main_cause ?? "วิ่งครบ"
    byCause[k][c] = (byCause[k][c] ?? 0) + 1
  }
  return { counts, noTarget, byCause }
}

// ── trucks by % of target, in ranges (user 6/12/69: "แสดงเป็นช่วงคันที่ ผ่านและไม่ผ่าน") ──
// target is the round's target counted up to the data day (rev_round / q_round = monthly ÷ 27 × every day in the period; days via workDayTarget).
// ผ่าน = ≥ 100% for every metric (user 7/12/69: "ทุกอย่างผ่านเมื่อเกิน 100%"; รายได้ / คิว were 95%)
export type Band = { k: string; label: string; pass: boolean; color: string; count: number; byCause: Record<string, number> }
export const passLine = (m: MixMetric) => (m === "days" ? 1 : PCT_GOOD)
// Ranges are labelled in real units (user 6/12/69: "ไม่ใช้เป็น % แต่เป็นตัวเลข"): บาท / คิว / วัน at the average target of the
// trucks with a target. Each truck is still judged against its own target; when targets in view differ by more than 5%
// (e.g. ML + MS together) the labels are approximate: `exact` = false and the card marks the target "~".
export type BandsResult = { bands: Band[]; pass: number; fail: number; noTarget: number; target: number | null; passAt: number | null; exact: boolean; unit: string }
const targetOf = (x: RoundDoc, m: MixMetric) => (m === "rev" ? x.target.rev_round : m === "q" ? x.target.q_round : workDayTarget(x))
export function targetBands(trucks: RoundDoc[], metric: MixMetric): BandsResult {
  const t = passLine(metric)
  const edges = [-Infinity, 0.5, 0.8, t, 1.0500001]
  const colors = ["#e5484d", "#ec7a7d", "#f3abad", "#3e63dd", "#30a46c"]
  const keys = ["lt50", "50", "80", "at", "over"]
  const bands: Band[] = keys.map((k, i) => ({ k, label: "", pass: i >= 3, color: colors[i], count: 0, byCause: {} }))
  let noTarget = 0
  const tg: number[] = []
  for (const x of trucks) {
    const p = mixPct(x, metric)
    if (p == null) { noTarget++; continue }
    tg.push(targetOf(x, metric))
    const v = Math.round(p * 1000) / 1000 // same rounding as the % shown (one decimal)
    let i = edges.length - 1
    while (i > 0 && v < edges[i]) i--
    const c = x.main_cause ?? "วิ่งครบ"
    bands[i].count++
    bands[i].byCause[c] = (bands[i].byCause[c] ?? 0) + 1
  }
  const T = tg.length ? tg.reduce((s, v) => s + v, 0) / tg.length : null
  const exact = !tg.length || (Math.max(...tg) - Math.min(...tg)) / Math.max(...tg) <= 0.05
  if (T) {
    if (metric === "days") {
      // work days can be partial (A75 = 0.75), so ranges are real numbers too: whole when the edge is whole, else one decimal
      const f = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1))
      bands.forEach((b, i) => {
        b.label = (i === 0 ? `< ${f(edges[1] * T)}` : i === bands.length - 1 ? `> ${f(1.05 * T)}` : `${f(edges[i] * T)}–${f(edges[i + 1] * T)}`)
      })
    } else {
      const f = (v: number) => (metric === "rev" ? (v >= 1000 ? `${Math.round(v / 1000)}k` : fmtNum(v)) : fmtNum(Math.round(v)))
      bands.forEach((b, i) => {
        b.label = (i === 0 ? `< ${f(edges[1] * T)}` : i === bands.length - 1 ? `> ${f(1.05 * T)}` : `${f(edges[i] * T)}–${f(edges[i + 1] * T)}`)
      })
    }
  }
  const pass = bands.filter((b) => b.pass).reduce((s, b) => s + b.count, 0)
  const fail = bands.filter((b) => !b.pass).reduce((s, b) => s + b.count, 0)
  const passAt = T == null ? null : t * T
  return { bands, pass, fail, noTarget, target: T, passAt, exact, unit: metric === "rev" ? "บาท" : metric === "q" ? "คิว" : "วัน" }
}

// ── per truck per working day (user 6/12/69: "รายได้ ต่อคัน ต่อวัน คิวต่อคันต่อวัน และ เที่ยวต่อคันต่อวัน") ──
// Σ actual ÷ Σ working days (W) of the trucks on screen; target the same way from the working-day target (rev_work / q_work),
// trips against TRIPS_PER_DAY. Q leaves out trucks with no Q (โม่เล็ก / UMO), like the Q gauge.
export type PerDay = { k: "rev" | "q" | "trips"; label: string; unit: string; value: number | null; target: number | null; days: number; trucks: number }
export function perTruckDay(trucks: RoundDoc[]): PerDay[] {
  const acc = { rev: [0, 0, 0, 0], q: [0, 0, 0, 0], trips: [0, 0, 0, 0] } // actual, target, work days, trucks
  for (const t of trucks) {
    const w = moneyWork(t)
    if (w <= 0) continue
    acc.rev[0] += t.actual.rev; acc.rev[1] += t.target.rev_work; acc.rev[2] += w; acc.rev[3]++
    if (!noQTruck(t)) { acc.q[0] += t.actual.q; acc.q[1] += t.target.q_work; acc.q[2] += w; acc.q[3]++ }
    acc.trips[0] += t.actual.trips; acc.trips[1] += w * TRIPS_PER_DAY; acc.trips[2] += w; acc.trips[3]++
  }
  const mk = (k: PerDay["k"], label: string, unit: string) => {
    const [a, tg, d, n] = acc[k]
    return { k, label, unit, value: d ? a / d : null, target: d && tg ? tg / d : null, days: d, trucks: n }
  }
  return [mk("rev", "รายได้", "บาท"), mk("q", "คิว", "คิว"), mk("trips", "เที่ยว", "เที่ยว")]
}

// ── fleet overview split ML / MS (user 6/12/69: "ภาพรวมรายฟลีท แยกประเภทรถ ML MS") ──
// one row per fleet inside each size, then the size total. % = Σ actual ÷ Σ round target (calendar days to the data day),
// per day = per working day, ผ่าน = trucks that pass the same rules as the target card (targetBands).
export type FleetRow = {
  fleet: string; trucks: number
  rev: number; revT: number; q: number; qT: number; qTrucks: number
  workDays: number; moneyDays: number; trips: number; tripT: number; workT: number; unpriced: number // trips whose ticket has no price yet (revenue 0 until it does)
  pass: { rev: [number, number]; q: [number, number]; days: [number, number]; trips: [number, number] } // [ผ่าน, คันที่มีเป้า]
  plants?: FleetRow[] // the fleet split by plant, same columns (user 7/12/69: "สามารถดูรายแพล้นท์ได้")
  /** truck·days not worked, by cause: what the per-fleet reading names (user 13/12/69: "วิเคราะห์เป็นรายฟลีท") */
  lost?: { repair: number; leave: number; idle: number; recruit: number; no_status: number }
  /** trucks the status says ran 3+ days with not one ticket (user 13/12/69, บางหญ้าแพรก: "เช็คตั๋วหน่อย · ข้อมูลไม่จริง"):
   *  their days must not drag trips-a-day down, and they are named so someone can chase the tickets */
  silent?: { days: number; names: string[] }
  /** working days of the trucks whose Q counts, without the silent ones: what Q a truck a day divides by */
  qDays?: number
  /** trucks whose fleet has no ticket yet: in the truck count, out of every target */
  noTicket?: number
  /** truck·days with a status in the period */
  calDays?: number
}
const SILENT_DAYS = 3
export type FleetGroup = { size: "ML" | "MS"; label: string; rows: FleetRow[]; total: FleetRow }
function fleetRow(fleet: string, ts: RoundDoc[]): FleetRow {
  const r: FleetRow = { fleet, trucks: ts.length, rev: 0, revT: 0, q: 0, qT: 0, qTrucks: 0, workDays: 0, moneyDays: 0, trips: 0, tripT: 0, workT: 0, unpriced: 0, pass: { rev: [0, 0], q: [0, 0], days: [0, 0], trips: [0, 0] } }
  const lost = { repair: 0, leave: 0, idle: 0, recruit: 0, no_status: 0 }
  r.lost = lost
  const silent = { days: 0, names: [] as string[] }
  r.silent = silent
  r.qDays = 0
  r.noTicket = 0; r.calDays = 0
  for (const t of ts) {
    if (t.no_ticket) r.noTicket++
    r.calDays += t.cal_days ?? 0
    const noTicket = !t.actual.trips && moneyWork(t) >= SILENT_DAYS
    if (!noTicket && !noQTruck(t)) r.qDays += moneyWork(t)
    if (noTicket) { silent.days += moneyWork(t); silent.names.push(t.truck_no || t.plate || "?") }
    for (const k of Object.keys(lost) as (keyof typeof lost)[]) lost[k] += t.days[k] ?? 0
    r.rev += t.actual.rev; r.revT += t.target.rev_round
    if (!noQTruck(t)) { r.q += t.actual.q; r.qT += t.target.q_round; r.qTrucks++ }
    r.workDays += t.days.work ?? 0; r.moneyDays += moneyWork(t); r.trips += t.actual.trips; r.unpriced += t.actual.unpriced_trips ?? 0
    // the four targets side by side (user 10/12/69): trips against 4 a day × days in the period, work days against the work-day target
    r.tripT += tripTarget(t); r.workT += workDayTarget(t)
    const tp = tripPct(t)
    if (tp != null) { r.pass.trips[1]++; if (Math.round(tp * 1000) / 1000 >= 1) r.pass.trips[0]++ }
    for (const m of ["rev", "q", "days"] as const) {
      const p = mixPct(t, m)
      if (p == null) continue
      r.pass[m][1]++
      if (Math.round(p * 1000) / 1000 >= passLine(m)) r.pass[m][0]++
    }
  }
  return r
}
function plantRows(ts: RoundDoc[]): FleetRow[] {
  const by = new Map<string, RoundDoc[]>()
  for (const t of ts) { const k = t.plant || "ไม่ระบุแพล้นท์"; by.set(k, [...(by.get(k) ?? []), t]) }
  return [...by].map(([pl, g]) => fleetRow(pl, g)).sort((a, b) => b.trucks - a.trucks || a.fleet.localeCompare(b.fleet, "th"))
}
export function fleetOverview(trucks: RoundDoc[]): FleetGroup[] {
  return (([["ML", "โม่ใหญ่ (ML)"], ["MS", "โม่เล็ก (MS)"]] as const).map(([size, label]) => {
    const ts = trucks.filter((t) => isSmall(t) === (size === "MS"))
    if (!ts.length) return null
    const by = new Map<string, RoundDoc[]>()
    for (const t of ts) { const k = t.fleet ?? NO_TARGET; by.set(k, [...(by.get(k) ?? []), t]) }
    const rows = [...by].map(([fl, g]) => ({ ...fleetRow(fl, g), plants: plantRows(g) }))
      .sort((a, b) => (a.fleet === NO_TARGET ? 1 : 0) - (b.fleet === NO_TARGET ? 1 : 0) || b.trucks - a.trucks)
    return { size, label, rows, total: fleetRow(`รวม ${size}`, ts) }
  }).filter(Boolean)) as FleetGroup[]
}

// ── status strip (user 6/12/69: การ์ดสถานะ 5 ช่อง; เทียบเดือนก่อนตัดออกตามที่สั่ง) ──
export const MIX_STRIP = [
  { k: "run", label: "วิ่งงาน", codes: ["W"] },
  { k: "repair", label: "ซ่อม", codes: ["R"] },
  { k: "recruit", label: "รอสรรหา", codes: ["S"] },
  { k: "leave", label: "ลา", codes: ["L"] },
  { k: "other", label: "อื่นๆ", codes: ["I", "N"], hint: "ว่าง OP + ไม่ลงสถานะ" },
] as const
export type StripCell = { k: string; label: string; trucks: number; share: number }
/** average trucks a day in each status and its share of all trucks with a status that day (from the truck rows' letters) */
export function statusStrip(trucks: RoundDoc[]): { cells: StripCell[]; total: number } | null {
  const days = Math.max(0, ...trucks.map((t) => t.seq?.length ?? 0))
  if (!days) return null
  const n: Record<string, number> = {}
  for (const t of trucks) for (const c of t.seq ?? "") n[c] = (n[c] ?? 0) + 1
  const sum = MIX_STRIP.reduce((s, m) => s + m.codes.reduce((a, c) => a + (n[c] ?? 0), 0), 0)
  const cells = MIX_STRIP.map((m) => {
    const v = m.codes.reduce((a, c) => a + (n[c] ?? 0), 0)
    return { k: m.k, label: m.label, trucks: v / days, share: sum ? v / sum : 0 }
  })
  return { cells, total: sum / days }
}

// ── target / actual gauges (user 6/12/69: "เพิ่มภาพรวม Target/Actual ใช้เป็น chart เกจวัด") ──
/** Q isn't counted for โม่เล็ก and UMO (UMO is paid per trip) — same rule as the table */
export const noQTruck = (d: Pick<RoundDoc, "truck_type" | "fleet">) => isSmall(d) || d.fleet === "UMO"
export type GaugeSum = { target: number; actual: number; trucks: number }
/** revenue and Q totals over the trucks on screen; only trucks with a target count, so % = actual ÷ target is fair */
export function gaugeTotals(trucks: RoundDoc[]): { rev: GaugeSum; q: GaugeSum } {
  const rev = { target: 0, actual: 0, trucks: 0 }, q = { target: 0, actual: 0, trucks: 0 }
  for (const t of trucks) {
    if (t.target.rev_round > 0) { rev.target += t.target.rev_round; rev.actual += t.actual.rev; rev.trucks++ }
    if (!noQTruck(t) && t.target.q_round > 0) { q.target += t.target.q_round; q.actual += t.actual.q; q.trucks++ }
  }
  return { rev, q }
}

/**
 * Round docs built before the build wrote `seq` (user 6/12/69: "ต้องเพิ่มข้อมูล Truck Avail ด้วย"): rebuild each truck's
 * letters from the daily docs, start → min(end, data_until), the same rule as the build's day_seq. Trucks that have one keep it.
 */
export function fillSeq(rows: RoundDoc[], daily: Pick<DailyDoc, "plate" | "date" | "day_type">[]): RoundDoc[] {
  if (!rows.some((d) => d.level === "truck" && d.seq == null)) return rows
  const by = new Map<string, Map<string, string>>()
  for (const d of daily) (by.get(d.plate) ?? by.set(d.plate, new Map()).get(d.plate)!).set(d.date, d.day_type)
  return rows.map((t) => {
    if (t.level !== "truck" || t.seq != null || !t.plate) return t
    const last = t.status_until ?? t.data_until
    const until = last && last < t.end ? last : t.end
    const days = by.get(t.plate)
    const n = Math.max(rangeDays(t.start, until), 0)
    const seq = Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.parse(t.start) + i * 86400_000).toISOString().slice(0, 10)
      return SEQ_CODE[days?.get(d) ?? ""] ?? "-"
    }).join("")
    return { ...t, seq }
  })
}

/**
 * Round docs built while status ran past the last ticket day: cut every row's days at data_until, the day the filter
 * shows (user 7/12/69: "filter ทั้งหน้า อิงตามนี้ ถ้าถึงวันที่ 3 … สถานะวันทำงานและทุกอย่างก็ถึงวันที่ 3").
 * Truck rows recount their days from the daily docs; fleet / plant / team rows add up their trucks again
 * (each truck's main fleet / plant / type, same as the build). Rows already cut come back unchanged.
 */
export function cutStatus(rows: RoundDoc[], daily: Pick<DailyDoc, "plate" | "date" | "day_type" | "work_frac">[]): RoundDoc[] {
  const past = (d: RoundDoc) => !!d.status_until && !!d.data_until && d.status_until > d.data_until
  if (!rows.some(past)) return rows
  const by = new Map<string, Pick<DailyDoc, "date" | "day_type" | "work_frac">[]>()
  for (const d of daily) (by.get(d.plate) ?? by.set(d.plate, []).get(d.plate)!).push(d)
  const tally = (g: Pick<DailyDoc, "day_type" | "work_frac">[]) => {
    const n = (k: DailyDoc["day_type"]) => g.filter((d) => d.day_type === k).length
    const work = g.reduce((s, d) => s + (Number(d.work_frac) || 0), 0)
    return { cal: g.length, days: { work: r2(work), lost: r2(g.length - work), repair: n("repair"), leave: n("leave"), idle: n("idle"), recruit: n("recruit"), no_status: n("none") } as Days }
  }
  const cause = (days: Days) => {
    const c = CAUSES.reduce((a, x) => (days[x[0]] > days[a[0]] ? x : a))
    return days.lost >= 0.5 && days[c[0]] > 0 ? c[1] : null
  }
  const trucks: RoundDoc[] = []
  const out: RoundDoc[] = []
  for (const d of rows) {
    if (d.level !== "truck" || !past(d)) { if (d.level === "truck") trucks.push(d); out.push(d); continue }
    const cut = d.data_until!
    const g = (by.get(d.plate ?? d.key) ?? []).filter((x) => x.date >= d.start && x.date <= cut)
    if (!g.length) continue // only had days after the cut
    const { cal, days } = tally(g)
    const t = { ...d, status_until: cut, cal_days: cal, days, main_cause: cause(days), seq: d.seq?.slice(0, Math.max(rangeDays(d.start, cut), 0)) }
    trucks.push(t)
    out.push(t)
  }
  return out.map((d) => {
    if (d.level === "truck" || !past(d)) return d
    const mine = trucks.filter((t) => t.start === d.start && (d.owner_scope === "all" || t.owner === d.owner_scope) && (
      d.level === "fleet" ? t.fleet === d.key : d.level === "plant" ? `${t.fleet}|${t.plant}` === d.key : (t.truck_type || "อื่น") === d.key))
    if (!mine.length) return d // members not on screen (another owner scope): leave the build's numbers
    const days = Object.fromEntries(Object.keys(d.days).map((k) => [k, r2(mine.reduce((s, t) => s + (t.days[k as keyof Days] ?? 0), 0))])) as Days
    return { ...d, status_until: d.data_until, trucks: mine.length, cal_days: mine.reduce((s, t) => s + t.cal_days, 0), days, main_cause: cause(days) }
  })
}

// ── trip target (user 6/12/69: "เพิ่มเป้า เที่ยวงาน วันละ 4 เที่ยว") — per working day, so repair / leave days don't count ──
export const TRIPS_PER_DAY = 4
// trips target = 4 a day × every day in the period, like revenue and Q (user 7/12/69: "คิว และเที่ยวงานคิดตามนี้")
/** work days the revenue / Q / trips divide by: up to the last ticket day (status days after it have no tickets yet) */
export const moneyWork = (d: Pick<RoundDoc, "days" | "target_work">) => d.target_work ?? d.days.work ?? 0
export const tripTarget = (d: Pick<RoundDoc, "cal_days" | "target_days">) => (d.target_days ?? d.cal_days ?? 0) * TRIPS_PER_DAY
export const tripPct = (d: Pick<RoundDoc, "cal_days" | "target_days" | "actual">) => { const t = tripTarget(d); return t > 0 ? d.actual.trips / t : null }


// ── overall target from the budget sheet (user 6/12/69: "ตัวเลขต้องโชว์ อิงจาก target ตรงนี้เป็นหลักเสมอ") ──
const daysInMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() }
/** share of each month a period covers: 1–31 Oct → {2026-10: 1}; 1–3 Dec → {2026-12: 3/31} */
export function monthShares(from: string, to: string, has: (date: string) => boolean = () => true): Record<string, number> {
  const out: Record<string, number> = {}
  if (to < from) return out
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400_000) {
    const day = new Date(t).toISOString().slice(0, 10), ym = day.slice(0, 7)
    if (!has(day)) continue
    out[ym] = (out[ym] ?? 0) + 1
  }
  for (const ym in out) out[ym] = out[ym] === daysInMonth(ym) ? 1 : out[ym] / daysInMonth(ym)
  return out
}
export type BudgetGauge = GaugeSum & { budgetTrucks: number }
/**
 * Revenue and Q target for a period, from the sheet's row totals pro-rated by days, for the Fleet / ML·MS chosen.
 * Q: Mixer L rows except UMO (paid per trip), Q per truck × trucks. Actual = every truck in the same scope, with or
 * without its own target, so it matches the monthly deck (ม.ค.–ส.ค. checked to within 0.1 point).
 * null when a filter the sheet can't split is on (บริษัท/ร่วม, แพล้นท์, ▼◆●, search) — the page then falls back to per-truck targets.
 */
export function budgetGauge(budget: BudgetRow[], trucks: RoundDoc[], period: { from: string; to: string }, f: Filters, lag?: Lag): { rev: BudgetGauge; q: BudgetGauge } | null {
  if (!budget.length || f.owner !== "all" || f.plant || f.tones.length || f.q.trim()) return null
  const sz = f.size ?? "all"
  const inScope = (fleet: string, type: string) => (!f.fleet || fleet === f.fleet) && (sz === "all" || (type === "MIXS") === (sz === "MS"))
  const share = monthShares(period.from, period.to)
  const rows = budget.filter((b) => share[b.month] && inScope(b.fleet, b.truck_type))
  if (!rows.length) return null
  const rev = { target: 0, actual: 0, trucks: 0, budgetTrucks: 0 }, q = { target: 0, actual: 0, trucks: 0, budgetTrucks: 0 }
  // the sheet's target runs to each fleet's own last ticket day, as the truck targets do; a row whose fleet has no truck on
  // screen can't be told late from missing, so it keeps the whole period
  const known = new Set(trucks.map((t) => t.fleet))
  const fleetShare = new Map<string, Record<string, number>>()
  const shareOf = (fleet: string) => {
    if (!lag || !Object.keys(lag).length || !known.has(fleet)) return share
    return fleetShare.get(fleet) ?? fleetShare.set(fleet, monthShares(period.from, period.to, (d) => arrived(lag, fleet, d))).get(fleet)!
  }
  const months = Object.keys(share).filter((m) => rows.some((b) => b.month === m))
  const last = months.sort().at(-1)
  for (const b of rows) {
    const part = shareOf(b.fleet)[b.month] ?? 0
    rev.target += b.rev_total * part
    if (b.month === last) rev.budgetTrucks += b.trucks
    if (b.truck_type === "MIXB" && b.fleet !== "UMO" && b.q_per_truck) {
      q.target += b.q_per_truck * b.trucks * part
      if (b.month === last) q.budgetTrucks += b.trucks
    }
  }
  for (const t of trucks) {
    const type = isSmall(t) ? "MIXS" : "MIXB"
    if (!inScope(t.fleet ?? "", type)) continue
    rev.actual += t.actual.rev; rev.trucks++
    if (!noQTruck(t)) { q.actual += t.actual.q; q.trucks++ }
  }
  return { rev, q }
}

/** which kind of ซ่อม an ATMS code is: B has no regular driver, BA has one waiting (user 14/12/69: "มีการแยกสถานะ B/BA") */
export type RepairKind = "B" | "BA" | "RO"
export const repairKind = (status: string | null | undefined): RepairKind => {
  const c = (status ?? "").trim().split(/\s+/)[0]
  return c === "B" || c === "BA" ? c : "RO"
}
export type RepairDay = { plate: string; date: string; status?: string | null }
/** writes `rep` on the truck rows from the repair days; done last, so it always lines up with the `seq` on screen */
export function withRepair(rows: RoundDoc[], days: RepairDay[]): RoundDoc[] {
  const by = new Map<string, Map<string, string>>()
  for (const d of days) (by.get(d.plate) ?? by.set(d.plate, new Map()).get(d.plate)!).set(d.date, { B: "B", BA: "A", RO: "O" }[repairKind(d.status)])
  return rows.map((t) => {
    if (t.level !== "truck" || !t.plate || !t.seq?.includes("R")) return t
    const mine = by.get(t.plate), from = Date.parse(t.start)
    return { ...t, rep: [...t.seq].map((c, i) => (c === "R" ? mine?.get(new Date(from + i * 86400_000).toISOString().slice(0, 10)) ?? "O" : "-")).join("") }
  })
}
