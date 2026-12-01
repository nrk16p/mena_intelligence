import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import { budgetBranches } from "@/lib/budget-access"

// `budget` sees both branches; the VS keys (budget_vs_lb / budget_vs_sb) one branch each — the API picks which.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect("/login")
  const { allowedGroups } = await getUserPermissions(session.user?.email)
  if (!budgetBranches(allowedGroups).length) redirect("/unauthorized")
  return <>{children}</>
}
