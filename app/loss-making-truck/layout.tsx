import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import { devNoAuth } from "@/lib/loss-truck-server"

// รถขาดทุน sits under ผู้บริหาร with the same group as ควบคุมงบประมาณ (`budget`, user 2/12/69).
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (devNoAuth()) return <>{children}</> // local preview only (never in production)
  const session = await getServerSession(authOptions)
  if (!session) redirect("/login")
  const { allowedGroups } = await getUserPermissions(session.user?.email)
  if (!allowedGroups.includes("budget")) redirect("/unauthorized")
  return <>{children}</>
}
