import { NextRequest, NextResponse } from "next/server"
import { ROUNDS, type OwnerScope, type Round } from "@/lib/lkb-delivery"
import { lkbUser, MONTH_RE, readScorecard } from "@/lib/lkb-delivery-server"

export const dynamic = "force-dynamic"

// ผลงานจัดส่งลาดกระบัง: one month × round × owner from analytics.lkb_delivery_round. Nothing is computed here.
export async function GET(req: NextRequest) {
  const user = await lkbUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const m = sp.get("month")
  const round = (sp.get("round") ?? "r4") as Round
  const owner = (sp.get("owner") ?? "all") as OwnerScope
  if (m && !MONTH_RE.test(m)) return NextResponse.json({ success: false, error: "month ต้องเป็น YYYY-MM" }, { status: 400 })
  if (!ROUNDS.includes(round)) return NextResponse.json({ success: false, error: "round ต้องเป็น r1–r4" }, { status: 400 })
  if (!["all", "company", "partner"].includes(owner)) return NextResponse.json({ success: false, error: "owner ไม่ถูกต้อง" }, { status: 400 })
  try {
    const { months, card } = await readScorecard(m, round, owner)
    return NextResponse.json({ success: true, months, data: card })
  } catch (error: unknown) {
    console.error("lkb-delivery API error:", error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 })
  }
}
