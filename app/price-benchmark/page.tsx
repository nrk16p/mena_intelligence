"use client"

import React, { useCallback, useEffect, useId, useRef, useState } from "react"
import dynamic from "next/dynamic"
import * as XLSX from "xlsx"
import {
  ResponsiveContainer, ComposedChart, Area, Bar, Cell, LabelList, Line, ReferenceLine, Scatter,
  XAxis, YAxis, ZAxis, CartesianGrid, Tooltip,
} from "recharts"
import { BranchFilter, PB_BRANCHES } from "@/components/branch-filter"

/** Comma param for selected branches, or "" when all/none are chosen (= no filter). */
function branchParam(branches: Set<string>): string {
  return branches.size > 0 && branches.size < PB_BRANCHES.length ? [...branches].join(",") : ""
}

/** Short Thai error for a failed API call (server text is kept when it is already Thai). */
function apiErrorText(status: number, serverMsg?: unknown): string {
  if (status === 504 || status === 408) return "ใช้เวลานานเกินไป ลองแคบช่วงเดือนหรือเลือกกลุ่มสินค้า แล้วกดใหม่"
  if (typeof serverMsg === "string" && /[\u0E00-\u0E7F]/.test(serverMsg)) return serverMsg
  if (status === 401 || status === 403) return "หมดเวลาเข้าระบบหรือไม่มีสิทธิ์ ลองรีเฟรชหน้า"
  if (status === 400) return "เงื่อนไขไม่ถูกต้อง ตรวจเดือนที่เลือกแล้วลองใหม่"
  return "โหลดข้อมูลไม่สำเร็จ ลองกดใหม่อีกครั้ง"
}

/** fetch + JSON with a Thai error on non-2xx, non-JSON (e.g. 504 HTML) or success:false. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, init)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null
  try { json = await res.json() } catch { /* non-JSON body, e.g. a gateway timeout page */ }
  if (!res.ok || !json?.success) throw new Error(apiErrorText(res.ok ? 500 : res.status, json?.error))
  return json
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

// ─────────────────────────────────────────────────────────────────────────────
// ระบบราคากลาง (Price Benchmark) — PropertyVue design system
// ราคากลาง = mode (ราคาที่พบบ่อยสุด) ต่อ รหัสสินค้า × ซัพพลายเออร์
// จาก receipts 12 เดือนย้อนหลัง, snapshot รายเดือนใน collection `price_benchmark`
// ─────────────────────────────────────────────────────────────────────────────

// ── PropertyVue tokens ────────────────────────────────────────────────────────

const PV = {
  blue:    "#2563EB",
  blueDk:  "#1D4ED8",
  green:   "#16A34A",
  gray:    "#6B7280",
  ink:     "#111827",
  border:  "#E5E7EB",
  bg:      "#F9FAFB",
  surface: "#FFFFFF",
  warn:    "#D97706",
  error:   "#DC2626",
}

const FONT_HEAD = "'Red Hat Display', sans-serif"
const FONT_BODY = "'DM Sans', sans-serif"
const FONT_MONO = "'Fira Code', monospace"

// ── Types (mirror API) ────────────────────────────────────────────────────────

type PricePoint = { price: number; count: number; qty: number; cost: number; pct: number; outlier?: boolean }

type BenchmarkRow = {
  snapshot_month: string
  window_start: string
  window_end: string
  รหัสสินค้า: string
  ชื่อสินค้า: string
  กลุ่มสินค้า: string
  ซัพพลายเออร์: string
  benchmark_price: number
  benchmark_count: number
  benchmark_pct: number
  min_price: number
  max_price: number
  iqr_lower?: number | null
  iqr_upper?: number | null
  min_price_trimmed?: number
  max_price_trimmed?: number
  total_records: number
  total_qty: number
  total_cost: number
  first_date: string
  last_date: string
  prices: PricePoint[]
  computed_at: string
  contract_price?: number
  contract_effective_start?: string
  contract_effective_end?: string | null
}

type OverpricedRow = {
  วันที่: string
  PO: string | null
  PR: string | null
  รหัสสินค้า: string
  ชื่อสินค้า: string
  กลุ่มสินค้า: string
  ซัพพลายเออร์: string
  คลังสินค้า: string
  รับ: number
  ราคาทุน: number
  ยอดเงิน: number
  year_month: string
  benchmark_price: number | null
  benchmark_count: number | null
  benchmark_records: number | null
  iqr_upper: number | null
  status: "ok" | "warning" | "critical" | "no_benchmark"
  diff: number | null
  diff_pct: number | null
  excess_total: number
}

type MonthStats = {
  month: string
  summary: {
    receipts_checked: number
    flagged_count: number
    flagged_products: number
    flagged_suppliers: number
    excess_total: number
    no_benchmark_count: number
  }
  top_products:  { code: string; name: string; group: string; excess: number; count: number }[]
  top_suppliers: { supplier: string; excess: number; count: number }[]
  by_group:      { group: string; excess: number; count: number }[]
  snapshot_pairs: number
  computed_at: string
}

type TrendPoint = {
  month: string
  excess_total: number
  flagged_count: number
  receipts_checked: number
}

type OverpricedSummary = {
  receipts_checked: number
  flagged_count: number
  flagged_products: number
  flagged_suppliers: number
  excess_total: number
  critical_count: number
  no_benchmark_count: number
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits })

const fmt0 = (v: number | null | undefined) => fmt(v, 0)

const TH_MONTHS = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

function fmtYM(ym: string | undefined) {
  if (!ym) return "—"
  const [y, m] = ym.split("-")
  return `${TH_MONTHS[Number(m)] ?? m} ${Number(y) + 543}`
}

function fmtDate(iso: string) {
  if (!iso) return "—"
  const d = new Date(iso)
  return `${d.getDate()} ${TH_MONTHS[d.getMonth() + 1]} ${d.getFullYear() + 543}`
}

/** YYYY-MM-DD in local time, matching fmtDate (blank for a missing/invalid date). */
function ymdLocal(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function nowYM() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

/** Weighted Tukey 1.5×IQR bounds over a price distribution sorted asc (mirrors lib). */
function weightedIQRBounds(prices: { price: number; count: number }[]): { lower: number; upper: number } | null {
  const total = prices.reduce((s, p) => s + p.count, 0)
  if (total < 4) return null
  const quantile = (pct: number): number => {
    const target = pct * total
    let cum = 0
    for (const p of prices) {
      cum += p.count
      if (cum >= target) return p.price
    }
    return prices[prices.length - 1].price
  }
  const q1 = quantile(0.25)
  const q3 = quantile(0.75)
  const iqr = q3 - q1
  if (iqr <= 0) return null
  return { lower: q1 - 1.5 * iqr, upper: q3 + 1.5 * iqr }
}

/** Aggregate all supplier rows of one product into an "overall" row (mode tie → lowest price). */
function aggregateProduct(rows: BenchmarkRow[]): BenchmarkRow {
  const map = new Map<number, { count: number; qty: number; cost: number }>()
  for (const r of rows) {
    for (const p of r.prices) {
      const ex = map.get(p.price)
      if (ex) { ex.count += p.count; ex.qty += p.qty; ex.cost += p.cost }
      else map.set(p.price, { count: p.count, qty: p.qty, cost: p.cost })
    }
  }
  const total = rows.reduce((s, r) => s + r.total_records, 0)
  const merged = Array.from(map.entries())
    .map(([price, v]) => ({ price, ...v, pct: (v.count / (total || 1)) * 100 }))
    .sort((a, b) => a.price - b.price)
  const bounds = weightedIQRBounds(merged)
  const prices: PricePoint[] = merged.map(p => ({
    ...p,
    outlier: !!bounds && (p.price < bounds.lower || p.price > bounds.upper),
  }))
  const inRange = prices.filter(p => !p.outlier)
  const trimmed = inRange.length > 0 ? inRange : prices
  let mode = prices[0]
  for (const p of prices) if (p.count > mode.count) mode = p
  return {
    ...rows[0],
    ซัพพลายเออร์: "ทุกซัพพลายเออร์",
    // contract prices are per supplier — never carry the first supplier's onto the overall row
    contract_price: undefined,
    contract_effective_start: undefined,
    contract_effective_end: undefined,
    benchmark_price: mode?.price ?? 0,
    benchmark_count: mode?.count ?? 0,
    benchmark_pct: mode ? (mode.count / (total || 1)) * 100 : 0,
    min_price: prices[0]?.price ?? 0,
    max_price: prices[prices.length - 1]?.price ?? 0,
    iqr_lower: bounds?.lower ?? null,
    iqr_upper: bounds?.upper ?? null,
    min_price_trimmed: trimmed[0]?.price ?? 0,
    max_price_trimmed: trimmed[trimmed.length - 1]?.price ?? 0,
    total_records: total,
    total_qty: rows.reduce((s, r) => s + r.total_qty, 0),
    total_cost: rows.reduce((s, r) => s + r.total_cost, 0),
    first_date: rows.map(r => r.first_date).sort()[0],
    last_date: rows.map(r => r.last_date).sort().reverse()[0],
    prices,
  }
}

// ── Small building blocks ─────────────────────────────────────────────────────

function Chip({ tone, children }: { tone: "success" | "warning" | "error" | "info" | "neutral"; children: React.ReactNode }) {
  const tones: Record<string, { bg: string; fg: string }> = {
    success: { bg: `${PV.green}18`, fg: PV.green },
    warning: { bg: `${PV.warn}18`,  fg: PV.warn },
    error:   { bg: `${PV.error}18`, fg: PV.error },
    info:    { bg: `${PV.blue}18`,  fg: PV.blue },
    neutral: { bg: "#F3F4F6",       fg: PV.gray },
  }
  const t = tones[tone]
  return (
    <span
      className="inline-flex items-center whitespace-nowrap"
      style={{ background: t.bg, color: t.fg, padding: "4px 12px", borderRadius: 4, fontSize: 12, fontWeight: 500, fontFamily: FONT_BODY }}
    >
      {children}
    </span>
  )
}

function Skeleton({ h = 120 }: { h?: number }) {
  return (
    <div className="animate-pulse rounded-lg" style={{ background: "#E5E7EB80", height: h }} />
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label style={{ fontFamily: FONT_BODY, fontSize: 14, fontWeight: 500, color: PV.ink, marginBottom: 6, display: "block" }}>
      {children}
    </label>
  )
}

const inputStyle: React.CSSProperties = {
  fontFamily: FONT_BODY,
  fontSize: 14,
  height: 40,
  padding: "8px 12px",
  borderRadius: 8,
  border: `1px solid ${PV.border}`,
  background: PV.surface,
  color: PV.ink,
  width: "100%",
  outline: "none",
}

function PrimaryButton({ children, disabled, onClick, type = "button" }: {
  children: React.ReactNode; disabled?: boolean; onClick?: () => void; type?: "button" | "submit"
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="transition-colors"
      style={{
        fontFamily: FONT_BODY, fontSize: 16, fontWeight: 500,
        background: PV.blue, color: "#fff", border: "none",
        padding: "8px 20px", height: 40, borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        boxShadow: "0 1px 2px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.10)",
      }}
      onMouseEnter={e => { if (!disabled) (e.currentTarget.style.background = PV.blueDk) }}
      onMouseLeave={e => { (e.currentTarget.style.background = PV.blue) }}
    >
      {children}
    </button>
  )
}

function SecondaryButton({ children, disabled, onClick }: { children: React.ReactNode; disabled?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        fontFamily: FONT_BODY, fontSize: 14, fontWeight: 500,
        background: "transparent", color: PV.blue, border: `1px solid ${PV.blue}`,
        padding: "6px 12px", height: 32, borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  )
}

// ── Price Band Timeline (min–max band + mode line + purchase dots) ────────────

type TimelineMonth = {
  month: string
  min: number | null
  max: number | null
  mode: number | null
  mode_count: number | null
  count: number
  points: { price: number; count: number; qty: number; supplier: string; outlier: boolean }[]
}

// Distinct colours for per-supplier scatter points (cycles for >10 suppliers)
const SUPPLIER_COLORS = [
  "#2563EB", "#16A34A", "#D97706", "#9333EA", "#DB2777",
  "#0891B2", "#CA8A04", "#4F46E5", "#059669", "#E11D48",
]
const supplierColor = (i: number) => SUPPLIER_COLORS[i % SUPPLIER_COLORS.length]

function fmtYMShort(ym: string) {
  const [y, m] = ym.split("-")
  return `${TH_MONTHS[Number(m)] ?? m}${String(Number(y) + 543).slice(-2)}`
}

function TimelineTooltip({ active, payload, pointMap }: {
  active?: boolean
  payload?: { payload: Record<string, unknown>; dataKey?: unknown; name?: string }[]
  pointMap?: Map<string, { supplier: string; count: number }[]>
}) {
  if (!active || !payload?.length) return null
  const box: React.CSSProperties = {
    background: PV.ink, color: "#fff", borderRadius: 8, padding: "6px 12px",
    fontFamily: FONT_BODY, fontSize: 12, maxWidth: 280,
    boxShadow: "0 10px 20px rgba(0,0,0,0.10), 0 20px 48px rgba(0,0,0,0.12)",
  }
  // A scatter dot carries `supplier`; the band/line entries do not. Prefer the
  // dot even when the band/mode line is also active at this x, so every point
  // always shows supplier + count + price.
  const dot = payload.find(e => {
    const pl = e.payload as { price?: number; supplier?: string }
    return pl?.price !== undefined && pl?.supplier !== undefined
  })?.payload as (Partial<TimelineMonth> & { price?: number; count?: number; outlier?: boolean; supplier?: string }) | undefined

  // dot hover — list every supplier sitting at this exact เดือน×ราคา point
  if (dot) {
    const p = dot
    const list = pointMap?.get(`${p.month}|${p.price}`)
      ?? (p.supplier ? [{ supplier: p.supplier, count: Number(p.count) || 0 }] : [])
    const totalCount = list.reduce((s, x) => s + x.count, 0)
    return (
      <div style={box}>
        <div style={{ fontWeight: 700 }}>{fmtYM(String(p.month))} — ฿{fmt(p.price)}</div>
        <div style={{ opacity: 0.85, marginBottom: list.length ? 4 : 0 }}>
          {totalCount.toLocaleString()} ครั้ง · {list.length} ซัพพลายเออร์{p.outlier ? " · outlier" : ""}
        </div>
        {list.map((x, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, lineHeight: 1.5 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 210 }}>{x.supplier}</span>
            <span style={{ opacity: 0.8, flexShrink: 0 }}>{x.count.toLocaleString()}</span>
          </div>
        ))}
      </div>
    )
  }
  // band / mode hover (no dot under the cursor)
  const p = payload[0].payload as Partial<TimelineMonth>
  if (p.mode === null || p.mode === undefined) return null
  return (
    <div style={box}>
      <div style={{ fontWeight: 700 }}>{fmtYM(String(p.month))}</div>
      <div>mode ฿{fmt(p.mode)} ({p.mode_count} ครั้ง)</div>
      <div style={{ opacity: 0.85 }}>ช่วง {fmt(p.min ?? null)} – {fmt(p.max ?? null)} · รวม {p.count} ครั้ง</div>
    </div>
  )
}

