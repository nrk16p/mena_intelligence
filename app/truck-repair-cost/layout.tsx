import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/truck-repair-cost", (allowedGroups) => allowedGroups.includes("vehicle"))
  if (denied) return denied
  return <>{children}</>
}
