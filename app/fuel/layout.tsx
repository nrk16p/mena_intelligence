import { guardRoute } from "@/lib/route-guard"

export default async function FuelLayout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/fuel", (allowedGroups) => allowedGroups.includes("fuel"))
  if (denied) return denied
  return <>{children}</>
}