// Plotly is heavy — load the 3D view lazily, only when the user opens it
const PriceScatter3D = dynamic(() => import("@/components/PriceScatter3D"), {
  ssr: false,
  loading: () => <Skeleton h={460} />,
})

/** ช่วงเวลาที่เลือกได้บนกราฟแนวโน้มราคา — "all" = ย้อนหลังเท่าที่มีข้อมูล */
const TIMELINE_RANGES = [
  { key: "12",  label: "12 เดือน" },
  { key: "24",  label: "24 เดือน" },
  { key: "all", label: "ทั้งหมด"  },
] as const
type TimelineRange = (typeof TIMELINE_RANGES)[number]["key"]

function PriceTimelineChart({ code, month, supplier, benchmark, contracts = [], auto, branchesParam = "" }: {
  code: string
  month: string
  supplier: string | null
  benchmark: number
  contracts?: { supplier: string; price: number }[]
  auto: boolean
  branchesParam?: string
}) {
  const [data, setData]       = useState<TimelineMonth[] | null>(null)
  const [suppliers, setSuppliers] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [wanted, setWanted]   = useState(auto)
  const [is3d, setIs3d]       = useState(false)
  const [range, setRange]     = useState<TimelineRange>("all")
  const [winInfo, setWinInfo] = useState<{ start: string; end: string; months: number } | null>(null)
  const [err, setErr]         = useState("")
  const [retry, setRetry]     = useState(0)

  useEffect(() => { setWanted(auto) }, [auto])

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    ;(async () => {
      setLoading(true); setErr("")
      try {
        const params = new URLSearchParams({ month, product_code: code, months: range })
        if (supplier) params.set("supplier", supplier)
        if (branchesParam) params.set("branches", branchesParam)
        const json = await fetchJson(`/api/price-benchmark/timeline?${params}`, { cache: "no-store" })
        if (!cancelled) {
          setData(json.monthly ?? [])
          setSuppliers(json.suppliers ?? [])
          setWinInfo({ start: json.window_start, end: json.window_end, months: json.window_months })
        }
      } catch (e: unknown) {
        // drop the old range's data so it is never read as the new range
        if (!cancelled) { setData(null); setErr(e instanceof Error ? e.message : "โหลดกราฟไม่สำเร็จ") }
      }
      finally { if (!cancelled) setLoading(false) }
    })()
    return () => { cancelled = true }
  }, [wanted, code, month, supplier, branchesParam, range, retry])

  if (!wanted) {
    return (
      <div style={{ padding: "10px 16px", border: `1px dashed ${PV.border}`, borderRadius: 8, textAlign: "center" }}>
        <button
          type="button"
          onClick={() => setWanted(true)}
          style={{ fontFamily: FONT_BODY, fontSize: 13, fontWeight: 500, color: PV.blue, background: "none", border: "none", cursor: "pointer" }}
        >
          แสดงกราฟแนวโน้มราคาย้อนหลัง
        </button>
      </div>
    )
  }

  if (err && !loading) {
    return (
      <div role="alert" style={{ padding: "14px 16px", border: `1px solid ${PV.error}40`, background: `${PV.error}0A`, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.error }}>โหลดกราฟแนวโน้มราคาไม่สำเร็จ · {err}</span>
        <SecondaryButton onClick={() => setRetry(n => n + 1)}>ลองใหม่</SecondaryButton>
      </div>
    )
  }

  if (loading || !data) return <Skeleton h={220} />

  const isEmpty = data.every(m => m.points.length === 0)
  const chartData = data.map((m) => ({ ...m, band: m.min !== null && m.max !== null ? [m.min, m.max] : null }))
  // every month stays on the axis; tilt the ticks when there are too many to sit flat
  const tickAngle = data.length > 24 ? -90 : data.length > 12 ? -45 : 0
  // data labels on the mode line: all points for ≤12 months, else latest + lowest + highest only
  const modeVals = data.map(m => m.mode).filter((v): v is number => v !== null)
  const modeMin = modeVals.length ? Math.min(...modeVals) : null
  const modeMax = modeVals.length ? Math.max(...modeVals) : null
  let lastModeIdx = -1
  data.forEach((m, i) => { if (m.mode !== null) lastModeIdx = i })
  const labelAll = data.length <= 12
  const renderModeLabel = (props: { x?: number | string; y?: number | string; value?: unknown; index?: number }) => {
    const v = typeof props.value === "number" ? props.value : null
    const i = props.index ?? -1
    if (v === null) return null
    if (!labelAll && i !== lastModeIdx && v !== modeMin && v !== modeMax) return null
    return (
      <text x={Number(props.x)} y={Number(props.y) - 8} textAnchor="middle" fontSize={10} fontFamily={FONT_MONO} fill={PV.blueDk}>
        {v >= 1000 ? fmt0(v) : fmt(v)}
      </text>
    )
  }
  // colour the top-10 suppliers; the long tail shares one "อื่นๆ" colour
  const colorMap = new Map<string, string>()
  suppliers.slice(0, SUPPLIER_COLORS.length).forEach((s, i) => colorMap.set(s, supplierColor(i)))
  const colorOf = (s: string) => colorMap.get(s) ?? PV.gray
  const hasTail = suppliers.length > SUPPLIER_COLORS.length
  const colorRecord: Record<string, string> = {}
  suppliers.forEach((s, i) => { colorRecord[s] = i < SUPPLIER_COLORS.length ? supplierColor(i) : PV.gray })
  // one scatter series per supplier (non-outlier dots) so points are visually separable
  const bySupplier = new Map<string, { month: string; price: number; count: number; qty: number; outlier: boolean }[]>()
  for (const m of data) {
    for (const p of m.points) {
      if (p.outlier) continue
      const arr = bySupplier.get(p.supplier) ?? []
      arr.push({ month: m.month, ...p })
      bySupplier.set(p.supplier, arr)
    }
  }
  const outlierDots = data.flatMap((m) => m.points.filter(p => p.outlier).map(p => ({ month: m.month, ...p })))
  // every supplier sitting at each เดือน×ราคา coordinate → richer dot tooltip
  const pointMap = new Map<string, { supplier: string; count: number }[]>()
  for (const m of data) for (const p of m.points) {
    const key = `${m.month}|${p.price}`
    const arr = pointMap.get(key) ?? []
    arr.push({ supplier: p.supplier, count: p.count })
    pointMap.set(key, arr)
  }
  for (const arr of pointMap.values()) arr.sort((a, b) => b.count - a.count)

  return (
    <div style={{ border: `1px solid ${PV.border}`, borderRadius: 8, padding: "12px 8px 4px", background: PV.surface }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 12px 6px", flexWrap: "wrap", gap: 8 }}>
        <span style={{ fontFamily: FONT_HEAD, fontSize: 14, fontWeight: 600, color: PV.ink }}>
          แนวโน้มราคา {winInfo ? `${winInfo.months} เดือน (${fmtYM(winInfo.start)} – ${fmtYM(winInfo.end)})` : ""}
          {supplier ? ` — ${supplier}` : " — ทุกซัพพลายเออร์"}
        </span>
        {/* ช่วงเวลาย้อนหลัง */}
        <div style={{ display: "inline-flex", border: `1px solid ${PV.border}`, borderRadius: 8, overflow: "hidden" }}>
          {TIMELINE_RANGES.map(r => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              style={{
                fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600, cursor: "pointer",
                padding: "5px 12px", border: "none",
                background: range === r.key ? PV.blue : PV.surface,
                color: range === r.key ? "#fff" : PV.gray,
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
        {/* 2D / 3D toggle */}
        <div style={{ display: "inline-flex", border: `1px solid ${PV.border}`, borderRadius: 8, overflow: "hidden" }}>
          {([["2D", false], ["3D", true]] as const).map(([lab, v]) => (
            <button
              key={lab}
              type="button"
              onClick={() => setIs3d(v)}
              style={{
                fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600, cursor: "pointer",
                padding: "5px 14px", border: "none",
                background: is3d === v ? PV.blue : PV.surface,
                color: is3d === v ? "#fff" : PV.gray,
              }}
            >
              {lab}
            </button>
          ))}
        </div>
        <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, flexBasis: "100%" }}>
          {is3d
            ? "3 แกน: เดือน × ซัพพลายเออร์ × ราคา · ขนาดจุด = จำนวนครั้ง · ลากเพื่อหมุน · ล้อเมาส์ซูม · กากบาท = outlier"
            : "แถบเทา = ช่วง min–max · เส้นน้ำเงิน = ราคาที่พบบ่อยสุดรายเดือน · เส้นประเขียว = ราคากลาง · เส้นประสีซัพ = ราคาสัญญาของซัพเจ้านั้น · จุดแยกสีตามซัพพลายเออร์ · กากบาทแดง = outlier · hover จุดเพื่อดูซัพทุกเจ้าที่ราคานั้น"}
        </span>
      </div>
      {/* supplier colour legend */}
      {!supplier && suppliers.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", padding: "0 12px 8px" }}>
          {suppliers.slice(0, SUPPLIER_COLORS.length).map((s, i) => (
            <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, maxWidth: 220 }}>
              <span style={{ width: 9, height: 9, borderRadius: 9999, background: supplierColor(i), flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s}</span>
            </span>
          ))}
          {hasTail && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FONT_BODY, fontSize: 11, color: PV.gray }}>
              <span style={{ width: 9, height: 9, borderRadius: 9999, background: PV.gray, flexShrink: 0 }} />
              อื่นๆ ({suppliers.length - SUPPLIER_COLORS.length})
            </span>
          )}
        </div>
      )}
      {isEmpty ? (
        <div style={{ padding: "32px 16px", textAlign: "center", fontFamily: FONT_BODY, fontSize: 13, color: PV.gray }}>
          ไม่มีการรับเข้าในช่วงนี้{supplier ? ` ของ ${supplier}` : ""}
          {range !== "all" && <> · ลองกด &ldquo;ทั้งหมด&rdquo; เพื่อดูย้อนหลังให้ไกลขึ้น</>}
        </div>
      ) : is3d ? (
        <PriceScatter3D data={data} suppliers={suppliers} colorMap={colorRecord} />
      ) : (
      <ResponsiveContainer width="100%" height={tickAngle === 0 ? 240 : 270}>
        <ComposedChart data={chartData} margin={{ top: 20, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid vertical={false} stroke="#F3F4F6" />
          <XAxis
            dataKey="month"
            tickFormatter={fmtYMShort}
            tick={{ fontFamily: FONT_BODY, fontSize: tickAngle === 0 ? 11 : 10, fill: PV.gray }}
            axisLine={{ stroke: PV.border }} tickLine={false}
            allowDuplicatedCategory={false}
            interval={0}
            angle={tickAngle}
            textAnchor={tickAngle === 0 ? "middle" : "end"}
            height={tickAngle === 0 ? 30 : tickAngle === -45 ? 44 : 52}
          />
          <YAxis
            tickFormatter={(v: number) => v.toLocaleString("th-TH")}
            tick={{ fontFamily: FONT_MONO, fontSize: 10, fill: PV.gray }}
            axisLine={false} tickLine={false} width={64}
            domain={["auto", "auto"]}
          />
          <ZAxis type="number" dataKey="count" range={[30, 220]} />
          <Tooltip content={<TimelineTooltip pointMap={pointMap} />} />
          <Area
            dataKey="band" name="ช่วง min–max" type="monotone" connectNulls
            stroke="none" fill="#9CA3AF" fillOpacity={0.18} activeDot={false}
          />
          <Line
            dataKey="mode" name="ราคาที่พบบ่อยสุด" type="monotone" connectNulls
            stroke={PV.blue} strokeWidth={2.5}
            dot={{ r: 3, fill: PV.blue, strokeWidth: 0 }} activeDot={{ r: 5 }}
          >
            <LabelList dataKey="mode" content={renderModeLabel} />
          </Line>
          {[...bySupplier.entries()].map(([s, ds]) => (
            <Scatter key={s} data={ds} dataKey="price" name={s} fill={colorOf(s)} fillOpacity={0.7} />
          ))}
          <Scatter data={outlierDots} dataKey="price" name="outlier" fill={PV.error} fillOpacity={0.85} shape="cross" />
          <ReferenceLine
            y={benchmark}
            ifOverflow="extendDomain"
            stroke={PV.green} strokeWidth={1.5} strokeDasharray="6 4"
            label={{ value: `ราคากลาง ${fmt(benchmark)}`, position: "insideTopRight", fill: PV.green, fontSize: 11, fontFamily: FONT_BODY }}
          />
          {/* ราคาสัญญาต่อซัพ — เส้นแนวนอน สีเดียวกับจุด scatter ของซัพเจ้านั้น */}
          {contracts
            .filter(c => !supplier || c.supplier === supplier)
            .map(c => (
              <ReferenceLine
                key={`ct-${c.supplier}`}
                y={c.price}
                ifOverflow="extendDomain"
                stroke={colorRecord[c.supplier] ?? PV.gray}
                strokeWidth={1.5}
                strokeDasharray="2 3"
                label={{ value: `สัญญา ${fmt(c.price)} · ${c.supplier}`, position: "insideBottomRight", fill: colorRecord[c.supplier] ?? PV.gray, fontSize: 10, fontFamily: FONT_BODY }}
              />
            ))}
        </ComposedChart>
      </ResponsiveContainer>
      )}
    </div>
  )
}

// ── Price ranking table (min → max) ───────────────────────────────────────────

