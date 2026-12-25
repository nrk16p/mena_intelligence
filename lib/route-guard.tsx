import { redirect } from "next/navigation"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getUserPermissions, type UserPermissions } from "@/lib/permissions"
import { PermissionLoadError } from "@/components/permission-load-error"

/**
 * Route-layout guard. Signed out → /login?callbackUrl=<path> (back to the same page after sign-in);
 * no access → /unauthorized?from=<path> (the access request names the page);
 * permission lookup failed → an error screen with a retry link, not "no access".
 * Returns null when the user may see the page, otherwise the element to render instead.
 */
export async function guardRoute(
  path: string,
  allowed: (allowedGroups: string[], perms: UserPermissions) => boolean
): Promise<React.ReactElement | null> {
  const session = await getServerSession(authOptions)
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(path)}`)
  const perms = await getUserPermissions(session.user?.email)
  if (perms.error) return <PermissionLoadError path={path} />
  if (!allowed(perms.allowedGroups, perms)) redirect(`/unauthorized?from=${encodeURIComponent(path)}`)
  return null
}
