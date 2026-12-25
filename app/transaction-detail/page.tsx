"use client"

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { useSetAiContext } from "@/lib/ai-context"
import { AiSectionQuestions } from "@/components/ai-analysis-panel"
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { getCostGroup } from "@/lib/cost-groups"

// ── Types ─────────────────────────────────────────────────────────────────────

type DetailLine = {
  จุดประสงค์:   string
  กลุ่มสินค้า:  string
  รหัสสินค้า:   string
  ชื่อสินค้า:   string
  ราคาทุน:      number | null
  ซัพพลายเออร์: string
  cost:          number
  records:       number
  sum_actual_issue?: number | null
}

type PlateDetailRow = {
  month_year:  string
  plate:       string
  wd:          string
  plate_total: number
  lines:       DetailLine[]
}

// อู่นอก = คัน-เดือนที่มีรายการ "ค่าแรง" — the side belongs to the whole
// plate-month row (same rule as /cost-report), so it is worked out from the
// unfiltered lines before any Cost Group chip drops the labour line.
type ViewRow = PlateDetailRow & { isOutside: boolean }

type LoadedRange = { start: string; end: string; warehouses: string[] }

// Pivot first column stays put while the months scroll
const STICKY_COL = "sticky left-0 z-10 bg-white dark:bg-[#1a1d27]"

// Main table rows per page (month / cost-group / plate / line rows together)
const TABLE_PAGE_SIZE = 150

// ── Helpers ───────────────────────────────────────────────────────────────────

type PivotEntry = { cost: number; records: number }
type PivotCell  = { nai: PivotEntry; nok: PivotEntry }
const zeroPivot = (): PivotCell => ({ nai: { cost: 0, records: 0 }, nok: { cost: 0, records: 0 } })
const addEntry  = (target: PivotCell, side: "nai" | "nok", cost: number, records: number) => {
  target[side].cost    += cost
  target[side].records += records
}

const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

/** "2026-12" → "ธ.ค. 69" (Thai short month + Buddhist year) */
function fmtMonthTh(ym: string) {
  const [y, m] = (ym || "").split("-").map(Number)
  if (!y || !m || m < 1 || m > 12) return ym || "—"
  return `${TH_MONTHS_SHORT[m - 1]} ${String(y + 543).slice(-2)}`
}

/** "2026-12" → months since year 0, for adjacency checks */
function monthIndex(ym: string) {
  const [y, m] = (ym || "").split("-").map(Number)
  return y * 12 + (m - 1)
}

const NAI_BADGE = "bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300"
const NOK_BADGE = "bg-orange-100 text-orange-600 dark:bg-orange-900/40 dark:text-orange-300"

function isOutsideRow(r: PlateDetailRow) {
  return (r.lines || []).some((l) => (l.ชื่อสินค้า || "").includes("ค่าแรง"))
}

