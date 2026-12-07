"use client"

/**
 * Shared look for /mixer-utilize (design canvas 7/12/69): white cards on a #F8FAFC page, slate text, one accent blue,
 * status colours only for a problem (▼ < 80% red · ◆ 80–99.9% amber · ● 100%+ green). Dark mode keeps the app's own surface.
 */
import type { ReactNode } from "react"
import { pctTone } from "@/lib/lkb-delivery"

export type Tone = ReturnType<typeof pctTone>
export const CARD = "rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#14161f]"
export const MUTED = "text-slate-500 dark:text-slate-400"
export const NUM = { fontVariantNumeric: "tabular-nums" } as const

export const TONE_TXT: Record<Tone, string> = {
  good: "text-green-700 dark:text-green-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-red-700 dark:text-red-400", none: "text-slate-500",
}
export const TONE_BG: Record<Tone, string> = {
  good: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300", warn: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  bad: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300", none: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300",
}
export const TONE_HEX: Record<Tone, string> = { good: "#16A34A", warn: "#D97706", bad: "#DC2626", none: "#94A3B8" }
export const TONE_ICON: Record<Tone, string> = { good: "●", warn: "◆", bad: "▼", none: "" }
export const TONE_WORD: Record<Tone, string> = { good: "ถึงเป้า", warn: "ใกล้เป้า", bad: "ต่ำกว่าเป้า", none: "ไม่มีเป้า" }
/** status colours of the design (วิ่งงาน blue, ซ่อม red, ลา amber, ว่าง OP slate, รอสรรหา / ไม่ลงสถานะ light slate) */
export const STATUS_HEX: Record<string, string> = { W: "#2563EB", R: "#DC2626", L: "#D97706", I: "#475569", S: "#94A3B8", N: "#CBD5E1" }

export const pctTxt = (p: number | null | undefined, d = 1) => (p == null ? "—" : `${(p * 100).toFixed(d)}%`)

export function Card({ children, className = "", ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return <section {...rest} className={`${CARD} ${className}`}>{children}</section>
}

export function CardHead({ title, sub, right, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-[16px] font-semibold leading-snug">{title}</h2>
        {sub && <p className={`mt-0.5 text-[12px] font-medium ${MUTED}`}>{sub}</p>}
      </div>
      {right}
    </div>
  )
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-semibold ${TONE_BG[tone]}`}>{children}</span>
}

/** segmented control: grey track, the picked one white with a soft shadow */
export function Seg<T extends string>({ label, value, set, items, disabled, size = "md" }: {
  label: string; value: T; set: (v: T) => void; items: [T, string, boolean?][]; disabled?: boolean; size?: "sm" | "md"
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-[10px] bg-slate-100 p-1 dark:bg-white/[0.06]">
      {items.map(([v, l, off]) => {
        const i = l.indexOf(" (") // phones: "(1–7)" drops so four rounds fit
        const on = value === v
        return (
          <button key={v} type="button" role="radio" aria-checked={on} aria-label={l} disabled={off || disabled} onClick={() => set(v)} title={off ? "ยังไม่ถึงรอบนี้" : l}
            className={`${size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]"} whitespace-nowrap rounded-[7px] ${on
              ? "bg-white font-semibold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.12)] dark:bg-white/15 dark:text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"} disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-slate-600`}>
            {i < 0 ? l : <>{l.slice(0, i)}<span className="hidden sm:inline">{l.slice(i)}</span></>}
          </button>
        )
      })}
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`text-[12px] font-medium ${MUTED}`}>{label}</span>
      {children}
    </div>
  )
}

/** slim bar 0 → 100% of the track, coloured by tone; `mark` draws the 100% tick when the scale runs past it */
export function Meter({ p, tone, max = 1, h = "h-2", marks = [] }: { p: number | null; tone: Tone; max?: number; h?: string; marks?: number[] }) {
  const w = p == null ? 0 : Math.min(1, Math.max(0, p / max)) * 100
  return (
    <span className={`relative block w-full rounded-full bg-slate-100 dark:bg-white/10 ${h}`}>
      <span className={`absolute inset-y-0 left-0 rounded-full ${h}`} style={{ width: `${w}%`, background: TONE_HEX[tone] }} />
      {marks.map((m) => (
        <span key={m} aria-hidden className="absolute -inset-y-0.5 w-px bg-slate-500/70 dark:bg-white/50" style={{ left: `${(m / max) * 100}%` }} />
      ))}
    </span>
  )
}

/** sparkline over 0..max of the series, no axes */
export function Spark({ values, color, label }: { values: number[]; color: string; label: string }) {
  if (values.length < 2) return <span className="block h-7" />
  const lo = Math.min(...values), hi = Math.max(...values)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${hi === lo ? 14 : 26 - ((v - lo) / (hi - lo)) * 24}`).join(" ")
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" width="100%" height="28" role="img" aria-label={label}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
