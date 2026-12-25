import { NextResponse } from "next/server"
import { lkbUser, readTodo } from "@/lib/lkb-delivery-server"

export const dynamic = "force-dynamic"

// ผลงานจัดส่งลาดกระบัง · "วันนี้ต้องทำอะไร": trucks to act on, from the newest status day (read-only).
export async function GET() {
  const user = await lkbUser()
  if (!user) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  try {
    return NextResponse.json({ success: true, data: await readTodo() })
  } catch (error: unknown) {
    console.error("lkb-delivery todo error:", error)
    return NextResponse.json({ success: false, error: "โหลดข้อมูลไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 })
  }
}
