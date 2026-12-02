import fs from "node:fs"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import clientPromise from "@/lib/mongo"
import { COL_MAIN, COL_TRUCK, DB, LT_PERM, type Snapshot, type TruckDetail } from "@/lib/loss-truck"

/**
 * Local preview without Google sign-in: only when NOT production and LOSS_TRUCK_DEV_NOAUTH=1.
 * Notes then live in memory (see notes route) so a preview never writes to Mongo.
 */
export const devNoAuth = () => process.env.NODE_ENV !== "production" && process.env.LOSS_TRUCK_DEV_NOAUTH === "1"

/** Signed-in user with the `budget` group (admins have every group), or null. */
export async function ltUser(): Promise<{ email: string; isAdmin: boolean } | null> {
  if (devNoAuth()) return { email: "preview@localhost", isAdmin: true }
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return null
  const { allowedGroups, isAdmin } = await getUserPermissions(email)
  return allowedGroups.includes(LT_PERM) ? { email, isAdmin } : null
}

export const MONTH_RE = /^\d{4}-\d{2}$/

/**
 * Local preview only: LOSS_TRUCK_FILE points at the builder's JSON ({main, details}) so the page can be tried
 * before the snapshot is in Mongo. Never used in production.
 */
function devFile(): { main: Snapshot; details: TruckDetail[] } | null {
  const f = process.env.LOSS_TRUCK_FILE
  if (process.env.NODE_ENV === "production" || !f || !fs.existsSync(f)) return null
  return JSON.parse(fs.readFileSync(f, "utf8"))
}

export async function readSnapshot(month: string | null): Promise<{ snap: Snapshot | null; months: string[] }> {
  const dev = devFile()
  if (dev) return { snap: !month || month === dev.main._id ? dev.main : null, months: [dev.main._id] }
  const col = (await clientPromise).db(DB).collection<Snapshot>(COL_MAIN)
  const months = (await col.find({}, { projection: { _id: 1 }, maxTimeMS: 10000 }).sort({ _id: -1 }).limit(24).toArray()).map((d) => d._id)
  const id = month ?? months[0]
  const snap = id ? await col.findOne({ _id: id }, { maxTimeMS: 15000 }) : null
  return { snap, months }
}

export async function readTruck(month: string, k: string): Promise<TruckDetail | null> {
  const dev = devFile()
  if (dev) return dev.details.find((d) => d.month === month && d.k === k) ?? null
  return (await clientPromise).db(DB).collection<TruckDetail>(COL_TRUCK).findOne({ _id: `${month}|${k}` }, { maxTimeMS: 10000 })
}
