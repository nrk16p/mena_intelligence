import { NextRequest, NextResponse } from "next/server"
import { DATE_RE, RANGE_MAX_DAYS, rangeDays } from "@/lib/lkb-delivery"
import { lkbUser, readTruck } from "@/lib/lkb-delivery-server"

export const dynamic = "force-dynamic"

// ผลงานจัดส่งลาดกระบัง · row detail: one truck's days (สถานะ, แพล้นท์, ยอด) and the ATMS ticket lines behind them.
export async function GET(req: NextRequest) {
  const user = await lkbUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const plate = (sp.get("plate") ?? "").trim()
  const from = sp.get("from") ?? "", to = sp.get("to") ?? ""
  if (!plate || plate.length > 30) return NextResponse.json({ success: false, error: "ต้องระบุทะเบียน" }, { status: 400 })
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return NextResponse.json({ success: false, error: "from / to ต้องเป็น YYYY-MM-DD" }, { status: 400 })
  const n = rangeDays(from, to)
  if (!(n >= 1 && n <= RANGE_MAX_DAYS)) return NextResponse.json({ success: false, error: `เลือกได้ 1–${RANGE_MAX_DAYS} วัน` }, { status: 400 })
  try {
    return NextResponse.json({ success: true, data: await readTruck(plate, from, to) })
  } catch (error: unknown) {
    console.error("lkb-delivery truck API error:", error)
    return NextResponse.json({ success: false, error: "โหลดรายละเอียดไม่ได้" }, { status: 500 })
  }
}
