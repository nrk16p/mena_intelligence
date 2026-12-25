"use client"

/**
 * Building blocks of /mixer-utilize in the same shape as HR's "แดชบอร์ด พนักงานจัดส่ง" (user 11/12/69: "ออกแบบให้เหมือนเลย"):
 * its one-page design of 10/12/69 — pill tabs, dark report bar, KPI strip in three colour groups, numbered tiles with a
 * chart | table switch and an expand box, legend and tooltip.
 * Colours come from `dash.css`, never from the app theme.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight, BarChart3, Lightbulb, Maximize2, Minus, Table2, X } from "lucide-react"
import { ResponsiveContainer } from "recharts"

export const NUMS = { fontVariantNumeric: "tabular-nums" } as const
/** buttons on the dark report bar */
export const HEAD_BTN =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-[12.5px] font-medium text-white ring-1 ring-white/20 ring-inset transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
/** pill filter on the dark report bar: white when something is picked */
export const pill = (on: boolean) =>
  `inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] outline-none transition-colors ${on ? "bg-white text-[#1e2a44] shadow-sm" : "bg-white/10 text-white ring-1 ring-white/20 ring-inset hover:bg-white/15"}`

export type Tone = "force" | "gap" | "move" | "head"
export const TONE: Record<Tone, string> = { force: "var(--mp-force)", gap: "var(--mp-gap)", move: "var(--mp-move)", head: "var(--mp-head)" }

export type View = "chart" | "table"
/** the page-wide chart | table switch; a tile follows it until its own switch is used, and follows again on the next page switch */
export const ViewCtx = createContext<{ view: View; stamp: number }>({ view: "chart", stamp: 0 })
/** true inside the expanded box: charts may draw taller */
export const BigCtx = createContext(false)
export const VIEW_OPTS: { value: View; label: string; icon: typeof BarChart3 }[] = [{ value: "chart", label: "กราฟ", icon: BarChart3 }, { value: "table", label: "ตาราง", icon: Table2 }]

export function DarkSeg<T extends string>({ label, value, options, onChange, iconOnly, disabled }: {
  label: string; value: T; options: readonly { value: T; label: string; icon?: typeof BarChart3; off?: boolean }[]; onChange: (v: T) => void; iconOnly?: boolean; disabled?: boolean
}) {
  return (
    <span role="radiogroup" aria-label={label} className="flex flex-none flex-wrap rounded-lg bg-black/20 p-0.5 ring-1 ring-white/20 ring-inset">
      {options.map(({ value: v, icon: Icon, label: text, off }) => {
        const on = v === value
        return (
          <button key={v} type="button" role="radio" aria-checked={on} aria-label={text} title={off ? "ยังไม่ถึงรอบนี้" : text} disabled={off || disabled} onClick={() => onChange(v)}
            className={`inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] transition-colors disabled:cursor-not-allowed disabled:text-white/30 ${on ? "bg-white font-semibold text-[#1f2937]" : "text-white/75 hover:text-white"}`}>
            {Icon ? <Icon size={13} strokeWidth={2} aria-hidden /> : null}{iconOnly ? null : text}
          </button>
        )
      })}
    </span>
  )
}

export type TableView = { columns: { label: string; num?: boolean }[]; rows: (string | number)[][]; total?: (string | number)[] }

/**
 * One tile of the grid, as on HR's page: coloured bar with a number and the title, its own chart | table switch, and a
 * button that opens it large. `wide` = two columns, `full` = the whole row. `table` missing = no switch.
 */
