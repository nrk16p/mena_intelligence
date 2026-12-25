// เช็กงบจากเลขเอกสาร: compare one live PR with the budget-control snapshot that mena-backend-services
// writes every hour. คงเหลือ = งบ − ตัดจ่าย WD − รับของรอเบิก DD − PR อนุมัติยังไม่รับของ − PR รออนุมัติใบอื่น
// (user 29/11/69). Pure functions only.
// Category and plate rules copy services/jobs/jobs/budget-control.ts in mena-backend-services.

export type Category = "ซ่อม" | "PM" | "ยาง"
export const CATEGORIES: Category[] = ["ซ่อม", "PM", "ยาง"]

export type SnapshotRow = {
  group: string; category: Category; budget: number; wd: number; pr_approved: number; pr_pending: number
  dd_open?: number // received, not yet issued (DD without WD)
  pr_open?: number // approved, goods not received yet
  pr_carry?: number // approved in the 3 months before, goods not received yet: counts in this month until DD/WD (user 2/12/69)
}
export type Snapshot = {
  month: string
  cut: string
  computed_at: string
  sources?: { pr_at?: string | null; wd_at?: string | null }
  rows: SnapshotRow[]
  pending_prs: { code: string; split?: Partial<Record<Category, number>> }[]
  by_plate: { plate: string; group: string; pr_approved_cat?: Partial<Record<Category, number>> }[]
  by_fleet?: FleetCellIn[]
}
export type PlateMapEntry = { fleet: string; owner: string } | null

export type PrDoc = {
  code: string
  date: string // YYYY-MM-DD
  department: string
  plate: string
  total: number
  requester: string
  note: string
  approved: boolean
  levelsDone: number
  items: { group: string | null; total: number }[]
}

export type LineState = "ok" | "ok_pending_over" | "over"
export type CheckLine = {
  category: Category
  amount: number
  budget: number
  wd: number // ตัดจ่ายแล้ว
  dd: number // รับของแล้วรอเบิก
  pr: number // PR อนุมัติ ยังไม่รับของ
  used: number // wd + dd + pr
  before: number // budget − used − othersPending
  after: number
  othersPending: number
  state: LineState
  remark: string
}
export type NoticeCode =
  | "approved" | "other_dept" | "no_plate" | "not_budget" | "no_snapshot" | "unknown_plate" | "partner" | "no_budget_row"
export type CheckResult = {
  group: string | null
  lines: CheckLine[]
  notice: { code: NoticeCode; message: string } | null
}

