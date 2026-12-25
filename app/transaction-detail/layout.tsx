import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/transaction-detail", (allowedGroups) => allowedGroups.includes("ops"))
  if (denied) return denied
  return <>{children}</>
}
