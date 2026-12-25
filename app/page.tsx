import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions } from "@/lib/permissions"
import HomeClient from "@/components/home-client"
import { PermissionLoadError } from "@/components/permission-load-error"

export default async function HomePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) redirect("/login")
  const { isAdmin, allowedGroups, error } = await getUserPermissions(session.user.email)
  // a failed lookup is not "no access": don't send approved users to รอการอนุมัติสิทธิ์
  if (error) return <PermissionLoadError path="/" />
  if (!isAdmin && allowedGroups.length === 0) {
    redirect("/pending-access")
  }
  return <HomeClient allowedGroups={allowedGroups} />
}
