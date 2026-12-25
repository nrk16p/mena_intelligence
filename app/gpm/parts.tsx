"use client"

/** Chart pieces of /gpm, drawn in plain HTML so every mark carries its own number (user: "ทุกแท่งมีตัวเลข"). */
import { useContext } from "react"
import { BigCtx, NUMS } from "@/app/mixer-utilize/dash"
import { TH_MONTH, fmtBaht } from "@/lib/gpm"

export const PROFIT = "var(--gp-profit)", LOSS = "var(--gp-loss)", COST = "var(--dash-mut)"
export const signColor = (v: number) => (v < 0 ? LOSS : PROFIT)
export const EMPTY = <p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ไม่มีข้อมูลตามตัวกรอง</p>
/** tint of a table cell: the number stays in ink, the colour only says which side of zero and how far */
export const tint = (v: number | null, max: number, color?: string) =>
  v == null || !max ? undefined : { background: `color-mix(in srgb, ${color ?? signColor(v)} ${Math.round(Math.min(1, Math.abs(v) / max) * 34)}%, transparent)` }

// ── bridge: totals stand on zero, steps float from the running total ──
export type Step = { k: string; label: string; v: number; kind: "total" | "delta" | "cost"; right?: string; note?: string }
/** where each step starts and ends on the running total (a cost step takes its amount off) */
function layout(steps: Step[]) {
  const out: (Step & { a: number; b: number; d: number })[] = []
  let run = 0
  for (const s of steps) {
    if (s.kind === "total") { run = s.v; out.push({ ...s, a: 0, b: s.v, d: s.v }); continue }
    const d = s.kind === "cost" ? -s.v : s.v, a = run
    run += d
    out.push({ ...s, a, b: run, d })
  }
  return out
}
export function Waterfall({ steps }: { steps: Step[] }) {
  const big = useContext(BigCtx)
  const bars = layout(steps)
  const ends = bars.flatMap((x) => [x.a, x.b]), lo = Math.min(0, ...ends), hi = Math.max(0, ...ends), span = hi - lo || 1
  const x = (v: number) => ((v - lo) / span) * 100
  return (
    <ul className="flex flex-1 flex-col justify-evenly" style={NUMS}>
      {bars.map((s) => {
        const total = s.kind === "total", left = x(Math.min(s.a, s.b)), w = Math.abs(x(s.b) - x(s.a))
        const color = total ? signColor(s.v) : s.kind === "cost" ? COST : signColor(s.d)
        return (
          <li key={s.k} title={s.note ? `${s.label} · ${s.note}` : s.label} className={`grid grid-cols-[96px_minmax(0,1fr)_112px] items-center gap-2 ${big ? "py-1.5 text-[14px]" : "py-[3px] text-[12px]"}`}>
            <span className={`truncate text-right ${total ? "font-bold text-(--dash-ink)" : "text-(--dash-ink-2)"}`}>{s.label}</span>
            <span className={`relative block ${big ? "h-6" : "h-4"}`}>
              <span aria-hidden className="absolute inset-y-[-3px] w-px bg-(--dash-axis)" style={{ left: `${x(0)}%` }} />
              <span className="absolute inset-y-0 rounded-[3px]" style={{ left: `${left}%`, width: `max(2px, ${w}%)`, background: color, opacity: total ? 1 : 0.82 }} />
            </span>
            <span className="whitespace-nowrap"><b className="font-semibold text-(--dash-ink)">{total ? fmtBaht(s.v) : `${s.d > 0 ? "+" : ""}${fmtBaht(s.d)}`}</b>{s.right ? <span className="ml-1 text-(--dash-mut)">{s.right}</span> : null}</span>
          </li>
        )
      })}
    </ul>
  )
}

// ── ranked bars either side of zero ──
export type BarRow = { k: string; name: string; v: number; text: string; muted?: boolean; title?: string; on?: boolean; onClick?: () => void }
export function DivBars({ rows, nameW = 104, textW = 148 }: { rows: BarRow[]; nameW?: number; textW?: number }) {
  const big = useContext(BigCtx)
  if (!rows.length) return EMPTY
  const lo = Math.min(0, ...rows.map((r) => r.v)), hi = Math.max(0, ...rows.map((r) => r.v)), span = hi - lo || 1
  const zero = ((0 - lo) / span) * 100
  return (
    <ul className="flex flex-1 flex-col justify-evenly gap-1" style={NUMS}>
      {rows.map((r) => {
        const w = (Math.abs(r.v) / span) * 100
        const row = (
          <>
            <span className={`truncate text-right ${r.on ? "font-bold text-(--dash-ink)" : "text-(--dash-ink-2)"}`}>{r.name}</span>
            <span className={`relative block ${big ? "h-6" : "h-4"}`}>
              <span aria-hidden className="absolute inset-y-[-2px] w-px bg-(--dash-axis)" style={{ left: `${zero}%` }} />
              <span className="absolute inset-y-0 rounded-[3px]" style={{ left: `${r.v < 0 ? zero - w : zero}%`, width: `max(2px, ${w}%)`, background: r.muted ? "var(--dash-axis)" : signColor(r.v) }} />
            </span>
            <span className={`whitespace-nowrap text-left font-semibold ${r.muted ? "text-(--dash-mut)" : "text-(--dash-ink)"}`}>{r.text}</span>
          </>
        )
        const cls = `grid w-full items-center gap-2 rounded-md px-1 ${big ? "text-[14px]" : "text-[12px]"} ${r.on ? "bg-(--dash-hover)" : ""}`
        const style = { gridTemplateColumns: `${nameW}px minmax(0,1fr) ${textW}px` }
        return (
          <li key={r.k} title={r.title}>
            {r.onClick ? <button type="button" onClick={r.onClick} className={`${cls} cursor-pointer hover:bg-(--dash-hover)`} style={style}>{row}</button> : <span className={cls} style={style}>{row}</span>}
          </li>
        )
      })}
    </ul>
  )
}

