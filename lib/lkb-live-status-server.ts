import fs from "node:fs"
import { parseFleetCurrent, type LiveStatusResult } from "@/lib/lkb-live-status"

// ATMS fleet API (same service and key as the WMS repair board). Read-only, one call for the branch, cached 5 minutes
// by Next's fetch cache, 8 s timeout. ลาดกระบัง = branch 2, every status (1 ทำงาน … 5 PM).
const FLEET_API_URL = process.env.ATMS_FLEET_API_URL ?? "https://fastapinextjs-548129382487.asia-southeast3.run.app"
const LKB_BRANCH = 2

export async function readLiveStatus(): Promise<LiveStatusResult> {
  // local preview only: a saved /fleet/current answer
  const f = process.env.LKB_DEV_LIVE_FILE
  if (process.env.NODE_ENV !== "production" && f && fs.existsSync(f)) {
    return { at: new Date().toISOString(), trucks: parseFleetCurrent(JSON.parse(fs.readFileSync(f, "utf8"))) }
  }
  const key = process.env.ATMS_API_KEY
  if (!key) return { at: null, reason: "no-key", trucks: {} }
  const q = [1, 2, 3, 4, 5].map((s) => `status_id=${s}`).join("&")
  const res = await fetch(`${FLEET_API_URL}/fleet/current?${q}&minimal=true&branch_id=${LKB_BRANCH}`, {
    headers: { "X-API-Key": key }, next: { revalidate: 300 }, signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return { at: null, reason: `atms-${res.status}`, trucks: {} }
  return { at: new Date().toISOString(), trucks: parseFleetCurrent(await res.json()) }
}
