import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import clientPromise from "@/lib/mongo"
import { budgetBranches, budgetScope, canCheckPr, resolveBranch, snapshotForViewer } from "@/lib/budget-access"
import { isBiUser } from "@/lib/bi"
import { isClosedMonth } from "@/lib/budget-check"
import { ytdRows } from "@/lib/budget-ytd"

// ควบคุมงบประมาณ: reads the snapshot the mena-backend-services job `budget-control` writes every hour
// (analytics.budget_control_snapshots, one doc per branch × month). Nothing is computed here.
// A user only gets the branches their groups allow: no branch asked → their first one; a branch they can't see → 403.
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const { allowedGroups } = await getUserPermissions(session?.user?.email)
  const branch = resolveBranch(allowedGroups, req.nextUrl.searchParams.get("branch"))
  if (!session || !branch) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  }
  const branches = budgetBranches(allowedGroups)
  try {
    const month = req.nextUrl.searchParams.get("month")
    const col = (await clientPromise).db("analytics").collection("budget_control_snapshots")
    const months = await col
      .find({ branch }, { projection: { _id: 0, month: 1 } })
      .sort({ month: -1 })
      .limit(24)
      .maxTimeMS(10000)
      .toArray()
    const pick = month && /^\d{4}-\d{2}$/.test(month) ? month : months[0]?.month
    const doc = pick
      ? await col.findOne({ _id: `${branch}|${pick}` as unknown as never }, { maxTimeMS: 10000 })
      : null
    // non-BI users get only what their view shows (see snapshotForViewer)
    const bi = isBiUser(session.user?.email)
    const data = snapshotForViewer(doc, bi)
    // สะสมทั้งปี: the group × category rows of January → the picked month (rows are open to every viewer of the page)
    const yearDocs = pick
      ? await col
        .find({ branch, month: { $gte: `${pick.slice(0, 4)}-01`, $lte: pick } }, { projection: { _id: 0, month: 1, rows: 1 } })
        .limit(12)
        .maxTimeMS(10000)
        .toArray()
      : []
    const ytd = pick ? ytdRows(yearDocs as unknown as Parameters<typeof ytdRows>[0], pick, (m) => isClosedMonth(m)) : null
    return NextResponse.json({ success: true, branch, branches, scope: budgetScope(allowedGroups), canCheck: canCheckPr(allowedGroups, bi), months: months.map((m) => m.month), data, ytd })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error"
    console.error("budget-control API error:", error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
