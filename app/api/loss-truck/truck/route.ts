import { NextRequest, NextResponse } from "next/server"
import { ltGate, MONTH_RE, readTruck } from "@/lib/loss-truck-server"

export const dynamic = "force-dynamic"

// One truck's detail for the month: GPM by month (ม.ค.–ล่าสุด), repair 3 years by type, its plant by month, agent proposals.
export async function GET(req: NextRequest) {
  const g = await ltGate()
  if ("error" in g) return NextResponse.json({ success: false, error: g.error }, { status: g.status })
  const month = req.nextUrl.searchParams.get("month") ?? ""
  const k = req.nextUrl.searchParams.get("k") ?? ""
  if (!MONTH_RE.test(month) || !k || k.length > 40) return NextResponse.json({ success: false, error: "ต้องมี month (YYYY-MM) และ k (ทะเบียน)" }, { status: 400 })
  try {
    const data = await readTruck(month, k)
    if (!data) return NextResponse.json({ success: false, error: "ไม่พบรถคันนี้ในเดือนนี้" }, { status: 404 })
    return NextResponse.json({ success: true, data })
  } catch (error: unknown) {
    console.error("loss-truck truck API error:", error)
    return NextResponse.json({ success: false, error: "โหลดข้อมูลรถไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 })
  }
}