function PriceRankingTable({ row }: { row: BenchmarkRow }) {
  const maxCount = Math.max(...row.prices.map(p => p.count), 1)
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FONT_BODY }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${PV.border}` }}>
            {["อันดับ", "ราคา (฿)", "จำนวนครั้ง", "สัดส่วน", "จำนวนชิ้น", "สถานะ"].map((h, i) => (
              <th
                key={h}
                style={{
                  fontFamily: FONT_BODY, fontSize: 12, fontWeight: 500, color: PV.gray,
                  textAlign: i === 1 || i === 2 || i === 4 ? "right" : "left",
                  padding: "8px 16px", whiteSpace: "nowrap",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row.prices.map((p, i) => {
            const isMode  = p.price === row.benchmark_price
            const above   = p.price > row.benchmark_price
            const outlier = !!p.outlier
            return (
              <tr
                key={p.price}
                style={{
                  borderBottom: "1px solid #F3F4F6",
                  background: isMode ? `${PV.blue}08` : undefined,
                  height: 48,
                  opacity: outlier ? 0.45 : 1,
                }}
              >
                <td style={{ padding: "8px 16px", fontSize: 14, color: PV.gray }}>
                  <span
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 24, height: 24, borderRadius: 9999, fontSize: 12, fontWeight: 700,
                      fontFamily: FONT_MONO,
                      background: isMode ? PV.blue : "#F3F4F6",
                      color: isMode ? "#fff" : PV.gray,
                    }}
                  >
                    {i + 1}
                  </span>
                </td>
                <td style={{
                  padding: "8px 16px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 14,
                  fontWeight: isMode ? 600 : 400,
                  color: outlier ? PV.gray : isMode ? PV.blueDk : above ? PV.error : PV.ink,
                  textDecoration: outlier ? "line-through" : "none",
                }}>
                  {fmt(p.price)}
                </td>
                <td style={{ padding: "8px 16px", textAlign: "right" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                    <div style={{ width: 96, height: 6, background: "#F3F4F6", borderRadius: 9999, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${(p.count / maxCount) * 100}%`, height: "100%", borderRadius: 9999,
                          background: isMode ? PV.blue : above ? `${PV.error}66` : "#D1D5DB",
                        }}
                      />
                    </div>
                    <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: PV.ink, minWidth: 32, textAlign: "right" }}>
                      {p.count.toLocaleString()}
                    </span>
                  </div>
                </td>
                <td style={{ padding: "8px 16px", fontSize: 12, color: PV.gray, fontFamily: FONT_MONO }}>
                  {p.pct.toFixed(1)}%
                </td>
                <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 14, color: PV.gray }}>
                  {fmt0(p.qty)}
                </td>
                <td style={{ padding: "8px 16px" }}>
                  {outlier ? (
                    <Chip tone="error">outlier — ตัดออกจากช่วงปกติ</Chip>
                  ) : isMode ? (
                    <Chip tone="info">ราคากลาง</Chip>
                  ) : above ? (
                    <Chip tone="error">สูงกว่าราคากลาง</Chip>
                  ) : (
                    <Chip tone="success">ต่ำกว่าราคากลาง</Chip>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Supplier benchmark section ────────────────────────────────────────────────

function SupplierSection({ row, rank, isOverall, dimmed }: {
  row: BenchmarkRow; rank: number; isOverall: boolean; dimmed: boolean
}) {
  const [open, setOpen] = useState(isOverall)
  const lowData = row.total_records < 3
  const stable  = row.total_records >= 3 && row.benchmark_pct >= 60
  return (
    <div
      style={{
        border: `1px solid ${PV.border}`, borderRadius: 8, background: PV.surface, overflow: "hidden",
        opacity: dimmed ? 0.3 : 1, transition: "opacity 200ms",
      }}
    >
      {/* Header row — click to expand */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{
          all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%",
          display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 12, rowGap: 6, padding: "12px 16px",
          background: isOverall ? `${PV.blue}08` : PV.surface,
        }}
      >
        {isOverall ? (
          <Chip tone="info">ภาพรวมทุกซัพพลายเออร์</Chip>
        ) : (
          <span
            style={{
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              width: 22, height: 22, borderRadius: 9999, background: "#F3F4F6",
              fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, color: PV.gray, flexShrink: 0,
            }}
          >
            {rank}
          </span>
        )}
        {!isOverall && (
          <span title={row.ซัพพลายเออร์} style={{ fontFamily: FONT_BODY, fontSize: 14, fontWeight: 500, color: PV.ink, flex: "1 1 160px", minWidth: 140, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {row.ซัพพลายเออร์}
          </span>
        )}
        {isOverall && <span style={{ flex: "1 1 0" }} />}

        {/* Benchmark price — green per PropertyVue price semantics */}
        <span style={{ display: "flex", alignItems: "baseline", gap: 6, flexShrink: 0 }}>
          <span style={{ fontFamily: FONT_HEAD, fontSize: isOverall ? 24 : 20, fontWeight: 700, color: PV.green }}>
            ฿{fmt(row.benchmark_price)}
          </span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
            {row.benchmark_count.toLocaleString()} ครั้ง ({row.benchmark_pct.toFixed(0)}%)
          </span>
        </span>

        {row.contract_price != null && (
          <Chip tone={row.benchmark_price > row.contract_price ? "warning" : "success"}>
            สัญญา ฿{fmt(row.contract_price)}
          </Chip>
        )}
        {stable && !isOverall && <Chip tone="success">ราคานิ่ง</Chip>}
        {lowData && (
          <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, flexShrink: 0 }}>
            ข้อมูล {row.total_records} ครั้ง
          </span>
        )}

        <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PV.gray, flexShrink: 0 }}>
          {fmt(row.min_price_trimmed ?? row.min_price)} – {fmt(row.max_price_trimmed ?? row.max_price)}
        </span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, flexShrink: 0 }}>
          {row.total_records.toLocaleString()} ครั้ง · ฿{fmt0(row.total_cost)}
        </span>
        <svg
          width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={PV.gray} strokeWidth="2"
          style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 150ms", flexShrink: 0 }}
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div style={{ borderTop: `1px solid ${PV.border}` }}>
          <PriceRankingTable row={row} />
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "8px 16px", background: PV.bg, borderTop: `1px solid ${PV.border}` }}>
            <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
              ช่วงข้อมูล {fmtYM(row.first_date)} – {fmtYM(row.last_date)} (window: {fmtYM(row.window_start)} – {fmtYM(row.window_end)})
            </span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PV.gray }}>
              {row.iqr_lower != null && row.iqr_upper != null
                ? row.iqr_lower <= (row.min_price_trimmed ?? row.min_price)
                  ? <>เพดานราคาปกติ ≤ {fmt(row.iqr_upper)} · </>
                  : <>ช่วงราคาปกติ {fmt(row.iqr_lower)} – {fmt(row.iqr_upper)} · </>
                : <>ข้อมูลน้อย/ไม่กระจาย — ไม่ตัด outlier · </>}
              รวม {fmt0(row.total_qty)} ชิ้น
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Product card ──────────────────────────────────────────────────────────────

function monthsAgo(ym: string): number {
  if (!ym) return 0
  const [y, m] = ym.split("-").map(Number)
  const d = new Date()
  return (d.getFullYear() - y) * 12 + (d.getMonth() + 1 - m)
}

function fmtMonthsAgo(ym: string): string {
  const n = monthsAgo(ym)
  if (n <= 0) return "เดือนนี้"
  if (n === 1) return "เดือนที่แล้ว"
  return `${n} เดือนก่อน`
}

/** คำแนะนำสำหรับจัดซื้อ: เจ้าถูกสุด + เงินที่จ่ายเกินราคาถูกสุด */
function RecommendationCard({ rows, onViewTransactions, code }: {
  rows: BenchmarkRow[]; code: string; onViewTransactions?: (code: string) => void
}) {
  const byPrice = [...rows].sort((a, b) =>
    a.benchmark_price - b.benchmark_price || b.total_records - a.total_records)
  const best = byPrice[0]
  if (!best) return null
  const totalQty  = rows.reduce((s, r) => s + r.total_qty, 0)
  const totalCost = rows.reduce((s, r) => s + r.total_cost, 0)
  const overpaid  = Math.max(0, totalCost - best.benchmark_price * totalQty)
  const stale     = monthsAgo(best.last_date) > 6
  const thin      = best.total_records < 3
  // window ที่ราคากลางแถวนี้คำนวณมาจริง — ปกติ 12 เดือน แต่เป็น 44 เดือนตอน fallback
  const winMonths = (() => {
    const [sy, sm] = best.window_start.split("-").map(Number)
    const [ey, em] = best.window_end.split("-").map(Number)
    return (ey - sy) * 12 + (em - sm) + 1
  })()

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap",
      background: `${PV.green}0D`, border: `1px solid ${PV.green}40`, borderRadius: 8, padding: "12px 16px",
    }}>
      <div style={{ flex: 1, minWidth: 260 }}>
        <div style={{ fontFamily: FONT_BODY, fontSize: 11, fontWeight: 700, color: PV.green, textTransform: "uppercase", letterSpacing: 0.5 }}>
          ราคาแนะนำ (เจ้าถูกสุด)
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginTop: 2 }}>
          <span style={{ fontFamily: FONT_HEAD, fontSize: 28, fontWeight: 900, color: PV.green }}>
            ฿{fmt(best.benchmark_price)}
          </span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 13, fontWeight: 500, color: PV.ink }}>
            {best.ซัพพลายเออร์}
          </span>
        </div>
        <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, marginTop: 2 }}>
          อ้างอิง {best.benchmark_count.toLocaleString()} ครั้ง ({best.benchmark_pct.toFixed(0)}% ของ {best.total_records.toLocaleString()} ครั้ง) · ซื้อล่าสุด {fmtMonthsAgo(best.last_date)}
          {thin  && <span style={{ color: PV.warn }}> · ข้อมูลน้อย — ตรวจสอบก่อนใช้อ้างอิง</span>}
          {stale && <span style={{ color: PV.warn }}> · ราคาอาจไม่เป็นปัจจุบัน</span>}
        </div>
      </div>
      {overpaid > 0 && rows.length > 1 && (
        <div style={{ textAlign: "right" }} title="เทียบกรณีซื้อทุกชิ้นที่ราคาแนะนำ — ตัวเลขเชิงโอกาส อาจมีเหตุผลอื่น เช่น งานด่วน/ของขาด/สเปคต่าง">
          <div style={{ fontFamily: FONT_BODY, fontSize: 11, fontWeight: 700, color: PV.error, textTransform: "uppercase", letterSpacing: 0.5 }}>
            จ่ายเกินราคาถูกสุด ({winMonths} เดือน)
          </div>
          <div style={{ fontFamily: FONT_HEAD, fontSize: 22, fontWeight: 700, color: PV.error }}>
            ฿{fmt0(overpaid)}
          </div>
        </div>
      )}
      {onViewTransactions && (
        <SecondaryButton onClick={() => onViewTransactions(code)}>
          ดูรายการซื้อจริง →
        </SecondaryButton>
      )}
    </div>
  )
}

/** ตารางเปรียบเทียบซัพพลายเออร์ — มองแวบเดียวรู้ว่าใครถูก/แพง/สดแค่ไหน */
function SupplierCompareTable({ rows, selectedSupplier, onSelectSupplier }: {
  rows: BenchmarkRow[]
  selectedSupplier: string | null
  onSelectSupplier?: (s: string | null) => void
}) {
  const byPrice = [...rows].sort((a, b) =>
    a.benchmark_price - b.benchmark_price || b.total_records - a.total_records)
  const best = byPrice[0]
  return (
    <div style={{ border: `1px solid ${PV.border}`, borderRadius: 8, overflow: "hidden" }}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FONT_BODY, minWidth: 760 }}>
          <thead>
            <tr style={{ background: PV.bg, borderBottom: `1px solid ${PV.border}` }}>
              {["ซัพพลายเออร์", "ราคากลาง (฿)", "ราคาสัญญา (฿)", "เทียบเจ้าถูกสุด", "ครั้ง", "ความนิ่ง", "ซื้อล่าสุด", "มูลค่ารวม (฿)"].map((h, i) => (
                <th key={h} style={{
                  fontFamily: FONT_BODY, fontSize: 12, fontWeight: 500, color: PV.gray,
                  padding: "8px 12px", textAlign: i === 0 ? "left" : "right", whiteSpace: "nowrap",
                }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byPrice.map(r => {
              const isBest  = r === best
              const diffPct = best.benchmark_price > 0
                ? ((r.benchmark_price - best.benchmark_price) / best.benchmark_price) * 100
                : 0
              const stable  = r.total_records >= 3 && r.benchmark_pct >= 60
              const nAgo    = monthsAgo(r.last_date)
              const active  = selectedSupplier === r.ซัพพลายเออร์
              return (
                <tr
                  key={r.ซัพพลายเออร์}
                  onClick={() => onSelectSupplier?.(active ? null : r.ซัพพลายเออร์)}
                  tabIndex={onSelectSupplier ? 0 : undefined}
                  aria-selected={onSelectSupplier ? active : undefined}
                  onKeyDown={e => {
                    if (onSelectSupplier && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault()
                      onSelectSupplier(active ? null : r.ซัพพลายเออร์)
                    }
                  }}
                  style={{
                    borderBottom: "1px solid #F3F4F6", cursor: onSelectSupplier ? "pointer" : "default",
                    background: active ? `${PV.blue}0D` : isBest ? `${PV.green}0A` : undefined,
                  }}
                >
                  <td style={{ padding: "8px 12px", fontSize: 13, fontWeight: isBest ? 700 : 500, color: PV.ink, maxWidth: 260 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.ซัพพลายเออร์}</span>
                      {isBest && <Chip tone="success">ถูกสุด</Chip>}
                    </span>
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, color: isBest ? PV.green : PV.ink }}>
                    {fmt(r.benchmark_price)}
                  </td>
                  <td
                    style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: r.contract_price == null ? PV.gray : PV.ink }}
                    title={r.contract_price != null ? `ราคาสัญญา${r.contract_effective_start ? ` (มีผล ${fmtYM(r.contract_effective_start)}${r.contract_effective_end ? `–${fmtYM(r.contract_effective_end)}` : " เป็นต้นไป"})` : ""}` : "ไม่มีราคาสัญญา"}
                  >
                    {r.contract_price != null ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, justifyContent: "flex-end" }}>
                        {fmt(r.contract_price)}
                        {r.benchmark_price > r.contract_price
                          ? <span style={{ fontSize: 10, color: PV.error }} title="ราคากลางสูงกว่าราคาสัญญา">▲</span>
                          : <span style={{ fontSize: 10, color: PV.green }} title="ราคากลางไม่เกินราคาสัญญา">✓</span>}
                      </span>
                    ) : "—"}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: isBest ? PV.gray : diffPct > 25 ? PV.error : PV.warn }}>
                    {isBest ? "—" : `+${diffPct.toFixed(0)}%`}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: PV.ink }}>
                    {r.total_records.toLocaleString()}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                    {stable
                      ? <Chip tone="success">นิ่ง {r.benchmark_pct.toFixed(0)}%</Chip>
                      : <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
                          {r.total_records < 3 ? `ข้อมูล ${r.total_records} ครั้ง` : `${r.benchmark_pct.toFixed(0)}%`}
                        </span>}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_BODY, fontSize: 12, color: nAgo > 6 ? PV.warn : PV.gray, whiteSpace: "nowrap" }}>
                    {fmtMonthsAgo(r.last_date)}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: PV.gray }}>
                    {fmt0(r.total_cost)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ProductCard({ code, rows, month, branchesParam = "", selectedSupplier, autoChart, onSelectSupplier, onViewTransactions }: {
  code: string
  rows: BenchmarkRow[]
  month: string
  branchesParam?: string
  selectedSupplier: string | null
  autoChart: boolean
  onSelectSupplier?: (s: string | null) => void
  onViewTransactions?: (code: string) => void
}) {
  const overall = aggregateProduct(rows)
  const ranked  = [...rows].sort((a, b) => b.total_cost - a.total_cost)
  const contracts = rows
    .filter(r => r.contract_price != null)
    .map(r => ({ supplier: r.ซัพพลายเออร์, price: r.contract_price as number }))
  return (
    <div
      style={{
        background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8,
        boxShadow: "0 1px 2px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.10)", overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 24px", borderBottom: `1px solid ${PV.border}`, background: PV.bg, flexWrap: "wrap" }}>
        <span style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 600, color: PV.blue }}>{code}</span>
        <span style={{ fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 600, color: PV.ink, flex: 1, minWidth: 200 }}>
          {rows[0].ชื่อสินค้า}
        </span>
        {rows[0].กลุ่มสินค้า && <Chip tone="neutral">{rows[0].กลุ่มสินค้า}</Chip>}
        <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>{rows.length} ซัพพลายเออร์</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 16 }}>
        <RecommendationCard rows={rows} code={code} onViewTransactions={onViewTransactions} />
        {rows.length > 1 && (
          <SupplierCompareTable
            rows={rows}
            selectedSupplier={selectedSupplier}
            onSelectSupplier={onSelectSupplier}
          />
        )}
        <PriceTimelineChart
          code={code}
          month={month}
          supplier={selectedSupplier}
          // with a supplier picked, draw that supplier's own ราคากลาง (what the cards and the report flag against)
          benchmark={selectedSupplier
            ? (rows.find(r => r.ซัพพลายเออร์ === selectedSupplier)?.benchmark_price ?? overall.benchmark_price)
            : overall.benchmark_price}
          contracts={contracts}
          auto={autoChart}
          branchesParam={branchesParam}
        />
        {rows.length > 1 && <SupplierSection row={overall} rank={0} isOverall dimmed={false} />}
        {ranked.map((r, i) => (
          <SupplierSection
            key={`${r.รหัสสินค้า}||${r.ซัพพลายเออร์}`}
            row={r}
            rank={i + 1}
            isOverall={false}
            dimmed={selectedSupplier !== null && selectedSupplier !== r.ซัพพลายเออร์}
          />
        ))}
      </div>
    </div>
  )
}

