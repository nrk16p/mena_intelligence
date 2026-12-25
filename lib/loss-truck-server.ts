import fs from "node:fs"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import clientPromise from "@/lib/mongo"
import { COL_MAIN, COL_TRUCK, DB, LT_PERM, type Snapshot, type Truck, type TruckDetail } from "@/lib/loss-truck"

/**
 * Local preview without Google sign-in: only when NOT production and LOSS_TRUCK_DEV_NOAUTH=1.
 * Notes then live in memory (see notes route) so a preview never writes to Mongo.
 */
export const devNoAuth = () => process.env.NODE_ENV !== "production" && process.env.LOSS_TRUCK_DEV_NOAUTH === "1"

export type LtUser = { email: string; isAdmin: boolean }
/** The signed-in user with the `budget` group (admins have every group), or a Thai error the page can show as is. */
export async function ltGate(): Promise<{ user: LtUser } | { error: string; status: 401 | 403 | 503 }> {
  if (devNoAuth()) return { user: { email: "preview@localhost", isAdmin: true } }
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return { error: "หมดเวลาเข้าระบบ กรุณาเข้าใหม่", status: 401 }
  const { allowedGroups, isAdmin, error } = await getUserPermissions(email)
  if (error) return { error: "โหลดสิทธิ์ไม่สำเร็จ ลองรีเฟรชอีกครั้ง", status: 503 }
  return allowedGroups.includes(LT_PERM) ? { user: { email, isAdmin } } : { error: "ไม่มีสิทธิ์ใช้หน้านี้ (ต้องอยู่กลุ่มงบประมาณ) ติดต่อแอดมิน", status: 403 }
}
/** Signed-in user with the `budget` group (admins have every group), or null. */
export async function ltUser(): Promise<LtUser | null> {
  const g = await ltGate()
  return "user" in g ? g.user : null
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

/** One truck of a month's snapshot (the note route only needs its facts), without loading the whole snapshot. */
export async function readSnapshotTruck(month: string, k: string): Promise<Truck | null> {
  const dev = devFile()
  if (dev) return dev.main._id === month ? dev.main.trucks.find((t) => t.k === k) ?? null : null
  const col = (await clientPromise).db(DB).collection<Snapshot>(COL_MAIN)
  const d = await col.findOne({ _id: month }, { projection: { trucks: { $elemMatch: { k } } }, maxTimeMS: 10000 })
  return d?.trucks?.[0] ?? null
}

export async function readTruck(month: string, k: string): Promise<TruckDetail | null> {
  const dev = devFile()
  if (dev) return dev.details.find((d) => d.month === month && d.k === k) ?? null
  return (await clientPromise).db(DB).collection<TruckDetail>(COL_TRUCK).findOne({ _id: `${month}|${k}` }, { maxTimeMS: 10000 })
}
