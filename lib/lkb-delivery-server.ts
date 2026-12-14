import fs from "node:fs"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import type { Filter } from "mongodb"
import clientPromise from "@/lib/mongo"
import { buildTodo, TODO_FIELDS, TODO_WINDOW, type Todo, type TodoDay } from "@/lib/lkb-todo"
import { COL_BUDGET, COL_DAILY, COL_TICKET, TICKET_FIELDS, TRUCK_DAY_FIELDS, type TicketLine, type TruckDay, type TruckDetail, COL_META, COL_ROUND, DAILY_FIELDS, DB, type BudgetRow, allowlist, canSee, cleanRows, countsDay, cutStatus, dropMissingStatus, fillSeq, lagOf, arrived, monthsBetween, rangeTrucks, settleRounds, withRepair, type RepairDay, type DailyDoc, type Meta, type OwnerScope, type Round, type RoundDoc, type Scorecard } from "@/lib/lkb-delivery"

/** Local preview without Google sign-in: only when NOT production and LKB_DEV_NOAUTH=1. */
export const devNoAuth = () => process.env.NODE_ENV !== "production" && process.env.LKB_DEV_NOAUTH === "1"


export async function lkbUser(): Promise<{ email: string } | null> {
  if (devNoAuth()) return { email: "preview@localhost" }
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return null
  const { allowedGroups } = await getUserPermissions(email)
  return canSee(allowedGroups) ? { email } : null
}

export const MONTH_RE = /^\d{4}-\d{2}$/

/** Local preview only: LKB_DEV_FILE = the build's --out JSON ({meta: Meta[], rounds: RoundDoc[]}). Never in production. */
function devFile(): { meta: Meta[]; rounds: RoundDoc[]; daily?: DailyDoc[] } | null {
  const f = process.env.LKB_DEV_FILE
  if (process.env.NODE_ENV === "production" || !f || !fs.existsSync(f)) return null
  return JSON.parse(fs.readFileSync(f, "utf8"))
}

/**
 * The budget sheet's row totals for these months (analytics.lkb_delivery_budget, load_target.py). Local preview only:
 * LKB_DEV_BUDGET_FILE (a JSON array of the same rows) wins, so the page can be checked before the collection is loaded.
 */
// budget rows were loaded under the sheet's name; Mixer S CPAC trucks show as "(Mixer S) CPAC" (user 7/12/69)
const pageFleet = (b: BudgetRow): BudgetRow => (b.fleet === "(Mixer S) CPAC รถใหม่" ? { ...b, fleet: "(Mixer S) CPAC" } : b)

async function readBudget(months: string[]): Promise<BudgetRow[]> {
  return (await readBudgetRows(months)).map(pageFleet)
}

async function readBudgetRows(months: string[]): Promise<BudgetRow[]> {
  const f = process.env.LKB_DEV_BUDGET_FILE
  if (process.env.NODE_ENV !== "production" && f && fs.existsSync(f)) {
    return (JSON.parse(fs.readFileSync(f, "utf8")) as BudgetRow[]).filter((b) => months.includes(b.month))
  }
  if (devFile()) return []
  const db = (await clientPromise).db(DB)
  const docs = await db.collection<BudgetRow>(COL_BUDGET)
    .find({ month: { $in: months } } as Filter<BudgetRow>, { projection: { _id: 0, month: 1, row: 1, fleet: 1, truck_type: 1, rev_total: 1, trucks: 1, q_per_truck: 1 }, maxTimeMS: 10000 })
    .limit(500).toArray()
  return docs as BudgetRow[]
}

/** Truck rows (owner filter applied) + the group rows built for that owner scope. Read-only, capped. */
/** this month in Bangkok ("2026-12") — the page opens on it; a month with no build yet (the 1st) falls back to the latest */
const thisMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7)
const pickMonth = (month: string | null, months: string[]) => month ?? (months.includes(thisMonth()) ? thisMonth() : months[0])

