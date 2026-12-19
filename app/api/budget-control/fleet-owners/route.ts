import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import clientPromise from "@/lib/mongo"
import { isBiUser } from "@/lib/bi"
import { OWNERS, validateOwners } from "@/lib/fleet-owners"
import { canEditOwners, canSeeBranch } from "@/lib/budget-access"

// ผู้ดูแลฟลีท (ทีม VS): one doc per branch in analytics.fleet_owners. Until someone saves, the starting list in
// lib/fleet-owners.ts is used. The BI team and the ศลบ VS team (budget_vs_lb) can save; other viewers only read.
export const dynamic = "force-dynamic"

const BRANCH = "ศลบ"
const fail = (status: number, error: string) => NextResponse.json({ success: false, error }, { status })
type Doc = { _id: string; owners: { nick: string; fleets: string[] }[]; updated_at: Date; updated_by: string }
const col = async () => (await clientPromise).db("analytics").collection<Doc>("fleet_owners")

export async function GET() {
  const session = await getServerSession(authOptions)
  const { allowedGroups } = await getUserPermissions(session?.user?.email)
  if (!session || !canSeeBranch(allowedGroups, BRANCH)) return fail(403, "Forbidden")
  const canEdit = canEditOwners(allowedGroups, isBiUser(session.user?.email))
  try {
    const doc = await (await col()).findOne({ _id: BRANCH }, { maxTimeMS: 5000 })
    if (!doc) return NextResponse.json({ success: true, source: "default", owners: OWNERS, updatedAt: null, canEdit })
    return NextResponse.json({ success: true, source: "saved", owners: doc.owners, updatedAt: doc.updated_at, canEdit })
  } catch (error: unknown) {
    // Don't take the ตาม VS table down with it: fall back to the starting list and say why (error class only).
    console.error("fleet-owners GET:", error instanceof Error ? error.message : error)
    const e = error as { codeName?: string; name?: string }
    return NextResponse.json({ success: true, source: "default", owners: OWNERS, updatedAt: null, canEdit, warn: e?.codeName ?? e?.name ?? "error" })
  }
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const { allowedGroups } = await getUserPermissions(session?.user?.email)
  if (!session || !canSeeBranch(allowedGroups, BRANCH)) return fail(403, "Forbidden")
  if (!canEditOwners(allowedGroups, isBiUser(session.user?.email))) return fail(403, "แก้รายชื่อได้เฉพาะทีม VS ลาดกระบัง และทีม BI")
  const body = await req.json().catch(() => null)
  const v = validateOwners(body?.owners)
  if (!v.ok) return fail(400, v.error)
  try {
    const updated_at = new Date()
    await (await col()).updateOne(
      { _id: BRANCH },
      { $set: { owners: v.owners, updated_at, updated_by: String(session.user?.email ?? "") } },
      { upsert: true },
    )
    console.log(`fleet-owners saved: ${v.owners.length} owners, ${v.owners.reduce((s, o) => s + o.fleets.length, 0)} fleets`)
    return NextResponse.json({ success: true, source: "saved", owners: v.owners, updatedAt: updated_at })
  } catch (error: unknown) {
    console.error("fleet-owners PUT:", error instanceof Error ? error.message : error)
    return fail(500, "บันทึกไม่สำเร็จ ลองกดใหม่อีกครั้ง")
  }
}
