"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  Bar,
  ComposedChart,
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

// ── Types ─────────────────────────────────────────────────────────────────────

type ApiRow = {
  month_year:   string
  รหัสสินค้า:  string
  ชื่อสินค้า:  string
  กลุ่มสินค้า: string
  warehouse:    string
  partner_flag: string
  plate:        string
  total_cost:   number
  qty:          number
  records:      number
  pm_class:     "PM1" | "PM2" | "PM3" | null
}

type PmKey = "PM1" | "PM2" | "PM3" | "ยังไม่ mapping"

type Range = { start: string; end: string }

// ── Constants ─────────────────────────────────────────────────────────────────

const PM_ORDER: PmKey[] = ["PM1", "PM2", "PM3", "ยังไม่ mapping"]

const PM_META: Record<PmKey, { color: string; desc: string }> = {
  "PM1":            { color: "#3B82F6", desc: "Basic — น้ำมันเครื่อง ไส้กรอง จารบี ค่าแรงเซอร์วิส" },
  "PM2":            { color: "#F59E0B", desc: "Intermediate — เครื่องยนต์ แอร์/ไฟ เบรค/คลัทช์" },
  "PM3":            { color: "#8B5CF6", desc: "Comprehensive — ช่วงล่าง เกียร์/เฟืองท้าย หาง/ตัวถัง" },
  "ยังไม่ mapping": { color: "#9CA3AF", desc: "ยังไม่ได้กำหนด PM class — ไปที่ PM Mapping" },
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

// dw_stockmovement starts 2015-12
const FIRST_YEAR = 2015

// prev-year line: mid gray reads on both light and dark cards
const PREV_COLOR = "#6b7280"
const GRID_COLOR = "rgba(156,163,175,0.25)"

const ITEM_PAGE = 20

const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatShort(v: number) {
  const abs  = Math.abs(v)
  const sign = v < 0 ? "−" : ""
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`
  if (abs >= 1_000)     return `${sign}${(abs / 1_000).toFixed(1)}K`
  return `${sign}${abs.toFixed(0)}`
}

function formatNumber(v: number) {
  return Number(v || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function getMonthsInRange(start: string, end: string): string[] {
  if (!YM_RE.test(start) || !YM_RE.test(end)) return []
  const [sy, sm] = start.split("-").map(Number)
  const [ey, em] = end.split("-").map(Number)
  const out: string[] = []
  let y = sy, m = sm
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`)
    m += 1
    if (m > 12) { m = 1; y += 1 }
  }
  return out
}

function shiftYear(ym: string, delta: number): string {
  const [y, m] = ym.split("-")
  return `${Number(y) + delta}-${m}`
}

const beYear = (y: number) => y + 543

/** "ม.ค." or "ม.ค. 69" */
function monthLabel(ym: string, withYear: boolean) {
  const [y, m] = ym.split("-").map(Number)
  const name = TH_MONTHS[m - 1] ?? ym
  return withYear ? `${name} ${String(beYear(y)).slice(-2)}` : name
}

/** "ปี 2569" · "มี.ค.–มิ.ย. 2569" · "พ.ย. 2568 – ก.พ. 2569" */
function periodLabel(r: Range) {
  const [sy, sm] = r.start.split("-").map(Number)
  const [ey, em] = r.end.split("-").map(Number)
  if (sy === ey) {
    if (sm === 1 && em === 12) return `ปี ${beYear(sy)}`
    if (sm === em) return `${TH_MONTHS[sm - 1]} ${beYear(sy)}`
    return `${TH_MONTHS[sm - 1]}–${TH_MONTHS[em - 1]} ${beYear(sy)}`
  }
  return `${TH_MONTHS[sm - 1]} ${beYear(sy)} – ${TH_MONTHS[em - 1]} ${beYear(ey)}`
}

type Trend = "up" | "down" | "flat"
// |pct| under 0.05 rounds to 0.0% → show as flat, not as a saving
const trendOf = (pct: number): Trend => (Math.abs(pct) < 0.05 ? "flat" : pct > 0 ? "up" : "down")
const TREND_ARROW: Record<Trend, string> = { up: "▲", down: "▼", flat: "=" }
const TREND_CLASS: Record<Trend, string> = {
  up:   "text-red-500",
  down: "text-emerald-600 dark:text-emerald-400",
  flat: "text-gray-400",
}

async function loadRows(start: string, end: string): Promise<ApiRow[]> {
  const res = await fetch(`/api/pm-cost?start=${start}&end=${end}`, { cache: "no-store" })
  if (res.status === 401 || res.status === 403) {
    throw new Error("ไม่มีสิทธิ์ดูข้อมูลนี้ ลองออกจากระบบแล้วเข้าใหม่ หรือแจ้งแอดมินขอสิทธิ์")
  }
  let json: { success?: boolean; data?: unknown } | null = null
  try {
    json = await res.json()
  } catch {
    json = null
  }
  if (!res.ok || !json || json.success === false) {
    throw new Error("โหลดข้อมูล PM ไม่สำเร็จ ลองกด ค้นหา อีกครั้ง")
  }
  return Array.isArray(json.data) ? json.data : []
}

