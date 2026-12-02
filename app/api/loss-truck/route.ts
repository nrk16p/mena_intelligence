import { NextRequest, NextResponse } from "next/server"
import { ltUser, MONTH_RE, readSnapshot } from "@/lib/loss-truck-server"

export const dynamic = "force-dynamic"

// รถขาดทุน: the month's snapshot (analytics.loss_truck_review), latest month when none is asked. Nothing is computed here.
export async function GET(req: NextRequest) {
  const user = await ltUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  const m = req.nextUrl.searchParams.get("month")
  if (m && !MONTH_RE.test(m)) return NextResponse.json({ success: false, error: "month ต้องเป็น YYYY-MM" }, { status: 400 })
  try {
    const { snap, months } = await readSnapshot(m)
    return NextResponse.json({ success: true, months, data: snap, me: user.email, isAdmin: user.isAdmin })
  } catch (error: unknown) {
    console.error("loss-truck API error:", error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 })
  }
}