export async function readScorecard(month: string | null, round: Round, owner: OwnerScope): Promise<{ months: string[]; card: Scorecard | null }> {
  const dev = devFile()
  let months: string[]
  let meta: Meta | null
  let rows: RoundDoc[]
  let daily: DailyDoc[] = []
  let repairs: RepairDay[]
  if (dev) {
    months = dev.meta.map((m) => m._id).sort().reverse()
    const m = pickMonth(month, months)
    meta = dev.meta.find((x) => x._id === m) ?? null
    rows = dev.rounds.filter((d) => d.month === m && d.round === round && (d.level === "truck" ? owner === "all" || d.owner === owner : d.owner_scope === owner))
    daily = (dev.daily ?? []).filter((d) => d.month === m)
    rows = cutStatus(rows, daily)
    repairs = daily.filter((d) => d.day_type === "repair") as RepairDay[]
  } else {
    const db = (await clientPromise).db(DB)
    months = (await db.collection<Meta>(COL_META).find({}, { projection: { _id: 1 }, maxTimeMS: 10000 }).sort({ _id: -1 }).limit(24).toArray()).map((d) => d._id)
    const m = pickMonth(month, months)
    if (!m) return { months, card: null }
    meta = await db.collection<Meta>(COL_META).findOne({ _id: m }, { maxTimeMS: 10000 })
    const truck = owner === "all" ? { level: "truck" } : { level: "truck", owner }
    rows = await db.collection<RoundDoc>(COL_ROUND)
      .find({ month: m, round, $or: [truck, { level: { $ne: "truck" }, owner_scope: owner }] } as Filter<RoundDoc>, { maxTimeMS: 10000 }).toArray()
    // the ATMS code of each repair day (B / BA), about 60 a day: index (month), 3 fields, capped
    repairs = await db.collection<DailyDoc>(COL_DAILY)
      .find({ month: m, day_type: "repair" } as Filter<DailyDoc>, { projection: { _id: 0, plate: 1, date: 1, status: 1 }, maxTimeMS: 10000 })
      .limit(10000).toArray() as unknown as RepairDay[]
    // rounds built before the build wrote `seq`: rebuild it from the daily docs; rounds whose status ran past the last
    // ticket day: cut the days there, so the whole page stops at the day the filter shows (index month+plate, 4 fields, capped)
    const pastTickets = rows.some((d) => d.status_until && d.data_until && d.status_until > d.data_until)
    // a month whose tickets are still coming in also needs the day targets, to count each fleet to its own last ticket day
    const late = !!meta && Object.keys(lagOf([meta])).length > 0
    if (late || pastTickets || rows.some((d) => d.level === "truck" && d.seq == null)) {
      daily = await db.collection<DailyDoc>(COL_DAILY)
        .find({ month: m } as Filter<DailyDoc>, { projection: { _id: 0, plate: 1, date: 1, day_type: 1, work_frac: 1, ...(late ? { fleet: 1, tickets: 1, tgt_rev_work: 1, tgt_q_work: 1, tgt_rev_day: 1, tgt_q_day: 1 } : {}) }, maxTimeMS: 15000 })
        .limit(40000).toArray() as DailyDoc[]
      rows = cutStatus(fillSeq(rows, daily), daily)
    }
  }
  const m = pickMonth(month, months)
  if (!m || !meta) return { months, card: null }
  const lag = lagOf([meta])
  return { months, card: { month: m, round, owner, meta, lag, rows: withRepair(cleanRows(settleRounds(rows, daily, lag)), repairs).map(allowlist), budget: await readBudget([m]) } }
}

/**
 * Any date range (≤ RANGE_MAX_DAYS, checked by the route): truck rows added up from analytics.lkb_delivery_daily.
 * Read-only and bounded: index (month, plate) narrows to the months touched, projection keeps only the fields summed,
 * maxTimeMS caps it. About 16k docs a month, so two months stay well under the limit.
 * `like` = the month this range is compared with: each fleet stops at the same day of the month its tickets reach there, so
 * "เดิม" and the figure above it cover the same fleets and days.
 */