const pmKeyOf = (r: ApiRow): PmKey => r.pm_class ?? "ยังไม่ mapping"

// ── Month picker (year + month selects: same on every browser) ───────────────

function MonthSelect({
  label, value, onChange, years,
}: { label: string; value: string; onChange: (v: string) => void; years: number[] }) {
  const [y, m] = value.split("-")
  const cls = "rounded-xl border bg-white px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
  return (
    <fieldset>
      <legend className="mb-1 text-[10px] font-medium text-gray-400">{label}</legend>
      <div className="flex gap-1.5">
        <select aria-label={`${label} เดือน`} value={m} onChange={(e) => onChange(`${y}-${e.target.value}`)} className={cls}>
          {TH_MONTHS.map((name, i) => {
            const mm = String(i + 1).padStart(2, "0")
            return <option key={mm} value={mm}>{name}</option>
          })}
        </select>
        <select aria-label={`${label} ปี`} value={y} onChange={(e) => onChange(`${e.target.value}-${m}`)} className={cls}>
          {years.map((yr) => <option key={yr} value={String(yr)}>{beYear(yr)}</option>)}
        </select>
      </div>
    </fieldset>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PmCostPage() {
  const today      = new Date()
  const todayYear  = today.getFullYear()
  const todayMonth = String(today.getMonth() + 1).padStart(2, "0")
  const thisYm     = `${todayYear}-${todayMonth}`

  // Default range kept as is (Jan → this month). The current month is partial; a note
  // under the KPIs says so instead of changing the default without the user's OK.
  const [startMonth, setStartMonth] = useState(`${todayYear}-01`)
  const [endMonth, setEndMonth]     = useState(thisYm)

  const [currRows, setCurrRows] = useState<ApiRow[]>([])
  const [prevRows, setPrevRows] = useState<ApiRow[]>([])
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState<string | null>(null)
  // Range of the data on screen. Labels, months and the chart axis follow this,
  // not the inputs, so they never change before the data does.
  const [applied, setApplied]   = useState<Range | null>(null)
  const reqId = useRef(0)

  const [selectedWarehouses, setSelectedWarehouses]     = useState<Set<string>>(new Set())
  const [selectedPartnerFlags, setSelectedPartnerFlags] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [itemLimit, setItemLimit] = useState<Record<string, number>>({})

  const years = useMemo(() => {
    const out: number[] = []
    for (let y = todayYear; y >= FIRST_YEAR; y--) out.push(y)
    return out
  }, [todayYear])

  const rangeError =
    !YM_RE.test(startMonth) || !YM_RE.test(endMonth)
      ? "เลือกเดือนเริ่มและเดือนสิ้นสุดให้ครบ"
      : startMonth > endMonth
        ? "เดือนเริ่มต้องอยู่ก่อนหรือตรงกับเดือนสิ้นสุด"
        : null

  // hidden while loading: the new range is already on its way
  const inputsChanged = !loading && applied !== null && (applied.start !== startMonth || applied.end !== endMonth)

  const currLabel = applied ? periodLabel(applied) : ""
  const prevLabel = applied ? periodLabel({ start: shiftYear(applied.start, -1), end: shiftYear(applied.end, -1) }) : ""
  const crossYear = applied ? applied.start.slice(0, 4) !== applied.end.slice(0, 4) : false
  const partialMonth = applied !== null && applied.start <= thisYm && applied.end >= thisYm

  // ── Fetch ───────────────────────────────────────────────────────────────────
  const fetchData = async () => {
    if (rangeError) return
    const id = ++reqId.current
    const range: Range = { start: startMonth, end: endMonth }
    setLoading(true)
    setError(null)
    try {
      const [cData, pData] = await Promise.all([
        loadRows(range.start, range.end),
        loadRows(shiftYear(range.start, -1), shiftYear(range.end, -1)),
      ])
      if (id !== reqId.current) return
      setCurrRows(cData)
      setPrevRows(pData)
      setApplied(range)
      // drop filter values that are not in the new data, so no hidden chip keeps filtering
      const all = [...cData, ...pData]
      const wh = new Set(all.map((r) => r.warehouse || "ไม่ระบุ"))
      const pf = new Set(all.map((r) => r.partner_flag || "ไม่ระบุ"))
      setSelectedWarehouses((prev) => new Set([...prev].filter((v) => wh.has(v))))
      setSelectedPartnerFlags((prev) => new Set([...prev].filter((v) => pf.has(v))))
      setItemLimit({})
    } catch (e: unknown) {
      if (id !== reqId.current) return
      setError((e instanceof Error && e.message) || "โหลดข้อมูล PM ไม่สำเร็จ ลองกด ค้นหา อีกครั้ง")
    } finally {
      if (id === reqId.current) setLoading(false)
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchData() }, [])

  // ── Filters ─────────────────────────────────────────────────────────────────
  const warehouses = useMemo(
    () => Array.from(new Set([...currRows, ...prevRows].map((r) => r.warehouse || "ไม่ระบุ"))).sort(),
    [currRows, prevRows]
  )
  const partnerFlags = useMemo(
    () => Array.from(new Set([...currRows, ...prevRows].map((r) => r.partner_flag || "ไม่ระบุ"))).sort(),
    [currRows, prevRows]
  )
  const filterOn = selectedWarehouses.size > 0 || selectedPartnerFlags.size > 0
  const clearFilters = () => {
    setSelectedWarehouses(new Set())
    setSelectedPartnerFlags(new Set())
  }

  const applyFilter = (rows: ApiRow[]) => rows.filter((r) => {
    if (selectedWarehouses.size > 0   && !selectedWarehouses.has(r.warehouse || "ไม่ระบุ"))     return false
    if (selectedPartnerFlags.size > 0 && !selectedPartnerFlags.has(r.partner_flag || "ไม่ระบุ")) return false
    return true
  })

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fCurr = useMemo(() => applyFilter(currRows), [currRows, selectedWarehouses, selectedPartnerFlags])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fPrev = useMemo(() => applyFilter(prevRows), [prevRows, selectedWarehouses, selectedPartnerFlags])

  const months = useMemo(() => (applied ? getMonthsInRange(applied.start, applied.end) : []), [applied])

  // ── KPIs ────────────────────────────────────────────────────────────────────
  const totalCurr = useMemo(() => fCurr.reduce((s, r) => s + r.total_cost, 0), [fCurr])
  const totalPrev = useMemo(() => fPrev.reduce((s, r) => s + r.total_cost, 0), [fPrev])
  const yoy = totalPrev > 0 ? ((totalCurr - totalPrev) / totalPrev) * 100 : null
  const unmappedCurr = useMemo(
    () => fCurr.filter((r) => r.pm_class === null).reduce((s, r) => s + r.total_cost, 0),
    [fCurr]
  )

  // ── PM class comparison (curr vs prev) ──────────────────────────────────────
  const pmComparison = useMemo(() => {
    const sum = (rows: ApiRow[]) => {
      const m = new Map<PmKey, number>()
      rows.forEach((r) => {
        const k = pmKeyOf(r)
        m.set(k, (m.get(k) || 0) + r.total_cost)
      })
      return m
    }
    const cm = sum(fCurr), pm = sum(fPrev)
    return PM_ORDER
      .filter((k) => (cm.get(k) || 0) > 0 || (pm.get(k) || 0) > 0)
      .map((k) => {
        const curr = cm.get(k) || 0
        const prev = pm.get(k) || 0
        return { pm: k, curr, prev, change: curr - prev, pct: prev > 0 ? ((curr - prev) / prev) * 100 : null }
      })
  }, [fCurr, fPrev])

  // ── Monthly chart data (cost bars + unique plate counts) ───────────────────
  const chartData = useMemo(() => {
    const byMonthPm       = new Map<string, Record<string, number>>()
    const platesByMonthPm = new Map<string, Record<string, Set<string>>>()
    fCurr.forEach((r) => {
      const k = pmKeyOf(r)
      const rec = byMonthPm.get(r.month_year) || {}
      rec[k] = (rec[k] || 0) + r.total_cost
      byMonthPm.set(r.month_year, rec)
      if (r.plate) {
        const pRec = platesByMonthPm.get(r.month_year) || {}
        pRec[k] = pRec[k] || new Set()
        pRec[k].add(r.plate)
        platesByMonthPm.set(r.month_year, pRec)
      }
    })
    const prevByMonth = new Map<string, number>()
    fPrev.forEach((r) => {
      // align prev-year month to current-year axis
      const aligned = shiftYear(r.month_year, 1)
      prevByMonth.set(aligned, (prevByMonth.get(aligned) || 0) + r.total_cost)
    })
    return months.map((my) => {
      const rec  = byMonthPm.get(my) || {}
      const pRec = platesByMonthPm.get(my) || {}
      const row: Record<string, number | string> = {
        month:            monthLabel(my, crossYear) + (my === thisYm ? "*" : ""),
        PM1:              rec["PM1"] || 0,
        PM2:              rec["PM2"] || 0,
        PM3:              rec["PM3"] || 0,
        "ยังไม่ mapping": rec["ยังไม่ mapping"] || 0,
        prev:             prevByMonth.get(my) || 0,
      }
      PM_ORDER.forEach((pm) => { row[`${pm}_plates`] = pRec[pm]?.size || 0 })
      return row
    })
  }, [fCurr, fPrev, months, crossYear, thisYm])

  // ── Unique plates (period total) ────────────────────────────────────────────
  const uniquePlatesCurr = useMemo(() => new Set(fCurr.filter((r) => r.plate).map((r) => r.plate)).size, [fCurr])
  const uniquePlatesPrev = useMemo(() => new Set(fPrev.filter((r) => r.plate).map((r) => r.plate)).size, [fPrev])

  // ── Breakdown: PM → กลุ่มสินค้า → รหัสสินค้า ───────────────────────────────
  type ItemRow = {
    key: string; code: string; name: string
    byMonth: Record<string, number>
    total_curr: number; total_prev: number; qty_curr: number
  }
  type GroupRow = {
    key: string; group: string; items: ItemRow[]
    byMonth: Record<string, number>
    total_curr: number; total_prev: number
  }
  type PmRow = {
    key: PmKey; groups: GroupRow[]
    byMonth: Record<string, number>
    total_curr: number; total_prev: number
  }

  const breakdown = useMemo<PmRow[]>(() => {
    // prev-year totals per item (for YoY at item level)
    const prevByItem = new Map<string, number>()
    fPrev.forEach((r) => {
      const k = `${pmKeyOf(r)}|${r.กลุ่มสินค้า}|${r.รหัสสินค้า}`
      prevByItem.set(k, (prevByItem.get(k) || 0) + r.total_cost)
    })

    const pmMap = new Map<PmKey, Map<string, Map<string, ItemRow>>>()
    const itemsOf = (pk: PmKey, g: string) => {
      if (!pmMap.has(pk)) pmMap.set(pk, new Map())
      const gMap = pmMap.get(pk)!
      if (!gMap.has(g)) gMap.set(g, new Map())
      return gMap.get(g)!
    }
    fCurr.forEach((r) => {
      const pk = pmKeyOf(r)
      const g = r.กลุ่มสินค้า || "ไม่ระบุกลุ่ม"
      const iMap = itemsOf(pk, g)
      if (!iMap.has(r.รหัสสินค้า)) {
        iMap.set(r.รหัสสินค้า, {
          key: `${pk}|${g}|${r.รหัสสินค้า}`,
          code: r.รหัสสินค้า, name: r.ชื่อสินค้า,
          byMonth: {}, total_curr: 0,
          total_prev: prevByItem.get(`${pk}|${r.กลุ่มสินค้า}|${r.รหัสสินค้า}`) || 0,
          qty_curr: 0,
        })
      }
      const it = iMap.get(r.รหัสสินค้า)!
      it.byMonth[r.month_year] = (it.byMonth[r.month_year] || 0) + r.total_cost
      it.total_curr += r.total_cost
      it.qty_curr   += r.qty || 0
    })

    // include prev-only items, groups and PM classes so the prev-year column
    // adds up to the prev-year KPI
    fPrev.forEach((r) => {
      const pk = pmKeyOf(r)
      const g = r.กลุ่มสินค้า || "ไม่ระบุกลุ่ม"
      const iMap = itemsOf(pk, g)
      if (!iMap.has(r.รหัสสินค้า)) {
        iMap.set(r.รหัสสินค้า, {
          key: `${pk}|${g}|${r.รหัสสินค้า}`,
          code: r.รหัสสินค้า, name: r.ชื่อสินค้า,
          byMonth: {}, total_curr: 0,
          total_prev: prevByItem.get(`${pk}|${r.กลุ่มสินค้า}|${r.รหัสสินค้า}`) || 0,
          qty_curr: 0,
        })
      }
    })

    const byCost = (a: { total_curr: number; total_prev: number }, b: { total_curr: number; total_prev: number }) =>
      b.total_curr - a.total_curr || b.total_prev - a.total_prev

    return PM_ORDER
      .filter((pk) => pmMap.has(pk))
      .map((pk) => {
        const groups: GroupRow[] = Array.from(pmMap.get(pk)!.entries())
          .map(([g, iMap]) => {
            const items = Array.from(iMap.values()).sort(byCost)
            const byMonth: Record<string, number> = {}
            items.forEach((it) => Object.entries(it.byMonth).forEach(([m, v]) => { byMonth[m] = (byMonth[m] || 0) + v }))
            return {
              key: `${pk}|${g}`, group: g, items, byMonth,
              total_curr: items.reduce((s, i) => s + i.total_curr, 0),
              total_prev: items.reduce((s, i) => s + i.total_prev, 0),
            }
          })
          .sort(byCost)
        const byMonth: Record<string, number> = {}
        groups.forEach((g) => Object.entries(g.byMonth).forEach(([m, v]) => { byMonth[m] = (byMonth[m] || 0) + v }))
        return {
          key: pk, groups, byMonth,
          total_curr: groups.reduce((s, g) => s + g.total_curr, 0),
          total_prev: groups.reduce((s, g) => s + g.total_prev, 0),
        }
      })
  }, [fCurr, fPrev])

  // ── UI helpers ──────────────────────────────────────────────────────────────
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const toggleSetItem = (set: Set<string>, setter: (s: Set<string>) => void, v: string) => {
    const next = new Set(set)
    if (next.has(v)) next.delete(v)
    else next.add(v)
    setter(next)
  }

  const pctCell = (curr: number, prev: number) => {
    if (prev <= 0) return <span className="text-gray-300 dark:text-gray-600">—</span>
    const pct = ((curr - prev) / prev) * 100
    const t = trendOf(pct)
    return (
      <span className={`font-semibold ${TREND_CLASS[t]}`}>
        {TREND_ARROW[t]} {Math.abs(pct).toFixed(1)}%
      </span>
    )
  }

  const chipClass = (on: boolean) =>
    `rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
      on
        ? "border-gray-800 bg-gray-900 text-white dark:border-white/40 dark:bg-white/20"
        : "text-gray-500 hover:bg-gray-50 dark:hover:bg-white/10"
    }`

  const fmtLabel = (v: unknown) => {
    const n = Number(v)
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`
    return n > 0 ? String(Math.round(n)) : ""
  }
  const fmtCount = (v: unknown) => (Number(v) > 0 ? String(v) : "")
  const manyMonths = months.length > 12
  const xAxisProps = {
    dataKey: "month",
    interval: 0 as const,
    tick: { fontSize: manyMonths ? 10 : 11, fill: "#9ca3af" },
    axisLine: false,
    tickLine: false,
    ...(manyMonths ? { angle: -45, textAnchor: "end" as const, height: 48 } : {}),
  }
  const tooltipStyle = {
    labelStyle:   { fontWeight: 600, fontSize: 12, color: "#111827" },
    contentStyle: { borderRadius: 12, fontSize: 12, border: "1px solid #e5e7eb", background: "#fff" },
  }

  const stale = error !== null && applied !== null
  const showFilters = warehouses.length > 1 || partnerFlags.length > 1 || filterOn

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">วิเคราะห์ต้นทุน PM</h1>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 tracking-wide dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
              PM1 · PM2 · PM3
            </span>
          </div>
          <p className="text-xs text-gray-400">
            ค่าเบิก PM แยกตาม PM class{applied ? ` — ${currLabel} เทียบ ${prevLabel}` : ""}
          </p>
        </div>
        {loading && (
          <span role="status" className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-400 animate-pulse">
            กำลังโหลด…
          </span>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-white px-5 py-4">
        <MonthSelect label="เดือนเริ่ม" value={startMonth} onChange={setStartMonth} years={years} />
        <MonthSelect label="เดือนสิ้นสุด" value={endMonth} onChange={setEndMonth} years={years} />
        <div>
          <button type="button" onClick={fetchData} disabled={loading || rangeError !== null}
            className="rounded-xl bg-gray-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:opacity-40 dark:bg-white/15 dark:hover:bg-white/25">
            ค้นหา
          </button>
        </div>
        {(rangeError || inputsChanged) && (
          <p className={`self-center text-xs ${rangeError ? "text-red-500" : "text-amber-600 dark:text-amber-400"}`}>
            {rangeError ?? "กด ค้นหา เพื่อดูช่วงใหม่"}
          </p>
        )}

        {showFilters && (
          <div className="flex w-full flex-wrap items-end gap-3 border-t pt-3">
            {(warehouses.length > 1 || selectedWarehouses.size > 0) && (
              <div>
                <p className="mb-1 text-[10px] font-medium text-gray-400">คลัง</p>
                <div className="flex flex-wrap gap-1.5">
                  {warehouses.map((w) => (
                    <button key={w} type="button" aria-pressed={selectedWarehouses.has(w)}
                      onClick={() => toggleSetItem(selectedWarehouses, setSelectedWarehouses, w)}
                      className={chipClass(selectedWarehouses.has(w))}>
                      {selectedWarehouses.has(w) && <span aria-hidden className="mr-1">✓</span>}
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(partnerFlags.length > 1 || selectedPartnerFlags.size > 0) && (
              <div>
                <p className="mb-1 text-[10px] font-medium text-gray-400">ประเภทรถร่วม</p>
                <div className="flex flex-wrap gap-1.5">
                  {partnerFlags.map((f) => (
                    <button key={f} type="button" aria-pressed={selectedPartnerFlags.has(f)}
                      onClick={() => toggleSetItem(selectedPartnerFlags, setSelectedPartnerFlags, f)}
                      className={chipClass(selectedPartnerFlags.has(f))}>
                      {selectedPartnerFlags.has(f) && <span aria-hidden className="mr-1">✓</span>}
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {filterOn && (
              <button type="button" onClick={clearFilters}
                className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-blue-500 hover:underline">
                ล้างตัวกรอง
              </button>
            )}
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span className="flex-1">
            {error}
            {stale && <span className="ml-1 text-xs opacity-80">(ตัวเลขด้านล่างเป็นชุดเดิมของ {currLabel})</span>}
          </span>
          <button type="button" onClick={fetchData} disabled={loading || rangeError !== null}
            className="rounded-lg border border-red-300 px-3 py-1 text-xs font-semibold hover:bg-red-100 disabled:opacity-40 dark:border-red-800 dark:hover:bg-red-900/40">
            ลองอีกครั้ง
          </button>
        </div>
      )}

      {applied && (
        <div aria-busy={loading} className={`space-y-5 transition-opacity ${loading || stale ? "opacity-60" : ""}`}>

          {/* KPI row */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="text-xs text-gray-400">ค่า PM รวม {currLabel}</p>
              <p className="mt-1 text-2xl font-bold text-gray-900">{formatShort(totalCurr)}</p>
              <p className="mt-0.5 text-xs text-gray-400">{formatNumber(totalCurr)}</p>
            </div>
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="text-xs text-gray-400">ค่า PM รวม {prevLabel}</p>
              <p className="mt-1 text-2xl font-bold text-gray-400">{formatShort(totalPrev)}</p>
              <p className="mt-0.5 text-xs text-gray-400">{formatNumber(totalPrev)}</p>
            </div>
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="text-xs text-gray-400">เทียบปีก่อน{partialMonth ? " *" : ""}</p>
              {yoy !== null ? (() => {
                const t = trendOf(yoy)
                const diff = totalCurr - totalPrev
                return (
                  <>
                    <p className={`mt-1 text-2xl font-bold ${TREND_CLASS[t]}`}>
                      {TREND_ARROW[t]} {Math.abs(yoy).toFixed(1)}%
                    </p>
                    <p className={`mt-0.5 text-sm font-semibold ${TREND_CLASS[t]}`}>
                      {diff > 0 ? "+" : ""}{formatShort(diff)}
                    </p>
                  </>
                )
              })() : (
                <p className="mt-1 text-lg font-bold text-gray-300 dark:text-gray-600">—</p>
              )}
            </div>
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="text-xs text-gray-400">จำนวนรถ</p>
              <p className="mt-1 text-2xl font-bold text-gray-900">{uniquePlatesCurr.toLocaleString()}<span className="text-sm font-medium text-gray-400"> คัน</span></p>
              <p className="mt-0.5 text-xs text-gray-400">{uniquePlatesPrev.toLocaleString()} คัน ({prevLabel})</p>
            </div>
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="text-xs text-gray-400">ยังไม่ mapping</p>
              <p className={`mt-1 text-2xl font-bold ${unmappedCurr > 0 ? "text-amber-500" : "text-emerald-600 dark:text-emerald-400"}`}>
                {unmappedCurr > 0 ? formatShort(unmappedCurr) : "✓ 0"}
              </p>
              {unmappedCurr > 0 && (
                <Link href="/pm-mapping?unmapped=1" className="mt-0.5 inline-block text-xs font-medium text-blue-500 hover:underline">
                  ไปตั้งค่ารหัสงาน PM →
                </Link>
              )}
            </div>
          </div>

          {partialMonth && (
            <p className="-mt-2 text-[11px] text-amber-600 dark:text-amber-400">
              * {monthLabel(thisYm, true)} ยังไม่จบเดือน (นับถึงวันที่ {today.getDate()}) แต่ปีก่อนนับทั้งเดือน ตัวเลขเทียบปีก่อนเลยดูต่ำกว่าจริง
            </p>
          )}

          {/* Empty state */}
          {!loading && fCurr.length === 0 && (
            <div className="rounded-2xl border bg-white px-5 py-10 text-center text-sm text-gray-400">
              <p>ไม่พบค่า PM ช่วง {currLabel}{filterOn ? " ตามตัวกรองที่เลือก" : ""}</p>
              {filterOn ? (
                <button type="button" onClick={clearFilters} className="mt-2 text-xs font-medium text-blue-500 hover:underline">
                  ล้างตัวกรอง
                </button>
              ) : (
                <p className="mt-1 text-xs">ลองเลือกช่วงเดือนอื่นแล้วกด ค้นหา</p>
              )}
            </div>
          )}

          {/* PM class comparison tiles */}
          {pmComparison.length > 0 && (
            <div className="rounded-2xl border bg-white px-5 py-4">
              <p className="mb-3 text-xs font-semibold text-gray-700">PM class เทียบปีก่อน</p>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {pmComparison.map((row) => {
                  const t = row.pct !== null ? trendOf(row.pct) : "flat"
                  const maxCost = Math.max(...pmComparison.map((r) => Math.max(r.curr, r.prev)))
                  const currW = maxCost > 0 ? (row.curr / maxCost) * 100 : 0
                  const prevW = maxCost > 0 ? (row.prev / maxCost) * 100 : 0
                  return (
                    <div key={row.pm} className="rounded-xl bg-gray-50 px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: PM_META[row.pm].color }} />
                        <p className="truncate text-[10px] font-semibold text-gray-500">{row.pm}</p>
                      </div>
                      <p className="mt-1 text-sm font-bold text-gray-900">{formatShort(row.curr)}</p>
                      <div className="mt-0.5 text-[10px] text-gray-400">{formatShort(row.prev)} ({prevLabel})</div>
                      {row.pct !== null ? (
                        <div className={`mt-0.5 text-[10px] font-semibold ${TREND_CLASS[t]}`}>
                          {TREND_ARROW[t]} {Math.abs(row.pct).toFixed(1)}%
                          {t !== "flat" && (
                            <span className="ml-1 font-normal opacity-80">({t === "up" ? "+" : "−"}{formatShort(Math.abs(row.change))})</span>
                          )}
                        </div>
                      ) : <div className="mt-0.5 text-[10px] text-gray-300 dark:text-gray-600">—</div>}
                      <div className="mt-2 space-y-0.5">
                        <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(currW, 100)}%`, background: PM_META[row.pm].color }} />
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                          <div className="h-full rounded-full bg-gray-300 dark:bg-gray-500" style={{ width: `${Math.min(prevW, 100)}%` }} />
                        </div>
                      </div>
                      <p className="mt-1.5 text-[9px] leading-tight text-gray-400">{PM_META[row.pm].desc}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Monthly grouped bar chart (style: /transaction-detail) */}
          {chartData.length > 0 && (fCurr.length > 0 || fPrev.length > 0) && (() => {
            const activePms = PM_ORDER.filter((pm) => chartData.some((d) => (d[pm] as number) > 0))
            const platePms  = PM_ORDER.filter((pm) => chartData.some((d) => (d[`${pm}_plates`] as number) > 0))
            const labelColor: Record<PmKey, string> = {
              "PM1": "#2563eb", "PM2": "#d97706", "PM3": "#7c3aed", "ยังไม่ mapping": "#6b7280",
            }
            const prevName = `${prevLabel} รวม`
            return (
              <>
                <div className="rounded-2xl border bg-white p-5">
                  <p className="mb-4 text-xs font-semibold text-gray-700">
                    ค่า PM รายเดือน แยกตาม PM class — {currLabel}
                    <span className="ml-2 font-normal text-gray-400">แท่ง = ปีนี้ · เส้นเทา = {prevLabel} รวม</span>
                  </p>
                  <ResponsiveContainer width="100%" height={320}>
                    <ComposedChart data={chartData} barCategoryGap="30%" barGap={4}
                      margin={{ top: 20, right: 16, left: 8, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} vertical={false} />
                      <XAxis {...xAxisProps} />
                      <YAxis
                        tickFormatter={fmtLabel}
                        tick={{ fontSize: 11, fill: "#9ca3af" }}
                        axisLine={false}
                        tickLine={false}
                        width={52}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          Number(value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " ฿",
                          String(name),
                        ]}
                        {...tooltipStyle}
                      />
                      <Legend formatter={(value) => <span style={{ fontSize: 11, color: "#6b7280" }}>{value}</span>} />
                      {activePms.map((pm) => (
                        <Bar key={pm} dataKey={pm} name={pm} fill={PM_META[pm].color} radius={[4, 4, 0, 0]}>
                          <LabelList
                            dataKey={pm}
                            position="top"
                            style={{ fontSize: 10, fill: labelColor[pm], fontWeight: 600 }}
                            formatter={fmtLabel}
                          />
                        </Bar>
                      ))}
                      <Line
                        dataKey="prev"
                        name={prevName}
                        type="monotone"
                        stroke={PREV_COLOR}
                        strokeWidth={2}
                        dot={{ r: 3, fill: PREV_COLOR, strokeWidth: 0 }}
                        activeDot={{ r: 5 }}
                      >
                        <LabelList
                          dataKey="prev"
                          position="top"
                          offset={8}
                          style={{ fontSize: 10, fill: PREV_COLOR, fontWeight: 600 }}
                          formatter={fmtLabel}
                        />
                      </Line>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {platePms.length > 0 && (
                  <div className="rounded-2xl border bg-white p-5">
                    <p className="mb-4 text-xs font-semibold text-gray-700">
                      จำนวนรถที่เบิก PM รายเดือน (คัน) — {currLabel}
                    </p>
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={chartData} margin={{ top: 20, right: 16, left: 8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} vertical={false} />
                        <XAxis {...xAxisProps} />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: "#9ca3af" }}
                          axisLine={false}
                          tickLine={false}
                          width={36}
                        />
                        <Tooltip formatter={(value: unknown, name: unknown) => [`${value} คัน`, String(name)]} {...tooltipStyle} />
                        <Legend formatter={(value) => <span style={{ fontSize: 11, color: "#6b7280" }}>{value}</span>} />
                        {platePms.map((pm) => (
                          <Line
                            key={`${pm}_plates`}
                            dataKey={`${pm}_plates`}
                            name={pm}
                            type="monotone"
                            stroke={PM_META[pm].color}
                            strokeWidth={2}
                            dot={{ r: 3, fill: PM_META[pm].color, strokeWidth: 0 }}
                            activeDot={{ r: 5 }}
                          >
                            <LabelList
                              dataKey={`${pm}_plates`}
                              position="top"
                              style={{ fontSize: 10, fill: labelColor[pm], fontWeight: 600 }}
                              formatter={fmtCount}
                            />
                          </Line>
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </>
            )
          })()}

          {/* Breakdown table: PM → กลุ่มสินค้า → รหัสสินค้า */}
          {breakdown.length > 0 && (
            <div className="rounded-2xl border bg-white p-5">
              <p className="mb-3 text-xs font-semibold text-gray-700">
                แยกตาม PM class → กลุ่มสินค้า → รหัสสินค้า
                <span className="ml-2 font-normal text-gray-400">กดที่แถวเพื่อดูรายละเอียด</span>
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-[11px] text-gray-400">
                      <th className="px-2 py-2 text-left font-medium">PM / กลุ่ม / รหัสสินค้า</th>
                      {months.map((m) => (
                        <th key={m} className="whitespace-nowrap px-1.5 py-2 text-right font-medium">
                          {monthLabel(m, crossYear)}{m === thisYm ? "*" : ""}
                        </th>
                      ))}
                      <th className="whitespace-nowrap px-2 py-2 text-right font-semibold">รวม</th>
                      <th className="whitespace-nowrap px-2 py-2 text-right font-medium">ปีก่อน</th>
                      <th className="whitespace-nowrap px-2 py-2 text-right font-medium">เทียบ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.map((pm) => (
                      <React.Fragment key={pm.key}>
                        {/* PM level */}
                        <tr onClick={() => toggle(pm.key)} className="cursor-pointer border-b bg-gray-50/80 hover:bg-gray-100/70 dark:bg-white/5">
                          <td className="px-2 py-2.5 font-semibold text-gray-900">
                            <button type="button" aria-expanded={expanded.has(pm.key)}
                              onClick={(e) => { e.stopPropagation(); toggle(pm.key) }}
                              className="inline-flex items-center whitespace-nowrap rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-300">
                              <span aria-hidden className="mr-1.5 text-gray-400">{expanded.has(pm.key) ? "▾" : "▸"}</span>
                              <span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: PM_META[pm.key].color }} />
                              {pm.key}
                              <span className="ml-2 text-[10px] font-normal text-gray-400">{pm.groups.length} กลุ่ม</span>
                            </button>
                          </td>
                          {months.map((m) => (
                            <td key={m} className="px-1.5 py-2.5 text-right text-xs tabular-nums font-medium text-gray-800 dark:text-gray-200">
                              {pm.byMonth[m] ? formatShort(pm.byMonth[m]) : <span className="text-gray-300 dark:text-gray-600">—</span>}
                            </td>
                          ))}
                          <td className="px-2 py-2.5 text-right tabular-nums font-bold text-gray-900">{formatShort(pm.total_curr)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-gray-400">{formatShort(pm.total_prev)}</td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-right text-xs">{pctCell(pm.total_curr, pm.total_prev)}</td>
                        </tr>

                        {/* Group level */}
                        {expanded.has(pm.key) && pm.groups.map((g) => {
                          const limit = itemLimit[g.key] ?? ITEM_PAGE
                          const shown = g.items.slice(0, limit)
                          const more  = g.items.length - shown.length
                          return (
                            <React.Fragment key={g.key}>
                              <tr onClick={() => toggle(g.key)} className="cursor-pointer border-b hover:bg-gray-50/70">
                                <td className="py-2 pl-8 pr-2 font-medium text-gray-700">
                                  <button type="button" aria-expanded={expanded.has(g.key)}
                                    onClick={(e) => { e.stopPropagation(); toggle(g.key) }}
                                    className="inline-flex max-w-[260px] items-center rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-300">
                                    <span aria-hidden className="mr-1.5 text-gray-300 dark:text-gray-500">{expanded.has(g.key) ? "▾" : "▸"}</span>
                                    <span className="truncate" title={g.group}>{g.group}</span>
                                    <span className="ml-2 shrink-0 text-[10px] font-normal text-gray-400">{g.items.length} รายการ</span>
                                  </button>
                                </td>
                                {months.map((m) => (
                                  <td key={m} className="px-1.5 py-2 text-right text-xs tabular-nums text-gray-600">
                                    {g.byMonth[m] ? formatShort(g.byMonth[m]) : <span className="text-gray-200 dark:text-gray-700">—</span>}
                                  </td>
                                ))}
                                <td className="px-2 py-2 text-right tabular-nums font-semibold text-gray-800 dark:text-gray-200">{formatShort(g.total_curr)}</td>
                                <td className="px-2 py-2 text-right tabular-nums text-gray-400">{formatShort(g.total_prev)}</td>
                                <td className="whitespace-nowrap px-2 py-2 text-right text-xs">{pctCell(g.total_curr, g.total_prev)}</td>
                              </tr>

                              {/* Item level */}
                              {expanded.has(g.key) && shown.map((it) => (
                                <tr key={it.key} className="border-b bg-gray-50/40 last:border-b-0 dark:bg-white/[0.03]">
                                  <td className="py-1.5 pl-14 pr-2">
                                    <div className="max-w-[280px] truncate" title={`${it.code} ${it.name}`}>
                                      <span className="font-mono text-[11px] text-gray-500">{it.code}</span>
                                      <span className="ml-2 text-xs text-gray-600">{it.name}</span>
                                    </div>
                                    {it.qty_curr > 0 && <span className="text-[10px] text-gray-400">จำนวน {it.qty_curr.toLocaleString()}</span>}
                                  </td>
                                  {months.map((m) => (
                                    <td key={m} className="px-1.5 py-1.5 text-right tabular-nums text-xs text-gray-500">
                                      {it.byMonth[m] ? formatShort(it.byMonth[m]) : <span className="text-gray-200 dark:text-gray-700">—</span>}
                                    </td>
                                  ))}
                                  <td className="px-2 py-1.5 text-right tabular-nums text-xs font-medium text-gray-700">{formatShort(it.total_curr)}</td>
                                  <td className="px-2 py-1.5 text-right tabular-nums text-xs text-gray-400">{formatShort(it.total_prev)}</td>
                                  <td className="whitespace-nowrap px-2 py-1.5 text-right text-[11px]">{pctCell(it.total_curr, it.total_prev)}</td>
                                </tr>
                              ))}
                              {expanded.has(g.key) && more > 0 && (
                                <tr className="border-b">
                                  <td colSpan={months.length + 4} className="py-1.5 pl-14 pr-2">
                                    <button type="button"
                                      onClick={() => setItemLimit((prev) => ({ ...prev, [g.key]: limit + ITEM_PAGE }))}
                                      className="text-xs font-medium text-blue-500 hover:underline">
                                      ดูเพิ่ม {Math.min(more, ITEM_PAGE)} รายการ (เหลือ {more})
                                    </button>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          )
                        })}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
