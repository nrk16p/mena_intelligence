import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/repair-daily", (allowedGroups) => allowedGroups.includes("maintenance"))
  if (denied) return denied
  return <>{children}</>
}