export async function readRange(from: string, to: string, owner: OwnerScope, like?: string | null): Promise<{ months: string[]; card: Scorecard | null }> {
  const dev = devFile()
  const touched = monthsBetween(from, to)
  let months: string[]
  let metas: Meta[]
  let daily: DailyDoc[]
  let likeMeta: Meta | null = null
  if (dev) {
    months = dev.meta.map((m) => m._id).sort().reverse()
    metas = dev.meta.filter((m) => touched.includes(m._id))
    likeMeta = dev.meta.find((m) => m._id === like) ?? null
    daily = (dev.daily ?? []).filter((d) => d.date >= from && d.date <= to)
  } else {
    const db = (await clientPromise).db(DB)
    months = (await db.collection<Meta>(COL_META).find({}, { projection: { _id: 1 }, maxTimeMS: 10000 }).sort({ _id: -1 }).limit(24).toArray()).map((d) => d._id)
    metas = await db.collection<Meta>(COL_META).find({ _id: { $in: touched } }, { maxTimeMS: 10000 }).toArray()
    if (like) likeMeta = await db.collection<Meta>(COL_META).findOne({ _id: like }, { maxTimeMS: 10000 })
    const projection = Object.fromEntries([...DAILY_FIELDS.map((k) => [k, 1]), ["status", 1], ["_id", 0]])
    daily = await db.collection<DailyDoc>(COL_DAILY)
      .find({ month: { $in: touched }, date: { $gte: from, $lte: to } } as Filter<DailyDoc>, { projection, maxTimeMS: 15000 })
      .limit(40000).toArray() as DailyDoc[]
  }
  // the newest month touched speaks for freshness (ticket_until, late fleets)
  const meta = metas.sort((a, b) => b._id.localeCompare(a._id))[0] ?? null
  if (!meta) return { months, card: null }
  const lag = lagOf(metas), likeLag = likeMeta ? lagOf([likeMeta]) : {}
  const counts = Object.keys(likeLag).length ? (d: DailyDoc) => arrived(likeLag, d.fleet, `${like}${d.date.slice(7)}`) : countsDay(lag)
  const rows = rangeTrucks(dropMissingStatus(daily, lag).daily, from, to, meta.data_until ?? meta.ticket_until, counts as ReturnType<typeof countsDay>).filter((d) => owner === "all" || d.owner === owner)
  return { months, card: { month: to.slice(0, 7), round: "r4", owner, meta, lag, rows: withRepair(cleanRows(rows), daily.filter((d) => d.day_type === "repair") as RepairDay[]).map(allowlist), range: { from, to }, budget: await readBudget(touched) } }
}

/**
 * One truck's days and ticket lines in [from, to] (≤ RANGE_MAX_DAYS, checked by the route) for the row detail.
 * Read-only and bounded: index (plate, month), projection, maxTimeMS, ≤ 62 days and ≤ 2,000 ticket lines.
 */
export async function readTruck(plate: string, from: string, to: string): Promise<TruckDetail> {
  // local preview: the build's --out file has the daily rows; its ticket lines only when the file was given a `tickets` list
  const dev = devFile()
  if (dev) return { plate, from, to, tickets: ((dev as { tickets?: (TicketLine & { plate: string })[] }).tickets ?? []).filter((t) => t.plate === plate && t.date >= from && t.date <= to), days: (dev.daily ?? []).filter((d) => d.plate === plate && d.date >= from && d.date <= to) as unknown as TruckDay[] }
  const db = (await clientPromise).db(DB)
  const months = monthsBetween(from, to)
  const q = { plate, month: { $in: months }, date: { $gte: from, $lte: to } }
  const proj = (ks: readonly string[]) => Object.fromEntries([...ks.map((k) => [k, 1]), ["_id", 0]])
  const [days, tickets] = await Promise.all([
    db.collection(COL_DAILY).find(q, { projection: proj(TRUCK_DAY_FIELDS), maxTimeMS: 10000 }).limit(70).toArray(),
    db.collection(COL_TICKET).find(q, { projection: proj(TICKET_FIELDS), maxTimeMS: 10000 }).sort({ date: 1 }).limit(2000).toArray(),
  ])
  return { plate, from, to, days: days as unknown as TruckDay[], tickets: tickets as unknown as TicketLine[] }
}

/**
 * "วันนี้ต้องทำอะไร": always the newest month, whatever round is on screen. Read-only and bounded: index (month), the last
 * TODO_WINDOW days, 10 short fields, maxTimeMS. null = no daily rows to read (a build is rewriting them), not "nothing to do".
 */
export async function readTodo(): Promise<Todo | null> {
  const since = (until: string) => new Date(Date.parse(until) - (TODO_WINDOW - 1) * 86400_000).toISOString().slice(0, 10)
  const dev = devFile()
  if (dev) {
    const meta = [...dev.meta].sort((a, b) => b._id.localeCompare(a._id))[0]
    const until = meta?.day_until ?? meta?.data_until ?? meta?.ticket_until
    return until ? buildTodo((dev.daily ?? []).filter((d) => d.date >= since(until)) as TodoDay[], meta) : null
  }
  const db = (await clientPromise).db(DB)
  const [meta] = await db.collection<Meta>(COL_META).find({}, { maxTimeMS: 10000 }).sort({ _id: -1 }).limit(1).toArray()
  const until = meta?.day_until ?? meta?.data_until ?? meta?.ticket_until
  if (!until) return null
  const daily = await db.collection<DailyDoc>(COL_DAILY)
    .find({ month: { $in: monthsBetween(since(until), until) }, date: { $gte: since(until) } } as Filter<DailyDoc>,
      { projection: { _id: 0, ...Object.fromEntries(TODO_FIELDS.map((k) => [k, 1])) }, maxTimeMS: 15000 })
    .limit(40000).toArray() as unknown as TodoDay[]
  return buildTodo(daily, meta)
}