export function DashCard({ no, title, tone = "force", sub, action, legend, table, wide, full, className = "", id, children }: {
  no?: string; title: string; tone?: Tone; sub?: ReactNode; action?: ReactNode; legend?: ReactNode; table?: TableView; wide?: boolean; full?: boolean; className?: string; id?: string; children: ReactNode
}) {
  const page = useContext(ViewCtx)
  const [own, setOwn] = useState<{ view: View; stamp: number } | null>(null)
  const [focus, setFocus] = useState<View | null>(null)
  const open = focus != null
  const dlg = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  // the expanded box behaves like the truck card: Esc closes it, focus goes in and back to the button, the page stays put
  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest?.('[role="listbox"],[role="menu"]')) return
      // a truck card opened from inside the box sits on top: Esc closes that one first
      const modals = document.querySelectorAll('[aria-modal="true"]')
      if (modals[modals.length - 1] === dlg.current) setFocus(null)
    }
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; back?.focus?.() }
  }, [open])
  const view: View = table ? (own && own.stamp === page.stamp ? own.view : page.view) : "chart"
  const span = full ? "@[760px]:col-span-2 @[1240px]:col-span-4" : wide ? "@[760px]:col-span-2" : ""
  const name = no ? `${no} ${title}` : title
  const body = (v: View) => (v === "table" && table ? <SimpleTable {...table} /> : (
    <div className="flex h-full flex-col gap-2 px-3 pt-2.5 pb-2.5">
      {legend}{children}{sub ? <p className="mt-auto text-[11.5px] leading-relaxed text-(--dash-mut)">{sub}</p> : null}
    </div>
  ))
  return (
    <section id={id} aria-label={name} className={`${span} flex min-w-0 scroll-mt-4 flex-col overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow) ${className}`}>
      <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-white" style={{ background: TONE[tone] }}>
        <h3 className="min-w-0 flex-1 truncate text-[12.5px] font-bold">
          <button type="button" onClick={() => setFocus(view)} title={`${name} — กดเพื่อดูแบบขยาย`} className="max-w-full cursor-pointer truncate text-left hover:underline hover:underline-offset-2">
            {no ? <span className="opacity-80" style={NUMS}>{no}</span> : null} {title}
          </button>
        </h3>
        {view === "chart" ? action : null}
        {table ? <DarkSeg label="มุมมอง" value={view} options={VIEW_OPTS} onChange={(v) => setOwn({ view: v, stamp: page.stamp })} iconOnly /> : null}
        <button type="button" onClick={() => setFocus(view)} aria-label={`ขยาย ${name}`} title="ขยายดู"
          className="grid size-7 flex-none cursor-pointer place-items-center rounded-md text-white/80 ring-1 ring-white/20 ring-inset transition-colors hover:bg-white/15 hover:text-white">
          <Maximize2 size={14} strokeWidth={2} aria-hidden />
        </button>
      </div>
      {view === "table" && table ? <div className={full ? "max-h-[520px] overflow-auto" : "max-h-[300px] overflow-auto"}>{body("table")}</div> : <div className="min-w-0 flex-1">{body("chart")}</div>}

      {focus ? (
        <div className="dash fixed inset-0 z-50 flex items-center justify-center !bg-black/45 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) setFocus(null) }}>
          <div ref={dlg} role="dialog" aria-modal="true" aria-label={name} className="flex max-h-full w-full max-w-[1440px] flex-col gap-3 overflow-hidden rounded-2xl bg-(--dash-page) p-4 text-(--dash-ink) shadow-2xl">
            <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-white" style={{ background: TONE[tone] }}>
              <span className="text-[13px] font-bold">{name}</span>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                {focus === "chart" ? action : null}
                {table ? <DarkSeg label="มุมมองในกล่อง" value={focus} options={VIEW_OPTS} onChange={setFocus} /> : null}
                <button ref={closeBtn} type="button" onClick={() => setFocus(null)} aria-label="ปิด" className="grid size-7 cursor-pointer place-items-center rounded-md text-white/80 ring-1 ring-white/20 ring-inset hover:bg-white/15 hover:text-white"><X size={15} aria-hidden /></button>
              </span>
            </div>
            <BigCtx.Provider value>
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-(--dash-ring) bg-(--dash-surface)">{body(focus)}</div>
            </BigCtx.Provider>
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** the tile's table: first column left and pinned, the rest right-aligned numbers, `total` pinned at the bottom */
function SimpleTable({ columns, rows, total }: TableView) {
  const cell = "border-b border-(--dash-grid) px-2.5 py-1.5 whitespace-nowrap"
  const txt = (v: string | number) => (typeof v === "number" ? v.toLocaleString("th-TH") : v)
  if (!rows.length) return <p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ไม่มีข้อมูลตามตัวกรอง</p>
  return (
    <table className="w-full border-collapse text-[12.5px]" style={NUMS}>
      <thead>
        <tr>{columns.map((c, i) => <th key={c.label} className={`${cell} sticky top-0 z-10 bg-(--dash-sunken) text-[11.5px] font-semibold text-(--dash-mut) ${i ? "text-right" : "left-0 z-20 text-left"}`}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="transition-colors hover:bg-(--dash-hover)">
            {r.map((c, i) => <td key={i} className={`${cell} ${i ? "text-right text-(--dash-ink-2)" : "sticky left-0 bg-(--dash-surface) font-medium text-(--dash-ink)"}`}>{txt(c)}</td>)}
          </tr>
        ))}
      </tbody>
      {total ? (
        <tfoot><tr className="font-bold text-(--dash-ink)">{total.map((c, i) => <td key={i} className={`${cell} sticky bottom-0 bg-(--mp-total) ${i ? "text-right" : "left-0"}`}>{txt(c)}</td>)}</tr></tfoot>
      ) : null}
    </table>
  )
}

export type Kpi = { label: string; value: string; accent?: boolean; warn?: boolean; sub?: { text: string; bad?: boolean }; title?: string; onClick?: () => void }
/** one group of the KPI strip under the report bar: label on the group's colour, the number on pale green */
export function KpiGroup({ tone, items }: { tone: Tone; items: Kpi[] }) {
  return (
    <div className={`grid grid-cols-3 gap-px bg-(--dash-grid) ${items.length > 5 ? "@[640px]:grid-cols-6" : "@[640px]:grid-cols-5"}`}>
      {items.map((x) => {
        const Box = x.onClick ? "button" : "div"
        return (
          <Box key={x.label} title={x.title} {...(x.onClick ? { type: "button" as const, onClick: x.onClick } : {})} className={`flex flex-col text-center ${x.onClick ? "group cursor-pointer" : ""}`}>
            <span className={`flex min-h-8 flex-1 items-center justify-center px-1.5 py-1 text-[11.5px] font-bold leading-tight ${x.accent ? "text-[#a7f3d0]" : "text-white"} ${x.onClick ? "group-hover:underline group-hover:underline-offset-2" : ""}`} style={{ background: TONE[tone] }}>
              {x.label}{x.onClick ? " ›" : ""}
            </span>
            <span className="flex flex-col items-center justify-center bg-(--mp-kpi) px-1 py-1.5" style={NUMS}>
              <span className={`whitespace-nowrap text-[20px] font-bold leading-none ${x.warn ? "text-(--s2)" : "text-(--mp-kpi-ink)"}`}>{x.value}</span>
              <span className={`mt-0.5 min-h-[14px] whitespace-nowrap text-[10.5px] font-semibold ${x.sub?.bad ? "text-(--dash-bad)" : "text-(--mp-c1)"}`}>{x.sub?.text ?? ""}</span>
            </span>
          </Box>
        )
      })}
    </div>
  )
}

/** change line of a tile: arrow + signed text; `good` says which direction is the good one (more repair is not green) */
export function Delta({ d, text, label, good = "up" }: { d: number; text: string; label: string; good?: "up" | "down" }) {
  const flat = Math.abs(d) < 1e-9
  const Icon = flat ? Minus : d > 0 ? ArrowUpRight : ArrowDownRight
  const tone = flat ? "text-(--dash-mut)" : (d > 0) === (good === "up") ? "text-(--dash-up)" : "text-(--dash-down)"
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold ${tone}`}>
      <Icon size={14} strokeWidth={2.2} aria-hidden />{flat ? "เท่าเดิม" : `${d > 0 ? "+" : "−"}${text}`}
      <span className="ml-1 font-normal text-(--dash-mut)">{label}</span>
    </span>
  )
}

export function DashTabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="inline-flex gap-1 rounded-xl bg-(--dash-surface) p-1 shadow-(--dash-shadow) ring-1 ring-(--dash-ring)">
      {tabs.map((t) => {
        const on = t.id === value
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={`h-8 cursor-pointer rounded-lg px-4 text-[13px] transition-colors ${on ? "bg-(--dash-accent) font-semibold text-white" : "text-(--dash-ink-2) hover:bg-(--dash-hover) hover:text-(--dash-ink)"}`}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

/** the one sentence a tile opens with, read from its own numbers (HR's MANPOWER REPORT) */
export function Insight({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-(--dash-ring) bg-(--dash-sunken) px-2.5 py-1.5 text-[12px] leading-relaxed text-(--dash-ink-2)" style={NUMS}>
      <Lightbulb size={14} strokeWidth={2} aria-hidden className="mt-[3px] flex-none text-(--s2)" /><span className="min-w-0">{children}</span>
    </p>
  )
}
export const Hot = ({ children }: { children: ReactNode }) => <b className="text-(--s2)">{children}</b>

export function ChartFrame({ height, children }: { height: number; children: React.ReactElement }) {
  // at least `height`, taller when the tiles beside it are
  return <div style={{ minHeight: height }} className="relative w-full min-w-0 flex-1"><div className="absolute inset-0"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></div>
}

export function ChartLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-(--dash-ink-2)">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5 px-1">
          {i.dashed ? <span aria-hidden className="w-3.5 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: i.color }} />}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

/** floating box on hover: the row's name, then its lines */
export function TipBox({ title, lines }: { title: string; lines: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-[10px] border border-(--dash-ring) bg-(--dash-raise) px-3 py-2.5 text-[12px] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]" style={NUMS}>
      <p className="mb-1.5 font-semibold text-(--dash-ink)">{title}</p>
      <ul className="flex flex-col gap-1">
        {lines.map((l) => (
          <li key={l.label} className="flex items-center gap-2 text-(--dash-ink-2)">
            {l.color ? <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: l.color }} /> : null}
            <span className="flex-1">{l.label}</span><span className="font-semibold text-(--dash-ink)">{l.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
