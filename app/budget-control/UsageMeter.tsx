"use client"

import { Flame } from "lucide-react"
import { usageTier, type UsageTier } from "@/lib/budget-check"

// ใช้ไป colour on every view (user 30/11/69): <80 green · 80–89 yellow · 90–100 red · >100 purple→red with a flame.
export const TIER: Record<UsageTier, { bar: string; ink: string; word: string; pill: string }> = {
  ok: { bar: "#10B981", ink: "text-emerald-700 dark:text-emerald-400", word: "ยังไหว", pill: "border-emerald-300 text-emerald-800 dark:border-emerald-800 dark:text-emerald-300" },
  warn: { bar: "#F59E0B", ink: "text-amber-700 dark:text-amber-400", word: "ใกล้เต็ม", pill: "border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-300" },
  risk: { bar: "#EF4444", ink: "text-red-700 dark:text-red-400", word: "เกือบหมด", pill: "border-red-300 text-red-700 dark:border-red-800 dark:text-red-400" },
  over: { bar: "linear-gradient(90deg,#9D174D,#DC2626)", ink: "text-pink-700 dark:text-pink-400", word: "เกินงบ", pill: "border-pink-400 text-pink-700 dark:border-pink-800 dark:text-pink-400" },
}

/** 72px bar + % for table rows. pct = null when there is no budget. */
export function UsageMeter({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-gray-400">—</span>
  const r = Math.round(pct)
  const t = TIER[usageTier(r)]
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative inline-block h-1.5 w-[72px] overflow-hidden rounded bg-gray-200 dark:bg-white/10">
        <span className="absolute inset-y-0 left-0" style={{ width: `${Math.min(Math.max(r, 0), 100)}%`, background: t.bar }} />
      </span>
      <span className={`inline-flex min-w-[52px] items-center justify-end gap-0.5 ${t.ink}`}>
        {usageTier(r) === "over" && <Flame size={13} aria-hidden="true" className="text-orange-500" />}
        {r}%
      </span>
    </span>
  )
}

export function TierLegend() {
  const items: [UsageTier, string][] = [["ok", "ต่ำกว่า 80%"], ["warn", "80–89%"], ["risk", "90–100%"], ["over", "เกิน 100%"]]
  return (
    <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-gray-500 dark:text-gray-400">
      ใช้ไป
      {items.map(([k, label]) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded" style={{ background: TIER[k].bar }} />
          {label}
          {k === "over" && <Flame size={12} aria-hidden="true" className="text-orange-500" />}
        </span>
      ))}
    </span>
  )
}
