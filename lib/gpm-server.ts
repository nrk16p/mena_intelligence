import fs from "node:fs"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import clientPromise from "@/lib/mongo"
import { GPM_COL, GPM_DB, GPM_RUNS, LIST_FIELDS, canSeeGpm, pack, type Payload, type TruckPlDoc, type TruckPlFull } from "@/lib/gpm"

/** Local preview without Google sign-in: only when NOT production and GPM_DEV_NOAUTH=1. */
export const devNoAuth = () => process.env.NODE_ENV !== "production" && process.env.GPM_DEV_NOAUTH === "1"

/** Signed-in user holding `budget` (ผู้บริหาร) or `gpm` (ผู้จัดการฟลีท); admins hold every group. */
export async function gpmUser(): Promise<{ email: string } | null> {
  if (devNoAuth()) return { email: "preview@localhost" }
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return null
  const { allowedGroups } = await getUserPermissions(email)
  return canSeeGpm(allowedGroups) ? { email } : null
}

export const YEAR_RE = /^20\d{2}$/
/** a plate as the GPM file writes it ("70-1234", "สบ.70-1234"): short, no control characters */
export const PLATE_RE = /^[^\u0000-\u001f${}]{2,30}$/

type Fixture = { docs: TruckPlFull[]; run?: { loadedAt?: string | null } }
let fixture: { file: string; data: Fixture } | null = null
/** Local preview only: GPM_DEV_FILE = {docs, run} in the shape of mena-bi.truckPL. Never read in production. */
function devFile(): Fixture | null {
  const f = process.env.GPM_DEV_FILE
  if (process.env.NODE_ENV === "production" || !f || !fs.existsSync(f)) return null
  if (fixture?.file !== f) fixture = { file: f, data: JSON.parse(fs.readFileSync(f, "utf8")) as Fixture }
  return fixture.data
}

// The file is loaded once a month, so one read serves everybody for half an hour (per server instance).
const TTL = 30 * 60_000
const cache = new Map<string, { at: number; data: Promise<Payload | null> }>()

/**
 * Every truck-month of one year, packed. `year` missing = the year of the newest load.
 * Read-only and bounded: truckPL_runs by _id (newest first, 1 doc) · truckPL on index (year, month), numbers and short
 * codes only (LIST_FIELDS), maxTimeMS, limit 8,000 (a year of 500 trucks is 6,000).
 */
export function readYear(year: number | null): Promise<Payload | null> {
  const key = String(year ?? "latest")
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.data
  const data = loadYear(year)
  cache.set(key, { at: Date.now(), data })
  data.then((p) => { if (!p) cache.delete(key) }, () => cache.delete(key)) // an empty or failed read is not kept
  return data
}

async function loadYear(year: number | null): Promise<Payload | null> {
  const dev = devFile()
  if (dev) {
    const y = year ?? Math.max(...dev.docs.map((d) => d.year))
    const docs = dev.docs.filter((d) => d.year === y)
    return docs.length ? pack(docs, dev.run?.loadedAt ?? null, true) : null
  }
  const db = (await clientPromise).db(GPM_DB)
  const runs = await db.collection<{ year: number; loadedAt?: Date }>(GPM_RUNS)
    .find(year ? { year } : {}, { projection: { _id: 0, year: 1, loadedAt: 1 }, maxTimeMS: 8000 }).sort({ _id: -1 }).limit(1).toArray()
  const y = year ?? runs[0]?.year
  if (!y) return null
  const docs = await db.collection<TruckPlDoc>(GPM_COL)
    .find({ year: y }, { projection: LIST_FIELDS, maxTimeMS: 20000 }).limit(8000).toArray()
  return docs.length ? pack(docs as TruckPlDoc[], runs[0]?.loadedAt ? new Date(runs[0].loadedAt).toISOString() : null) : null
}

/** One truck, every month of the year, with the texts (ทำไม · ควรทำ). Index (plate, year), ≤ 24 docs. */
export async function readTruck(plate: string, year: number): Promise<TruckPlFull[]> {
  const dev = devFile()
  if (dev) return dev.docs.filter((d) => d.plate === plate && d.year === year).sort((a, b) => a.month - b.month)
  const docs = await (await clientPromise).db(GPM_DB).collection<TruckPlFull>(GPM_COL)
    .find({ plate, year }, { projection: { _id: 0 }, maxTimeMS: 8000 }).limit(24).toArray()
  return (docs as TruckPlFull[]).sort((a, b) => a.month - b.month)
}
