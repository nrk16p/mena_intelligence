import { guardRoute } from "@/lib/route-guard"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/admin", (_groups, { isAdmin }) => isAdmin)
  if (denied) return denied
  return <>{children}</>
}