// ── Supplier filter (ranked facet chips, collapsible) ─────────────────────────

const SUPPLIER_CHIPS_VISIBLE = 8

function SupplierFilter({ suppliers, selected, onSelect }: {
  suppliers: { name: string; records: number; cost: number }[]
  selected:  string | null
  onSelect:  (s: string | null) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery]       = useState("")

  const filtered = query.trim()
    ? suppliers.filter(s => s.name.toLowerCase().includes(query.trim().toLowerCase()))
    : suppliers
  const visible = expanded || query.trim() ? filtered : filtered.slice(0, SUPPLIER_CHIPS_VISIBLE)
  const hidden  = filtered.length - visible.length

  const chipBase: React.CSSProperties = {
    fontFamily: FONT_BODY, fontSize: 12, fontWeight: 500,
    padding: "5px 12px", borderRadius: 4, cursor: "pointer",
    display: "inline-flex", alignItems: "center", gap: 8, maxWidth: 320,
  }

  return (
    <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: "12px 16px", boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
        <span style={{ fontFamily: FONT_HEAD, fontSize: 14, fontWeight: 600, color: PV.ink }}>
          ซัพพลายเออร์ ({suppliers.length})
        </span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray }}>
          เรียงตามมูลค่าซื้อ · คลิกเพื่อโฟกัส
        </span>
        {suppliers.length > SUPPLIER_CHIPS_VISIBLE && (
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="พิมพ์กรองรายชื่อ..."
            style={{ ...inputStyle, height: 30, fontSize: 12, padding: "4px 10px", width: 180, marginLeft: "auto" }}
          />
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button
          type="button"
          onClick={() => onSelect(null)}
          style={{
            ...chipBase,
            background: selected === null ? PV.blue : PV.surface,
            color: selected === null ? "#fff" : PV.ink,
            border: selected === null ? "1px solid transparent" : `1px solid ${PV.border}`,
          }}
        >
          ทั้งหมด
        </button>
        {visible.map(s => {
          const active = selected === s.name
          return (
            <button
              key={s.name}
              type="button"
              onClick={() => onSelect(active ? null : s.name)}
              title={`${s.name} — ${s.records.toLocaleString()} ครั้ง · ฿${fmt0(s.cost)}`}
              style={{
                ...chipBase,
                background: active ? PV.blue : PV.surface,
                color: active ? "#fff" : PV.ink,
                border: active ? "1px solid transparent" : `1px solid ${PV.border}`,
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
              <span style={{
                fontFamily: FONT_MONO, fontSize: 10, fontWeight: 600, flexShrink: 0,
                padding: "1px 6px", borderRadius: 9999,
                background: active ? "rgba(255,255,255,0.22)" : "#F3F4F6",
                color: active ? "#fff" : PV.gray,
              }}>
                ฿{fmtCompact(s.cost)}
              </span>
            </button>
          )
        })}
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            style={{ ...chipBase, background: "transparent", color: PV.blue, border: `1px dashed ${PV.blue}66` }}
          >
            +{hidden} เพิ่มเติม
          </button>
        )}
        {expanded && !query.trim() && suppliers.length > SUPPLIER_CHIPS_VISIBLE && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            style={{ ...chipBase, background: "transparent", color: PV.gray, border: "none" }}
          >
            ย่อ
          </button>
        )}
        {query.trim() && filtered.length === 0 && (
          <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>ไม่พบชื่อที่ค้นหา</span>
        )}
      </div>
    </div>
  )
}

// ── Group multi-select ────────────────────────────────────────────────────────

function GroupMultiSelect({ options, selected, onChange }: {
  options: string[]
  selected: string[]
  onChange: (v: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDoc)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDoc)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const filtered = query.trim()
    ? options.filter(o => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options
  const toggle = (g: string) =>
    onChange(selected.includes(g) ? selected.filter(x => x !== g) : [...selected, g])

  const label = selected.length === 0 ? "ทุกกลุ่มสินค้า" : `${selected.length} กลุ่ม`

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        style={{ ...inputStyle, display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", textAlign: "left" }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: selected.length ? PV.ink : PV.gray }}>
          {label}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={PV.gray} strokeWidth="2" style={{ flexShrink: 0 }}>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {selected.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
          {selected.map(g => (
            <span key={g} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: `${PV.blue}12`, color: PV.blue, fontFamily: FONT_BODY, fontSize: 11, padding: "2px 8px", borderRadius: 4 }}>
              {g}
              <button
                type="button"
                onClick={() => toggle(g)}
                aria-label={`เอา ${g} ออก`}
                style={{ cursor: "pointer", fontWeight: 700, background: "none", border: "none", padding: "0 2px", color: PV.blue, fontSize: 13, lineHeight: 1 }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {open && (
        <div style={{
          position: "absolute", zIndex: 20, top: "calc(100% + 4px)", left: 0, right: 0,
          background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8,
          boxShadow: "0 10px 20px rgba(0,0,0,0.10), 0 20px 48px rgba(0,0,0,0.12)", maxHeight: 300, overflow: "auto",
        }}>
          <div style={{ padding: 8, position: "sticky", top: 0, background: PV.surface, borderBottom: `1px solid ${PV.border}`, display: "flex", gap: 8, alignItems: "center" }}>
            <input
              autoFocus
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              // Enter here must not submit the surrounding search form
              onKeyDown={e => { if (e.key === "Enter") e.preventDefault() }}
              placeholder="ค้นหากลุ่ม..."
              style={{ ...inputStyle, height: 32, fontSize: 13 }}
            />
            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])} style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.blue, background: "none", border: "none", cursor: "pointer", whiteSpace: "nowrap" }}>
                ล้าง
              </button>
            )}
          </div>
          {filtered.length === 0 ? (
            <div style={{ padding: 12, fontFamily: FONT_BODY, fontSize: 13, color: PV.gray, textAlign: "center" }}>ไม่พบกลุ่ม</div>
          ) : filtered.map(g => {
            const on = selected.includes(g)
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggle(g)}
                style={{
                  all: "unset", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 8,
                  width: "100%", padding: "8px 12px", cursor: "pointer",
                  background: on ? `${PV.blue}0A` : "transparent",
                  fontFamily: FONT_BODY, fontSize: 13, color: PV.ink,
                }}
                onMouseEnter={e => { e.currentTarget.style.background = PV.bg }}
                onMouseLeave={e => { e.currentTarget.style.background = on ? `${PV.blue}0A` : "transparent" }}
              >
                <span style={{
                  width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                  border: `1.5px solid ${on ? PV.blue : PV.border}`, background: on ? PV.blue : PV.surface,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                }}>
                  {on && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Product autocomplete (รหัส + ชื่อสินค้า) ───────────────────────────────────

type ProductHit = { code: string; name: string; group: string }
type ProductHits = { q: string; hits: ProductHit[] }

/**
 * Turn what was typed in the product box into the product_code to search.
 * lookup/overpriced only match รหัสสินค้า, so a typed *name* must become a code:
 * one matching product → its code; several → "ambiguous" (pick from the list);
 * text that matches a code (even partly) or has no hits → search as typed (null).
 */
function resolveProductInput(typed: string, last: ProductHits): string | "ambiguous" | null {
  const p = typed.trim()
  if (!p || last.q.trim() !== p || last.hits.length === 0) return null
  const lc = p.toLowerCase()
  if (last.hits.some(h => h.code.toLowerCase().includes(lc))) return null
  if (last.hits.length === 1) return last.hits[0].code
  return "ambiguous"
}

function ProductCombobox({ month, value, onChange, onPick, onHits, openSeq = 0 }: {
  month: string
  value: string
  onChange: (v: string) => void
  onPick?: (code: string) => void
  onHits?: (h: ProductHits) => void
  /** bump to re-open the list (e.g. a typed name matched several products) */
  openSeq?: number
}) {
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<ProductHit[]>([])
  const [loading, setLoading] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  const onHitsRef = useRef(onHits)
  useEffect(() => { onHitsRef.current = onHits })

  useEffect(() => { if (openSeq > 0) setOpen(true) }, [openSeq])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDoc)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDoc)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  // debounced fetch on query change
  useEffect(() => {
    if (!open) return
    const q = value.trim()
    let cancelled = false
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ month })
        if (q) params.set("q", q)
        const json = await fetchJson(`/api/price-benchmark/products?${params}`, { cache: "no-store" })
        if (!cancelled) {
          setHits(json.data ?? [])
          onHitsRef.current?.({ q, hits: json.data ?? [] })
        }
      } catch { /* silent — the list is only a helper */ }
      finally { if (!cancelled) setLoading(false) }
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [value, month, open])

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <input
        type="text"
        value={value}
        onChange={e => { onChange(e.target.value); if (!open) setOpen(true) }}
        onFocus={() => setOpen(true)}
        // Enter submits the form — close the list so it doesn't cover the results
        onKeyDown={e => { if (e.key === "Enter") setOpen(false) }}
        placeholder="รหัส/ชื่อสินค้า — พิมพ์เพื่อค้นหา"
        aria-label="รหัสหรือชื่อสินค้า"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        role="combobox"
        style={inputStyle}
      />
      {open && (value.trim() !== "" || hits.length > 0) && (
        <div id={listId} role="listbox" aria-label="สินค้าที่ตรงกัน" style={{
          position: "absolute", zIndex: 20, top: "calc(100% + 4px)", left: 0,
          minWidth: "100%", width: "max-content", maxWidth: "min(560px, 92vw)",
          background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8,
          boxShadow: "0 10px 20px rgba(0,0,0,0.10), 0 20px 48px rgba(0,0,0,0.12)", maxHeight: 320, overflow: "auto",
        }}>
          {loading && hits.length === 0 ? (
            <div style={{ padding: 12, fontFamily: FONT_BODY, fontSize: 13, color: PV.gray, textAlign: "center" }}>กำลังค้นหา...</div>
          ) : hits.length === 0 ? (
            <div style={{ padding: 12, fontFamily: FONT_BODY, fontSize: 13, color: PV.gray, textAlign: "center" }}>ไม่พบสินค้า</div>
          ) : hits.map(h => (
            <button
              key={h.code}
              type="button"
              role="option"
              aria-selected={h.code === value}
              onClick={() => { onChange(h.code); setOpen(false); onPick?.(h.code) }}
              style={{
                all: "unset", boxSizing: "border-box", display: "flex", alignItems: "flex-start", gap: 10,
                width: "100%", padding: "8px 12px", cursor: "pointer",
              }}
              onMouseEnter={e => { e.currentTarget.style.background = PV.bg }}
              onMouseLeave={e => { e.currentTarget.style.background = "transparent" }}
            >
              <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 600, color: PV.blue, flexShrink: 0, minWidth: 84 }}>{h.code}</span>
              <span style={{ flex: 1, minWidth: 0, fontFamily: FONT_BODY, fontSize: 13, color: PV.ink, whiteSpace: "normal", wordBreak: "break-word", lineHeight: 1.35 }}>{h.name || "—"}</span>
              {h.group && <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, flexShrink: 0, whiteSpace: "nowrap" }}>{h.group}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Contract-price upload ─────────────────────────────────────────────────────

function CField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray }}>{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ fontFamily: FONT_BODY, fontSize: 13, padding: "6px 8px", border: `1px solid ${PV.border}`, borderRadius: 6, outline: "none" }}
      />
    </label>
  )
}

