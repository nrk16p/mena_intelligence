import fs from "node:fs"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import type { Filter } from "mongodb"
import clientPromise from "@/lib/mongo"
import { COL_META, COL_ROUND, DB, allowlist, canSee, type Meta, type OwnerScope, type Round, type RoundDoc, type Scorecard } from "@/lib/lkb-delivery"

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
function devFile(): { meta: Meta[]; rounds: RoundDoc[] } | null {
  const f = process.env.LKB_DEV_FILE
  if (process.env.NODE_ENV === "production" || !f || !fs.existsSync(f)) return null
  return JSON.parse(fs.readFileSync(f, "utf8"))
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
  if (dev) {
    months = dev.meta.map((m) => m._id).sort().reverse()
    const m = pickMonth(month, months)
    meta = dev.meta.find((x) => x._id === m) ?? null
    rows = dev.rounds.filter((d) => d.month === m && d.round === round && (d.level === "truck" ? owner === "all" || d.owner === owner : d.owner_scope === owner))
  } else {
    const db = (await clientPromise).db(DB)
    months = (await db.collection<Meta>(COL_META).find({}, { projection: { _id: 1 }, maxTimeMS: 10000 }).sort({ _id: -1 }).limit(24).toArray()).map((d) => d._id)
    const m = pickMonth(month, months)
    if (!m) return { months, card: null }
    meta = await db.collection<Meta>(COL_META).findOne({ _id: m }, { maxTimeMS: 10000 })
    const truck = owner === "all" ? { level: "truck" } : { level: "truck", owner }
    rows = await db.collection<RoundDoc>(COL_ROUND)
      .find({ month: m, round, $or: [truck, { level: { $ne: "truck" }, owner_scope: owner }] } as Filter<RoundDoc>, { maxTimeMS: 10000 }).toArray()
  }
  const m = pickMonth(month, months)
  if (!m || !meta) return { months, card: null }
  return { months, card: { month: m, round, owner, meta, rows: rows.map(allowlist) } }
}