// ── columns over time (or over groups), a label on every one ──
export type Col = { k: string; name: string; v: number | null; text: string; short?: string; under?: string; dim?: boolean; title?: string; onClick?: () => void }
/**
 * `dense` = one of many small charts side by side: smaller type, same rules (a number on every bar, every name shown).
 * `domain` = [lowest, highest] when the columns are one chart cut into rows and must share a scale.
 * `swap` = [class of the short label, class of the full one] (container-query classes): which of `short` and `text` shows at which width.
 */
export function Cols({ cols, height = 190, color, dense, domain, swap }: { cols: Col[]; height?: number; color?: string; dense?: boolean; domain?: [number, number]; swap?: [string, string] }) {
  const big = useContext(BigCtx)
  const H = big ? Math.round(height * 1.7) : height
  const small = !!dense && !big
  const vals = cols.map((c) => c.v ?? 0), max = Math.max(0, ...vals, domain?.[1] ?? 0), min = Math.min(0, ...vals, domain?.[0] ?? 0)
  const pad = small ? 15 : 18, room = H - pad - (min < 0 ? pad : 0), span = max - min || 1
  const numCls = big ? "text-[13.5px]" : small ? "text-[10.5px]" : "text-[11.5px]", nameCls = big ? "text-[13px]" : small ? "text-[10.5px]" : "text-[11.5px]"
  const zero = pad + (max / span) * room // px from the top of the plot to the zero line
  return (
    <div className="flex flex-1 items-stretch gap-1" style={NUMS}>
      {cols.map((c) => {
        const v = c.v ?? 0, h = Math.max(c.v == null ? 0 : 2, (Math.abs(v) / span) * room)
        const body = (
          <>
            <span className="relative block w-full" style={{ height: H }}>
              <span aria-hidden className="absolute inset-x-0 h-px bg-(--dash-axis)" style={{ top: zero }} />
              {c.v != null && <span className="absolute inset-x-[12%] rounded-[3px]" style={{ top: v < 0 ? zero : zero - h, height: h, background: color ?? signColor(v), opacity: c.dim ? 0.38 : 1 }} />}
              <span className={`absolute inset-x-0 whitespace-nowrap text-center font-semibold leading-none ${numCls} ${c.dim ? "text-(--dash-ink-2)" : "text-(--dash-ink)"}`} style={v < 0 ? { top: zero + h + 3 } : { top: zero - h - (big ? 16 : small ? 12 : 14) }}>{swap && c.short != null && c.short !== c.text ? <><span className={swap[0]}>{c.short}</span><span className={swap[1]}>{c.text}</span></> : c.text}</span>
            </span>
            <span className={`mt-1 block whitespace-nowrap text-center leading-tight ${nameCls} ${c.dim ? "text-(--dash-mut)" : small ? "text-(--dash-ink-2)" : "font-semibold text-(--dash-ink)"}`}>{c.name}</span>
            {c.under != null && <span className={`block text-center leading-tight text-(--dash-mut) ${big ? "text-[12.5px]" : "text-[11px]"}`}>{c.under}</span>}
          </>
        )
        return c.onClick
          ? <button key={c.k} type="button" title={c.title} onClick={c.onClick} className="min-w-0 flex-1 cursor-pointer rounded-md hover:bg-(--dash-hover)">{body}</button>
          : <span key={c.k} title={c.title} className="min-w-0 flex-1">{body}</span>
      })}
    </div>
  )
}

/** a truck's (or a fleet's) months as small bars: up = profit, down = loss, so the sign never rests on colour alone */
export function Strip({ values, months }: { values: (number | null)[]; months: number[] }) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v ?? 0)))
  return (
    <span className="inline-flex h-6 items-center gap-[2px]" role="img" aria-label={values.map((v, i) => `${TH_MONTH[months[i]]} ${v == null ? "ไม่มีข้อมูล" : fmtBaht(v)}`).join(" · ")}>
      {values.map((v, i) => {
        const h = v == null ? 0 : Math.max(3, Math.round((Math.abs(v) / max) * 11))
        return (
          <span key={i} title={`${TH_MONTH[months[i]]} · ${v == null ? "ไม่มีข้อมูล" : fmtBaht(v)}`} className="relative block h-6 w-[7px]">
            {v == null ? <span className="absolute left-[2px] top-[11px] size-[3px] rounded-full bg-(--dash-axis)" /> : <span className="absolute inset-x-0 rounded-[1.5px]" style={v < 0 ? { top: 12, height: h, background: LOSS } : { bottom: 12, height: h, background: PROFIT }} />}
          </span>
        )
      })}
    </span>
  )
}
