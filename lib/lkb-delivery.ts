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
  /** daily revenue and calendar-day target from day 1 of the round (row sparkline) */
  spark?: { rev: number[]; tgt: number[] }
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
  warnings?: Record<string, number>
  stale_reason?: string
  dev_fixture?: string
  trucks: number
}
export type Scorecard = { month: string; round: Round; owner: OwnerScope; meta: Meta | null; rows: RoundDoc[] }

/** Only these keys leave the API (no GPM / EBIT / profit ever reaches a staff page or the Excel file). */
const ALLOWED = new Set(["_id", "month", "round", "level", "owner_scope", "key", "start", "end", "data_until", "complete", "plate", "truck_no",
  "owner", "fleet", "plant", "truck_type", "trucks", "cal_days", "days", "actual", "target", "pct", "main_cause", "closed_at", "closed_by",
  "revised_after_close", "spark"])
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
  const sp = docs.every((d) => d.spark && d.spark.rev.length === docs[0].spark!.rev.length)
    ? { rev: docs[0].spark!.rev.map((_, i) => docs.reduce((a, d) => a + d.spark!.rev[i], 0)), tgt: docs[0].spark!.tgt.map((_, i) => docs.reduce((a, d) => a + d.spark!.tgt[i], 0)) }
    : undefined
  return {
    ...docs[0], _id: key, key, level: "team", spark: sp, plate: undefined, truck_no: undefined, owner: undefined, trucks: docs.reduce((a, d) => a + d.trucks, 0), cal_days: docs.reduce((a, d) => a + d.cal_days, 0),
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

export const PCT_GOOD = 0.95
export const PCT_WARN = 0.8
/** judged on the % as shown (1 decimal) so 94.98% → "95.0%" gets the 95% icon */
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
 * "ถึงล่าสุด (1–3/12)" (numbers and target cut at the last ticket day), rounds not reached yet are disabled — they would
 * only repeat the "ถึงล่าสุด" numbers.
 */
export function roundTabs(meta: Meta | null | undefined): RoundTab[] {
  const until = meta?.data_until ?? meta?.ticket_until
  const ends = Object.fromEntries((meta?.rounds ?? []).map((r) => [r.round, r.end]))
  const monthEnd = ends.r4
  const live = !!until && !!monthEnd && until < monthEnd
  return ROUNDS.map((r) => {
    if (r === "r4") return { round: r, label: live ? `ถึงล่าสุด (1–${ddmm(until)})` : ROUND_LABEL.r4, disabled: false }
    return { round: r, label: ROUND_LABEL[r], disabled: live && !!ends[r] && ends[r] > until! }
  })
}
