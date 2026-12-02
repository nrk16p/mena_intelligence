"use client"

import { AlertTriangle, Inbox } from "lucide-react"
import { fmt } from "@/lib/loss-truck"
import { ATMS_LABEL } from "./helpers"

export const Skeleton = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`animate-pulse rounded-lg bg-gray-100 dark:bg-white/6 ${className}`} />
)

export function ErrorBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="flex-1">{msg}</span>
      {onRetry && <button type="button" onClick={onRetry} className="shrink-0 rounded-md px-2 py-0.5 font-medium underline underline-offset-2">ลองใหม่</button>}
    </div>
  )
}

export const EmptyBox = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 px-3 py-6 text-[13px] text-gray-500 dark:border-white/10 dark:text-gray-400">
    <Inbox className="size-4" aria-hidden />{children}
  </div>
)

/** EBIT with sign in text, colour only as a second cue */
export function Ebit({ v, className = "", plain }: { v: number | null | undefined; className?: string; plain?: boolean }) {
  // plain = estimate: never red or green
  const c = v == null ? "text-gray-400" : plain ? "text-gray-600 dark:text-gray-300" : v < 0 ? "text-rose-700 dark:text-rose-400" : "text-gray-800 dark:text-gray-200"
  return <span className={`tabular-nums ${c} ${className}`}>{fmt(v)}</span>
}

const ATMS_STYLE: Record<string, string> = {
  A: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50",
  B: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  "ว": "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800/50",
  "อ": "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-800/50",
  "-": "bg-gray-50 text-gray-500 ring-gray-200 dark:bg-white/5 dark:text-gray-400 dark:ring-white/10",
}
export function AtmsChip({ code, title }: { code: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-medium ring-1 ring-inset ${ATMS_STYLE[code] ?? ATMS_STYLE["-"]}`}>
      <b className="font-bold">{code}</b>{ATMS_LABEL[code] ?? ""}
    </span>
  )
}

export const Chip = ({ children, tone = "gray", title }: { children: React.ReactNode; tone?: "gray" | "amber" | "rose" | "emerald" | "sky"; title?: string }) => {
  const t = {
    gray: "bg-gray-100 text-gray-700 dark:bg-white/8 dark:text-gray-300",
    amber: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
    rose: "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-800/50",
    emerald: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50",
    sky: "bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800/50",
  }[tone]
  return <span title={title} className={`inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-medium ${t}`}>{children}</span>
}

/** Horizontal bar list: label, bar from zero, number. */
export function BarList({ rows, color = "bg-emerald-500", onPick, picked }: {
  rows: { key: string; value: number; label?: string; sub?: string }[]; color?: string; onPick?: (k: string) => void; picked?: string
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)))
  return (
    <ul className="space-y-1">
      {rows.map((r) => {
        // name and numbers on one line, the bar full width under them, so a narrow panel never squeezes the bar
        const inner = (
          <>
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-left text-[13px]" title={r.label ?? r.key}>{r.label ?? r.key}</span>
              <span className="shrink-0 text-right text-[13px] tabular-nums">{fmt(r.value)}</span>
              {r.sub && <span className="w-[44px] shrink-0 text-right text-[12px] text-gray-500 tabular-nums dark:text-gray-400">{r.sub}</span>}
            </span>
            <span className="relative mt-1 block h-1.5 rounded-full bg-gray-100 dark:bg-white/6"><span className={`absolute inset-y-0 left-0 rounded-full ${color}`} style={{ width: `${Math.max(1, (Math.abs(r.value) / max) * 100)}%` }} /></span>
          </>
        )
        return (
          <li key={r.key}>
            {onPick ? (
              <button type="button" aria-pressed={picked === r.key} onClick={() => onPick(r.key)}
                className={`block w-full rounded-lg px-2 py-1 ${picked === r.key ? "bg-emerald-50 ring-1 ring-emerald-300 dark:bg-emerald-950/30 dark:ring-emerald-700/60" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}>{inner}</button>
            ) : <div className="px-2 py-1">{inner}</div>}
          </li>
        )
      })}
    </ul>
  )
}

/** Centred diverging bars: left of axis (negative) = worse than the normal truck. */
export function GapBars({ rows }: { rows: { key: string; label: string; hint: string; v: number | null }[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.v ?? 0)))
  return (
    <ul className="space-y-1" aria-label="ส่วนต่างเทียบคันปกติ (บาท)">
      {rows.map((r) => {
        const v = r.v ?? 0; const w = (Math.abs(v) / max) * 50
        return (
          <li key={r.key} title={r.hint} className="flex items-center gap-2 text-[13px]">
            <span className="w-[88px] shrink-0">{r.label}</span>
            <span className="relative h-2.5 flex-1 rounded-full bg-gray-100 dark:bg-white/6">
              <span className="absolute inset-y-[-2px] left-1/2 w-px bg-gray-300 dark:bg-white/20" />
              {r.v != null && v !== 0 && <span className={`absolute inset-y-0 rounded-full ${v < 0 ? "bg-rose-500" : "bg-gray-400 dark:bg-gray-500"}`} style={v < 0 ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }} />}
            </span>
            <span className={`w-[78px] shrink-0 text-right tabular-nums ${v < 0 ? "font-medium text-rose-700 dark:text-rose-400" : ""}`}>{r.v == null ? "—" : fmt(v)}</span>
            <span className="w-[40px] shrink-0 text-[12px] text-gray-500 dark:text-gray-400">{v < 0 ? "แย่กว่า" : v > 0 ? "ดีกว่า" : ""}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Tiny tag after a money figure: what kind of number it is. Estimates are dashed grey, never red or green. */
export function Tag({ kind }: { kind: "actual" | "est" | "cum" }) {
  const t = {
    actual: ["จริง", "bg-gray-100 text-gray-600 dark:bg-white/8 dark:text-gray-300", "ตัวเลขจริงจาก GPM ที่ปิดเดือนแล้ว"],
    est: ["ประมาณการ", "border border-dashed border-gray-400 text-gray-600 dark:border-gray-500 dark:text-gray-300", "ยังไม่ปิดเดือน คิดจากงานย้อนหลัง"],
    cum: ["สะสม 3 ปี", "bg-gray-100 text-gray-600 dark:bg-white/8 dark:text-gray-300", "ยอดรวมตั้งแต่ปี 67"],
  }[kind]
  return <span title={t[2]} className={`ml-1 inline-block whitespace-nowrap rounded px-1 align-middle text-[11px] font-normal leading-4 ${t[1]}`}>{t[0]}</span>
}

/** Removable filter chip: "กรอง: ยานยนต์ ×" */
export function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} aria-label={`เอาตัวกรอง ${label} ออก`}
      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50">
      {label}<span aria-hidden className="text-[14px] leading-none">×</span>
    </button>
  )
}
