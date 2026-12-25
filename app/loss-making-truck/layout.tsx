import { guardRoute } from "@/lib/route-guard"
import { devNoAuth } from "@/lib/loss-truck-server"

// รถขาดทุน sits under ผู้บริหาร with the same group as ควบคุมงบประมาณ (`budget`, user 2/12/69).
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (devNoAuth()) return <>{children}</> // local preview only (never in production)
  const denied = await guardRoute("/loss-making-truck", (allowedGroups) => allowedGroups.includes("budget"))
  if (denied) return denied
  return <>{children}</>
}
