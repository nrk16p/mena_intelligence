import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/asia-plant-analysis", (allowedGroups) => allowedGroups.includes("mixer"))
  if (denied) return denied
  return <>{children}</>
}