function ContractUpload({ onUploaded }: { onUploaded?: () => void }) {
  const [open, setOpen]       = useState(false)
  const [busy, setBusy]       = useState(false)
  const [result, setResult]   = useState<{ total_rows: number; accepted: number; upserted: number; modified: number; error_count: number; errors: { row: number; reason: string }[] } | null>(null)
  const [error, setError]     = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  // ── กรอกทีละรายการ + แนบหลักฐาน ──
  const [f, setF] = useState({ code: "", name: "", supplier: "", price: "", start: "", end: "", note: "" })
  const evRef = useRef<HTMLInputElement>(null)
  const [sBusy, setSBusy] = useState(false)
  const [sMsg, setSMsg]   = useState<{ ok: boolean; text: string; url?: string } | null>(null)
  const setField = (k: keyof typeof f, v: string) => setF(prev => ({ ...prev, [k]: v }))

  async function saveSingle() {
    if (!f.code.trim() || !f.supplier.trim() || !f.price.trim() || !f.start.trim()) {
      setSMsg({ ok: false, text: "กรอก รหัสสินค้า / ซัพพลายเออร์ / ราคาสัญญา / เริ่ม ให้ครบ" }); return
    }
    setSBusy(true); setSMsg(null)
    try {
      const fd = new FormData()
      fd.append("mode", "single")
      fd.append("รหัสสินค้า", f.code.trim())
      fd.append("ชื่อสินค้า", f.name.trim())
      fd.append("ซัพพลายเออร์", f.supplier.trim())
      fd.append("ราคาสัญญา", f.price.trim())
      fd.append("เริ่ม", f.start.trim())
      fd.append("สิ้นสุด", f.end.trim())
      fd.append("หมายเหตุ", f.note.trim())
      const file = evRef.current?.files?.[0]
      if (file) fd.append("evidence", file)
      const res = await fetch("/api/price-benchmark/contract", { method: "POST", body: fd })
      const json = await res.json().catch(() => ({ success: false }))
      if (!json.success) throw new Error(json.error || "บันทึกไม่สำเร็จ")
      setSMsg({ ok: true, text: json.upserted ? "บันทึกใหม่สำเร็จ" : "อัปเดตสำเร็จ", url: json.evidence_url || undefined })
      setF({ code: "", name: "", supplier: "", price: "", start: "", end: "", note: "" })
      if (evRef.current) evRef.current.value = ""
      onUploaded?.()
    } catch (e: unknown) {
      setSMsg({ ok: false, text: (e instanceof Error && e.message) || "บันทึกไม่สำเร็จ" })
    } finally { setSBusy(false) }
  }

  function downloadTemplate() {
    const rows = [
      { รหัสสินค้า: "LB00090", ชื่อสินค้า: "ตัวอย่างสินค้า", ซัพพลายเออร์: "บริษัท ตัวอย่าง จำกัด", ราคาสัญญา: 1250, เริ่ม: "2026-01", สิ้นสุด: "2026-12", หมายเหตุ: "" },
    ]
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "contract")
    XLSX.writeFile(wb, "contract-price-template.xlsx")
  }

  async function upload() {
    const file = fileRef.current?.files?.[0]
    if (!file) { setError("เลือกไฟล์ก่อน"); return }
    setBusy(true); setError(""); setResult(null)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/price-benchmark/contract", { method: "POST", body: fd })
      const json = await res.json().catch(() => ({ success: false }))
      if (!json.success) throw new Error(json.error || "อัปโหลดไม่สำเร็จ")
      setResult(json)
      onUploaded?.()
    } catch (e: unknown) {
      setError((e instanceof Error && e.message) || "อัปโหลดไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "12px 16px" }}
      >
        <span style={{ fontFamily: FONT_HEAD, fontSize: 14, fontWeight: 600, color: PV.ink }}>อัปโหลดราคาสัญญา (ราคาที่เจรจากับซัพ)</span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray }}>Excel/CSV รายสินค้า × ซัพพลายเออร์</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={PV.gray} strokeWidth="2" style={{ marginLeft: "auto", transform: open ? "rotate(180deg)" : undefined, transition: "transform 150ms" }}>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div style={{ borderTop: `1px solid ${PV.border}`, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, margin: 0 }}>
            คอลัมน์: <b>รหัสสินค้า</b>, ชื่อสินค้า, <b>ซัพพลายเออร์</b>, <b>ราคาสัญญา</b>, <b>เริ่ม</b> (YYYY-MM), สิ้นสุด (YYYY-MM, ว่าง = ไม่มีกำหนด), หมายเหตุ ·
            ราคาจะแสดงในผลค้นหาเป็น &ldquo;ราคาสัญญา&rdquo; ตามช่วงเวลาที่มีผล
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ fontFamily: FONT_BODY, fontSize: 13 }} />
            <PrimaryButton onClick={upload} disabled={busy}>{busy ? "กำลังอัปโหลด..." : "อัปโหลด"}</PrimaryButton>
            <SecondaryButton onClick={downloadTemplate}>ดาวน์โหลด template</SecondaryButton>
          </div>

          {/* กรอกทีละรายการ + แนบหลักฐาน */}
          <div style={{ borderTop: `1px dashed ${PV.border}`, paddingTop: 12 }}>
            <div style={{ fontFamily: FONT_HEAD, fontSize: 13, fontWeight: 600, color: PV.ink, marginBottom: 8 }}>หรือ กรอกทีละรายการ + แนบหลักฐาน</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
              <CField label="รหัสสินค้า *"      value={f.code}     onChange={v => setField("code", v)} />
              <CField label="ชื่อสินค้า"         value={f.name}     onChange={v => setField("name", v)} />
              <CField label="ซัพพลายเออร์ *"     value={f.supplier} onChange={v => setField("supplier", v)} />
              <CField label="ราคาสัญญา *"        value={f.price}    onChange={v => setField("price", v)} placeholder="1250" />
              <CField label="เริ่ม (YYYY-MM) *"  value={f.start}    onChange={v => setField("start", v)} placeholder="2026-01" />
              <CField label="สิ้นสุด (YYYY-MM)"  value={f.end}      onChange={v => setField("end", v)} placeholder="ว่าง = ไม่มีกำหนด" />
              <CField label="หมายเหตุ"           value={f.note}     onChange={v => setField("note", v)} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10, flexWrap: "wrap" }}>
              <label style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>หลักฐาน (PDF/รูป):</label>
              <input ref={evRef} type="file" accept=".pdf,image/*" style={{ fontFamily: FONT_BODY, fontSize: 12 }} />
              <PrimaryButton onClick={saveSingle} disabled={sBusy}>{sBusy ? "กำลังบันทึก..." : "บันทึก"}</PrimaryButton>
            </div>
            {sMsg && (
              <div style={{ marginTop: 8, fontFamily: FONT_BODY, fontSize: 13, color: sMsg.ok ? PV.green : PV.error }}>
                {sMsg.ok ? "✓ " : ""}{sMsg.text}
                {sMsg.url && <> · <a href={sMsg.url} target="_blank" rel="noreferrer" style={{ color: PV.blue }}>ดูหลักฐาน</a></>}
              </div>
            )}
          </div>
          {error && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.error, background: `${PV.error}10`, border: `1px solid ${PV.error}40`, borderRadius: 8, padding: "8px 12px" }}>
              {error}
            </div>
          )}
          {result && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.ink, background: PV.bg, border: `1px solid ${PV.border}`, borderRadius: 8, padding: "10px 12px" }}>
              อ่าน {result.total_rows.toLocaleString()} แถว · บันทึกใหม่ {result.upserted.toLocaleString()} · อัปเดต {result.modified.toLocaleString()}
              {result.error_count > 0 && <span style={{ color: PV.warn }}> · ข้าม {result.error_count.toLocaleString()} แถว</span>}
              {result.errors.length > 0 && (
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: PV.gray, fontSize: 12 }}>
                  {result.errors.slice(0, 8).map((er, i) => <li key={i}>แถว {er.row}: {er.reason}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── SKU procurement lifecycle (shown when a SKU has no ราคากลาง yet) ───────────
type SkuHistory = {
  code: string
  master: {
    skuPk: number | null; name: string | null; group: string | null
    warehouse: string | null; brand: string | null; unit: string | null; oracle_code: string | null
  } | null
  created: { added_at_text: string | null; added_at: string | null; username: string | null } | null
  prs: {
    pr_code: string; qty: number | null; unit_price: number | null; total: number | null
    date: string | null; requester: string | null; approved: boolean | null
    warehouse: string | null; dept: string | null; plate: string | null; note: string | null
  }[]
  pos: {
    po_code: string; qty: number | null; unit_price: number | null; total: number | null
    received: number | null; outstanding: number | null; date: string | null; due: string | null
    supplier: string | null; status: string | null; ap_term: string | null; dept: string | null
  }[]
}

function LifeSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: "12px 20px", borderTop: `1px solid ${PV.border}` }}>
      <div style={{ fontFamily: FONT_HEAD, fontSize: 13, fontWeight: 700, color: PV.ink, marginBottom: 8 }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{children}</div>
    </div>
  )
}
function LifeRow({ children }: { children: React.ReactNode }) {
  return <div style={{ border: `1px solid ${PV.border}`, borderRadius: 6, padding: "8px 12px", background: PV.bg }}>{children}</div>
}

/**
 * "Where is it" history for a SKU with no benchmark: master info, creation, and
 * every PR / PO it appears on (with received/outstanding). Falls back to `fallback`
 * when the code resolves to nothing in the procurement system either.
 */
function SkuHistoryPanel({ code, fallback }: { code: string; fallback: React.ReactNode }) {
  const [data, setData] = useState<SkuHistory | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const res  = await fetch(`/api/price-benchmark/sku-history?code=${encodeURIComponent(code)}`, { cache: "no-store" })
        const json = await res.json()
        if (cancelled) return
        setData(json.success && (json.master || json.prs?.length || json.pos?.length) ? json : null)
      } catch { if (!cancelled) setData(null) }
      finally { if (!cancelled) setLoading(false) }
    })()
    return () => { cancelled = true }
  }, [code])

  if (loading) return <Skeleton h={200} />
  if (!data) return <>{fallback}</>

  const m = data.master
  return (
    <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, overflow: "hidden", boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}>
      <div style={{ padding: "16px 20px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 700, color: PV.ink }}>{data.code}</span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.ink }}>{m?.name ?? "—"}</span>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <Chip tone="warning">ยังไม่เคยรับเข้า — ไม่มีราคากลาง</Chip>
          {m?.group     && <Chip tone="neutral">{m.group}</Chip>}
          {m?.brand     && <Chip tone="neutral">{m.brand}</Chip>}
          {m?.warehouse && <Chip tone="neutral">{m.warehouse}</Chip>}
          {m?.unit      && <Chip tone="neutral">หน่วย {m.unit}</Chip>}
        </div>
        {data.created && (
          <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, marginTop: 8 }}>
            สร้าง SKU: {data.created.added_at_text ?? "—"}{data.created.username ? ` (${data.created.username})` : ""}
          </div>
        )}
      </div>

      <LifeSection title={`ใบสั่งซื้อ (PO) · ${data.pos.length} ใบ`}>
        {data.pos.length === 0
          ? <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.gray }}>ยังไม่มี PO</span>
          : data.pos.map(po => {
              const received = Number(po.received ?? 0)
              const outstanding = Number(po.outstanding ?? 0)
              return (
                <LifeRow key={po.po_code}>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <b style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.ink }}>{po.po_code}</b>
                    <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>{po.date ?? "—"}</span>
                    {po.supplier && <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.ink }}>{po.supplier}</span>}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
                    <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.ink }}>{fmt0(po.qty)}×฿{fmt(po.unit_price)} = ฿{fmt(po.total)}</span>
                    <Chip tone={outstanding > 0 ? "warning" : "success"}>รับ {fmt0(received)} / ค้าง {fmt0(outstanding)}</Chip>
                    {po.status && <Chip tone={outstanding > 0 ? "info" : "success"}>{po.status}</Chip>}
                    {po.due && <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>กำหนดส่ง {po.due}</span>}
                  </div>
                </LifeRow>
              )
            })}
      </LifeSection>

      <LifeSection title={`ใบขอซื้อ (PR) · ${data.prs.length} ใบ`}>
        {data.prs.length === 0
          ? <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.gray }}>ยังไม่มี PR</span>
          : data.prs.map(pr => (
              <LifeRow key={pr.pr_code}>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <b style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.ink }}>{pr.pr_code}</b>
                  <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>{pr.date ?? "—"}</span>
                  {pr.requester && <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>{pr.requester}</span>}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
                  <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.ink }}>{fmt0(pr.qty)}×฿{fmt(pr.unit_price)} = ฿{fmt(pr.total)}</span>
                  {pr.approved != null && <Chip tone={pr.approved ? "success" : "neutral"}>{pr.approved ? "อนุมัติแล้ว" : "รออนุมัติ"}</Chip>}
                  {pr.plate && <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>{pr.plate}</span>}
                </div>
                {pr.note && <div style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, marginTop: 4, whiteSpace: "pre-wrap" }}>{pr.note}</div>}
              </LifeRow>
            ))}
      </LifeSection>
    </div>
  )
}

// ── Tab 1: lookup ─────────────────────────────────────────────────────────────

type LookupPrefill = { product?: string; supplier?: string; month?: string; groups?: string[]; seq: number }

