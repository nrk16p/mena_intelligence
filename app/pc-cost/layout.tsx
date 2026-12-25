import { guardRoute } from "@/lib/route-guard"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const denied = await guardRoute("/pc-cost", (allowedGroups) => allowedGroups.includes("ops"))
  if (denied) return denied
  return (
    <>
      {/* JetBrains Mono for the .watt-mono KPI numbers — only this page uses it, so it loads here, not on every page */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap"
        precedence="default"
      />
      {children}
    </>
  )
}
