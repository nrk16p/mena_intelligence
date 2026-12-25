"use client"

import { usePathname } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import { Menu, Search } from "lucide-react"
import { Sidebar } from "./sidebar"
import { AiChatWidget } from "./ai-chat-widget"
import { CommandPalette } from "./command-palette"
import { openPalette } from "./nav-prefs"

export function AppShell({
  children,
  allowedGroups,
}: {
  children: React.ReactNode
  allowedGroups: string[]
}) {
  const pathname = usePathname()
  // Phone drawer open/closed. Phone vs desktop layout is CSS (md:), so the first paint is right on both.
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  // Close the drawer when the page changes (menu link, ⌘K, back button).
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setSidebarOpen(false)
  }

  // Esc closes the drawer and puts focus back on the menu button.
  useEffect(() => {
    if (!sidebarOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSidebarOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sidebarOpen])

  if (pathname === "/login") {
    return <div className="w-full h-full">{children}</div>
  }

  // No access yet: no empty sidebar, ⌘K palette or AI chat, just the request-access page.
  if (pathname === "/pending-access" || (pathname === "/unauthorized" && allowedGroups.length === 0)) {
    return <main className="w-full h-full overflow-y-auto px-4 sm:px-8 py-5 sm:py-7">{children}</main>
  }

  return (
    <>
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <Sidebar
        mobileOpen={sidebarOpen}
        onMobileClose={() => setSidebarOpen(false)}
        allowedGroups={allowedGroups}
      />
      <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-7 min-w-0">
        <div className="flex items-center gap-3 mb-4 md:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="เปิดเมนู"
            aria-expanded={sidebarOpen}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/8 transition-colors"
          >
            <Menu size={16} />
          </button>
          <span className="flex-1 text-sm font-semibold text-gray-700 dark:text-gray-300">Mena Intel</span>
          <button
            type="button"
            onClick={openPalette}
            aria-label="ค้นหาหน้า"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/8 transition-colors"
          >
            <Search size={16} />
          </button>
        </div>
        {children}
      </main>
      <CommandPalette allowedGroups={allowedGroups} />
      <AiChatWidget />
    </>
  )
}