function LookupTab({ prefill, onViewTransactions }: {
  prefill?: LookupPrefill
  onViewTransactions?: (code: string, month: string) => void
}) {
  const [month, setMonth]       = useState(nowYM())
  const [product, setProduct]   = useState("")
  const [supplier, setSupplier] = useState("")
  const [groups, setGroups]     = useState<string[]>([])
  const [branches, setBranches] = useState<Set<string>>(new Set(PB_BRANCHES))
  const [groupOptions, setGroupOptions] = useState<string[]>([])

  const [rows, setRows]           = useState<BenchmarkRow[]>([])
  const [loading, setLoading]     = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError]         = useState("")
  const [searched, setSearched]   = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [totalProducts, setTotalProducts] = useState(0)
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null)
  const [lastCode, setLastCode] = useState("")
  // the month the cards on screen were fetched for — charts follow this, not the live input
  const [resultMonth, setResultMonth] = useState("")
  // set when ราคากลาง had to be computed over the full history (no receipt in 12 เดือน)
  const [fallback, setFallback] = useState<{ window_start: string; window_end: string; window_months: number } | null>(null)
  const productHits = useRef<ProductHits>({ q: "", hits: [] })
  const [comboOpenSeq, setComboOpenSeq] = useState(0)

  // group options for the multi-select (fuel already excluded server-side)
  useEffect(() => {
    if (!month) return
    let cancelled = false
    ;(async () => {
      try {
        const json = await fetchJson(`/api/price-benchmark/groups?month=${month}`, { cache: "no-store" })
        if (!cancelled) setGroupOptions(json.groups ?? [])
      } catch { /* non-critical */ }
    })()
    return () => { cancelled = true }
  }, [month])

  const search = useCallback(async (overrides?: { product?: string; supplier?: string; month?: string; groups?: string[] }) => {
    const p = overrides?.product  ?? product
    const s = overrides?.supplier ?? supplier
    const m = overrides?.month    ?? month
    const g = overrides?.groups   ?? groups
    if (!m) {
      setError("เลือกเดือน snapshot ก่อน")
      return
    }
    if (!p.trim() && !s.trim() && g.length === 0) {
      setError("ระบุอย่างน้อย 1 เงื่อนไข: รหัสสินค้า ซัพพลายเออร์ หรือกลุ่มสินค้า")
      return
    }
    setLoading(true); setError(""); setSearched(true); setSelectedSupplier(null)
    setLastCode(p.trim())
    setResultMonth(m)
    const params = new URLSearchParams({ month: m })
    if (p.trim()) params.set("product_code", p.trim())
    if (s.trim()) params.set("supplier", s.trim())
    if (g.length) params.set("groups", g.join(","))
    try {
      const json = await fetchJson(`/api/price-benchmark/lookup?${params}`, { cache: "no-store" })
      setRows(json.data ?? [])
      setTruncated(!!json.truncated)
      setTotalProducts(json.total_products ?? 0)
      setFallback(json.fallback ?? null)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ ลองกดใหม่อีกครั้ง")
      setRows([])
      setFallback(null)
    } finally {
      setLoading(false)
    }
  }, [month, product, supplier, groups])

  // Form submit: a typed product *name* (not picked from the list) is turned into its code
  function submitSearch() {
    const r = resolveProductInput(product, productHits.current)
    if (r === "ambiguous") {
      setError("ชื่อนี้ตรงกับหลายสินค้า เลือกสินค้าจากรายการก่อน")
      setComboOpenSeq(n => n + 1)
      return
    }
    if (r) { setProduct(r); search({ product: r }); return }
    search()
  }

  // Drill-down from the overview tab: prefill fields (incl. the overview's month/groups) and search immediately
  useEffect(() => {
    if (prefill && (prefill.product !== undefined || prefill.supplier !== undefined)) {
      setProduct(prefill.product ?? "")
      setSupplier(prefill.supplier ?? "")
      if (prefill.month) setMonth(prefill.month)
      if (prefill.groups) setGroups(prefill.groups)
      search({
        product: prefill.product ?? "",
        supplier: prefill.supplier ?? "",
        month: prefill.month,
        groups: prefill.groups,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.seq])

  async function regenerate() {
    if (!month) { setError("เลือกเดือน snapshot ก่อน"); return }
    setRefreshing(true); setError("")
    try {
      await fetchJson("/api/price-benchmark/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, force: true }),
      })
      if (searched) await search()
    } catch (e: unknown) {
      setError(e instanceof Error ? `คำนวณใหม่ไม่สำเร็จ · ${e.message}` : "คำนวณใหม่ไม่สำเร็จ")
    } finally {
      setRefreshing(false)
    }
  }
  const monthChanged = searched && !!resultMonth && month !== resultMonth

  const productGroups = new Map<string, BenchmarkRow[]>()
  for (const r of rows) {
    const arr = productGroups.get(r.รหัสสินค้า) ?? []
    arr.push(r)
    productGroups.set(r.รหัสสินค้า, arr)
  }
  // Supplier facets ranked by spend — most relevant filter targets first
  const supplierAgg = new Map<string, { records: number; cost: number }>()
  for (const r of rows) {
    const ex = supplierAgg.get(r.ซัพพลายเออร์)
    if (ex) { ex.records += r.total_records; ex.cost += r.total_cost }
    else supplierAgg.set(r.ซัพพลายเออร์, { records: r.total_records, cost: r.total_cost })
  }
  const allSuppliers = Array.from(supplierAgg.entries())
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.cost - a.cost)
  const computedAt = rows[0]?.computed_at

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Filters — persistently visible (PropertyVue Do #4) */}
      <form
        onSubmit={e => { e.preventDefault(); submitSearch() }}
        style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 24, boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
          <div>
            <Label>เดือน snapshot</Label>
            <input type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label="เดือน snapshot" style={inputStyle} />
          </div>
          <div>
            <Label>รหัส / ชื่อสินค้า</Label>
            <ProductCombobox
              month={month}
              value={product}
              onChange={setProduct}
              onPick={(code) => search({ product: code })}
              onHits={h => { productHits.current = h }}
              openSeq={comboOpenSeq}
            />
          </div>
          <div>
            <Label>ซัพพลายเออร์</Label>
            <input type="text" value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="ค้นหาบางส่วนได้" style={inputStyle} />
          </div>
          <div>
            <Label>กลุ่มสินค้า</Label>
            <GroupMultiSelect options={groupOptions} selected={groups} onChange={setGroups} />
          </div>
          <div>
            <Label>คลัง (สาขา)</Label>
            <BranchFilter allBranches={PB_BRANCHES} selected={branches} onChange={setBranches} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
            {computedAt ? <>ราคากลางคำนวณล่าสุด {fmtDate(computedAt)}</> : <>ราคากลาง = ราคาที่พบบ่อยสุดใน 12 เดือนย้อนหลัง</>}
            {" · ถ้าไม่มีการรับเข้าใน 12 เดือน ระบบจะย้อนหาให้ไกลที่สุดเท่าที่มีข้อมูล"}
            {branchParam(branches) && <> · กราฟแสดงเฉพาะคลังที่เลือก (ราคากลางยังคำนวณจากทุกคลัง)</>}
            {monthChanged && (
              <span style={{ display: "block", marginTop: 4, color: PV.warn, fontWeight: 500 }}>
                เปลี่ยนเดือนแล้ว ผลด้านล่างยังเป็นของ {fmtYM(resultMonth)} · กด &ldquo;ค้นหาราคากลาง&rdquo; อีกครั้ง
              </span>
            )}
          </span>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <SecondaryButton onClick={regenerate} disabled={refreshing || loading}>
              {refreshing ? "กำลังคำนวณ..." : "คำนวณราคากลางใหม่"}
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={loading || refreshing}>
              {loading ? "กำลังค้นหา..." : "ค้นหาราคากลาง"}
            </PrimaryButton>
          </div>
        </div>
      </form>

      <ContractUpload onUploaded={() => { if (searched) search() }} />

      {error && (
        <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.error, background: `${PV.error}10`, border: `1px solid ${PV.error}40`, borderRadius: 8, padding: 16 }}>
          {error}
        </div>
      )}

      {loading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Skeleton h={160} /><Skeleton h={160} />
        </div>
      )}

      {!searched && !loading && (
        <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 64, textAlign: "center" }}>
          <p style={{ fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 600, color: PV.ink }}>ค้นหาราคากลางก่อนสั่งซื้อ</p>
          <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.gray, marginTop: 4 }}>
            ระบุรหัสสินค้า / ซัพพลายเออร์ / กลุ่มสินค้า — ระบบแสดงราคากลางพร้อม ranking ราคาต่ำ → สูง และจำนวนครั้งที่พบ
          </p>
        </div>
      )}

      {searched && !loading && !error && rows.length === 0 && (() => {
        const empty = (
          <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 48, textAlign: "center", fontFamily: FONT_BODY, fontSize: 14, color: PV.gray }}>
            ไม่พบข้อมูลสำหรับเงื่อนไขที่เลือก
          </div>
        )
        // A specific code with no ราคากลาง → show its procurement lifecycle instead
        return lastCode ? <SkuHistoryPanel code={lastCode} fallback={empty} /> : empty
      })()}

      {!loading && rows.length > 0 && (
        <>
          {fallback && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.warn, background: `${PV.warn}10`, border: `1px solid ${PV.warn}40`, borderRadius: 8, padding: "10px 16px" }}>
              ⚠️ ไม่มีการรับเข้าใน {fallback.window_months} เดือนล่าสุด — ราคากลางด้านล่างคำนวณจาก
              ข้อมูลย้อนหลังทั้งหมด ({fmtYM(fallback.window_start)} – {fmtYM(fallback.window_end)})
              จึงเป็นราคาเก่า ใช้อ้างอิงคร่าว ๆ เท่านั้น
            </div>
          )}
          {truncated && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.warn, background: `${PV.warn}10`, border: `1px solid ${PV.warn}40`, borderRadius: 8, padding: "10px 16px" }}>
              พบ {totalProducts.toLocaleString()} รหัสสินค้า — แสดง 50 รายการแรก (เรียงตามมูลค่าซื้อ) กรุณาระบุเงื่อนไขให้แคบลง
            </div>
          )}

          {allSuppliers.length > 1 && (
            <SupplierFilter
              suppliers={allSuppliers}
              selected={selectedSupplier}
              onSelect={setSelectedSupplier}
            />
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {Array.from(productGroups.entries()).map(([code, productRows]) => (
              <ProductCard
                key={code}
                code={code}
                rows={productRows}
                month={resultMonth || month}
                branchesParam={branchParam(branches)}
                selectedSupplier={selectedSupplier}
                autoChart={productGroups.size <= 8}
                onSelectSupplier={setSelectedSupplier}
                onViewTransactions={onViewTransactions ? (c) => onViewTransactions(c, resultMonth || month) : undefined}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ── Tab 2: overpriced report ──────────────────────────────────────────────────

function StatTile({ label, value, tone, sub, hint }: {
  label: string
  value: string
  tone?: "error" | "default"
  sub?: string
  hint?: string
}) {
  return (
    <div
      title={hint}
      style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 16, boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}
    >
      <div style={{ fontFamily: FONT_BODY, fontSize: 12, fontWeight: 500, color: PV.gray }}>
        {label}{hint ? <span style={{ marginLeft: 4, color: "#D1D5DB", cursor: "help" }}>ⓘ</span> : null}
      </div>
      <div style={{ fontFamily: FONT_HEAD, fontSize: 24, fontWeight: 700, color: tone === "error" ? PV.error : PV.ink, marginTop: 4 }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontFamily: FONT_BODY, fontSize: 11, lineHeight: 1.45, color: PV.gray, marginTop: 4 }}>
          {sub}
        </div>
      )}
    </div>
  )
}

const OVERPRICED_PAGE = 50

const STATUS_TH: Record<OverpricedRow["status"], string> = {
  critical: "แพงกว่า · หลุด IQR",
  warning: "แพงกว่าราคากลาง",
  ok: "ไม่เกินราคากลาง",
  no_benchmark: "ไม่มีราคากลาง",
}

type OverpricedPrefill = { product?: string; start?: string; end?: string; seq: number }

function OverpricedTab({ prefill }: { prefill?: OverpricedPrefill }) {
  const [start, setStart]       = useState(nowYM())
  const [end, setEnd]           = useState(nowYM())
  const [product, setProduct]   = useState("")
  const [supplier, setSupplier] = useState("")
  const [groups, setGroups]     = useState<string[]>([])
  const [branches, setBranches] = useState<Set<string>>(new Set(PB_BRANCHES))
  const [groupOptions, setGroupOptions] = useState<string[]>([])

  const [summary, setSummary]   = useState<OverpricedSummary | null>(null)
  const [rows, setRows]         = useState<OverpricedRow[]>([])
  const [truncated, setTruncated] = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState("")
  const [searched, setSearched] = useState(false)
  const [onlyOver, setOnlyOver] = useState(false)  // show all rows, or only over-benchmark
  const [page, setPage]         = useState(0)
  const [loadedRange, setLoadedRange] = useState<{ start: string; end: string } | null>(null)
  const productHits = useRef<ProductHits>({ q: "", hits: [] })
  const [comboOpenSeq, setComboOpenSeq] = useState(0)
  // a drill-down set the range — the late /months seed must not overwrite it
  const rangeFromDrill = useRef(false)

  // Seed the range from available data: last up-to-12 months ending at the latest snapshot month
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const json = await fetchJson(`/api/price-benchmark/months`, { cache: "no-store" })
        if (!cancelled && json.max && !rangeFromDrill.current) {
          const lo = json.min && json.min > shiftMonth(json.max, -11) ? json.min : shiftMonth(json.max, -11)
          setEnd(json.max)
          setStart(lo)
        }
      } catch { /* keep nowYM defaults */ }
    })()
    return () => { cancelled = true }
  }, [])

  // group options for the multi-select (fuel excluded server-side)
  useEffect(() => {
    if (!end) return
    let cancelled = false
    ;(async () => {
      try {
        const json = await fetchJson(`/api/price-benchmark/groups?month=${end}`, { cache: "no-store" })
        if (!cancelled) setGroupOptions(json.groups ?? [])
      } catch { /* non-critical */ }
    })()
    return () => { cancelled = true }
  }, [end])

  const load = useCallback(async (overrides?: { product?: string; start?: string; end?: string }) => {
    const p  = overrides?.product ?? product
    const st = overrides?.start   ?? start
    const en = overrides?.end     ?? end
    if (!st || !en) { setError("เลือกเดือนเริ่มต้นและเดือนสิ้นสุดก่อน"); return }
    if (st > en)    { setError("เดือนเริ่มต้นต้องไม่เกินเดือนสิ้นสุด"); return }
    setLoading(true); setError(""); setSearched(true); setPage(0)
    const params = new URLSearchParams({ start: st, end: en })
    if (p.trim())        params.set("product_code", p.trim())
    if (supplier.trim()) params.set("supplier", supplier.trim())
    if (groups.length)   params.set("groups", groups.join(","))
    const bp = branchParam(branches)
    if (bp)              params.set("branches", bp)
    try {
      const json = await fetchJson(`/api/price-benchmark/overpriced?${params}`, { cache: "no-store" })
      setSummary(json.summary)
      setRows(json.data ?? [])
      setTruncated(!!json.truncated)
      setLoadedRange({ start: st, end: en })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ ลองกดใหม่อีกครั้ง")
      setSummary(null); setRows([])
    } finally {
      setLoading(false)
    }
  }, [start, end, product, supplier, groups, branches])

  function submitLoad() {
    const r = resolveProductInput(product, productHits.current)
    if (r === "ambiguous") {
      setError("ชื่อนี้ตรงกับหลายสินค้า เลือกสินค้าจากรายการก่อน")
      setComboOpenSeq(n => n + 1)
      return
    }
    if (r) { setProduct(r); load({ product: r }); return }
    load()
  }

  // Drill-down from lookup: prefill product code (+ the lookup's 12-month window) and run immediately
  useEffect(() => {
    if (prefill && prefill.product !== undefined) {
      setProduct(prefill.product)
      if (prefill.start && prefill.end) {
        rangeFromDrill.current = true
        setStart(prefill.start)
        setEnd(prefill.end)
      }
      load({ product: prefill.product, start: prefill.start, end: prefill.end })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.seq])

  function downloadExcel(list: OverpricedRow[]) {
    const out = list.map(r => ({
      // same local calendar day the table shows (an ISO slice would be the UTC day)
      วันที่: ymdLocal(r.วันที่),
      PO: r.PO ?? "",
      PR: r.PR ?? "",
      รหัสสินค้า: r.รหัสสินค้า,
      ชื่อสินค้า: r.ชื่อสินค้า,
      กลุ่มสินค้า: r.กลุ่มสินค้า,
      ซัพพลายเออร์: r.ซัพพลายเออร์,
      คลัง: r.คลังสินค้า,
      ราคาซื้อ: r.ราคาทุน,
      ราคากลาง: r.benchmark_price ?? "",
      "เดือนราคากลาง": r.year_month,
      ส่วนต่าง: r.diff ?? "",
      "ส่วนต่าง %": r.diff_pct != null ? Number(r.diff_pct.toFixed(1)) : "",
      จำนวน: r.รับ,
      "ส่วนเกินรวม (฿)": r.status === "warning" || r.status === "critical" ? r.excess_total : 0,
      สถานะ: STATUS_TH[r.status] ?? r.status,
    }))
    const ws = XLSX.utils.json_to_sheet(out)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "รายการซื้อ")
    // name the file after the range the rows were loaded for, not the live inputs
    const rg = loadedRange ?? { start, end }
    XLSX.writeFile(wb, `ซื้อแพงกว่าราคากลาง_${rg.start}_${rg.end}.xlsx`)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <form
        onSubmit={e => { e.preventDefault(); submitLoad() }}
        style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 24, boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5" style={{ gap: 16 }}>
          <div>
            <Label>เดือนเริ่มต้น</Label>
            <input type="month" value={start} max={end} onChange={e => setStart(e.target.value)} aria-label="เดือนเริ่มต้น" style={inputStyle} />
          </div>
          <div>
            <Label>เดือนสิ้นสุด</Label>
            <input type="month" value={end} min={start} onChange={e => setEnd(e.target.value)} aria-label="เดือนสิ้นสุด" style={inputStyle} />
          </div>
          <div>
            <Label>รหัส / ชื่อสินค้า</Label>
            <ProductCombobox
              month={end}
              value={product}
              onChange={setProduct}
              onPick={(code) => load({ product: code })}
              onHits={h => { productHits.current = h }}
              openSeq={comboOpenSeq}
            />
          </div>
          <div>
            <Label>ซัพพลายเออร์</Label>
            <input type="text" value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="ว่าง = ทั้งหมด" style={inputStyle} />
          </div>
          <div>
            <Label>กลุ่มสินค้า</Label>
            <GroupMultiSelect options={groupOptions} selected={groups} onChange={setGroups} />
          </div>
          <div>
            <Label>คลัง (สาขา)</Label>
            <BranchFilter allBranches={PB_BRANCHES} selected={branches} onChange={setBranches} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
            ตรวจช่วง {fmtYM(start)} – {fmtYM(end)} · เลือกได้สูงสุด 12 เดือน (ช่วงกว้างใช้เวลานานขึ้น)
          </span>
          <PrimaryButton type="submit" disabled={loading}>
            {loading ? "กำลังตรวจสอบ..." : "ตรวจสอบรายการซื้อ"}
          </PrimaryButton>
        </div>
      </form>

      {error && (
        <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.error, background: `${PV.error}10`, border: `1px solid ${PV.error}40`, borderRadius: 8, padding: 16 }}>
          {error}
        </div>
      )}

      {loading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
            <Skeleton h={84} /><Skeleton h={84} /><Skeleton h={84} /><Skeleton h={84} />
          </div>
          <Skeleton h={300} />
        </div>
      )}

      {!searched && !loading && (
        <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 64, textAlign: "center" }}>
          <p style={{ fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 600, color: PV.ink }}>ตรวจจับรายการซื้อที่แพงกว่าราคากลาง</p>
          <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.gray, marginTop: 4 }}>
            เลือกช่วงเดือน แล้วระบบจะเทียบทุกรายการรับเข้ากับราคากลางของเดือนนั้น ๆ — แพงกว่าเมื่อไหร่ flag ทันที
          </p>
        </div>
      )}

      {summary && !loading && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
            <StatTile label="รายการที่แพงกว่าราคากลาง" value={`${summary.flagged_count.toLocaleString()} / ${summary.receipts_checked.toLocaleString()}`} tone="error" />
            <StatTile label="มูลค่าส่วนเกินรวม (฿)" value={fmt0(summary.excess_total)} tone="error" />
            <StatTile label="หลุดช่วงปกติ IQR (วิกฤต)" value={(summary.critical_count ?? 0).toLocaleString()} tone="error" />
            <StatTile label="สินค้า / ซัพพลายเออร์ที่เกี่ยวข้อง" value={`${summary.flagged_products.toLocaleString()} / ${summary.flagged_suppliers.toLocaleString()}`} />
          </div>

          {truncated && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.warn, background: `${PV.warn}10`, border: `1px solid ${PV.warn}40`, borderRadius: 8, padding: "10px 16px" }}>
              ข้อมูลเยอะเกิน — แสดงบางส่วน (เรียงรายการแพงกว่าราคากลางขึ้นก่อน) กรองเงื่อนไข/แคบช่วงเดือนเพื่อดูให้ครบ
            </div>
          )}

          {/* toggle: all rows vs only over-benchmark */}
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", fontFamily: FONT_BODY, fontSize: 13, color: PV.ink }}>
              <input type="checkbox" checked={onlyOver} onChange={e => { setOnlyOver(e.target.checked); setPage(0) }} style={{ width: 16, height: 16, accentColor: PV.error }} />
              แสดงเฉพาะที่แพงกว่าราคากลาง
            </label>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 14, fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, flexWrap: "wrap" }}>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: PV.error, marginRight: 5, verticalAlign: "middle" }} />แพงกว่าราคากลาง</span>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: PV.green, marginRight: 5, verticalAlign: "middle" }} />ไม่เกินราคากลาง</span>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: PV.gray, marginRight: 5, verticalAlign: "middle" }} />ไม่มีราคากลาง</span>
            </span>
          </div>

          {(() => {
            const displayRows = onlyOver ? rows.filter(r => r.status === "warning" || r.status === "critical") : rows
            if (displayRows.length === 0) {
              return (
                <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, padding: 48, textAlign: "center", fontFamily: FONT_BODY, fontSize: 14, color: PV.green }}>
                  {rows.length === 0 ? "ไม่มีรายการในเงื่อนไขนี้" : "✓ ไม่พบรายการซื้อที่แพงกว่าราคากลางในเงื่อนไขนี้"}
                </div>
              )
            }
            const withinCount = summary.receipts_checked - summary.flagged_count - summary.no_benchmark_count
            const pageCount = Math.max(1, Math.ceil(displayRows.length / OVERPRICED_PAGE))
            const pg = Math.min(page, pageCount - 1)
            const pageRows = displayRows.slice(pg * OVERPRICED_PAGE, (pg + 1) * OVERPRICED_PAGE)
            const pager = pageCount > 1 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <SecondaryButton onClick={() => setPage(Math.max(0, pg - 1))} disabled={pg === 0}>ก่อนหน้า</SecondaryButton>
                <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, whiteSpace: "nowrap" }}>หน้า {pg + 1}/{pageCount}</span>
                <SecondaryButton onClick={() => setPage(Math.min(pageCount - 1, pg + 1))} disabled={pg >= pageCount - 1}>ถัดไป</SecondaryButton>
              </div>
            )
            return (
            <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, overflow: "hidden", boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}>
              <div style={{ padding: "8px 16px", borderBottom: `1px solid ${PV.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
                  {displayRows.length.toLocaleString()} แถว{pageCount > 1 ? ` (แสดงหน้าละ ${OVERPRICED_PAGE})` : ""} · แพงกว่าราคากลาง {summary.flagged_count.toLocaleString()} · ไม่เกิน {withinCount.toLocaleString()} · ไม่มีราคากลาง {summary.no_benchmark_count.toLocaleString()}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  {pager}
                  <SecondaryButton onClick={() => downloadExcel(displayRows)}>ดาวน์โหลด Excel</SecondaryButton>
                </span>
              </div>
              {/* Scrolls both axes so the sticky header stays pinned while browsing rows */}
              <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: "70vh" }}>
                <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, fontFamily: FONT_BODY, minWidth: 900 }}>
                  <thead>
                    <tr>
                      {["", "#", "วันที่ / PO", "สินค้า", "ซัพพลายเออร์ / คลัง", "ราคาซื้อ", "ราคากลาง", "ส่วนต่าง", "จำนวน", "ส่วนเกินรวม (฿)"].map((h, i) => (
                        <th key={i} style={{
                          fontFamily: FONT_BODY, fontSize: 12, fontWeight: 500, color: PV.gray, padding: "10px 10px",
                          textAlign: i >= 5 ? "right" : "left", whiteSpace: "nowrap",
                          position: "sticky", top: 0, zIndex: 2, background: PV.bg,
                          boxShadow: `inset 0 -1px 0 ${PV.border}`,
                        }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((r, j) => {
                      const i = pg * OVERPRICED_PAGE + j
                      const over    = r.status === "warning" || r.status === "critical"
                      const noBench = r.status === "no_benchmark"
                      const bar  = r.status === "critical" ? PV.error : r.status === "warning" ? PV.warn : noBench ? "#D1D5DB" : PV.green
                      return (
                      <tr key={i} style={{ borderBottom: "1px solid #F3F4F6", background: over ? `${PV.error}06` : undefined, opacity: noBench ? 0.72 : 1 }}>
                        <td style={{ padding: 0, width: 4, background: bar }} />
                        <td style={{ padding: "8px 10px", fontFamily: FONT_MONO, fontSize: 12, color: PV.gray }}>{i + 1}</td>
                        <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                          <div style={{ fontSize: 13, color: PV.ink }}>{fmtDate(r.วันที่)}</div>
                          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: PV.gray }}>{r.PO || r.PR || "—"}</div>
                        </td>
                        <td style={{ padding: "8px 10px", maxWidth: 240 }}>
                          <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: PV.blue }}>{r.รหัสสินค้า}</div>
                          <div title={r.ชื่อสินค้า} style={{ fontSize: 13, color: PV.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.ชื่อสินค้า}</div>
                        </td>
                        <td style={{ padding: "8px 10px", maxWidth: 200 }}>
                          <div title={r.ซัพพลายเออร์} style={{ fontSize: 13, color: PV.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.ซัพพลายเออร์}</div>
                          <div style={{ fontSize: 11, color: PV.gray, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.คลังสินค้า}</div>
                        </td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, color: over ? PV.error : PV.ink }}>{fmt(r.ราคาทุน)}</td>
                        <td
                          title={noBench ? undefined : `ราคากลางเดือน ${fmtYM(r.year_month)} ของซัพพลายเออร์นี้ (คำนวณจาก 12 เดือนย้อนหลังสิ้นสุด ${fmtYM(r.year_month)})`}
                          style={{ padding: "8px 10px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: noBench ? PV.gray : PV.green }}
                        >
                          {noBench ? "—" : <>{fmt(r.benchmark_price)}<span style={{ fontSize: 10, color: PV.gray }}> ({r.benchmark_count}/{r.benchmark_records})</span></>}
                        </td>
                        <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                          {over ? (
                            <Chip tone={r.status === "critical" ? "error" : "warning"}>
                              +{fmt(r.diff)}{r.diff_pct !== null ? ` (${r.diff_pct.toFixed(1)}%)` : ""}
                              {r.status === "critical" ? " · หลุด IQR" : ""}
                            </Chip>
                          ) : noBench ? (
                            <Chip tone="neutral">ไม่มีราคากลาง</Chip>
                          ) : (
                            <Chip tone="success">
                              {r.diff === 0 ? "= ราคากลาง" : `${fmt(r.diff)}${r.diff_pct !== null ? ` (${r.diff_pct.toFixed(1)}%)` : ""}`}
                            </Chip>
                          )}
                        </td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, color: PV.ink }}>{fmt0(r.รับ)}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, color: over ? PV.error : PV.gray }}>{over ? fmt0(r.excess_total) : "—"}</td>
                      </tr>
                    )})}
                  </tbody>
                </table>
              </div>
              {pager && (
                <div style={{ display: "flex", justifyContent: "flex-end", padding: "8px 16px", borderTop: `1px solid ${PV.border}` }}>
                  {pager}
                </div>
              )}
              <div style={{ padding: "8px 16px", background: PV.bg, borderTop: `1px solid ${PV.border}`, fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
                หมายเหตุ: แต่ละรายการเทียบกับราคากลางของ &ldquo;เดือนที่ซื้อ&rdquo; รายการนั้น (ซัพพลายเออร์เดียวกันคนละเดือนอาจเทียบกับราคากลางคนละค่า — hover ที่ราคากลางเพื่อดูเดือนอ้างอิง)
                {summary.no_benchmark_count > 0 && <> · แถวสีเทา = ไม่มีราคากลางให้เทียบ (ไม่เคยซื้อคู่สินค้า×ซัพพลายเออร์นี้ใน 12 เดือน)</>}
              </div>
            </div>
            )
          })()}
        </>
      )}
    </div>
  )
}

// ── Tab 0: overview dashboard ─────────────────────────────────────────────────

function fmtCompact(v: number) {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toLocaleString("th-TH", { maximumFractionDigits: 2 })}M`
  if (Math.abs(v) >= 1_000)     return `${(v / 1_000).toLocaleString("th-TH", { maximumFractionDigits: 0 })}k`
  return fmt0(v)
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: TrendPoint }[] }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div style={{
      background: PV.ink, color: "#fff", borderRadius: 8, padding: "6px 12px",
      fontFamily: FONT_BODY, fontSize: 12, maxWidth: 220,
      boxShadow: "0 10px 20px rgba(0,0,0,0.10), 0 20px 48px rgba(0,0,0,0.12)",
    }}>
      <div style={{ fontWeight: 700 }}>{fmtYM(p.month)}</div>
      <div>ส่วนเกิน ฿{fmt0(p.excess_total)}</div>
      <div style={{ opacity: 0.8 }}>{p.flagged_count.toLocaleString()} / {p.receipts_checked.toLocaleString()} รายการแพงกว่าราคากลาง</div>
    </div>
  )
}

