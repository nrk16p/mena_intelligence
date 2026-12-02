import { NextRequest, NextResponse } from "next/server"
import { ObjectId } from "mongodb"
import clientPromise from "@/lib/mongo"
import { COL_NOTES, DB, deptKey, NoteInput, NotePatch } from "@/lib/loss-truck"
import { ltUser, MONTH_RE, readSnapshot } from "@/lib/loss-truck-server"

export const dynamic = "force-dynamic"

// Meeting notes (analytics.loss_truck_notes). Anyone who can open the page reads and adds notes and moves their status;
// a note is deleted only by the person who wrote it or an admin. Truck facts on a note come from the snapshot, not the client.
const col = async () => (await clientPromise).db(DB).collection(COL_NOTES)
const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status })
const oid = (s: string | null) => (s && ObjectId.isValid(s) ? new ObjectId(s) : null)
const out = (d: Record<string, unknown>) => ({ ...d, _id: String(d._id) })

export async function GET(req: NextRequest) {
  if (!(await ltUser())) return bad("Forbidden", 403)
  const month = req.nextUrl.searchParams.get("month") ?? ""
  if (!MONTH_RE.test(month)) return bad("month ต้องเป็น YYYY-MM")
  try {
    const rows = await (await col()).find({ month }, { maxTimeMS: 10000 }).sort({ created_at: 1 }).limit(2000).toArray()
    return NextResponse.json({ success: true, data: rows.map(out) })
  } catch (e: unknown) {
    console.error("loss-truck notes GET:", e); return bad(e instanceof Error ? e.message : "Internal Server Error", 500)
  }
}

export async function POST(req: NextRequest) {
  const user = await ltUser()
  if (!user) return bad("Forbidden", 403)
  const parsed = NoteInput.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return bad("ข้อมูลโน้ตไม่ครบหรือไม่ถูกต้อง")
  const n = parsed.data
  try {
    const { snap } = await readSnapshot(n.month)
    const t = snap?.trucks.find((x) => x.k === n.k)
    if (!t) return bad("ไม่พบรถคันนี้ในเดือนนี้", 404)
    const now = new Date().toISOString()
    const doc = { ...n, no: t.no, plate: t.k, fleet: t.fleet, ebit: t.ebit, streak: t.streak, cause_dept: deptKey(t.dept), cause: t.cause ?? "",
      status: "เปิด", created_by: user.email, created_at: now }
    const r = await (await col()).insertOne(doc)
    return NextResponse.json({ success: true, data: out({ ...doc, _id: r.insertedId }) })
  } catch (e: unknown) {
    console.error("loss-truck notes POST:", e); return bad(e instanceof Error ? e.message : "Internal Server Error", 500)
  }
}

export async function PATCH(req: NextRequest) {
  const user = await ltUser()
  if (!user) return bad("Forbidden", 403)
  const id = oid(req.nextUrl.searchParams.get("id"))
  const p = NotePatch.safeParse(await req.json().catch(() => null))
  if (!id || !p.success) return bad("ต้องมี id และสถานะที่ถูกต้อง")
  try {
    const r = await (await col()).updateOne({ _id: id }, { $set: { status: p.data.status, updated_at: new Date().toISOString(), updated_by: user.email } })
    return r.matchedCount ? NextResponse.json({ success: true }) : bad("ไม่พบโน้ตนี้", 404)
  } catch (e: unknown) {
    console.error("loss-truck notes PATCH:", e); return bad(e instanceof Error ? e.message : "Internal Server Error", 500)
  }
}

export async function DELETE(req: NextRequest) {
  const user = await ltUser()
  if (!user) return bad("Forbidden", 403)
  const id = oid(req.nextUrl.searchParams.get("id"))
  if (!id) return bad("ต้องมี id")
  try {
    const c = await col(); const d = await c.findOne({ _id: id }, { projection: { created_by: 1 } })
    if (!d) return bad("ไม่พบโน้ตนี้", 404)
    if (d.created_by !== user.email && !user.isAdmin) return bad("ลบได้เฉพาะโน้ตที่ตัวเองจด", 403)
    await c.deleteOne({ _id: id })
    return NextResponse.json({ success: true })
  } catch (e: unknown) {
    console.error("loss-truck notes DELETE:", e); return bad(e instanceof Error ? e.message : "Internal Server Error", 500)
  }
}
