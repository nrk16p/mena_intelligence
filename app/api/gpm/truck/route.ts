import { NextRequest, NextResponse } from "next/server"
import { gpmUser, readTruck, PLATE_RE, YEAR_RE } from "@/lib/gpm-server"

export const dynamic = "force-dynamic"

// One truck's months of the year with the texts (ทำไม · ควรทำ), for the truck box of /gpm. Fetched when a row is opened.
export async function GET(req: NextRequest) {
  const user = await gpmUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const plate = sp.get("plate") ?? "", y = sp.get("year") ?? ""
  if (!PLATE_RE.test(plate)) return NextResponse.json({ success: false, error: "plate ไม่ถูกต้อง" }, { status: 400 })
  if (!YEAR_RE.test(y)) return NextResponse.json({ success: false, error: "year ต้องเป็น ค.ศ. 4 หลัก" }, { status: 400 })
  try {
    const rows = await readTruck(plate, Number(y))
    return NextResponse.json({ success: true, data: { plate, year: Number(y), rows } }, { headers: { "Cache-Control": "private, max-age=600" } })
  } catch (error: unknown) {
    console.error("gpm truck API error:", error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 })
  }
}
