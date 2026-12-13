import { NextRequest, NextResponse } from "next/server"
import { DATE_RE, RANGE_MAX_DAYS, ROUNDS, rangeDays, type OwnerScope, type Round } from "@/lib/lkb-delivery"
import { lkbUser, MONTH_RE, readRange, readScorecard } from "@/lib/lkb-delivery-server"

export const dynamic = "force-dynamic"

// ผลงานจัดส่งลาดกระบัง: one month × round × owner from analytics.lkb_delivery_round,
// or ?from=&to= (any range ≤ RANGE_MAX_DAYS): truck rows added up from analytics.lkb_delivery_daily.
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
  const from = sp.get("from"), to = sp.get("to")
  if (from || to) {
    if (!from || !to || !DATE_RE.test(from) || !DATE_RE.test(to)) return NextResponse.json({ success: false, error: "from / to ต้องเป็น YYYY-MM-DD" }, { status: 400 })
    const n = rangeDays(from, to)
    if (!(n >= 1 && n <= RANGE_MAX_DAYS)) return NextResponse.json({ success: false, error: `เลือกได้ 1–${RANGE_MAX_DAYS} วัน` }, { status: 400 })
  }
  const like = sp.get("like")
  if (like && !MONTH_RE.test(like)) return NextResponse.json({ success: false, error: "like ต้องเป็น YYYY-MM" }, { status: 400 })
  try {
    const { months, card } = from && to ? await readRange(from, to, owner, like) : await readScorecard(m, round, owner)
    return NextResponse.json({ success: true, months, data: card })
  } catch (error: unknown) {
    console.error("lkb-delivery API error:", error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 })
  }
}
