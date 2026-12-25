import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/stock-budget-ladkrabang", (allowedGroups) => allowedGroups.includes("procurement"))
  if (denied) return denied
  return <>{children}</>
}
