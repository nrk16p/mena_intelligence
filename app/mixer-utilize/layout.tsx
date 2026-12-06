import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import { devNoAuth } from "@/lib/lkb-delivery-server"

// ผลงานจัดส่งลาดกระบัง: staff group `lkb_delivery`; managers (`budget`) see it too.
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (devNoAuth()) return <>{children}</> // local preview only (never in production)
  const session = await getServerSession(authOptions)
  if (!session) redirect("/login")
  const { allowedGroups } = await getUserPermissions(session.user?.email)
  if (!(allowedGroups.includes("lkb_delivery") || allowedGroups.includes("budget"))) redirect("/unauthorized")
  return <>{children}</>
}
