import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import { canSeeGpm } from "@/lib/gpm"
import { devNoAuth } from "@/lib/gpm-server"

// ภาพรวมกำไรรถโม่ (GPM): ผู้บริหาร (`budget`) and ผู้จัดการฟลีท (`gpm`); the two API routes check the same groups.
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (devNoAuth()) return <>{children}</> // local preview only (never in production)
  const session = await getServerSession(authOptions)
  if (!session) redirect("/login")
  const { allowedGroups } = await getUserPermissions(session.user?.email)
  if (!canSeeGpm(allowedGroups)) redirect("/unauthorized")
  return <>{children}</>
}
