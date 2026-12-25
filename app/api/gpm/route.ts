import { NextRequest, NextResponse } from "next/server"
import { gpmUser, readYear, YEAR_RE } from "@/lib/gpm-server"

export const dynamic = "force-dynamic"

// ภาพรวมกำไรรถโม่ (GPM): every truck-month of one year from mena-bi.truckPL, packed; the page adds it up itself.
export async function GET(req: NextRequest) {
  const user = await gpmUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  const y = req.nextUrl.searchParams.get("year")
  if (y && !YEAR_RE.test(y)) return NextResponse.json({ success: false, error: "year ต้องเป็น ค.ศ. 4 หลัก" }, { status: 400 })
  try {
    const data = await readYear(y ? Number(y) : null)
    // the file changes once a month: the browser may keep it ten minutes (private = never a shared cache)
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, max-age=600" } })
  } catch (error: unknown) {
    console.error("gpm API error:", error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 })
  }
}
