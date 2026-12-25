import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/stock-onhand-kpi", (allowedGroups) => allowedGroups.includes("procurement"))
  if (denied) return denied
  return (
    <>
      {/* PropertyVue design system fonts — scoped to this page */}
      <link
        href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@600;700;900&family=DM+Sans:wght@400;500;700&family=Fira+Code:wght@400;600&display=swap"
        rel="stylesheet"
      />
      {children}
    </>
  )
}
