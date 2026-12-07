import { NextResponse } from "next/server"
import { lkbUser } from "@/lib/lkb-delivery-server"
import { readLiveStatus } from "@/lib/lkb-live-status-server"

export const dynamic = "force-dynamic"

// ผลงานจัดส่งลาดกระบัง · สถานะรถตอนนี้จาก ATMS (user 7/12/69). The page falls back to the daily status when this fails.
export async function GET() {
  const user = await lkbUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  try {
    return NextResponse.json({ success: true, data: await readLiveStatus() })
  } catch (error: unknown) {
    console.error("lkb-delivery live status error:", error)
    return NextResponse.json({ success: true, data: { at: null, reason: "atms-down", trucks: {} } })
  }
}
