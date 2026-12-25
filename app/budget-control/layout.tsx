import { guardRoute } from "@/lib/route-guard"
import { budgetBranches } from "@/lib/budget-access"

// `budget` sees both branches; the VS keys (budget_vs_lb / budget_vs_sb) one branch each — the API picks which.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/budget-control", (allowedGroups) => budgetBranches(allowedGroups).length > 0)
  if (denied) return denied
  return <>{children}</>
}
