"use client"

import { useSyncExternalStore } from "react"
import { Moon, Sun } from "lucide-react"

// The inline script in app/layout.tsx sets the "dark" class before paint; the button follows that class.
function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => obs.disconnect()
}
const isDarkNow = () => document.documentElement.classList.contains("dark")

export function ThemeToggle({ collapsed }: { collapsed: boolean }) {
  const dark = useSyncExternalStore(subscribe, isDarkNow, () => false)
  const label = dark ? "โหมดสว่าง" : "โหมดมืด"

  function toggle() {
    const next = !dark
    document.documentElement.classList.toggle("dark", next)
    try {
      localStorage.setItem("theme", next ? "dark" : "light")
    } catch {
      /* blocked storage: the choice lasts until reload */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className={`
        flex items-center gap-2.5 rounded-lg py-2 text-[13px] font-medium transition-all duration-150
        text-gray-500 dark:text-gray-400
        hover:bg-gray-100 dark:hover:bg-white/6 hover:text-gray-700 dark:hover:text-gray-300
        ${collapsed ? "justify-center px-0 w-full" : "px-2.5 w-full"}
      `}
    >
      {dark
        ? <Sun size={15} className="shrink-0" aria-hidden="true" />
        : <Moon size={15} className="shrink-0" aria-hidden="true" />
      }
      {!collapsed && <span>{label}</span>}
    </button>
  )
}
