import { guardRoute } from "@/lib/route-guard"

// ระยะทาง GPS: same `gps` group the menu entry uses
export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/gps/distance", (allowedGroups) => allowedGroups.includes("gps"))
  if (denied) return denied
  return <>{children}</>
}
