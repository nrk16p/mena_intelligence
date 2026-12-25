import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/repair-analysis", (allowedGroups) => allowedGroups.includes("ops"))
  if (denied) return denied
  return <>{children}</>
}