function RankList({ title, items, onClick }: {
  title: string
  items: { key: string; label: string; sub?: string; excess: number; count: number }[]
  onClick?: (key: string) => void
}) {
  const max = Math.max(...items.map(i => i.excess), 1)
  return (
    <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, boxShadow: "0 1px 2px rgba(0,0,0,0.06)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "12px 16px", borderBottom: `1px solid ${PV.border}`, fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 600, color: PV.ink }}>
        {title}
      </div>
      {items.length === 0 ? (
        <div style={{ padding: 24, fontFamily: FONT_BODY, fontSize: 13, color: PV.gray, textAlign: "center" }}>ไม่มีรายการ</div>
      ) : (
        <div>
          {items.map((it, i) => (
            <button
              key={it.key}
              type="button"
              onClick={() => onClick?.(it.key)}
              title={`${it.label} — ส่วนเกิน ฿${fmt0(it.excess)} จาก ${it.count.toLocaleString()} รายการ`}
              style={{
                all: "unset", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 12,
                width: "100%", padding: "8px 16px", cursor: onClick ? "pointer" : "default",
                borderBottom: i < items.length - 1 ? "1px solid #F3F4F6" : "none",
              }}
              onMouseEnter={e => { e.currentTarget.style.background = PV.bg }}
              onMouseLeave={e => { e.currentTarget.style.background = "transparent" }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontFamily: FONT_BODY, fontSize: 13, fontWeight: 500, color: PV.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {it.label}
                </span>
                {it.sub && (
                  <span style={{ display: "block", fontFamily: FONT_MONO, fontSize: 11, color: PV.gray, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {it.sub}
                  </span>
                )}
                <span style={{ display: "block", height: 4, background: "#F3F4F6", borderRadius: 9999, marginTop: 4, overflow: "hidden" }}>
                  <span style={{ display: "block", width: `${(it.excess / max) * 100}%`, height: "100%", background: PV.blue, borderRadius: 9999 }} />
                </span>
              </span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, color: PV.ink, flexShrink: 0 }}>
                ฿{fmtCompact(it.excess)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function OverviewTab({ onDrillProduct, onDrillSupplier }: {
  onDrillProduct:  (code: string, ctx: { month: string; groups: string[] }) => void
  onDrillSupplier: (name: string, ctx: { month: string; groups: string[] }) => void
}) {
  const [month, setMonth]     = useState(nowYM())
  const [groups, setGroups]   = useState<string[]>([])
  const [branches, setBranches] = useState<Set<string>>(new Set(PB_BRANCHES))
  const [groupOptions, setGroupOptions] = useState<string[]>([])
  const [stats, setStats]     = useState<MonthStats | null>(null)
  const [trend, setTrend]     = useState<TrendPoint[]>([])
  // the filters the numbers on screen belong to (drill-downs carry these, not the live inputs)
  const [shown, setShown]     = useState<{ month: string; groups: string[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState("")
  const [slow, setSlow]       = useState(false)
  const loadedKey = useRef<string | null>(null)
  const reqId     = useRef(0)
  const abortRef  = useRef<AbortController | null>(null)
  // all and none both mean "no branch filter" → same key, so ล้าง doesn't refetch the same query
  const bKey = branchParam(branches).split(",").sort().join(",")
  const groupsKey = groups.join(",")

  const load = useCallback(async (force = false) => {
    if (!month) { setError("เลือกเดือนก่อน"); return }
    // only the latest request may write to the screen; cancel the one still in flight
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const id = ++reqId.current
    const key = `${month}|${groupsKey}|${bKey}`
    setLoading(true); setError(""); setSlow(false)
    const slowTimer = setTimeout(() => { if (id === reqId.current) setSlow(true) }, 4000)
    try {
      if (force) {
        await fetchJson("/api/price-benchmark/snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ month, force: true }),
          signal: ctrl.signal,
        })
      }
      const params = new URLSearchParams({ month })
      if (groups.length) params.set("groups", groupsKey)
      if (bKey) params.set("branches", bKey)
      if (force) params.set("force", "1")
      const json = await fetchJson(`/api/price-benchmark/dashboard?${params}`, { cache: "no-store", signal: ctrl.signal })
      if (id !== reqId.current) return
      setStats(json.current)
      setTrend(json.trend ?? [])
      setShown({ month, groups: [...groups] })
      if (Array.isArray(json.group_options)) setGroupOptions(json.group_options)
      loadedKey.current = key
    } catch (e: unknown) {
      if (id !== reqId.current || isAbort(e)) return
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ ลองกดใหม่อีกครั้ง")
    } finally {
      clearTimeout(slowTimer)
      if (id === reqId.current) { setLoading(false); abortRef.current = null }
    }
  }, [month, groups, groupsKey, bKey])

  // Each dashboard call recomputes 6 months — wait for the user to stop clicking
  // filters (600 ms) instead of firing one heavy request per checkbox.
  useEffect(() => {
    if (loadedKey.current === `${month}|${groupsKey}|${bKey}`) {
      // back to what is already on screen — drop any request still running for another filter
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
        reqId.current++
        setLoading(false)
      }
      return
    }
    const t = setTimeout(() => load(), loadedKey.current === null && reqId.current === 0 ? 0 : 600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, groupsKey, bKey])

  useEffect(() => () => abortRef.current?.abort(), [])

  const s = stats?.summary
  const flaggedPct = s && s.receipts_checked > 0 ? (s.flagged_count / s.receipts_checked) * 100 : 0
  const shownMonth = shown?.month ?? month
  const drillCtx = { month: shownMonth, groups: shown?.groups ?? groups }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Controls */}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <div>
          <Label>เดือน</Label>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label="เดือน" style={{ ...inputStyle, width: 180 }} />
        </div>
        <div style={{ width: 240, maxWidth: "100%" }}>
          <Label>กลุ่มสินค้า</Label>
          <GroupMultiSelect options={groupOptions} selected={groups} onChange={setGroups} />
        </div>
        <div>
          <Label>คลัง (สาขา)</Label>
          <BranchFilter allBranches={PB_BRANCHES} selected={branches} onChange={setBranches} />
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {stats && (
            <span style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray }}>
              ราคากลาง {stats.snapshot_pairs.toLocaleString()} คู่สินค้า×ซัพพลายเออร์ · คำนวณล่าสุด {fmtDate(stats.computed_at)}
            </span>
          )}
          <SecondaryButton onClick={() => load(true)} disabled={loading}>
            {loading ? "กำลังคำนวณ..." : "คำนวณราคากลางใหม่"}
          </SecondaryButton>
        </div>
      </div>

      {error && (
        <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.error, background: `${PV.error}10`, border: `1px solid ${PV.error}40`, borderRadius: 8, padding: 16 }}>
          {error}
        </div>
      )}

      {loading && (
        <>
          {slow && (
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: PV.warn, background: `${PV.warn}10`, border: `1px solid ${PV.warn}40`, borderRadius: 8, padding: "10px 16px" }}>
              กำลังสร้างราคากลางย้อนหลังครั้งแรก อาจใช้เวลาประมาณ 1 นาที — ครั้งถัดไปจะเร็วขึ้น
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
            <Skeleton h={84} /><Skeleton h={84} /><Skeleton h={84} /><Skeleton h={84} />
          </div>
          <Skeleton h={260} />
          <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 16 }}>
            <Skeleton h={420} /><Skeleton h={420} />
          </div>
        </>
      )}

      {stats && s && !loading && (
        <>
          {/* KPI tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
            <StatTile
              label="รายการซื้อแพงกว่าราคากลาง"
              value={`${s.flagged_count.toLocaleString()} รายการ`}
              tone="error"
              sub={`จากรายการรับเข้าที่ตรวจทั้งหมด ${s.receipts_checked.toLocaleString()} รายการ ในเดือน ${fmtYM(shownMonth)}${drillCtx.groups.length ? ` เฉพาะ ${drillCtx.groups.length} กลุ่ม` : ""}`}
              hint="รายการรับเข้า (รับ > 0) ที่ราคาต่อหน่วยสูงกว่าราคากลางของสินค้า×ซัพพลายเออร์คู่นั้น แม้แต่บาทเดียวก็นับ"
            />
            <StatTile
              label="เงินที่จ่ายเกินราคากลาง"
              value={`฿${fmt0(s.excess_total)}`}
              tone="error"
              sub="ถ้าทุกรายการซื้อได้ที่ราคากลาง เดือนนี้จะประหยัดได้เท่านี้"
              hint="ตัวเลขเชิงโอกาส — บางรายการอาจมีเหตุผล เช่น ของขาด งานด่วน หรือสเปคต่างกัน คำนวณจาก (ราคาซื้อ − ราคากลาง) × จำนวนชิ้น รวมทุกรายการที่แพงกว่า"
            />
            <StatTile
              label="สัดส่วนที่ซื้อแพงกว่า"
              value={`${flaggedPct.toFixed(1)}%`}
              sub={flaggedPct >= 50
                ? `แพงกว่าราคากลางเกินครึ่ง (${s.flagged_count.toLocaleString()} จาก ${s.receipts_checked.toLocaleString()} รายการ)`
                : flaggedPct > 0
                  ? `คิดง่าย ๆ ทุก ${Math.round(100 / flaggedPct)} รายการซื้อ มี 1 รายการแพงกว่าราคากลาง`
                  : "ไม่มีรายการที่แพงกว่าราคากลางเลย"}
            />
            <StatTile
              label="กระจายอยู่ที่ใคร"
              value={`${s.flagged_products.toLocaleString()} สินค้า`}
              sub={`เกี่ยวข้องกับซัพพลายเออร์ ${s.flagged_suppliers.toLocaleString()} ราย — ดูตัวท็อปได้จากอันดับด้านล่าง`}
            />
          </div>

          {/* วิธีอ่าน */}
          <p style={{ fontFamily: FONT_BODY, fontSize: 11, color: PV.gray, margin: "-8px 2px 0" }}>
            วิธีอ่าน: <b>ราคากลาง</b> = ราคาที่พบบ่อยสุดใน 12 เดือนย้อนหลังของสินค้า×ซัพพลายเออร์แต่ละคู่ ·{" "}
            <b>แพงกว่า</b> = ราคาซื้อจริงสูงกว่าราคากลาง (ไม่มีเผื่อเปอร์เซ็นต์) · ชี้ที่ ⓘ บนการ์ดเพื่อดูรายละเอียด
          </p>

          {/* 6-month trend */}
          <div style={{ background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 8, boxShadow: "0 1px 2px rgba(0,0,0,0.06)", padding: "16px 16px 8px" }}>
            <div style={{ fontFamily: FONT_HEAD, fontSize: 16, fontWeight: 600, color: PV.ink, marginBottom: 8 }}>
              มูลค่าส่วนเกินจากราคากลาง 6 เดือนล่าสุด
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={trend} margin={{ top: 22, right: 8, bottom: 0, left: 8 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke="#F3F4F6" />
                <XAxis
                  dataKey="month"
                  tickFormatter={fmtYMShort}
                  interval={0}
                  tick={{ fontFamily: FONT_BODY, fontSize: 12, fill: PV.gray }}
                  axisLine={{ stroke: PV.border }} tickLine={false}
                />
                <YAxis
                  tickFormatter={fmtCompact}
                  tick={{ fontFamily: FONT_MONO, fontSize: 11, fill: PV.gray }}
                  axisLine={false} tickLine={false} width={52}
                />
                <Tooltip content={<TrendTooltip />} cursor={{ fill: `${PV.blue}08` }} />
                <Bar dataKey="excess_total" radius={[4, 4, 0, 0]} maxBarSize={56}>
                  {trend.map(t => (
                    <Cell key={t.month} fill={t.month === shownMonth ? PV.blue : `${PV.blue}59`} />
                  ))}
                  <LabelList
                    dataKey="excess_total"
                    position="top"
                    formatter={(v: unknown) => `฿${fmtCompact(Number(v) || 0)}`}
                    style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, fill: PV.ink }}
                  />
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Top-10 drill-down lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 16 }}>
            <RankList
              title="Top 10 สินค้า — ส่วนเกินสูงสุด"
              items={stats.top_products.map(p => ({ key: p.code, label: p.name || p.code, sub: `${p.code} · ${p.group || "—"}`, excess: p.excess, count: p.count }))}
              onClick={code => onDrillProduct(code, drillCtx)}
            />
            <RankList
              title="Top 10 ซัพพลายเออร์ — ส่วนเกินสูงสุด"
              items={stats.top_suppliers.map(sp => ({ key: sp.supplier, label: sp.supplier, excess: sp.excess, count: sp.count }))}
              onClick={name => onDrillSupplier(name, drillCtx)}
            />
          </div>

          {/* Group breakdown */}
          {stats.by_group.length > 0 && (
            <RankList
              title="ส่วนเกินแยกตามกลุ่มสินค้า"
              items={stats.by_group.map(g => ({ key: g.group, label: g.group, excess: g.excess, count: g.count }))}
            />
          )}

          <p style={{ fontFamily: FONT_BODY, fontSize: 12, color: PV.gray, textAlign: "center" }}>
            คลิกสินค้า/ซัพพลายเออร์เพื่อดูราคากลางและ ranking ราคาแบบละเอียด · ดูรายการ transaction ทั้งหมดได้ที่แท็บ &ldquo;รายการซื้อแพงกว่าราคากลาง&rdquo;
          </p>
        </>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PriceBenchmarkPage() {
  const [tab, setTab] = useState<"overview" | "lookup" | "overpriced">("overview")
  const [prefill, setPrefill] = useState<LookupPrefill | undefined>()
  const [opPrefill, setOpPrefill] = useState<OverpricedPrefill | undefined>()

  const tabs = [
    { id: "overview" as const,   label: "ภาพรวม" },
    { id: "lookup" as const,     label: "ค้นหาราคากลาง" },
    { id: "overpriced" as const, label: "รายการซื้อแพงกว่าราคากลาง" },
  ]

  // Drill-downs carry the overview's month + groups so lookup shows the same ราคากลาง that flagged the item
  function drillProduct(code: string, ctx?: { month: string; groups: string[] }) {
    setPrefill(prev => ({ product: code, month: ctx?.month, groups: ctx?.groups, seq: (prev?.seq ?? 0) + 1 }))
    setTab("lookup")
  }

  function drillSupplier(name: string, ctx?: { month: string; groups: string[] }) {
    setPrefill(prev => ({ supplier: name, month: ctx?.month, groups: ctx?.groups, seq: (prev?.seq ?? 0) + 1 }))
    setTab("lookup")
  }

  // From lookup: purchases over the same 12-month window the ราคากลาง was computed from
  function drillTransactions(code: string, month?: string) {
    setOpPrefill(prev => ({
      product: code,
      start: month ? shiftMonth(month, -11) : undefined,
      end: month,
      seq: (prev?.seq ?? 0) + 1,
    }))
    setTab("overpriced")
  }

  // Deep-link จากระบบอื่น (เช่น mena-wms /pr): ?q=<รหัสสินค้า> → เปิดแท็บค้นหาราคากลางและค้นให้ทันที
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim()
    if (q) drillProduct(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      // This page is drawn with light-theme inline colours. In dark mode it sits on its own
      // light surface so the title/labels stay readable, and the scoped rules below stop the
      // global `.dark input` / `.dark table tr:hover` overrides from darkening the white cards.
      className="pb-light dark:rounded-xl dark:bg-[#F9FAFB] dark:p-4"
      style={{ fontFamily: FONT_BODY, display: "flex", flexDirection: "column", gap: 24, colorScheme: "light", color: PV.ink, minWidth: 0 }}
    >
      <style>{`
        .dark .pb-light input, .dark .pb-light select, .dark .pb-light textarea {
          background-color: #FFFFFF !important; color: #111827 !important; border-color: #E5E7EB !important;
        }
        .dark .pb-light table thead { background-color: transparent !important; }
        .dark .pb-light table tr:hover { background-color: #F9FAFB !important; }
      `}</style>
      {/* Header */}
      <div>
        <h1 style={{ fontFamily: FONT_HEAD, fontSize: 30, fontWeight: 700, lineHeight: 1.25, color: PV.ink }}>
          ระบบราคากลาง
        </h1>
        <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: PV.gray, marginTop: 4 }}>
          ราคากลาง = ราคาที่พบบ่อยสุด (mode) ต่อ รหัสสินค้า × ซัพพลายเออร์ จากข้อมูลรับเข้า 12 เดือนย้อนหลัง · snapshot รายเดือน
        </p>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="ส่วนของระบบราคากลาง" style={{ display: "flex", gap: 8, boxShadow: `inset 0 -1px 0 ${PV.border}`, overflowX: "auto", scrollbarWidth: "none" }}>
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            style={{
              fontFamily: FONT_BODY, fontSize: 14, fontWeight: tab === t.id ? 700 : 500,
              color: tab === t.id ? PV.blue : PV.gray,
              background: "transparent", border: "none", cursor: "pointer",
              padding: "10px 16px", whiteSpace: "nowrap", flexShrink: 0,
              borderBottom: tab === t.id ? `2px solid ${PV.blue}` : "2px solid transparent",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ display: tab === "overview" ? "block" : "none" }}>
        <OverviewTab onDrillProduct={drillProduct} onDrillSupplier={drillSupplier} />
      </div>
      <div style={{ display: tab === "lookup" ? "block" : "none" }}>
        <LookupTab prefill={prefill} onViewTransactions={drillTransactions} />
      </div>
      <div style={{ display: tab === "overpriced" ? "block" : "none" }}>
        <OverpricedTab prefill={opPrefill} />
      </div>
    </div>
  )
}
