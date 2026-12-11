"use client"

/**
 * Building blocks of /mixer-utilize in the same shape as HR's "แดชบอร์ด พนักงานจัดส่ง" (user 11/12/69: "ออกแบบให้เหมือนเลย"):
 * card with a chart / table switch, number tile with a change line, page tabs, a strip of small numbers, legend and tooltip.
 * Colours come from `dash.css`, never from the app theme.
 */
import { useState, type ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight, BarChart3, Minus, Table2 } from "lucide-react"
import { ResponsiveContainer } from "recharts"

export const NUMS = { fontVariantNumeric: "tabular-nums" } as const
export const TOOL_BTN =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-(--dash-ring) bg-(--dash-surface) px-3 text-[13px] font-medium text-(--dash-ink) transition-colors hover:bg-(--dash-hover) disabled:cursor-not-allowed disabled:opacity-50"

export type TableView = { columns: { label: string; num?: boolean }[]; rows: (string | number)[][] }

export function DashCard({ title, sub, action, table, className = "", id, children }: {
  title: string; sub?: ReactNode; action?: ReactNode; table?: TableView; className?: string; id?: string; children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section id={id} aria-label={title} className={`flex min-w-0 flex-col rounded-[14px] border border-(--dash-ring) bg-(--dash-surface) ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-(--dash-ink)">{title}</h3>
          {sub ? <p className="mt-0.5 text-[12px] text-(--dash-mut)">{sub}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {action}
          {table ? (
            <div role="group" aria-label="มุมมอง" className="flex rounded-lg border border-(--dash-ring) p-0.5">
              {[{ on: !asTable, Icon: BarChart3, label: "กราฟ", set: false }, { on: asTable, Icon: Table2, label: "ตาราง", set: true }].map(({ on, Icon, label, set }) => (
                <button key={label} type="button" aria-pressed={on} title={label} onClick={() => setAsTable(set)}
                  className={`grid size-7 cursor-pointer place-items-center rounded-md transition-colors ${on ? "bg-(--dash-hover) text-(--dash-ink)" : "text-(--dash-mut) hover:text-(--dash-ink)"}`}>
                  <Icon size={15} strokeWidth={1.8} aria-hidden /><span className="sr-only">{label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>
      <div className="min-w-0 flex-1 px-5 pb-4">{asTable && table ? <DataTable {...table} /> : children}</div>
    </section>
  )
}

function DataTable({ columns, rows }: TableView) {
  return (
    <div className="max-h-96 overflow-auto rounded-lg border border-(--dash-grid)">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} className={`sticky top-0 whitespace-nowrap border-b border-(--dash-grid) bg-(--dash-surface) px-3 py-2 font-medium text-(--dash-mut) ${c.num ? "text-right" : "text-left"}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-(--dash-grid) last:border-0">
              {r.map((v, j) => <td key={j} className={`px-3 py-1.5 text-(--dash-ink-2) ${columns[j]?.num ? "text-right tabular-nums" : ""}`}>{typeof v === "number" ? v.toLocaleString("th-TH") : v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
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

/** number tile: label (with the series colour when it stands for one), big value + unit, then the change and notes */
export function StatTile({ label, value, unit, swatch, delta, children }: {
  label: ReactNode; value: string; unit?: string; swatch?: string; delta?: ReactNode; children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-(--dash-ring) bg-(--dash-surface) px-5 py-4" style={NUMS}>
      <p className="flex items-center gap-2 text-[12.5px] text-(--dash-ink-2)">
        {swatch ? <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: swatch }} /> : null}{label}
      </p>
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[30px] font-semibold leading-none tracking-tight text-(--dash-ink)">{value}</span>
        {unit ? <span className="text-[13px] text-(--dash-mut)">{unit}</span> : null}
      </p>
      <div className="flex min-h-5 flex-col gap-1 text-[12px] text-(--dash-mut)">{delta}{children}</div>
    </div>
  )
}

/** one cell of the strip under the tiles: small label, 20px number, a note */
export function Mini({ label, value, note, onClick }: { label: string; value: string; note: ReactNode; onClick?: () => void }) {
  return (
    <div className="-mb-px -mr-px flex flex-col gap-0.5 border-b border-r border-(--dash-grid) px-5 py-3" style={NUMS}>
      <dt className="text-[12px] text-(--dash-ink-2)">
        {onClick ? <button type="button" onClick={onClick} className="cursor-pointer underline decoration-(--dash-axis) underline-offset-2 hover:text-(--dash-ink)">{label} →</button> : label}
      </dt>
      <dd className="text-[20px] font-semibold leading-tight">{value}</dd>
      <dd className="text-[11.5px] text-(--dash-mut)">{note}</dd>
    </div>
  )
}

export function DashTabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1">
      {tabs.map((t) => {
        const on = t.id === value
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={`-mb-px cursor-pointer border-b-2 px-3 pt-1 pb-2.5 text-[13px] transition-colors ${on ? "border-(--dash-ink) font-semibold text-(--dash-ink)" : "border-transparent text-(--dash-mut) hover:text-(--dash-ink)"}`}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

export function ChartFrame({ height, children }: { height: number; children: React.ReactElement }) {
  return <div style={{ height }} className="w-full min-w-0"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>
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