const plain = (n: number) => (n < 0 ? "-" : "") + Math.abs(Math.round(n)).toLocaleString("en-US")
/** YYYY-MM-DD → DD/MM/YY in Buddhist era */
export const be = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${String(Number(iso.slice(0, 4)) + 543).slice(2)}`

/** งบ 11/69 ML ซ่อม (01/11/69–25/11/69) | คงเหลือ 1,234,567 | PR นี้ 45,000 | หลังอนุมัติเหลือ 1,189,567 */
export function remarkLine(month: string, cut: string, fleet: string, cat: Category, before: number, pr: number) {
  const yy = String(Number(month.slice(0, 4)) + 543).slice(2), mm = month.slice(5, 7)
  const after = before - pr
  return `งบ ${mm}/${yy} ${fleet} ${cat} (01/${mm}/${yy}–${be(cut)}) | คงเหลือ ${plain(before)} | PR นี้ ${plain(pr)} | หลังอนุมัติเหลือ ${plain(after)}`
    + (after < 0 ? ` | เกินงบ ${plain(-after)} ต้องขออนุมัติเพิ่ม` : "")
}

/** "lbpr26110482" → { kind: "PR", code: "LBPR26110482" }; null for anything that is not a PR/WD number. */
export function docKind(input: string): { kind: "PR" | "WD"; code: string } | null {
  const code = String(input ?? "").trim().toUpperCase()
  const m = /^[A-Z]{2}(PR|WD)\d{8}$/.exec(code)
  return m ? { kind: m[1] as "PR" | "WD", code } : null
}

export function itemCategory(group: unknown): Category {
  const g = String(group ?? "")
  if (g.includes("ยาง")) return "ยาง"
  if (g.includes("บำรุงรักษา")) return "PM"
  return "ซ่อม"
}
export const normPlate = (p: unknown) => String(p ?? "").replace(/\s/gu, "")
export const isStockPlate = (p: unknown) => {
  const s = normPlate(p)
  return !s || s === "None" || /^สบ\.0+$/u.test(s)
}
const FUEL = "น้ำมันเชื้อเพลิง"
const BRANCH_DEPT = ["ศลบ", "ยานยนต์"]

const notice = (code: NoticeCode, message: string, group: string | null = null): CheckResult => ({ group, lines: [], notice: { code, message } })
const fmt = plain

/** End of the range in the remark: the day the balance was counted to (snapshot cut, refreshed hourly), kept inside the month. */
const asOf = (snap: { cut?: string }, month: string) => (snap.cut && snap.cut.startsWith(month) ? snap.cut : `${month}-${String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`)

/** ใช้ไป colour tier on the rounded %: <80 ok (green), 80–89 warn (yellow), 90–100 risk (red), >100 over (fire). */
export type UsageTier = "ok" | "warn" | "risk" | "over"
export function usageTier(pct: number): UsageTier {
  const r = Math.round(pct)
  return r > 100 ? "over" : r >= 90 ? "risk" : r >= 80 ? "warn" : "ok"
}

/** PR lines split by category, fuel left out; a PR with no item table counts whole as ซ่อม (same as the job). */
function splitPr(pr: PrDoc) {
  const split = new Map<Category, number>()
  if (!pr.items.length) split.set("ซ่อม", pr.total)
  for (const i of pr.items) {
    if (i.group === FUEL) continue
    const c = itemCategory(i.group)
    split.set(c, (split.get(c) ?? 0) + i.total)
  }
  for (const [k, v] of split) split.set(k, Math.round(v))
  return split
}

/** One line of the ladder: งบ − WD − DD − PR อนุมัติ − PR รอใบอื่น = คงเหลือก่อน PR นี้; − PR นี้ = หลังอนุมัติ. */
function line(category: Category, amount: number, budget: number, m: { wd: number; dd: number; pr: number; pending: number }, remark: (before: number) => string): CheckLine {
  const wd = Math.round(m.wd), dd = Math.round(m.dd), pr = Math.round(m.pr), othersPending = Math.max(Math.round(m.pending), 0)
  const used = wd + dd + pr
  const before = Math.round(budget) - used - othersPending
  const after = before - amount
  const state: LineState = after >= 0 ? "ok" : after + othersPending >= 0 ? "ok_pending_over" : "over"
  return { category, amount, budget: Math.round(budget), wd, dd, pr, used, before, after, othersPending, state, remark: remark(before) }
}

export function checkPr(pr: PrDoc, snap: Snapshot | null, plateMap: PlateMapEntry): CheckResult {
  if (pr.approved) return notice("approved", "PR ใบนี้อนุมัติครบแล้ว ยอดนี้นับอยู่ในงบซื้อแล้ว ไม่ต้องวางหมายเหตุ")
  if (!BRANCH_DEPT.every((s) => pr.department.includes(s)))
    return notice("other_dept", `PR ใบนี้เป็นของแผนก ${pr.department || "ที่ไม่ระบุ"} ตอนนี้เทียบได้เฉพาะงบยานยนต์ ลาดกระบัง`)
  if (isStockPlate(pr.plate))
    return notice("no_plate", "PR ใบนี้ไม่มีทะเบียน เป็นของซื้อเข้าสต๊อก ตอนนี้ยังไม่มีงบให้เทียบ")

  const split = splitPr(pr)
  if (![...split.values()].some((v) => v > 0)) return notice("not_budget", "PR ใบนี้มีแต่น้ำมัน ไม่กินงบซ่อม PM ยาง")

  const month = pr.date.slice(0, 7)
  if (!snap) return notice("no_snapshot", `ยังไม่มียอดงบของเดือน ${month.slice(5, 7)}/${String(Number(month.slice(0, 4)) + 543).slice(2)} ให้เทียบ`)

  const pl = normPlate(pr.plate)
  const hit = snap.by_plate.find((b) => normPlate(b.plate) === pl)
  const known = hit && hit.group !== "อื่น" ? hit.group : null // "อื่น" = plate outside the GPM mixer list
  const group = known ?? (plateMap ? `${plateMap.fleet}|${plateMap.owner}` : null)
  if (!group) return notice("unknown_plate", `ทะเบียน ${pr.plate} ไม่อยู่ในรายชื่อรถ ML/MS ไม่มีงบให้เทียบ ให้ถามเจ้าของงบ`)
  if (group.endsWith("ร่วม")) return notice("partner", `ทะเบียน ${pr.plate} เป็นรถร่วม ไม่มีงบบริษัทให้คุม ยอดใบนี้ ${fmt(pr.total)}`, group)

  const fleet = group.split("|")[0]
  const mine = snap.pending_prs.find((p) => p.code === pr.code)
  const lines: CheckLine[] = []
  const missing: Category[] = []
  for (const category of CATEGORIES) {
    const amount = split.get(category)
    if (!amount) continue
    const row = snap.rows.find((r) => r.group === group && r.category === category)
    if (!row || row.budget <= 0) { missing.push(category); continue }
    const m = { wd: row.wd, dd: row.dd_open ?? 0, pr: (row.pr_open ?? 0) + (row.pr_carry ?? 0), pending: row.pr_pending - (mine?.split?.[category] ?? 0) }
    lines.push(line(category, amount, row.budget, m, (before) => remarkLine(month, asOf(snap, month), fleet, category, before, amount)))
  }
  const miss = missing.length ? { code: "no_budget_row" as const, message: `ยังไม่ได้ตั้งงบ ${missing.join(", ")} ของ ${fleet} เดือนนี้` } : null
  return { group, lines, notice: miss }
}

// ---------- per fleet (งบรายฟลีท) ----------
// Fleet budget comes from the "งบรายฟลีท" file (repair split by truck age, PM and tyre by truck count);
// WD / DD / PR / pending come from the snapshot's by_fleet cells of that ATMS fleet (company trucks only).

export type FleetBudgetFile = {
  year: number
  groups: { id: string; trucks: number; repair: number[]; pm: number[]; tyre: number[]; fleets: { fleet: string; trucks: number; repair_share: number }[] }[]
}

/** "Asia" + ML → "Asia ML"; names that already end in ML/MS stay as they are ("Scco ML", "Asia MS"). */
/** ML/MS fleets read "Asia ML"; trailer and box fleets (สสบ) keep their ATMS name. งานทั่วไป(สระบุรี) is shown as งานทั่วไป. */
export const fleetLabel = (name: string, groupId: string) => {
  const n = name === "งานทั่วไป(สระบุรี)" ? "งานทั่วไป" : name
  return groupId !== "ML" && groupId !== "MS" ? n : /\s(ML|MS)$/.test(n) ? n : `${n} ${groupId}`
}

/** Monthly fleet budget per category, or null when the file has no such fleet or year. */
export function fleetBudgetFor(file: FleetBudgetFile, groupId: string, atmsFleet: string, month: string): Partial<Record<Category, number>> | null {
  if (Number(month.slice(0, 4)) !== file.year) return null
  const g = file.groups.find((x) => x.id === groupId)
  const name = atmsFleet
  const f = g?.fleets.find((x) => x.fleet === name)
  if (!g || !f || !g.trucks) return null
  const m = Number(month.slice(5, 7)) - 1
  const byCount = f.trucks / g.trucks
  return { ซ่อม: g.repair[m] * f.repair_share, PM: g.pm[m] * byCount, ยาง: g.tyre[m] * byCount }
}

/** false until the budget-control job that stores the per-fleet cells has run for this snapshot. */
export const hasFleetTotals = (snap: Pick<Snapshot, "by_fleet">) => (snap.by_fleet?.length ?? 0) > 0

/** Lines for one fleet: same ladder as the group lines, with the fleet's own budget and by_fleet cells.
 *  `fleet.group` is the company group ("ML|บริษัท"), `fleet.atms` the raw ATMS fleet name, `fleet.label` the page name. */
export function checkPrFleet(
  pr: PrDoc,
  fleet: { label: string; atms: string; group: string },
  budget: Partial<Record<Category, number>>,
  snap: Pick<Snapshot, "by_fleet" | "pending_prs"> & { cut?: string },
): CheckLine[] {
  const split = splitPr(pr)
  const month = pr.date.slice(0, 7)
  const mine = snap.pending_prs.find((p) => p.code === pr.code)
  const cells = (snap.by_fleet ?? []).filter((c) => c.group === fleet.group && c.fleet === fleet.atms)
  const lines: CheckLine[] = []
  for (const category of CATEGORIES) {
    const amount = split.get(category)
    const b = Math.round(budget[category] ?? 0)
    if (!amount || b <= 0) continue
    const mc = cells.filter((c) => c.category === category)
    const sum = (k: "wd" | "dd_open" | "pr_open" | "pr_pending" | "pr_carry") => mc.reduce((s, c) => s + (c[k] ?? 0), 0)
    const m = { wd: sum("wd"), dd: sum("dd_open"), pr: sum("pr_open") + sum("pr_carry"), pending: sum("pr_pending") - (mine?.split?.[category] ?? 0) }
    lines.push(line(category, amount, b, m, (before) => remarkLine(month, asOf(snap, month), fleet.label, category, before, amount)))
  }
  return lines
}

// ---------- ตามฟลีท tab ----------
export type FleetCell = { budget: number; wd: number; dd: number; pr: number; pend: number; buy: number; carry: number; out: number }
export type FleetCellIn = { group: string; fleet: string; category: Category; wd: number; dd_open: number; pr_open: number; pr_pending: number; pr_approved?: number; pr_carry?: number; out?: number }
/** ATMS fleets left out of the per-fleet views (user 27/11/69: รถขาย ML เอาออก). */
export const HIDDEN_FLEETS = new Set(["รถขาย", "รถขายแล้ว"])

export type FleetPivotRow = { groupId: string; fleet: string; atms: string; cats: Record<Category, FleetCell> } // atms = raw ATMS ฟลีท ("" = none)
const emptyFleetCell = (): FleetCell => ({ budget: 0, wd: 0, dd: 0, pr: 0, pend: 0, buy: 0, carry: 0, out: 0 })

/** Company money by ATMS fleet ("Asia ML", "Cpac MS" …) with each fleet's own budget for the month. `byFleet` is the
 *  snapshot's group × fleet × category cells (group on the day the money was booked). Fleets with a budget but no
 *  activity yet still get a row; money on plates with no ATMS fleet goes to "ไม่ระบุฟลีท". */
/** With `partners`, partner trucks come too, as groups "ML ร่วม" / "MS ร่วม" (no budget of their own). */
export function fleetPivot(byFleet: FleetCellIn[], file: FleetBudgetFile, month: string, partners = false, groupIds: string[] = ["ML", "MS"]): FleetPivotRow[] {
  const out = new Map<string, FleetPivotRow>()
  const row = (groupId: string, fleet: string, atms: string) => {
    const k = `${groupId}|${fleet}`
    return out.get(k) ?? out.set(k, { groupId, fleet, atms, cats: { ซ่อม: emptyFleetCell(), PM: emptyFleetCell(), ยาง: emptyFleetCell() } }).get(k)!
  }
  if (Number(month.slice(0, 4)) === file.year) {
    for (const g of file.groups.filter((x) => groupIds.includes(x.id))) {
      for (const f of g.fleets) {
        const b = fleetBudgetFor(file, g.id, f.fleet, month)
        if (!b) continue
        const r = row(g.id, fleetLabel(f.fleet, g.id), f.fleet)
        for (const c of CATEGORIES) r.cats[c].budget += b[c] ?? 0
      }
    }
  }
  for (const x of byFleet) {
    const partner = x.group.endsWith("ร่วม")
    const fleetId = x.group.split("|")[0]
    if (!groupIds.includes(fleetId)) continue
    if (HIDDEN_FLEETS.has(x.fleet)) continue // sold trucks: not a fleet anyone manages
    if (!x.group.endsWith("บริษัท") && !(partners && partner)) continue
    const groupId = partner ? `${fleetId} ร่วม` : fleetId
    const name = !x.fleet ? "ไม่ระบุฟลีท" : fleetLabel(x.fleet, fleetId)
    const c = row(groupId, name, x.fleet ?? "").cats[x.category]
    if (!c) continue
    c.wd += x.wd; c.dd += x.dd_open; c.pr += x.pr_open + (x.pr_carry ?? 0); c.pend += x.pr_pending; c.buy += x.pr_approved ?? 0; c.carry += x.pr_carry ?? 0; c.out += x.out ?? 0
  }
  const total = (r: FleetPivotRow) => CATEGORIES.reduce((s, c) => s + r.cats[c].budget, 0)
  const order = (g: string) => [...groupIds, ...groupIds.map((x) => `${x} ร่วม`)].indexOf(g)
  const used = (r: FleetPivotRow) => CATEGORIES.reduce((s, c) => s + r.cats[c].wd + r.cats[c].buy, 0)
  return [...out.values()].sort((a, b) => order(a.groupId) - order(b.groupId) || total(b) - total(a) || used(b) - used(a) || a.fleet.localeCompare(b.fleet))
}

// ---------- closed month ----------
/** A month before this Bangkok month is closed (user 2/12/69): its คงเหลือ is งบ − WD only. Whatever was still open at
 *  month end (DD not issued, approved PR not received) is counted again next month as ยกมา, so here it only shows as
 *  ยกไป and never comes off this month's budget. */
export const isClosedMonth = (month: string, now = new Date()) => month < new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 7)
type OpenMoney = { dd_open: number; pr_open: number; pr_pending: number; pr_carry?: number; out?: number }
export const closeOut = <T extends OpenMoney>(x: T): T =>
  ({ ...x, out: x.dd_open + x.pr_open + (x.pr_carry ?? 0), dd_open: 0, pr_open: 0, pr_carry: 0, pr_pending: 0 })

// ---------- data freshness ----------
export const LAG_MAX_H = 2
/** Hours a source was behind when the snapshot was computed (null = no stamp). Measured against computed_at, not
 *  now, so the night gap after the 20:25 run doesn't read as stale. */
export const lagH = (src: string | null | undefined, computed: string): number | null =>
  src ? (Date.parse(computed) - Date.parse(src)) / 3600_000 : null
/** The job runs every hour at HH:25 Bangkok time, 07:25–20:25. Latest run that should have happened at or before `now`. */
export function expectedRunAt(now: Date): Date {
  const b = new Date(now.getTime() + 7 * 3600_000) // Bangkok wall clock in the UTC fields
  const mins = b.getUTCHours() * 60 + b.getUTCMinutes()
  let h = Math.floor((mins - 25) / 60) // last HH:25 at or before now
  let dayShift = 0
  if (h < 7) { h = 20; dayShift = -1 } // before 07:25: last night's 20:25
  else if (h > 20) h = 20
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() + dayShift, h, 25) - 7 * 3600_000)
}
/** Running month only: stale when the run that should have landed over an hour ago is missing (one late run is fine).
 *  Counted in run slots, so the night gap 20:25 → 07:25 never reads as stale. 10 min slack for clock drift. */
export function isSnapshotStale(computed: Date | null, pace: number, now = new Date()): boolean {
  if (pace >= 1) return false
  if (!computed) return true
  return computed.getTime() < expectedRunAt(new Date(now.getTime() - 3600_000)).getTime() - 10 * 60_000
}

/** Error text for a failed page fetch: what happened and what to do, never a raw parser error. */
export function loadErrorText(status: number, body: { error?: unknown } | null): string {
  if (status === 401) return "หมดเวลาเข้าระบบ รีเฟรชหน้าแล้วเข้าสู่ระบบใหม่"
  if (status === 403) return "ไม่มีสิทธิ์ดูข้อมูลนี้ ติดต่อทีม BI"
  if (!body || status >= 500) return "เซิร์ฟเวอร์ไม่ตอบ ลองใหม่อีกครั้ง"
  return typeof body.error === "string" && body.error ? body.error : "โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง"
}

type Freshness = { pace: number; computed_at: string; sources: { pr_at?: string | null; po_at?: string | null; dd_scraped_at?: string | null; wd_at?: string | null } }
/** Sources over LAG_MAX_H old at compute time, running month only (pace < 1). */
export function laggingSources(d: Freshness): { name: string; hours: number }[] {
  if (d.pace >= 1) return []
  const s = d.sources
  const all: [string, string | null | undefined][] = [["PR", s.pr_at], ["PO", s.po_at], ["รับของ (DD)", s.dd_scraped_at], ["ตัดจ่าย (WD)", s.wd_at]]
  return all.flatMap(([name, at]) => {
    const hours = lagH(at, d.computed_at)
    return hours !== null && hours > LAG_MAX_H ? [{ name, hours }] : []
  })
}