/** Bar/label value: 1.2M / 523K / 523 — never raw decimals */
function fmtChartValue(v: unknown) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return ""
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`
  return Math.round(n).toLocaleString()
}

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

function nowYM() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

// ── Page ──────────────────────────────────────────────────────────────────────
// Access is checked server-side in layout.tsx ("ops" permission group).

export default function TransactionDetailPage() {
  const todayYM   = nowYM()
  const todayYear = todayYM.split("-")[0]
  const setAiContext = useSetAiContext()

  // ── Filter state ──────────────────────────────────────────────────────────
  const [startMonth, setStartMonth]     = useState(`${todayYear}-01`)
  const [endMonth, setEndMonth]         = useState(todayYM)
  const [workshopFilter, setWorkshopFilter] = useState<"all" | "อู่ใน" | "อู่นอก">("all")
  const [detailFilter, setDetailFilter] = useState("")
  const [selectedWarehouses, setSelectedWarehouses] = useState<Set<string>>(new Set())
  const [warehouseOptions, setWarehouseOptions]     = useState<string[]>([])
  const [compareFilter, setCompareFilter]           = useState<"all" | "nai-expensive" | "nok-expensive">("all")
  const [selectedCostGroups, setSelectedCostGroups] = useState<Set<string>>(new Set())
  const [showExplanation, setShowExplanation]         = useState(false)
  const [showPivotInfo, setShowPivotInfo]             = useState(false)
  const [showPivotBreakdown, setShowPivotBreakdown]   = useState(false)
  const [showCompareBreakdown, setShowCompareBreakdown] = useState(false)
  const [expandedPivotGroups, setExpandedPivotGroups] = useState<Set<string>>(new Set())
  // Pivot columns: "all" = one column per month (fits a laptop without sideways
  // scroll), "split" = อู่ใน + อู่นอก per month, or one side only.
  const [pivotMode, setPivotMode] = useState<"all" | "split" | "nai" | "nok">("all")

  // ── Data state ────────────────────────────────────────────────────────────
  const [detailData, setDetailData]   = useState<PlateDetailRow[]>([])
  const [loading, setLoading]         = useState(false)
  const [error, setError]             = useState("")
  const [hasLoaded, setHasLoaded]     = useState(false)
  // Range + warehouses the data on screen was actually loaded with
  const [loadedRange, setLoadedRange] = useState<LoadedRange | null>(null)
  const [warehouseError, setWarehouseError] = useState(false)
  const [tablePage, setTablePage]     = useState(0)

  // ── Expanded state ────────────────────────────────────────────────────────
  const [expandedMonths, setExpandedMonths]         = useState<Set<string>>(new Set())
  const [expandedCostGroups, setExpandedCostGroups] = useState<Set<string>>(new Set())
  const [expandedPlates, setExpandedPlates]         = useState<Set<string>>(new Set())
  const [expandedCompareGroups, setExpandedCompareGroups] = useState<Set<string>>(new Set())
  // While a search is active, months/cost groups open by default; this set
  // holds the ones the user closed again. Cleared when the search changes.
  const [collapsedWhileSearch, setCollapsedWhileSearch] = useState<Set<string>>(new Set())

  // ── Month range check ─────────────────────────────────────────────────────
  const rangeError = !startMonth || !endMonth
    ? "เลือกเดือนเริ่มและเดือนสิ้นสุดก่อน"
    : startMonth > endMonth
      ? "เดือนเริ่มต้องไม่เกินเดือนสิ้นสุด"
      : ""

  // ── Load data ─────────────────────────────────────────────────────────────
  const loadSeq = useRef(0)
  const loadDetail = useCallback(async () => {
    if (!startMonth || !endMonth || startMonth > endMonth) return
    const seq = ++loadSeq.current
    const warehouses = Array.from(selectedWarehouses).sort()
    setLoading(true)
    setError("")
    setDetailData([])
    setExpandedMonths(new Set())
    setExpandedCostGroups(new Set())
    setExpandedPlates(new Set())
    setCollapsedWhileSearch(new Set())
    setSelectedCostGroups(new Set())
    setTablePage(0)
    try {
      const params = new URLSearchParams({ start: startMonth, end: endMonth })
      if (warehouses.length > 0) params.set("warehouse", warehouses.join(","))
      const r = await fetch(`/api/cost/detail?${params}`, { cache: "no-store" })
      const isJson = (r.headers.get("content-type") || "").includes("application/json")
      const j = isJson ? await r.json().catch(() => null) : null
      if (seq !== loadSeq.current) return
      if (r.ok && j?.success) {
        setDetailData(Array.isArray(j.data) ? j.data : [])
        setLoadedRange({ start: startMonth, end: endMonth, warehouses })
        setHasLoaded(true)
      } else {
        setHasLoaded(false)
        setLoadedRange(null)
        setError(`โหลดข้อมูลไม่สำเร็จ (${r.status}) ลองกดโหลดใหม่อีกครั้ง`)
      }
    } catch {
      if (seq !== loadSeq.current) return
      setHasLoaded(false)
      setLoadedRange(null)
      setError("ต่อเซิร์ฟเวอร์ไม่ได้ เช็กอินเทอร์เน็ตแล้วกดโหลดใหม่")
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }, [startMonth, endMonth, selectedWarehouses])

  // Load the default range once on first visit
  const didAutoLoad = useRef(false)
  useEffect(() => {
    if (didAutoLoad.current) return
    didAutoLoad.current = true
    void loadDetail()
  }, [loadDetail])

  // Inputs changed since the last load → data on screen is for the old range
  const isStale = !!loadedRange && (
    loadedRange.start !== startMonth ||
    loadedRange.end !== endMonth ||
    loadedRange.warehouses.join(",") !== Array.from(selectedWarehouses).sort().join(",")
  )

  // ── Fetch warehouse options ───────────────────────────────────────────────
  useEffect(() => {
    if (!startMonth || !endMonth || startMonth > endMonth) return
    const ctrl = new AbortController()
    // Debounce: the month input fires on every step while typing
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/cost/summary?start=${startMonth}&end=${endMonth}&group_by=${encodeURIComponent("จุดประสงค์ในการเบิก")}`,
          { cache: "no-store", signal: ctrl.signal }
        )
        const j = r.ok ? await r.json() : null
        if (ctrl.signal.aborted) return
        if (!j?.success) { setWarehouseError(true); return }
        const whs = (Array.from(
          new Set((j.data || []).map((row: { warehouse?: string }) => row.warehouse).filter(Boolean))
        ) as string[]).sort()
        setWarehouseError(false)
        setWarehouseOptions(whs)
        // Drop picks that are no longer in the list, so a hidden chip can't
        // keep filtering the next load
        setSelectedWarehouses((prev) => {
          const kept = Array.from(prev).filter((w) => whs.includes(w))
          return kept.length === prev.size ? prev : new Set(kept)
        })
      } catch {
        if (!ctrl.signal.aborted) setWarehouseError(true)
      }
    }, 300)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [startMonth, endMonth])

  // ── Search (deferred so typing stays smooth) ──────────────────────────────
  const deferredFilter = useDeferredValue(detailFilter)
  const searchQuery    = deferredFilter.toLowerCase().trim()
  // 1 character matches most plates — only auto-open groups from 2 characters
  const isFiltering    = searchQuery.length >= 2

  // ── Toggle helpers ────────────────────────────────────────────────────────
  function toggleIn(setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) {
    setter((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }
  function toggleMonth(key: string) {
    toggleIn(isFiltering ? setCollapsedWhileSearch : setExpandedMonths, isFiltering ? `m|${key}` : key)
  }
  function toggleCostGroup(key: string) {
    toggleIn(isFiltering ? setCollapsedWhileSearch : setExpandedCostGroups, isFiltering ? `c|${key}` : key)
  }
  function togglePlate(key: string) {
    toggleIn(setExpandedPlates, key)
  }
  const isMonthOpen = (key: string) =>
    isFiltering ? !collapsedWhileSearch.has(`m|${key}`) : expandedMonths.has(key)
  const isCostGroupOpen = (key: string) =>
    isFiltering ? !collapsedWhileSearch.has(`c|${key}`) : expandedCostGroups.has(key)

  // ── Available cost groups from loaded data ────────────────────────────────
  const availableCostGroups = useMemo(() => {
    const set = new Set<string>()
    detailData.forEach(r => (r.lines || []).forEach(l => set.add(getCostGroup(l.จุดประสงค์ || ""))))
    return Array.from(set).sort()
  }, [detailData])

  // ── Cost-group filtered data (line-level filter, recalc plate_total) ──────
  // isOutside is decided from the full row first (see ViewRow).
  const cgFilteredData = useMemo((): ViewRow[] => {
    return detailData.flatMap(r => {
      const isOutside = isOutsideRow(r)
      if (selectedCostGroups.size === 0) return [{ ...r, isOutside }]
      const lines = (r.lines || []).filter(l => selectedCostGroups.has(getCostGroup(l.จุดประสงค์ || "")))
      if (lines.length === 0) return []
      return [{ ...r, isOutside, lines, plate_total: lines.reduce((s, l) => s + l.cost, 0) }]
    })
  }, [detailData, selectedCostGroups])

  // ── Table data computation ────────────────────────────────────────────────
  const { flat, totalCost, totalPlates, totalRecords } = useMemo(() => {
    const q = searchQuery

    const filtered = cgFilteredData.filter((r) => {
      if (q) {
        const plateOk = (r.plate || "").toLowerCase().includes(q)
        const wdOk    = (r.wd    || "").toLowerCase().includes(q)
        if (!plateOk && !wdOk) return false
      }
      if (workshopFilter === "อู่นอก" && !r.isOutside) return false
      if (workshopFilter === "อู่ใน"  &&  r.isOutside) return false
      return true
    })

    const CG_ORDER = ["CM", "PM", "AC", "T -", "Tools", "Other"]
    const cgSort = (a: string, b: string) => {
      const ai = CG_ORDER.findIndex((k) => a.startsWith(k))
      const bi = CG_ORDER.findIndex((k) => b.startsWith(k))
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    }

    type CgPlate = { wd: string; lines: DetailLine[]; subtotal: number; isOutside: boolean }
    type CgData  = { costGroup: string; plates: Map<string, CgPlate>; totalCost: number; totalRecords: number }
    const hierarchy = new Map<string, Map<string, CgData>>()

    filtered.forEach((plateRow) => {
      const plateIsOutside = plateRow.isOutside
      if (!hierarchy.has(plateRow.month_year)) hierarchy.set(plateRow.month_year, new Map())
      const mMap = hierarchy.get(plateRow.month_year)!
      ;(plateRow.lines || []).forEach((line) => {
        const cg = getCostGroup(line.จุดประสงค์ || "")
        if (!mMap.has(cg)) mMap.set(cg, { costGroup: cg, plates: new Map(), totalCost: 0, totalRecords: 0 })
        const cgData = mMap.get(cg)!
        if (!cgData.plates.has(plateRow.plate))
          cgData.plates.set(plateRow.plate, { wd: plateRow.wd, lines: [], subtotal: 0, isOutside: plateIsOutside })
        const pd = cgData.plates.get(plateRow.plate)!
        pd.lines.push(line)
        pd.subtotal         += line.cost
        cgData.totalCost    += line.cost
        cgData.totalRecords += line.records
      })
    })

    type FlatRow =
      | { kind: "month";     month_year: string; plateCount: number; totalCost: number; totalRecords: number }
      | { kind: "costgroup"; cgKey: string; costGroup: string; plateCount: number; totalCost: number }
      | { kind: "plate";     groupKey: string; plate: string; wd: string; lines: DetailLine[]; subtotal: number; isOutside: boolean }
      | { kind: "line";      line: DetailLine; rowKey: string }

    const flat: FlatRow[] = []
    const sortedMonths = Array.from(hierarchy.keys()).sort().reverse()

    sortedMonths.forEach((month_year) => {
      const mMap = hierarchy.get(month_year)!
      let mTotal = 0; let mRecords = 0; const mPlates = new Set<string>()
      mMap.forEach((cg) => {
        mTotal   += cg.totalCost
        mRecords += cg.totalRecords
        cg.plates.forEach((_, p) => mPlates.add(p))
      })

      flat.push({ kind: "month", month_year, plateCount: mPlates.size, totalCost: mTotal, totalRecords: mRecords })

      const monthOpen = isFiltering ? !collapsedWhileSearch.has(`m|${month_year}`) : expandedMonths.has(month_year)
      if (monthOpen) {
        Array.from(mMap.values()).sort((a, b) => cgSort(a.costGroup, b.costGroup)).forEach((cgData) => {
          const cgKey = `${month_year}|${cgData.costGroup}`
          flat.push({ kind: "costgroup", cgKey, costGroup: cgData.costGroup, plateCount: cgData.plates.size, totalCost: cgData.totalCost })

          const cgOpen = isFiltering ? !collapsedWhileSearch.has(`c|${cgKey}`) : expandedCostGroups.has(cgKey)
          if (cgOpen) {
            Array.from(cgData.plates.entries()).sort((a, b) => b[1].subtotal - a[1].subtotal).forEach(([plate, pd]) => {
              const groupKey = `${cgKey}|${plate}`
              flat.push({ kind: "plate", groupKey, plate, wd: pd.wd, lines: pd.lines, subtotal: pd.subtotal, isOutside: pd.isOutside })
              if (expandedPlates.has(groupKey)) {
                pd.lines.forEach((line, li) => flat.push({ kind: "line", line, rowKey: `${groupKey}-${li}` }))
              }
            })
          }
        })
      }
    })

    const totalCost    = filtered.reduce((s, r) => s + r.plate_total, 0)
    const totalPlates  = new Set(filtered.map(r => r.plate)).size
    const totalRecords = filtered.reduce((s, r) => s + (r.lines || []).reduce((ss, l) => ss + l.records, 0), 0)

    return { flat, totalCost, totalPlates, totalRecords }
  }, [cgFilteredData, searchQuery, isFiltering, workshopFilter, expandedMonths, expandedCostGroups, expandedPlates, collapsedWhileSearch])

  // ── Main table paging ─────────────────────────────────────────────────────
  // A page that starts mid-month repeats its month / cost-group header rows so
  // every page still shows which month and group the plates belong to.
  const tablePageCount = Math.max(1, Math.ceil(flat.length / TABLE_PAGE_SIZE))
  const safeTablePage  = Math.min(tablePage, tablePageCount - 1)
  const pagedFlat = useMemo(() => {
    const start = safeTablePage * TABLE_PAGE_SIZE
    const slice = flat.slice(start, start + TABLE_PAGE_SIZE)
    if (start === 0 || slice.length === 0) return slice
    let lastMonth: (typeof flat)[number] | null = null
    let lastCg: (typeof flat)[number] | null = null
    let lastPlate: (typeof flat)[number] | null = null
    for (let i = start - 1; i >= 0 && !lastMonth; i--) {
      const row = flat[i]
      if (row.kind === "plate" && !lastPlate && !lastCg) lastPlate = row
      if (row.kind === "costgroup" && !lastCg) lastCg = row
      if (row.kind === "month") lastMonth = row
    }
    const head: typeof flat = []
    if (slice[0].kind !== "month" && lastMonth) head.push(lastMonth)
    if ((slice[0].kind === "plate" || slice[0].kind === "line") && lastCg) head.push(lastCg)
    // A page that starts inside an open plate also repeats that plate's row
    if (slice[0].kind === "line" && lastPlate) head.push(lastPlate)
    return [...head, ...slice]
  }, [flat, safeTablePage])

  // ── Chart data: อู่ใน vs อู่นอก by month ────────────────────────────────
  const chartData = useMemo(() => {
    type Entry = {
      month: string
      auNai: number; auNok: number
      _naiPlates: Set<string>; _nokPlates: Set<string>
    }
    const map = new Map<string, Entry>()
    cgFilteredData.forEach((r) => {
      if (!map.has(r.month_year))
        map.set(r.month_year, { month: r.month_year, auNai: 0, auNok: 0, _naiPlates: new Set(), _nokPlates: new Set() })
      const entry     = map.get(r.month_year)!
      const isOutside = r.isOutside
      if (isOutside) { entry.auNok += r.plate_total; entry._nokPlates.add(r.plate) }
      else           { entry.auNai += r.plate_total; entry._naiPlates.add(r.plate) }
    })
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map(({ _naiPlates, _nokPlates, ...rest }) => {
        const naiPlates = _naiPlates.size
        const nokPlates = _nokPlates.size
        return {
          ...rest,
          naiPlates,
          nokPlates,
          avgNai: naiPlates > 0 ? rest.auNai / naiPlates : 0,
          avgNok: nokPlates > 0 ? rest.auNok / nokPlates : 0,
        }
      })
  }, [cgFilteredData])

  // ── Overall avg cost per plate ────────────────────────────────────────────
  const avgStats = useMemo(() => {
    let naiCost = 0, nokCost = 0
    const naiPlates = new Set<string>(), nokPlates = new Set<string>()
    cgFilteredData.forEach((r) => {
      const isOutside = r.isOutside
      if (isOutside) { nokCost += r.plate_total; nokPlates.add(r.plate) }
      else           { naiCost += r.plate_total; naiPlates.add(r.plate) }
    })
    return {
      naiTotal: naiCost,
      nokTotal: nokCost,
      naiAvg:   naiPlates.size > 0 ? naiCost / naiPlates.size : 0,
      nokAvg:   nokPlates.size > 0 ? nokCost / nokPlates.size : 0,
      naiCount: naiPlates.size,
      nokCount: nokPlates.size,
    }
  }, [cgFilteredData])

  // ── Compare same item อู่ใน vs อู่นอก ────────────────────────────────────
  type CompareRow = {
    key: string; ชื่อสินค้า: string; รหัสสินค้า: string; กลุ่มสินค้า: string
    naiCost: number; naiRecords: number; naiAvg: number
    nokCost: number; nokRecords: number; nokAvg: number
    diff: number; diffPct: number
  }

  const compareData = useMemo((): CompareRow[] => {
    type Side = { cost: number; records: number }
    const naiMap = new Map<string, Side & { ชื่อสินค้า: string; รหัสสินค้า: string; กลุ่มสินค้า: string }>()
    const nokMap = new Map<string, Side>()

    cgFilteredData.forEach((plateRow) => {
      const isOutside = plateRow.isOutside
      ;(plateRow.lines || []).forEach((line) => {
        if ((line.ชื่อสินค้า || "").includes("ค่าแรง")) return // skip labor lines
        const key = (line.รหัสสินค้า || line.ชื่อสินค้า || "").trim()
        if (!key) return
        const target = isOutside ? nokMap : naiMap
        if (!target.has(key)) {
          if (!isOutside) {
            naiMap.set(key, { cost: 0, records: 0, ชื่อสินค้า: line.ชื่อสินค้า || "", รหัสสินค้า: line.รหัสสินค้า || "", กลุ่มสินค้า: line.กลุ่มสินค้า || "" })
          } else {
            nokMap.set(key, { cost: 0, records: 0 })
          }
        }
        const entry = target.get(key)!
        entry.cost    += line.cost
        entry.records += line.records
      })
    })

    const rows: CompareRow[] = []
    naiMap.forEach((nai, key) => {
      if (!nokMap.has(key)) return
      const nok      = nokMap.get(key)!
      const naiAvg   = nai.records > 0 ? nai.cost / nai.records : 0
      const nokAvg   = nok.records > 0 ? nok.cost / nok.records : 0
      const diff     = nokAvg - naiAvg
      const diffPct  = naiAvg > 0 ? (diff / naiAvg) * 100 : 0
      rows.push({
        key, ชื่อสินค้า: nai.ชื่อสินค้า, รหัสสินค้า: nai.รหัสสินค้า, กลุ่มสินค้า: nai.กลุ่มสินค้า,
        naiCost: nai.cost, naiRecords: nai.records, naiAvg,
        nokCost: nok.cost, nokRecords: nok.records, nokAvg,
        diff, diffPct,
      })
    })

    return rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
  }, [cgFilteredData])

  // ── Pivot: Cost Group → กลุ่มสินค้า × month, split อู่ใน | อู่นอก ────────

  const { pivotMonths, pivotTree, pivotColTotal } = useMemo(() => {
    const monthSet = new Set<string>()
    // tree[costGroup][กลุ่มสินค้า][month] = PivotCell
    const tree = new Map<string, {
      subtotal: PivotCell
      groups: Map<string, { rowTotal: PivotCell; months: Map<string, PivotCell> }>
    }>()
    const colTotal = new Map<string, PivotCell>()

    cgFilteredData.forEach((r) => {
      const isOutside = r.isOutside
      const side: "nai" | "nok" = isOutside ? "nok" : "nai"
      monthSet.add(r.month_year)
      ;(r.lines || []).forEach((line) => {
        const cg = getCostGroup(line.จุดประสงค์ || "")
        const g  = line.กลุ่มสินค้า || "ไม่ระบุ"
        const { cost, records } = line

        if (!tree.has(cg)) tree.set(cg, { subtotal: zeroPivot(), groups: new Map() })
        const cgNode = tree.get(cg)!
        addEntry(cgNode.subtotal, side, cost, records)

        if (!cgNode.groups.has(g)) cgNode.groups.set(g, { rowTotal: zeroPivot(), months: new Map() })
        const gNode = cgNode.groups.get(g)!
        addEntry(gNode.rowTotal, side, cost, records)

        if (!gNode.months.has(r.month_year)) gNode.months.set(r.month_year, zeroPivot())
        addEntry(gNode.months.get(r.month_year)!, side, cost, records)

        if (!colTotal.has(r.month_year)) colTotal.set(r.month_year, zeroPivot())
        addEntry(colTotal.get(r.month_year)!, side, cost, records)
      })
    })

    const months = Array.from(monthSet).sort((a, b) => a.localeCompare(b))

    // sort cost groups by subtotal desc
    const sortedTree = Array.from(tree.entries()).sort(([, a], [, b]) => {
      const ta = a.subtotal.nai.cost + a.subtotal.nok.cost
      const tb = b.subtotal.nai.cost + b.subtotal.nok.cost
      return tb - ta
    }).map(([cg, node]) => ({
      cg,
      subtotal: node.subtotal,
      groups: Array.from(node.groups.entries()).sort(([, a], [, b]) => {
        return (b.rowTotal.nai.cost + b.rowTotal.nok.cost) - (a.rowTotal.nai.cost + a.rowTotal.nok.cost)
      }).map(([g, gNode]) => ({ g, rowTotal: gNode.rowTotal, months: gNode.months })),
    }))

    return { pivotMonths: months, pivotTree: sortedTree, pivotColTotal: colTotal }
  }, [cgFilteredData])

  // ── Push rich context to global AI chat widget ───────────────────────────
  useEffect(() => {
    if (loading) return
    // Describe the range that was actually loaded, not the inputs being edited
    if (!loadedRange) {
      setAiContext(
        error ? `Transaction Detail: data failed to load (${error}). No numbers are available.` : "",
        error ? "ค้นหารายการเบิก" : "",
      )
      return
    }
    const period = `${loadedRange.start}→${loadedRange.end}`
    const whLine = loadedRange.warehouses.length > 0
      ? [`  Warehouses (คลังสินค้า): ${loadedRange.warehouses.join(", ")}`]
      : []
    const label  = `ค้นหารายการเบิก ${fmtMonthTh(loadedRange.start)}–${fmtMonthTh(loadedRange.end)}`
    if (!cgFilteredData.length) {
      setAiContext(
        [`=== Transaction Detail ===`, `No withdrawal records for period ${period}.`, ...whLine,
          ...(selectedCostGroups.size > 0 ? [`  Cost groups: ${Array.from(selectedCostGroups).join(", ")}`] : [])].join("\n"),
        label,
      )
      return
    }
    const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })
    const pct = (a: number, total: number) => total > 0 ? ((a / total) * 100).toFixed(1) + "%" : "N/A"

    const viewData = workshopFilter === "all"
      ? cgFilteredData
      : cgFilteredData.filter((r) => {
          const hasOutside = r.isOutside
          return workshopFilter === "อู่นอก" ? hasOutside : !hasOutside
        })

    const totalCostAll = viewData.reduce((s, r) => s + r.plate_total, 0)
    const allPlates    = new Set(viewData.map(r => r.plate))

    const lines: string[] = [
      `=== Transaction Detail — Senior DA Context ===`,
      ``,
      `DEFINITIONS:`,
      `- อู่ใน: In-house workshop (own mechanics, lower overhead)`,
      `- อู่นอก: External/outsourced workshop (usually higher cost but specialized)`,
      `- PM: Preventive Maintenance (scheduled, proactive — TARGET: >50% of total spend)`,
      `- CM: Corrective Maintenance (breakdown repair, reactive — cost driver to reduce)`,
      `- T: Tire costs | AC: Accident/collision repair | Tools: Tools & consumables`,
      `- plate_total: All maintenance cost for one truck in the filtered period`,
      `- เลขรถ: the company truck number of a plate (one truck, not a depot)`,
      ``,
      `FILTERS ACTIVE: period ${period}`,
      ...whLine,
      ...(selectedCostGroups.size > 0 ? [`  Cost groups: ${Array.from(selectedCostGroups).join(", ")}`] : []),
      ...(workshopFilter !== "all"     ? [`  Workshop type: ${workshopFilter} only`] : []),
      ``,
      `=== OVERVIEW ===`,
      `Total cost: ${fmt(totalCostAll)} THB`,
      `Trucks: ${allPlates.size}`,
      `Avg cost/truck: ${allPlates.size > 0 ? fmt(totalCostAll / allPlates.size) : "N/A"} THB`,
    ]

    // Workshop split
    let naiTotal = 0, nokTotal = 0
    const naiSet = new Set<string>(), nokSet = new Set<string>()
    viewData.forEach(r => {
      const isOut = r.isOutside
      if (isOut) { nokTotal += r.plate_total; nokSet.add(r.plate) }
      else        { naiTotal += r.plate_total; naiSet.add(r.plate) }
    })
    lines.push(``, `=== WORKSHOP BREAKDOWN ===`)
    lines.push(`อู่ใน : ${fmt(naiTotal)} THB (${pct(naiTotal, totalCostAll)}) — ${naiSet.size} trucks | avg ${naiSet.size > 0 ? fmt(naiTotal / naiSet.size) : "N/A"} THB/truck`)
    lines.push(`อู่นอก: ${fmt(nokTotal)} THB (${pct(nokTotal, totalCostAll)}) — ${nokSet.size} trucks | avg ${nokSet.size > 0 ? fmt(nokTotal / nokSet.size) : "N/A"} THB/truck`)
    if (naiSet.size > 0 && nokSet.size > 0) {
      const naiAvg = naiTotal / naiSet.size
      const nokAvg = nokTotal / nokSet.size
      const premium = naiAvg > 0 ? ((nokAvg - naiAvg) / naiAvg * 100).toFixed(1) : "N/A"
      lines.push(`อู่นอก avg is ${premium}% ${parseFloat(premium) >= 0 ? "more expensive" : "cheaper"} per truck than อู่ใน`)
    }

    // Cost group breakdown
    const cgMap = new Map<string, number>()
    viewData.forEach(r => r.lines?.forEach(l => {
      const g = getCostGroup(l.จุดประสงค์ || "")
      cgMap.set(g, (cgMap.get(g) ?? 0) + l.cost)
    }))
    const cgTotal = Array.from(cgMap.values()).reduce((s, v) => s + v, 0)
    lines.push(``, `=== COST GROUP BREAKDOWN ===`)
    Array.from(cgMap.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([g, v]) => lines.push(`  ${g}: ${fmt(v)} THB (${pct(v, cgTotal)})`))
    const pmCost = cgMap.get("PM") ?? 0
    const cmCost = cgMap.get("CM") ?? 0
    if (pmCost + cmCost > 0)
      lines.push(`PM ratio: ${pct(pmCost, pmCost + cmCost)} of PM+CM spend (>50% = healthy proactive maintenance)`)

    // Monthly trend
    const monthMap = new Map<string, number>()
    viewData.forEach(r => monthMap.set(r.month_year, (monthMap.get(r.month_year) ?? 0) + r.plate_total))
    if (monthMap.size > 1) {
      lines.push(``, `=== MONTHLY TREND ===`)
      Array.from(monthMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .forEach(([m, v]) => lines.push(`  ${m}: ${fmt(v)} THB`))
    }

    // Top 15 trucks by cost
    const plateTotals = new Map<string, { wd: string; total: number }>()
    viewData.forEach(r => {
      if (!plateTotals.has(r.plate)) plateTotals.set(r.plate, { wd: r.wd, total: 0 })
      plateTotals.get(r.plate)!.total += r.plate_total
    })
    const avgPerTruck = allPlates.size > 0 ? totalCostAll / allPlates.size : 0
    lines.push(``, `=== TOP 15 TRUCKS BY COST (fleet avg: ${fmt(avgPerTruck)} THB/truck) ===`)
    Array.from(plateTotals.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 15)
      .forEach(([plate, v]) => {
        const ratio = avgPerTruck > 0 ? (v.total / avgPerTruck).toFixed(1) : "N/A"
        lines.push(`  ${plate}${v.wd ? ` (เลขรถ ${v.wd})` : ""}: ${fmt(v.total)} THB [${ratio}x avg]`)
      })

    // Top items where อู่นอก is most expensive vs อู่ใน (from compareData)
    const nokExpensive = compareData.filter(r => r.diff > 0).slice(0, 8)
    if (nokExpensive.length > 0) {
      lines.push(``, `=== TOP ITEMS: อู่นอก PRICIER THAN อู่ใน (avg cost/record) ===`)
      lines.push(`Item | อู่ใน avg | อู่นอก avg | Premium%`)
      nokExpensive.forEach(r =>
        lines.push(`  ${r.ชื่อสินค้า} (${r.รหัสสินค้า}): อู่ใน ${fmt(r.naiAvg)} | อู่นอก ${fmt(r.nokAvg)} | +${r.diffPct.toFixed(0)}%`)
      )
    }

    // Top items where อู่ใน is more expensive (i.e. อู่นอก is cheaper)
    const naiExpensive = compareData.filter(r => r.diff < 0).slice(0, 5)
    if (naiExpensive.length > 0) {
      lines.push(``, `=== ITEMS WHERE อู่นอก IS CHEAPER THAN อู่ใน ===`)
      naiExpensive.forEach(r =>
        lines.push(`  ${r.ชื่อสินค้า}: อู่ใน ${fmt(r.naiAvg)} | อู่นอก ${fmt(r.nokAvg)} | ${r.diffPct.toFixed(0)}%`)
      )
    }

    setAiContext(lines.join("\n"), label)
  }, [cgFilteredData, compareData, workshopFilter, selectedCostGroups, loadedRange, loading, error, setAiContext])

  const showData = hasLoaded && !loading && !error

  // ── Main UI ───────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4 p-6">
      {/* Header */}
      <div>
        <h1 className="text-lg font-bold text-gray-900 dark:text-white">ค้นหารายการเบิก</h1>
        <p className="text-xs text-gray-400 mt-0.5">ค่าซ่อมทุกคันรายเดือน — เดือน → Cost Group → ทะเบียน → รายการ</p>
      </div>

      {/* Filter bar */}
      <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1d27] p-4">
        <div className="flex flex-wrap items-end gap-3">
          {/* Date range */}
          <div className="flex flex-col gap-1">
            <label htmlFor="td-start" className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">เดือนเริ่ม</label>
            <input
              id="td-start"
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              aria-invalid={!!rangeError}
              className={`rounded-xl border bg-transparent px-3 py-1.5 text-xs dark:text-white outline-none focus:border-gray-400 ${rangeError ? "border-red-300 dark:border-red-800" : "border-gray-200 dark:border-white/10"}`}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="td-end" className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">เดือนสิ้นสุด</label>
            <input
              id="td-end"
              type="month"
              value={endMonth}
              onChange={(e) => setEndMonth(e.target.value)}
              aria-invalid={!!rangeError}
              className={`rounded-xl border bg-transparent px-3 py-1.5 text-xs dark:text-white outline-none focus:border-gray-400 ${rangeError ? "border-red-300 dark:border-red-800" : "border-gray-200 dark:border-white/10"}`}
            />
          </div>

          {/* อู่ filter */}
          <div className="flex flex-col gap-1">
            <span id="td-workshop" className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">อู่</span>
            <div role="group" aria-labelledby="td-workshop" className="flex rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden text-[11px] font-semibold">
              {(["all", "อู่ใน", "อู่นอก"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={workshopFilter === v}
                  onClick={() => { setWorkshopFilter(v); setTablePage(0) }}
                  className={`px-3 py-1.5 transition border-r last:border-r-0 border-gray-200 dark:border-white/10 ${
                    workshopFilter === v
                      ? v === "อู่นอก" ? "bg-orange-500 text-white"
                      : v === "อู่ใน"  ? "bg-sky-500 text-white"
                      : "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                      : "bg-white dark:bg-transparent text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                  }`}
                >
                  {v === "all" ? "ทั้งหมด" : v}
                </button>
              ))}
            </div>
          </div>

          {/* Plate / เลขรถ filter */}
          <div className="flex flex-col gap-1 flex-1 min-w-[180px]">
            <label htmlFor="td-search" className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">ค้นหาทะเบียน / เลขรถ</label>
            <input
              id="td-search"
              type="text"
              value={detailFilter}
              onChange={(e) => { setDetailFilter(e.target.value); setCollapsedWhileSearch(new Set()); setTablePage(0) }}
              placeholder="พิมพ์ทะเบียน หรือเลขรถ…"
              className="rounded-xl border border-gray-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs dark:text-white outline-none focus:border-gray-400 placeholder:text-gray-300 dark:placeholder:text-gray-600"
            />
          </div>

          {/* Load button */}
          <button
            type="button"
            onClick={loadDetail}
            disabled={loading || !!rangeError}
            className={`rounded-xl px-5 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
              isStale
                ? "bg-amber-500 text-white hover:bg-amber-600 ring-2 ring-amber-300 dark:ring-amber-700"
                : "bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:opacity-80"
            }`}
          >
            {loading ? "กำลังโหลด…" : hasLoaded ? "โหลดใหม่" : "โหลดข้อมูล"}
          </button>
        </div>

        {/* Range check / stale hint / loaded range */}
        {rangeError ? (
          <p role="alert" className="mt-2 text-[11px] font-medium text-red-600 dark:text-red-400">{rangeError}</p>
        ) : isStale && !loading ? (
          <p className="mt-2 text-[11px] font-medium text-amber-600 dark:text-amber-400">
            เปลี่ยนช่วงเดือนหรือคลังแล้ว กดโหลดใหม่เพื่อใช้ช่วงนี้ — ตัวเลขด้านล่างยังเป็นของ {fmtMonthTh(loadedRange!.start)}–{fmtMonthTh(loadedRange!.end)}
          </p>
        ) : loadedRange && !loading ? (
          <p className="mt-2 text-[11px] text-gray-400">
            ข้อมูลช่วง {fmtMonthTh(loadedRange.start)}–{fmtMonthTh(loadedRange.end)}
            {loadedRange.warehouses.length > 0 && <> · คลัง {loadedRange.warehouses.join(", ")}</>}
          </p>
        ) : null}

        {/* คลังสินค้า chips */}
        {(warehouseOptions.length > 0 || warehouseError) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-white/8 pt-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">คลังสินค้า</span>
            {warehouseError && (
              <span className="text-[11px] text-red-500 dark:text-red-400">โหลดรายชื่อคลังไม่สำเร็จ ลองเปลี่ยนเดือนหรือรีเฟรชหน้า</span>
            )}
            {warehouseOptions.map((wh) => {
              const active = selectedWarehouses.has(wh)
              return (
                <button
                  key={wh}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedWarehouses((prev) => {
                    const next = new Set(prev)
                    if (next.has(wh)) next.delete(wh); else next.add(wh)
                    return next
                  })}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900"
                      : "border-gray-200 dark:border-white/10 text-gray-500 dark:text-gray-400 hover:border-gray-400"
                  }`}
                >
                  {wh}
                </button>
              )
            })}
            {selectedWarehouses.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedWarehouses(new Set())}
                className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 underline"
              >
                ล้าง
              </button>
            )}
          </div>
        )}

        {/* Cost Group filter chips */}
        {showData && availableCostGroups.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-white/8 pt-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Cost Group</span>
            {availableCostGroups.map((cg) => {
              const active = selectedCostGroups.has(cg)
              return (
                <button
                  key={cg}
                  type="button"
                  aria-pressed={active}
                  onClick={() => { setTablePage(0); setSelectedCostGroups((prev) => {
                    const next = new Set(prev)
                    if (next.has(cg)) next.delete(cg); else next.add(cg)
                    return next
                  }) }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-400 dark:text-gray-900"
                      : "border-gray-200 dark:border-white/10 text-gray-500 dark:text-gray-400 hover:border-gray-400"
                  }`}
                >
                  {cg}
                </button>
              )
            })}
            {selectedCostGroups.size > 0 && (
              <button
                type="button"
                onClick={() => { setSelectedCostGroups(new Set()); setTablePage(0) }}
                className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 underline"
              >
                ล้าง
              </button>
            )}
          </div>
        )}

        {/* KPI summary row */}
        {showData && (
          <div className="mt-3 flex flex-wrap gap-4 border-t border-gray-100 dark:border-white/8 pt-3">
            <div className="text-xs text-gray-500">
              <span className="font-semibold text-gray-900 dark:text-white">{totalPlates.toLocaleString()}</span> คัน
            </div>
            <div className="text-xs text-gray-500">
              <span className="font-semibold text-gray-900 dark:text-white">{totalRecords.toLocaleString()}</span> รายการ
            </div>
            <div className="text-xs text-gray-500">
              ค่าซ่อมรวม <span className="font-semibold text-gray-900 dark:text-white">{formatNumber(totalCost)}</span> ฿
            </div>
          </div>
        )}
      </div>

      {/* Error */}
      {error && !loading && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-600 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadDetail}
            disabled={!!rangeError}
            className="rounded-lg border border-red-300 dark:border-red-800 px-3 py-1 font-semibold hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-40 transition"
          >
            ลองอีกครั้ง
          </button>
        </div>
      )}

      {/* 4 summary cards */}
      {showData && cgFilteredData.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* อู่ใน total cost */}
          <div className="rounded-2xl border border-sky-100 dark:border-sky-900/40 bg-sky-50 dark:bg-sky-950/20 p-5">
            <div className="flex items-center gap-2 mb-3">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${NAI_BADGE}`}>อู่ใน</span>
              <span className="text-[11px] text-gray-400">{avgStats.naiCount} คัน</span>
            </div>
            <p className="text-[10px] text-gray-400 mb-1">ค่าซ่อมรวม</p>
            <p className="text-xl font-bold text-sky-700 dark:text-sky-400">
              {avgStats.naiTotal > 0
                ? avgStats.naiTotal >= 1_000_000
                  ? (avgStats.naiTotal / 1_000_000).toFixed(2) + "M"
                  : avgStats.naiTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : "—"}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">บาท (ทั้งช่วง)</p>
          </div>

          {/* อู่นอก total cost */}
          <div className="rounded-2xl border border-orange-100 dark:border-orange-900/40 bg-orange-50 dark:bg-orange-950/20 p-5">
            <div className="flex items-center gap-2 mb-3">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${NOK_BADGE}`}>อู่นอก</span>
              <span className="text-[11px] text-gray-400">{avgStats.nokCount} คัน</span>
            </div>
            <p className="text-[10px] text-gray-400 mb-1">ค่าซ่อมรวม</p>
            <p className="text-xl font-bold text-orange-700 dark:text-orange-400">
              {avgStats.nokTotal > 0
                ? avgStats.nokTotal >= 1_000_000
                  ? (avgStats.nokTotal / 1_000_000).toFixed(2) + "M"
                  : avgStats.nokTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : "—"}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">บาท (ทั้งช่วง)</p>
          </div>

          {/* อู่ใน avg/plate */}
          <div className="rounded-2xl border border-sky-100 dark:border-sky-900/40 bg-white dark:bg-[#1a1d27] p-5">
            <div className="flex items-center gap-2 mb-3">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${NAI_BADGE}`}>อู่ใน</span>
              <span className="text-[11px] text-gray-400">เฉลี่ย / คัน</span>
            </div>
            <p className="text-[10px] text-gray-400 mb-1">ค่าซ่อมเฉลี่ย / คัน</p>
            <p className="text-xl font-bold text-sky-700 dark:text-sky-400">
              {avgStats.naiAvg > 0
                ? avgStats.naiAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : "—"}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">บาท / คัน (ทั้งช่วง)</p>
          </div>

          {/* อู่นอก avg/plate */}
          <div className="rounded-2xl border border-orange-100 dark:border-orange-900/40 bg-white dark:bg-[#1a1d27] p-5">
            <div className="flex items-center gap-2 mb-3">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${NOK_BADGE}`}>อู่นอก</span>
              <span className="text-[11px] text-gray-400">เฉลี่ย / คัน</span>
            </div>
            <p className="text-[10px] text-gray-400 mb-1">ค่าซ่อมเฉลี่ย / คัน</p>
            <p className="text-xl font-bold text-orange-700 dark:text-orange-400">
              {avgStats.nokAvg > 0
                ? avgStats.nokAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : "—"}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">บาท / คัน (ทั้งช่วง)</p>
          </div>
        </div>
      )}

      {/* Bar chart: อู่ใน vs อู่นอก by month */}
      {showData && chartData.length > 0 && (
        <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1d27] p-5">
          <p className="mb-4 text-xs font-semibold text-gray-700 dark:text-gray-300">
            ค่าซ่อม อู่ใน vs อู่นอก รายเดือน
          </p>
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={chartData} barCategoryGap="30%" barGap={4}
              margin={{ top: 20, right: 48, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
              <XAxis
                dataKey="month"
                interval={0}
                tickFormatter={(m) => fmtMonthTh(String(m))}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                axisLine={false}
                tickLine={false}
              />
              {/* Left Y: cost */}
              <YAxis
                yAxisId="cost"
                orientation="left"
                tickFormatter={(v) => {
                  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`
                  if (v >= 1_000)     return `${(v / 1_000).toFixed(0)}K`
                  return String(Math.round(v))
                }}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              {/* Right Y: plate count */}
              <YAxis
                yAxisId="plates"
                orientation="right"
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "#a78bfa" }}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <Tooltip
                formatter={(value, name) => {
                  if (name === "naiPlates") return [value + " คัน", "อู่ใน จำนวนคัน"]
                  if (name === "nokPlates") return [value + " คัน", "อู่นอก จำนวนคัน"]
                  const fmt = (v: number) => Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " ฿"
                  return [fmt(Number(value)), name === "auNai" ? "อู่ใน ค่าซ่อม" : "อู่นอก ค่าซ่อม"]
                }}
                labelFormatter={(m) => fmtMonthTh(String(m))}
                // Dark tooltip reads fine on both light and dark cards
                labelStyle={{ fontWeight: 600, fontSize: 12, color: "#f9fafb" }}
                contentStyle={{ borderRadius: 12, fontSize: 12, border: "1px solid rgba(255,255,255,0.1)", backgroundColor: "#1f2937", color: "#f9fafb" }}
              />
              <Legend
                formatter={(value) => {
                  const map: Record<string, string> = {
                    auNai: "อู่ใน ค่าซ่อม", auNok: "อู่นอก ค่าซ่อม",
                    naiPlates: "อู่ใน จำนวนคัน", nokPlates: "อู่นอก จำนวนคัน",
                  }
                  return <span style={{ fontSize: 11, color: "#6b7280" }}>{map[value] ?? value}</span>
                }}
              />
              <Bar yAxisId="cost" dataKey="auNai" name="auNai" fill="#0ea5e9" radius={[4, 4, 0, 0]}>
                <LabelList
                  dataKey="auNai"
                  position="top"
                  style={{ fontSize: 10, fill: "#0284c7", fontWeight: 600 }}
                  formatter={fmtChartValue}
                />
              </Bar>
              <Bar yAxisId="cost" dataKey="auNok" name="auNok" fill="#f97316" radius={[4, 4, 0, 0]}>
                <LabelList
                  dataKey="auNok"
                  position="top"
                  style={{ fontSize: 10, fill: "#ea580c", fontWeight: 600 }}
                  formatter={fmtChartValue}
                />
              </Bar>
              <Line
                yAxisId="plates"
                dataKey="naiPlates"
                name="naiPlates"
                type="monotone"
                stroke="#0ea5e9"
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={{ r: 3, fill: "#0ea5e9", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              >
                <LabelList dataKey="naiPlates" position="top" offset={8} style={{ fontSize: 9, fill: "#0284c7", fontWeight: 600 }} formatter={(v) => (Number(v) > 0 ? `${v} คัน` : "")} />
              </Line>
              <Line
                yAxisId="plates"
                dataKey="nokPlates"
                name="nokPlates"
                type="monotone"
                stroke="#f97316"
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={{ r: 3, fill: "#f97316", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              >
                <LabelList dataKey="nokPlates" position="bottom" offset={8} style={{ fontSize: 9, fill: "#ea580c", fontWeight: 600 }} formatter={(v) => (Number(v) > 0 ? `${v} คัน` : "")} />
              </Line>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Pivot table: Cost Group → กลุ่มสินค้า × month — split อู่ใน | อู่นอก */}
      {showData && pivotTree.length > 0 && (() => {
        const fmtCost = (v: number) => {
          if (v <= 0) return null
          if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + "M"
          return v.toLocaleString(undefined, { maximumFractionDigits: 0 })
        }
        const fmtAvg = (cost: number, rec: number) => {
          if (rec <= 0) return null
          const a = cost / rec
          if (a >= 1_000_000) return (a / 1_000_000).toFixed(2) + "M"
          if (a >= 1_000) return (a / 1_000).toFixed(1) + "K"
          return a.toLocaleString(undefined, { maximumFractionDigits: 0 })
        }

        const CostCell = ({ e, color }: { e: PivotEntry; color: "sky" | "orange" | "gray" }) => {
          const cost = fmtCost(e.cost)
          const avg  = fmtAvg(e.cost, e.records)
          if (!cost) return <span className="text-gray-300 dark:text-gray-600">—</span>
          return (
            <span className="flex flex-col items-end gap-0.5">
              <span className={`font-semibold tabular-nums ${color === "sky" ? "text-sky-700 dark:text-sky-400" : color === "orange" ? "text-orange-700 dark:text-orange-400" : "text-gray-800 dark:text-gray-100"}`}>
                {cost}
              </span>
              <span className="text-[9px] tabular-nums text-gray-400 dark:text-gray-500">
                {e.records} · {avg}
              </span>
            </span>
          )
        }

        // Which sides to show per month column
        const isSplit = pivotMode === "split"
        const pivotSides: ("nai" | "nok" | "sum")[] =
          pivotMode === "split" ? ["nai", "nok"] : pivotMode === "nai" ? ["nai"] : pivotMode === "nok" ? ["nok"] : ["sum"]
        const sideEntry = (c: PivotCell, side: "nai" | "nok" | "sum"): PivotEntry =>
          side === "sum" ? { cost: c.nai.cost + c.nok.cost, records: c.nai.records + c.nok.records } : c[side]
        const PivotCells = ({ c, py, total }: { c: PivotCell; py: string; total?: boolean }) => (
          <>
            {pivotSides.map((side, i) => (
              <td key={side} className={`${py} px-3 whitespace-nowrap ${i === 0 ? `border-l ${total ? "border-gray-200 dark:border-white/10" : "border-gray-100 dark:border-white/5"}` : ""}`}>
                <CostCell e={sideEntry(c, side)} color={side === "nai" ? "sky" : side === "nok" ? "orange" : "gray"} />
              </td>
            ))}
          </>
        )

        const grandNai = pivotTree.reduce((s, n) => ({ cost: s.cost + n.subtotal.nai.cost, records: s.records + n.subtotal.nai.records }), { cost: 0, records: 0 })
        const grandNok = pivotTree.reduce((s, n) => ({ cost: s.cost + n.subtotal.nok.cost, records: s.records + n.subtotal.nok.records }), { cost: 0, records: 0 })

        return (
          <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1d27] p-5">
            <div className="mb-3 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  ค่าซ่อมรวม จำแนกตาม กลุ่มสินค้า × เดือน
                </p>
                <button
                  type="button"
                  onClick={() => setShowPivotInfo(v => !v)}
                  aria-label="วิธีอ่านตาราง"
                  aria-expanded={showPivotInfo}
                  className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold border transition ${
                    showPivotInfo
                      ? "bg-gray-900 border-gray-900 text-white dark:bg-white dark:border-white dark:text-gray-900"
                      : "border-gray-300 dark:border-white/20 text-gray-400 hover:border-gray-500 dark:hover:border-white/40 hover:text-gray-600"
                  }`}
                >
                  i
                </button>
              </div>
              {showPivotInfo && (
                <div className="rounded-xl border border-gray-100 dark:border-white/8 bg-gray-50 dark:bg-white/[0.03] px-4 py-3 text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed space-y-1.5">
                  <p className="font-semibold text-gray-700 dark:text-gray-300 text-xs">วิธีอ่านตารางนี้</p>
                  <p>• แถวหลัก = <span className="font-semibold">Cost Group</span> (คลิกเพื่อดู/ซ่อน กลุ่มสินค้า ย่อย)</p>
                  <p>• แถวย่อย = <span className="font-semibold">กลุ่มสินค้า</span> ภายใน Cost Group นั้น</p>
                  <p>• แต่ละคอลัมน์ = เดือน ปุ่มด้านบนตารางเลือกดู รวม / แยก <span className="font-semibold text-sky-600">อู่ใน</span> และ <span className="font-semibold text-orange-500">อู่นอก</span> / ฝั่งเดียว</p>
                  <p>• ในแต่ละเซลล์มี 2 บรรทัด:</p>
                  <p className="pl-3">— บรรทัดบน: <span className="font-semibold">ค่าซ่อมรวม</span> (฿)</p>
                  <p className="pl-3">— บรรทัดล่าง: <span className="font-semibold">จำนวนรายการ (qty)</span> · <span className="font-semibold">ค่าเฉลี่ยต่อรายการ (avg)</span></p>
                  <p>• <span className="font-semibold">อู่ใน</span> = ใบเบิกที่ไม่มีรายการ &quot;ค่าแรง&quot; → ซ่อมภายในองค์กร</p>
                  <p>• <span className="font-semibold">อู่นอก</span> = ใบเบิกที่มีรายการ &quot;ค่าแรง&quot; → ซ่อมโดยอู่ภายนอก</p>
                  <p>• คอลัมน์ <span className="font-semibold">รวม</span> = ผลรวมทุกเดือนในช่วงที่เลือก</p>
                  <p>• แถว <span className="font-semibold">รวม</span> (footer) = ผลรวมทุก Cost Group ในแต่ละเดือน</p>
                </div>
              )}
              <AiSectionQuestions questions={[
                "กลุ่มสินค้าไหนมีค่าใช้จ่ายสูงสุดและแนวโน้มเป็นอย่างไร?",
                "เดือนไหนมีต้นทุนสูงผิดปกติ?",
                "สัดส่วนอู่ในต่ออู่นอกในแต่ละกลุ่มสินค้าเป็นอย่างไร?",
              ]} />
              {/* Per-cost-group breakdown — collapsible */}
              {pivotTree.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showPivotBreakdown}
                  onClick={() => setShowPivotBreakdown(v => !v)}
                  className="mt-2 flex items-center gap-1.5 text-[11px] text-indigo-500 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                >
                  <svg className={`w-3 h-3 transition-transform ${showPivotBreakdown ? "rotate-90" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                  {showPivotBreakdown ? "ซ่อนรายละเอียดตาม Cost Group" : "ดูรายละเอียดตาม Cost Group"}
                </button>
              )}
              {showPivotBreakdown && (() => {
                if (!pivotTree.length) return null
                const fmtM = (n: number) =>
                  n >= 1_000_000 ? (n/1_000_000).toFixed(2)+"M"
                  : n >= 1_000   ? (n/1_000).toFixed(1)+"K"
                  : n.toFixed(0)
                const gNai   = pivotTree.reduce((s, n) => s + n.subtotal.nai.cost, 0)
                const gNok   = pivotTree.reduce((s, n) => s + n.subtotal.nok.cost, 0)
                const gTotal = gNai + gNok

                // color map per CG prefix
                const cgColor = (cg: string): { bg: string; border: string; badge: string; text: string; bar: string } => {
                  if (cg.startsWith("CM")) return { bg:"bg-red-50 dark:bg-red-950/20", border:"border-red-100 dark:border-red-800/30", badge:"bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400", text:"text-red-700 dark:text-red-300", bar:"bg-red-400" }
                  if (cg.startsWith("PM")) return { bg:"bg-green-50 dark:bg-green-950/20", border:"border-green-100 dark:border-green-800/30", badge:"bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400", text:"text-green-700 dark:text-green-300", bar:"bg-green-400" }
                  if (cg.startsWith("T")) return  { bg:"bg-slate-50 dark:bg-slate-900/20", border:"border-slate-100 dark:border-slate-700/30", badge:"bg-slate-100 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400", text:"text-slate-700 dark:text-slate-300", bar:"bg-slate-400" }
                  if (cg.startsWith("AC")) return { bg:"bg-orange-50 dark:bg-orange-950/20", border:"border-orange-100 dark:border-orange-800/30", badge:"bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400", text:"text-orange-700 dark:text-orange-300", bar:"bg-orange-400" }
                  return { bg:"bg-gray-50 dark:bg-white/[0.03]", border:"border-gray-100 dark:border-white/8", badge:"bg-gray-100 dark:bg-white/8 text-gray-600 dark:text-gray-400", text:"text-gray-700 dark:text-gray-300", bar:"bg-gray-400" }
                }

                return (
                  <div className="mt-3 space-y-2">
                    {/* Grand total row */}
                    <div className="flex items-center gap-3 px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-[11px]">
                      <span className="w-28 font-bold text-gray-700 dark:text-gray-200 shrink-0">รวมทั้งหมด</span>
                      <span className="w-20 text-right font-bold text-gray-900 dark:text-white tabular-nums">{fmtM(gTotal)}</span>
                      <div className="flex-1 flex gap-1 items-center">
                        <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden flex">
                          <div className="h-full bg-sky-400" style={{ width: gTotal > 0 ? `${(gNai/gTotal*100).toFixed(0)}%` : "0%" }} />
                          <div className="h-full bg-orange-400" style={{ width: gTotal > 0 ? `${(gNok/gTotal*100).toFixed(0)}%` : "0%" }} />
                        </div>
                        <span className="text-sky-500 w-16 text-right tabular-nums">{fmtM(gNai)} <span className="text-[9px] text-sky-400">({gTotal>0?(gNai/gTotal*100).toFixed(0):0}%)</span></span>
                        <span className="text-orange-500 w-16 text-right tabular-nums">{fmtM(gNok)} <span className="text-[9px] text-orange-400">({gTotal>0?(gNok/gTotal*100).toFixed(0):0}%)</span></span>
                      </div>
                    </div>

                    {/* Per-CG rows */}
                    {pivotTree.map((cgNode) => {
                      const nai    = cgNode.subtotal.nai.cost
                      const nok    = cgNode.subtotal.nok.cost
                      const total  = nai + nok
                      const pctOfGrand = gTotal > 0 ? (total / gTotal * 100) : 0
                      const naiPct = total > 0 ? (nai / total * 100) : 0
                      const nokPct = total > 0 ? (nok / total * 100) : 0
                      const c = cgColor(cgNode.cg)

                      // Peak month for this CG
                      const cgMonthMap = new Map<string, number>()
                      cgNode.groups.forEach(gn => {
                        gn.months.forEach((cell, m) => {
                          cgMonthMap.set(m, (cgMonthMap.get(m) ?? 0) + cell.nai.cost + cell.nok.cost)
                        })
                      })
                      let cgPeak = "", cgPeakCost = 0
                      cgMonthMap.forEach((v, m) => { if (v > cgPeakCost) { cgPeakCost = v; cgPeak = m } })

                      // MoM trend: last full month vs the month right before it.
                      // The current month is still running, so leave it out;
                      // skip the trend when the two months are not next to each other.
                      const sortedMonths = Array.from(cgMonthMap.entries())
                        .filter(([m]) => m < todayYM)
                        .sort((a, b) => a[0].localeCompare(b[0]))
                      let trendPct: number | null = null
                      let trendMonth = "", trendPrevMonth = ""
                      if (sortedMonths.length >= 2) {
                        const [lastM, last] = sortedMonths[sortedMonths.length - 1]
                        const [prevM, prev] = sortedMonths[sortedMonths.length - 2]
                        if (monthIndex(lastM) - monthIndex(prevM) === 1 && prev > 0) {
                          trendPct = (last - prev) / prev * 100
                          trendMonth = lastM; trendPrevMonth = prevM
                        }
                      }

                      // Top กลุ่มสินค้า (already sorted desc by cost)
                      const topSub = cgNode.groups[0]

                      return (
                        <div key={cgNode.cg} className={`rounded-xl border ${c.border} ${c.bg} px-3 py-2.5 text-[11px]`}>
                          <div className="flex items-start gap-3 flex-wrap">
                            {/* CG label + total */}
                            <div className="shrink-0 min-w-[140px]">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${c.badge}`}>
                                  {cgNode.cg.split(" ")[0]}
                                </span>
                                <span className={`text-[10px] font-semibold ${c.text}`}>
                                  {cgNode.cg.replace(/^[A-Z\-]+ - /, "")}
                                </span>
                              </div>
                              <div className="flex items-baseline gap-1.5">
                                <span className={`text-[15px] font-bold tabular-nums ${c.text}`}>{fmtM(total)}</span>
                                <span className="text-[10px] text-gray-400">{pctOfGrand.toFixed(0)}% ของทั้งหมด</span>
                              </div>
                            </div>

                            {/* อู่ใน / อู่นอก bar + numbers */}
                            <div className="flex-1 min-w-[160px]">
                              <div className="flex h-2 rounded-full overflow-hidden bg-gray-100 dark:bg-white/10 mb-1">
                                <div className="h-full bg-sky-400 transition-all" style={{ width: `${naiPct.toFixed(0)}%` }} />
                                <div className="h-full bg-orange-400 transition-all" style={{ width: `${nokPct.toFixed(0)}%` }} />
                              </div>
                              <div className="flex gap-3 text-[10px]">
                                <span className="text-sky-600 dark:text-sky-400 tabular-nums">
                                  อู่ใน {fmtM(nai)} <span className="text-sky-400">({naiPct.toFixed(0)}%)</span>
                                </span>
                                <span className="text-orange-600 dark:text-orange-400 tabular-nums">
                                  อู่นอก {fmtM(nok)} <span className="text-orange-400">({nokPct.toFixed(0)}%)</span>
                                </span>
                              </div>
                            </div>

                            {/* Right side: peak month + trend + top sub-group */}
                            <div className="shrink-0 text-right space-y-0.5">
                              {cgPeak && (
                                <div className="flex items-center gap-1.5 justify-end">
                                  <span className="text-[10px] text-gray-400">เดือนสูงสุด</span>
                                  <span className="font-semibold text-gray-700 dark:text-gray-300">{fmtMonthTh(cgPeak)}</span>
                                  <span className="text-[10px] text-gray-400 tabular-nums">{fmtM(cgPeakCost)}</span>
                                </div>
                              )}
                              {trendPct !== null && (
                                <div className={`text-[10px] font-semibold ${trendPct > 0 ? "text-red-500" : "text-green-500"}`}>
                                  {trendPct > 0 ? "↑" : "↓"} {Math.abs(trendPct).toFixed(1)}% {fmtMonthTh(trendMonth)} เทียบ {fmtMonthTh(trendPrevMonth)}
                                </div>
                              )}
                              {topSub && (
                                <div className="text-[10px] text-gray-400">
                                  มากสุด: <span className="text-gray-600 dark:text-gray-300">{topSub.g}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
            {/* Column mode: รวม fits 12 months on a laptop; แยก shows both sides */}
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span id="td-pivot-mode" className="text-[10px] text-gray-400">แสดง</span>
              <div role="group" aria-labelledby="td-pivot-mode" className="flex rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden text-[10px] font-semibold">
                {([["all", "รวม"], ["split", "แยก อู่ใน / อู่นอก"], ["nai", "อู่ใน"], ["nok", "อู่นอก"]] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={pivotMode === v}
                    onClick={() => setPivotMode(v)}
                    className={`px-2.5 py-1.5 border-r last:border-r-0 border-gray-200 dark:border-white/10 transition ${
                      pivotMode === v
                        ? v === "nok" ? "bg-orange-500 text-white"
                        : v === "nai" ? "bg-sky-500 text-white"
                        : "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                        : "bg-white dark:bg-transparent text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="text-right text-[11px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th rowSpan={isSplit ? 2 : 1} className={`${STICKY_COL} py-2 pr-5 text-left font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap align-bottom border-b border-gray-200 dark:border-white/10`}>
                      กลุ่มสินค้า
                    </th>
                    {pivotMonths.map((m) => (
                      <th key={m} colSpan={pivotSides.length} className={`py-1.5 ${isSplit ? "px-1 text-center" : "px-3 text-right"} font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap border-b ${isSplit ? "border-gray-100 dark:border-white/8" : "border-gray-200 dark:border-white/10"} border-l border-gray-100 dark:border-white/8`}>
                        {fmtMonthTh(m)}
                      </th>
                    ))}
                    <th colSpan={pivotSides.length} className={`py-1.5 ${isSplit ? "px-1 text-center" : "px-3 text-right"} font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap border-b border-gray-200 dark:border-white/10 border-l border-gray-200 dark:border-white/10`}>
                      รวม
                    </th>
                  </tr>
                  {isSplit && (
                    <tr>
                      {[...pivotMonths, "__total"].map((m) => (
                        <React.Fragment key={m}>
                          <th className={`py-1.5 px-3 text-center font-semibold text-sky-500 whitespace-nowrap border-b border-gray-200 dark:border-white/10 border-l ${m === "__total" ? "border-gray-200 dark:border-white/10" : "border-gray-100 dark:border-white/8"}`}>
                            อู่ใน
                          </th>
                          <th className="py-1.5 px-3 text-center font-semibold text-orange-500 whitespace-nowrap border-b border-gray-200 dark:border-white/10">
                            อู่นอก
                          </th>
                        </React.Fragment>
                      ))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {pivotTree.map((cgNode) => {
                    const isOpen = expandedPivotGroups.has(cgNode.cg)
                    const totalCols = (pivotMonths.length + 1) * pivotSides.length
                    const toggle = () => setExpandedPivotGroups(prev => {
                      const next = new Set(prev)
                      if (isOpen) next.delete(cgNode.cg); else next.add(cgNode.cg)
                      return next
                    })
                    return (
                      <React.Fragment key={cgNode.cg}>
                        {/* Cost Group header row */}
                        <tr
                          className="cursor-pointer bg-gray-100/80 dark:bg-white/[0.06] hover:bg-gray-100 dark:hover:bg-white/[0.09] transition-colors"
                          onClick={toggle}
                        >
                          <td className="py-2 pr-5 text-left font-bold text-gray-800 dark:text-gray-100 whitespace-nowrap" colSpan={totalCols + 1}>
                            {/* Click bubbles to the row; the button gives keyboard + screen-reader access */}
                            <button type="button" aria-expanded={isOpen} className="sticky left-2 inline-flex items-center text-left font-bold">
                              <span className="mr-2 text-[10px] text-gray-400" aria-hidden>{isOpen ? "▾" : "▸"}</span>
                              {cgNode.cg}
                            </button>
                          </td>
                        </tr>
                        {/* Cost Group subtotal row (always visible) */}
                        <tr className="bg-gray-50/60 dark:bg-white/[0.03] border-b border-gray-100 dark:border-white/8">
                          <td className={`${STICKY_COL} py-1.5 pr-5 pl-6 text-left text-[10px] text-gray-400 whitespace-nowrap italic`}>รวม</td>
                          {pivotMonths.map((m) => {
                            const c = cgNode.groups.reduce((acc, gn) => {
                              const mc = gn.months.get(m) ?? zeroPivot()
                              addEntry(acc, "nai", mc.nai.cost, mc.nai.records)
                              addEntry(acc, "nok", mc.nok.cost, mc.nok.records)
                              return acc
                            }, zeroPivot())
                            return <PivotCells key={m} c={c} py="py-1.5" />
                          })}
                          <PivotCells c={cgNode.subtotal} py="py-1.5" total />
                        </tr>
                        {/* กลุ่มสินค้า detail rows (collapsible) */}
                        {isOpen && cgNode.groups.map((gNode, gi) => (
                          <tr key={gNode.g} className={`border-b border-gray-50 dark:border-white/5 ${gi % 2 === 0 ? "" : "bg-gray-50/30 dark:bg-white/[0.01]"}`}>
                            <td className={`${STICKY_COL} py-2.5 pr-5 pl-8 text-left text-gray-600 dark:text-gray-300 whitespace-nowrap text-[11px]`}>
                              {gNode.g}
                            </td>
                            {pivotMonths.map((m) => (
                              <PivotCells key={m} c={gNode.months.get(m) ?? zeroPivot()} py="py-2.5" />
                            ))}
                            <PivotCells c={gNode.rowTotal} py="py-2.5" total />
                          </tr>
                        ))}
                      </React.Fragment>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 dark:border-white/12">
                    <td className={`${STICKY_COL} py-2.5 pr-5 text-left font-bold text-gray-700 dark:text-gray-200`}>รวม</td>
                    {pivotMonths.map((m) => (
                      <PivotCells key={m} c={pivotColTotal.get(m) ?? zeroPivot()} py="py-2.5" />
                    ))}
                    <PivotCells c={{ nai: grandNai, nok: grandNok }} py="py-2.5" total />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })()}

      {/* Compare table อู่ใน vs อู่นอก — grouped by กลุ่มสินค้า */}
      {showData && compareData.length > 0 && (() => {
        // apply compareFilter
        const visibleRows = compareData.filter((row) => {
          if (compareFilter === "nai-expensive") return row.diff < 0
          if (compareFilter === "nok-expensive") return row.diff > 0
          return true
        })

        // group by กลุ่มสินค้า
        const groupMap = new Map<string, CompareRow[]>()
        visibleRows.forEach((row) => {
          const g = row.กลุ่มสินค้า || "ไม่ระบุ"
          if (!groupMap.has(g)) groupMap.set(g, [])
          groupMap.get(g)!.push(row)
        })
        const groups = Array.from(groupMap.entries()).sort((a, b) => a[0].localeCompare(b[0], "th"))

        return (
          <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1d27] p-5">
            {/* Header */}
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">เปรียบเทียบรายการซ่อม — อู่ใน vs อู่นอก</p>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  {visibleRows.length} รายการ · จัดกลุ่มตาม กลุ่มสินค้า
                </p>
              </div>
              {/* แพงกว่า filter */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400">แพงกว่า</span>
                <div className="flex rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden text-[10px] font-semibold">
                  {([["all","ทั้งหมด"],["nok-expensive","อู่นอก"],["nai-expensive","อู่ใน"]] as const).map(([v, label]) => (
                    <button key={v} type="button" aria-pressed={compareFilter === v} onClick={() => setCompareFilter(v)}
                      className={`px-2.5 py-1.5 border-r last:border-r-0 border-gray-200 dark:border-white/10 transition ${
                        compareFilter === v
                          ? v === "nok-expensive" ? "bg-orange-500 text-white"
                          : v === "nai-expensive" ? "bg-sky-500 text-white"
                          : "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                          : "bg-white dark:bg-transparent text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                      }`}>{label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Explanation (collapsible) */}
            <div className="mb-4">
              <button
                type="button"
                aria-expanded={showExplanation}
                onClick={() => setShowExplanation((v) => !v)}
                className="flex items-center gap-1.5 text-[10px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition"
              >
                <span aria-hidden className="flex h-4 w-4 items-center justify-center rounded-full border border-gray-300 dark:border-white/20 text-[9px] font-bold">i</span>
                {showExplanation ? "ซ่อนคำอธิบาย" : "วิธีอ่านตารางนี้"}
              </button>
              {showExplanation && (
                <div className="mt-2 rounded-xl bg-gray-50 dark:bg-white/4 border border-gray-100 dark:border-white/8 p-4 text-[11px] text-gray-500 dark:text-gray-400 space-y-2">
                  <p className="font-semibold text-gray-700 dark:text-gray-200 text-xs">วิธีการทำงานของตาราง</p>
                  <div className="space-y-1.5">
                    <p><span className="font-medium text-sky-600">🔵 อู่ใน</span> = transaction ที่ <strong>ไม่มี</strong> รายการ &quot;ค่าแรง&quot; ในใบเบิก — หมายถึงซ่อมภายในโดยช่างของบริษัท</p>
                    <p><span className="font-medium text-orange-600">🟠 อู่นอก</span> = transaction ที่ <strong>มี</strong> รายการ &quot;ค่าแรง&quot; อยู่ — หมายถึงส่งออกไปซ่อมอู่ภายนอก</p>
                    <p><span className="font-medium text-gray-700 dark:text-gray-300">avg / record</span> = ค่าใช้จ่ายรวมของรายการนั้น ÷ จำนวนครั้งที่เบิก (records) — ใช้เปรียบเทียบราคาต่อหน่วยการทำงาน</p>
                    <p><span className="font-medium text-gray-700 dark:text-gray-300">ค่าแรง ถูกตัดออก</span> จากการคำนวณทั้งสองฝั่ง เพื่อเปรียบเทียบเฉพาะค่าอะไหล่/วัสดุ</p>
                    <p><span className="font-medium text-gray-700 dark:text-gray-300">แสดงเฉพาะ</span> รายการที่ปรากฏใน <strong>ทั้งสองฝั่ง</strong> เพื่อให้เปรียบเทียบได้ตรงกัน</p>
                    <p><span className="text-red-500 font-medium">สีแดง</span> = อู่นอกแพงกว่าอู่ใน &nbsp;|&nbsp; <span className="text-emerald-500 font-medium">สีเขียว</span> = อู่นอกถูกกว่าอู่ใน</p>
                  </div>
                </div>
              )}
              <AiSectionQuestions questions={[
                "รายการซ่อมอะไรที่อู่นอกแพงกว่าอู่ในมากที่สุด?",
                "ควรย้ายรายการซ่อมใดมาทำที่อู่ใน เพื่อประหยัดต้นทุน?",
                "รายการซ่อมที่อู่นอกถูกกว่า มีเหตุผลอะไร?",
              ]} />
              {/* Per-กลุ่มสินค้า compare breakdown — collapsible */}
              {compareData.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showCompareBreakdown}
                  onClick={() => setShowCompareBreakdown(v => !v)}
                  className="mt-2 flex items-center gap-1.5 text-[11px] text-indigo-500 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                >
                  <svg className={`w-3 h-3 transition-transform ${showCompareBreakdown ? "rotate-90" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                  {showCompareBreakdown ? "ซ่อนรายละเอียดตาม กลุ่มสินค้า + ศักยภาพในการประหยัด" : "ดูรายละเอียดตาม กลุ่มสินค้า + ศักยภาพในการประหยัด"}
                </button>
              )}
              {showCompareBreakdown && (() => {
                if (!compareData.length) return null
                const fmtK = (n: number) =>
                  n >= 1_000_000 ? (n/1_000_000).toFixed(2)+"M"
                  : n >= 1_000   ? (n/1_000).toFixed(1)+"K"
                  : n.toFixed(0)

                // Balance ratio: how comparable the usage counts are (1.0 = identical, 0 = one side missing)
                const balanceRatio = (r: typeof compareData[0]) => {
                  const mn = Math.min(r.naiRecords, r.nokRecords)
                  const mx = Math.max(r.naiRecords, r.nokRecords)
                  return mx > 0 ? mn / mx : 0
                }
                // "comparable" = both sides have at least 2 records AND ratio >= 0.25 (within 4x)
                const isComparable = (r: typeof compareData[0]) =>
                  r.naiRecords >= 2 && r.nokRecords >= 2 && balanceRatio(r) >= 0.25

                // Group by กลุ่มสินค้า
                const groupMap = new Map<string, typeof compareData>()
                compareData.forEach(r => {
                  const g = r.กลุ่มสินค้า || "ไม่ระบุ"
                  if (!groupMap.has(g)) groupMap.set(g, [])
                  groupMap.get(g)!.push(r)
                })

                const groups = Array.from(groupMap.entries()).map(([g, rows]) => {
                  // Comparable items only — sorted by price diff desc for nok-pricier, asc for nai-pricier
                  const compNokPricier = rows.filter(r => r.diff > 0 && isComparable(r))
                    .sort((a, b) => b.diff - a.diff)
                  const compNaiPricier = rows.filter(r => r.diff < 0 && isComparable(r))
                    .sort((a, b) => a.diff - b.diff)
                  // All nok-pricier (for context count)
                  const allNokPricier = rows.filter(r => r.diff > 0)
                  const allNaiPricier = rows.filter(r => r.diff < 0)
                  // Savings only from comparable items
                  const comparableSaving = compNokPricier.reduce((s, r) => s + r.diff * r.nokRecords, 0)
                  return { g, rows, compNokPricier, compNaiPricier, allNokPricier, allNaiPricier, comparableSaving }
                }).filter(g => g.compNokPricier.length > 0 || g.compNaiPricier.length > 0)
                  .sort((a, b) => b.comparableSaving - a.comparableSaving)

                const totalComparableSaving = groups.reduce((s, g) => s + g.comparableSaving, 0)
                const totalComparableItems  = groups.reduce((s, g) => s + g.compNokPricier.length, 0)

                return (
                  <div className="mt-3 space-y-2">
                    {/* Summary header */}
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/30 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2.5 text-[11px]">
                      <div className="flex items-start gap-3">
                        <div className="flex-1">
                          <p className="font-semibold text-emerald-800 dark:text-emerald-300 mb-0.5">
                            ศักยภาพในการประหยัด — เฉพาะรายการที่สัดส่วนการใช้งานใกล้เคียงกัน
                          </p>
                          <p className="text-emerald-600 dark:text-emerald-400">
                            {totalComparableItems} รายการเปรียบเทียบได้ · ถ้าโอนมาซ่อมอู่ใน ราคาเดียวกัน
                          </p>
                        </div>
                        <span className="shrink-0 font-bold text-emerald-700 dark:text-emerald-300 tabular-nums text-[16px]">
                          {fmtK(totalComparableSaving)}
                        </span>
                      </div>
                    </div>

                    {/* Per-group cards */}
                    {groups.map(({ g, rows, compNokPricier, compNaiPricier, allNokPricier, comparableSaving }) => (
                      <div key={g} className="rounded-xl border border-gray-100 dark:border-white/8 bg-white dark:bg-white/[0.02] px-3 py-2.5 text-[11px]">
                        {/* Group header */}
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                          <span className="font-semibold text-gray-800 dark:text-gray-200">{g}</span>
                          <span className="text-gray-400 text-[10px]">{rows.length} รายการทั้งหมด</span>
                          {compNokPricier.length > 0 && (
                            <span className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400">
                              เปรียบได้ {compNokPricier.length} / {allNokPricier.length} แพงกว่า
                            </span>
                          )}
                          {compNaiPricier.length > 0 && (
                            <span className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400">
                              เปรียบได้ {compNaiPricier.length} ถูกกว่า
                            </span>
                          )}
                          {comparableSaving > 0 && (
                            <span className="ml-auto font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              ประหยัด {fmtK(comparableSaving)}
                            </span>
                          )}
                        </div>

                        {/* Comparable nok-pricier rows */}
                        {compNokPricier.slice(0, 4).map((r, i) => {
                          const bal = balanceRatio(r)
                          return (
                            <div key={i} className="flex items-center gap-2 py-1.5 border-t border-gray-50 dark:border-white/5">
                              <span className="w-3 h-3 shrink-0 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center text-[8px] font-bold text-orange-500">{i+1}</span>
                              <span className="flex-1 text-gray-700 dark:text-gray-300 truncate">{r.ชื่อสินค้า || r.รหัสสินค้า}</span>
                              {/* Usage balance indicator */}
                              <span className="text-[9px] text-gray-400 tabular-nums whitespace-nowrap">
                                {r.naiRecords}ใน/{r.nokRecords}นอก
                              </span>
                              <span className={`text-[9px] font-semibold rounded px-1 py-0.5 whitespace-nowrap ${
                                bal >= 0.7 ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
                                : bal >= 0.4 ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-500"
                                : "bg-gray-100 dark:bg-white/8 text-gray-400"
                              }`}>
                                {(bal * 100).toFixed(0)}%
                              </span>
                              <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400 tabular-nums">{fmtK(r.naiAvg)}</span>
                              <span className="text-gray-300 dark:text-gray-600">→</span>
                              <span className="font-mono text-[10px] text-orange-600 dark:text-orange-400 tabular-nums">{fmtK(r.nokAvg)}</span>
                              <span className="font-bold text-orange-500 w-12 text-right tabular-nums">+{r.diffPct.toFixed(0)}%</span>
                            </div>
                          )
                        })}

                        {/* Comparable nai-pricier (อู่นอกถูกกว่า) */}
                        {compNaiPricier.slice(0, 2).map((r, i) => {
                          const bal = balanceRatio(r)
                          return (
                            <div key={i} className="flex items-center gap-2 py-1.5 border-t border-gray-50 dark:border-white/5">
                              <span className="w-3 h-3 shrink-0 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center text-[8px] font-bold text-green-500">✓</span>
                              <span className="flex-1 text-gray-500 dark:text-gray-400 truncate">{r.ชื่อสินค้า || r.รหัสสินค้า}</span>
                              <span className="text-[9px] text-gray-400 tabular-nums whitespace-nowrap">
                                {r.naiRecords}ใน/{r.nokRecords}นอก
                              </span>
                              <span className={`text-[9px] font-semibold rounded px-1 py-0.5 whitespace-nowrap ${
                                bal >= 0.7 ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
                                : "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-500"
                              }`}>
                                {(bal * 100).toFixed(0)}%
                              </span>
                              <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400 tabular-nums">{fmtK(r.naiAvg)}</span>
                              <span className="text-gray-300 dark:text-gray-600">→</span>
                              <span className="font-mono text-[10px] text-green-600 dark:text-green-400 tabular-nums">{fmtK(r.nokAvg)}</span>
                              <span className="font-bold text-green-500 w-12 text-right tabular-nums">{r.diffPct.toFixed(0)}%</span>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-white/8 text-gray-400 font-medium">
                    <th className="py-1.5 text-left">ชื่อสินค้า</th>
                    <th className="py-1.5 text-left w-24 font-mono">รหัสสินค้า</th>
                    <th className="py-1.5 text-right w-28">
                      <span className="inline-flex items-center justify-end gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-400 inline-block" />อู่ใน เฉลี่ย
                      </span>
                    </th>
                    <th className="py-1.5 text-right w-10 text-gray-300 dark:text-gray-500">ครั้ง</th>
                    <th className="py-1.5 text-right w-28">
                      <span className="inline-flex items-center justify-end gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-orange-400 inline-block" />อู่นอก เฉลี่ย
                      </span>
                    </th>
                    <th className="py-1.5 text-right w-10 text-gray-300 dark:text-gray-500">ครั้ง</th>
                    <th className="py-1.5 text-right w-28">ส่วนต่าง</th>
                    <th className="py-1.5 text-right w-16">%</th>
                    <th className="py-1.5 text-center w-20">แพงกว่า</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map(([group, rows]) => {
                    const open = expandedCompareGroups.has(group)
                    const groupNaiAvg = rows.reduce((s, r) => s + r.naiAvg, 0) / rows.length
                    const groupNokAvg = rows.reduce((s, r) => s + r.nokAvg, 0) / rows.length
                    const groupDiff   = groupNokAvg - groupNaiAvg
                    const groupPct    = groupNaiAvg > 0 ? (groupDiff / groupNaiAvg) * 100 : 0
                    const gPricier    = groupDiff > 0
                    const gCheaper    = groupDiff < 0
                    return (
                      <React.Fragment key={group}>
                        {/* Group header row */}
                        <tr
                          onClick={() => setExpandedCompareGroups((prev) => {
                            const next = new Set(prev)
                            if (next.has(group)) next.delete(group); else next.add(group)
                            return next
                          })}
                          className="cursor-pointer select-none bg-gray-100 dark:bg-white/6 hover:bg-gray-200 dark:hover:bg-white/10 transition"
                        >
                          <td colSpan={2} className="py-2 pl-2">
                            {/* Click bubbles to the row; the button gives keyboard + screen-reader access */}
                            <button type="button" aria-expanded={open} className="inline-flex items-center text-left">
                              <span className="mr-2 text-[10px] text-gray-400" aria-hidden>{open ? "▼" : "▶"}</span>
                              <span className="font-semibold text-gray-800 dark:text-gray-200">{group}</span>
                            </button>
                            <span className="ml-2 text-[10px] text-gray-400">{rows.length} รายการ</span>
                          </td>
                          <td className="py-2 text-right font-medium text-sky-600 dark:text-sky-400">
                            {groupNaiAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </td>
                          <td />
                          <td className="py-2 text-right font-medium text-orange-600 dark:text-orange-400">
                            {groupNokAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </td>
                          <td />
                          <td className={`py-2 text-right font-semibold ${gPricier ? "text-red-500" : gCheaper ? "text-emerald-500" : "text-gray-400"}`}>
                            {groupDiff > 0 ? "+" : ""}{groupDiff.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </td>
                          <td className="py-2 text-right">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              gPricier ? "bg-red-50 dark:bg-red-950/30 text-red-500" :
                              gCheaper ? "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600" :
                              "bg-gray-50 dark:bg-white/5 text-gray-400"
                            }`}>
                              {groupDiff > 0 ? "+" : ""}{groupPct.toFixed(1)}%
                            </span>
                          </td>
                          <td className="py-2 text-center">
                            {groupDiff !== 0 && (
                              <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                gPricier ? NOK_BADGE : NAI_BADGE
                              }`}>
                                {gPricier ? "อู่นอก" : "อู่ใน"}
                              </span>
                            )}
                          </td>
                        </tr>

                        {/* Item rows */}
                        {open && rows.map((row) => {
                          const cheaper = row.diff < 0
                          const pricier = row.diff > 0
                          return (
                            <tr key={row.key} className="border-b border-gray-50 dark:border-white/4 hover:bg-gray-50 dark:hover:bg-white/3 transition">
                              <td className="py-1.5 pl-7 font-medium text-gray-700 dark:text-gray-200">{row.ชื่อสินค้า || "—"}</td>
                              <td className="py-1.5 font-mono text-[10px] text-gray-400">{row.รหัสสินค้า || "—"}</td>
                              <td className="py-1.5 text-right text-sky-700 dark:text-sky-400">
                                {row.naiAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                              </td>
                              <td className="py-1.5 text-right text-gray-400 dark:text-gray-500">{row.naiRecords}</td>
                              <td className="py-1.5 text-right text-orange-700 dark:text-orange-400">
                                {row.nokAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                              </td>
                              <td className="py-1.5 text-right text-gray-400 dark:text-gray-500">{row.nokRecords}</td>
                              <td className={`py-1.5 text-right font-semibold ${pricier ? "text-red-500" : cheaper ? "text-emerald-500" : "text-gray-400"}`}>
                                {row.diff > 0 ? "+" : ""}{row.diff.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                              </td>
                              <td className="py-1.5 text-right">
                                <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${
                                  pricier  ? "bg-red-50 dark:bg-red-950/30 text-red-500" :
                                  cheaper  ? "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600" :
                                  "bg-gray-50 dark:bg-white/5 text-gray-400"
                                }`}>
                                  {row.diff > 0 ? "+" : ""}{row.diffPct.toFixed(1)}%
                                </span>
                              </td>
                              <td className="py-1.5 text-center">
                                {row.diff !== 0 && (
                                  <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                    pricier ? NOK_BADGE : NAI_BADGE
                                  }`}>
                                    {pricier ? "อู่นอก" : "อู่ใน"}
                                  </span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[10px] text-gray-400">
              ส่วนต่าง = อู่นอก เฉลี่ย − อู่ใน เฉลี่ย · <span className="text-red-400">สีแดง</span> = อู่นอกแพงกว่า · <span className="text-emerald-500">สีเขียว</span> = อู่นอกถูกกว่า
            </p>
          </div>
        )
      })()}

      {/* Table */}
      {!error && (
      <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1d27] p-5">
        {!hasLoaded && !loading ? (
          <p className="py-12 text-center text-xs text-gray-400">
            เลือกช่วงเดือนแล้วกด &quot;โหลดข้อมูล&quot;
          </p>
        ) : loading ? (
          <p className="py-12 text-center text-xs text-gray-400">กำลังโหลด…</p>
        ) : flat.length === 0 ? (
          <p className="py-12 text-center text-xs text-gray-400">
            {detailData.length === 0
              ? "ไม่มีรายการเบิกในช่วงนี้ ลองเปลี่ยนช่วงเดือนหรือคลัง"
              : "ไม่มีรายการที่ตรงกับตัวกรอง ลองล้างคำค้น อู่ หรือ Cost Group"}
          </p>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100 dark:border-white/8 text-gray-400 font-medium">
                  <th className="py-1.5 text-left w-24">เลขรถ</th>
                  <th className="py-1.5 text-left w-28">ทะเบียน</th>
                  <th className="py-1.5 text-left">กลุ่มสินค้า</th>
                  <th className="py-1.5 text-left w-24">รหัสสินค้า</th>
                  <th className="py-1.5 text-left">ชื่อสินค้า</th>
                  <th className="py-1.5 text-right w-24">ราคาทุน</th>
                  <th className="py-1.5 text-left">ซัพพลายเออร์</th>
                  <th className="py-1.5 text-right w-24">ค่าซ่อม</th>
                  <th className="py-1.5 text-right w-10">รายการ</th>
                </tr>
              </thead>
              <tbody>
                {pagedFlat.map((row) => {

                  // Level 1: Month
                  if (row.kind === "month") {
                    const open = isMonthOpen(row.month_year)
                    return (
                      <tr key={`m-${row.month_year}`}
                          onClick={() => toggleMonth(row.month_year)}
                          className="cursor-pointer select-none bg-gray-900 hover:bg-gray-800 transition">
                        <td colSpan={8} className="py-2.5 pl-3">
                          {/* Click bubbles to the row; the button gives keyboard + screen-reader access */}
                          <button type="button" aria-expanded={open} className="inline-flex items-center text-left">
                            <span className="mr-2 text-[10px] text-gray-500" aria-hidden>{open ? "▼" : "▶"}</span>
                            <span className="text-sm font-bold text-white">{fmtMonthTh(row.month_year)}</span>
                          </button>
                          <span className="ml-3 text-[11px] text-gray-400">
                            {row.plateCount} คัน · {row.totalRecords.toLocaleString()} รายการ
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-sm font-bold text-white">
                          {formatShort(row.totalCost)}
                        </td>
                      </tr>
                    )
                  }

                  // Level 2: Cost Group
                  if (row.kind === "costgroup") {
                    const open = isCostGroupOpen(row.cgKey)
                    return (
                      <tr key={row.cgKey}
                          onClick={() => toggleCostGroup(row.cgKey)}
                          className="cursor-pointer select-none bg-gray-700 hover:bg-gray-600 transition">
                        <td colSpan={8} className="py-2 pl-6">
                          <button type="button" aria-expanded={open} className="inline-flex items-center text-left">
                            <span className="mr-2 text-[10px] text-gray-400" aria-hidden>{open ? "▼" : "▶"}</span>
                            <span className="font-semibold text-white">{row.costGroup}</span>
                          </button>
                          <span className="ml-3 text-[11px] text-gray-400">{row.plateCount} คัน</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold text-white">
                          {formatShort(row.totalCost)}
                        </td>
                      </tr>
                    )
                  }

                  // Level 3: Plate
                  if (row.kind === "plate") {
                    const open      = expandedPlates.has(row.groupKey)
                    const recCount  = row.lines.reduce((s, l) => s + l.records, 0)
                    return (
                      <tr key={row.groupKey}
                          onClick={() => togglePlate(row.groupKey)}
                          className="cursor-pointer select-none border-b border-gray-100 dark:border-white/5 bg-gray-50 dark:bg-white/4 hover:bg-gray-100 dark:hover:bg-white/6 transition">
                        <td className="py-2 pl-8 font-medium text-gray-600 dark:text-gray-400">{row.wd || "—"}</td>
                        <td className="py-2 font-semibold text-gray-800 dark:text-gray-200">
                          <span className={`inline-block mr-1.5 rounded px-1 py-0.5 text-[9px] font-bold leading-none ${
                            row.isOutside ? NOK_BADGE : NAI_BADGE
                          }`}>
                            {row.isOutside ? "อู่นอก" : "อู่ใน"}
                          </span>
                          <button type="button" aria-expanded={open} className="inline-flex items-center text-left font-semibold">
                            {row.plate || "—"}
                            <span className="ml-1.5 text-[10px] font-normal text-gray-400">
                              <span aria-hidden>{open ? "▲" : "▼"}</span> {row.lines.length}
                            </span>
                          </button>
                        </td>
                        <td colSpan={5} className="py-2 pl-1 text-[10px] text-gray-400">
                          {!open && row.lines.slice(0, 3).map((l) => l.กลุ่มสินค้า).filter(Boolean).join(" · ")}
                        </td>
                        <td className="py-2 pr-3 text-right font-bold text-gray-800 dark:text-gray-200">
                          {formatShort(row.subtotal)}
                        </td>
                        <td className="py-2 text-right text-gray-400">{recCount}</td>
                      </tr>
                    )
                  }

                  // Level 4: Line
                  const { line, rowKey } = row
                  return (
                    <tr key={rowKey} className="border-b border-gray-50 dark:border-white/4 hover:bg-gray-50 dark:hover:bg-white/3 transition">
                      <td className="py-1.5 pl-12 text-gray-300" />
                      <td className="py-1.5 text-gray-300" />
                      <td className="py-1.5 text-gray-600 dark:text-gray-400">{line.กลุ่มสินค้า || "—"}</td>
                      <td className="py-1.5 font-mono text-[10px] text-gray-500">{line.รหัสสินค้า || "—"}</td>
                      <td className="py-1.5 text-gray-600 dark:text-gray-300">{line.ชื่อสินค้า || "—"}</td>
                      <td className="py-1.5 text-right text-gray-500">
                        {line.ราคาทุน != null ? formatNumber(line.ราคาทุน) : "—"}
                      </td>
                      <td className="py-1.5 text-[10px] text-gray-400">{line.ซัพพลายเออร์ || "—"}</td>
                      <td className="py-1.5 text-right font-medium text-gray-700 dark:text-gray-300">
                        {formatShort(line.cost)}
                      </td>
                      <td className="py-1.5 text-right text-gray-400">{line.records}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {tablePageCount > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-gray-500 dark:text-gray-400">
              <span>หน้า {safeTablePage + 1} / {tablePageCount}</span>
              <button
                type="button"
                onClick={() => setTablePage(Math.max(0, safeTablePage - 1))}
                disabled={safeTablePage === 0}
                className="rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1 font-semibold hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 transition"
              >
                ก่อนหน้า
              </button>
              <button
                type="button"
                onClick={() => setTablePage(Math.min(tablePageCount - 1, safeTablePage + 1))}
                disabled={safeTablePage >= tablePageCount - 1}
                className="rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1 font-semibold hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 transition"
              >
                ถัดไป
              </button>
            </div>
          )}
          </>
        )}
      </div>
      )}
    </div>
  )
}
