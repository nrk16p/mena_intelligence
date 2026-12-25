import { guardRoute } from "@/lib/route-guard"
import { devNoAuth } from "@/lib/lkb-delivery-server"

// ผลงานจัดส่งลาดกระบัง: staff group `lkb_delivery`; managers (`budget`) see it too.
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (devNoAuth()) return <>{children}</> // local preview only (never in production)
  const denied = await guardRoute("/mixer-utilize", (allowedGroups) => allowedGroups.includes("lkb_delivery") || allowedGroups.includes("budget"))
  if (denied) return denied
  return <>{children}</>
}
