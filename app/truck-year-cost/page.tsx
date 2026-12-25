"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, Loader2, RotateCw } from "lucide-react"
import {
  ResponsiveContainer,
  ComposedChart,
  Scatter,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
} from "recharts"

type TruckYearRow = {
  ประเภทยานพาหนะ: string
  ปี: number
  total_cost: number
  count_ทะเบียน: number
  avg_cost_per_ทะเบียน: number
  avg_per_month: number
  estimate_per_year: number
  year_x_truck: number
}

// Age is counted from the data's last year (data ends May 2026), not today's date.
// Change this together with the period text below if the collection is refreshed.
const CURRENT_YEAR = 2026
const PERIOD_LABEL = "ม.ค. 66 – พ.ค. 69"
const PAGE_SIZE = 25
// Show a value label on every point only while the chart stays readable.
const MAX_LABELLED_POINTS = 20
// |% per year| below this is shown as "แทบไม่เปลี่ยน".
const FLAT_PCT = 0.5

function linearRegression(points: { x: number; y: number }[]) {
  const n = points.length
  if (n < 2) return null
  const sumX = points.reduce((s, p) => s + p.x, 0)
  const sumY = points.reduce((s, p) => s + p.y, 0)
  const sumXY = points.reduce((s, p) => s + p.x * p.y, 0)
  const sumX2 = points.reduce((s, p) => s + p.x * p.x, 0)
  const denom = n * sumX2 - sumX * sumX
  if (denom === 0) return null
  const slope = (n * sumXY - sumX * sumY) / denom
  const intercept = (sumY - slope * sumX) / n
  return { slope, intercept }
}

function fmt(value: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtInt(value: number) {
  return value.toLocaleString()
}

function fmtK(value: number) {
  return (value / 1000).toFixed(1) + "K"
}

function InfoTip({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    // On phones the popup spans the nearest positioned card (so it never runs off-screen); from sm up it sits under the button.
    <span className="group inline-flex sm:relative" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false) }}
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${className ?? ""}`}
      >
        i
      </button>
      <div
        role="tooltip"
        className={`pointer-events-none absolute inset-x-2 top-10 z-50 rounded-xl sm:inset-x-auto sm:right-0 sm:top-6 sm:w-72 sm:max-w-[80vw] border border-orange-100 bg-white p-4 text-left font-normal shadow-xl group-hover:block dark:border-orange-500/30 ${open ? "block" : "hidden"}`}
      >
        {children}
      </div>
    </span>
  )
}

export default function TruckYearCostPage() {
  const [data, setData] = useState<TruckYearRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(new Set())
  const [minAge, setMinAge] = useState<string>("")
  const [maxAge, setMaxAge] = useState<string>("")
  const [page, setPage] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/truck-year-cost", { cache: "no-store" })
      let json: { success?: boolean; data?: unknown } | null = null
      try {
        json = await res.json()
      } catch {
        json = null
      }
      if (!res.ok || !json?.success) throw new Error(`HTTP ${res.status}`)
      setData(Array.isArray(json.data) ? (json.data as TruckYearRow[]) : [])
    } catch (e) {
      console.error("truck-year-cost load failed", e)
      setError("โหลดข้อมูลค่าซ่อมไม่สำเร็จ กดโหลดใหม่อีกครั้ง ถ้ายังไม่ขึ้นให้แจ้งทีม IT")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const allTypes = useMemo(
    () => Array.from(new Set(data.map((r) => r.ประเภทยานพาหนะ))).sort(),
    [data]
  )

  const ageRangeInvalid = minAge !== "" && maxAge !== "" && Number(minAge) > Number(maxAge)
  const isFiltered = selectedTypes.size > 0 || minAge !== "" || maxAge !== ""

  const filtered = useMemo(() => {
    return data.filter((r) => {
      if (selectedTypes.size > 0 && !selectedTypes.has(r.ประเภทยานพาหนะ)) return false
      const age = CURRENT_YEAR - r.ปี
      if (minAge !== "" && age < Number(minAge)) return false
      if (maxAge !== "" && age > Number(maxAge)) return false
      return true
    })
  }, [data, selectedTypes, minAge, maxAge])

  const filteredWithAge = useMemo(
    () => filtered.map((r) => ({ ...r, truck_age: CURRENT_YEAR - r.ปี })),
    [filtered]
  )

  const trendData = useMemo(() => {
    const points = filteredWithAge.map((r) => ({ x: r.truck_age, y: r.avg_cost_per_ทะเบียน }))
    const reg = linearRegression(points)
    if (!reg) return []
    const ages = filteredWithAge.map((r) => r.truck_age)
    const minAge = Math.min(...ages)
    const maxAge = Math.max(...ages)
    return [
      { truck_age: minAge, trend: reg.slope * minAge + reg.intercept },
      { truck_age: maxAge, trend: reg.slope * maxAge + reg.intercept },
    ]
  }, [filteredWithAge])

  const trendInsight = useMemo(() => {
    const points = filteredWithAge.map((r) => ({ x: r.truck_age, y: r.avg_cost_per_ทะเบียน }))
    const reg = linearRegression(points)
    if (!reg || filteredWithAge.length < 2) return null
    const ages = filteredWithAge.map((r) => r.truck_age)
    const minAge = Math.min(...ages)
    const maxAge = Math.max(...ages)
    const valAtMin = reg.slope * minAge + reg.intercept
    const valAtMax = reg.slope * maxAge + reg.intercept
    const totalDiff = valAtMax - valAtMin
    const ageSpan = maxAge - minAge
    // % per year = slope / mean(avg_cost) — more stable than dividing by endpoint
    const meanCost = filteredWithAge.reduce((s, r) => s + r.avg_cost_per_ทะเบียน, 0) / filteredWithAge.length
    const pctPerYear = meanCost !== 0 ? (reg.slope / meanCost) * 100 : 0
    const direction: "up" | "down" | "flat" =
      Math.abs(pctPerYear) < FLAT_PCT ? "flat" : reg.slope > 0 ? "up" : "down"
    return { slope: reg.slope, minAge, maxAge, ageSpan, valAtMin, valAtMax, totalDiff, pctPerYear, meanCost, direction }
  }, [filteredWithAge])

  // Every age gets its own tick (chart rule: every period shown on the axis).
  const xTicks = useMemo(
    () => Array.from(new Set(filteredWithAge.map((r) => r.truck_age))).sort((a, b) => a - b),
    [filteredWithAge]
  )

  const showPointLabels = filteredWithAge.length <= MAX_LABELLED_POINTS

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  function toggleType(type: string) {
    setPage(0)
    setSelectedTypes((prev) => {
      const next = new Set(prev)
      if (next.has(type)) next.delete(type)
      else next.add(type)
      return next
    })
  }

  function clearAll() {
    setPage(0)
    setSelectedTypes(new Set())
    setMinAge("")
    setMaxAge("")
  }

  const totals = useMemo(() => ({
    total_cost: filtered.reduce((s, r) => s + r.total_cost, 0),
    year_x_truck: filtered.reduce((s, r) => s + r.year_x_truck, 0),
  }), [filtered])

  const trendTone =
    trendInsight?.direction === "up"
      ? { card: "border-orange-200 bg-orange-50 dark:border-orange-500/30 dark:bg-orange-500/10", value: "text-orange-700 dark:text-orange-300", icon: "▲", word: "เพิ่มขึ้นประมาณ" }
      : trendInsight?.direction === "down"
        ? { card: "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10", value: "text-emerald-700 dark:text-emerald-300", icon: "▼", word: "ลดลงประมาณ" }
        : { card: "border-gray-200 bg-gray-50", value: "text-gray-700", icon: "≈", word: "" }

  const thBase = "px-3 py-3 text-right font-semibold align-bottom"
  const tdBase = "whitespace-nowrap px-3 py-2.5 text-right tabular-nums"
  const tdEst = `${tdBase} bg-indigo-50/40 dark:bg-indigo-500/10`

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">วิเคราะห์ค่าซ่อมรายปี</h1>
        <p className="text-sm text-muted-foreground">ค่าซ่อมต่อคัน แยกประเภทรถ × ปีรถ พร้อมประมาณการต่อปี</p>
      </div>

      {/* Data source note */}
      <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">
        ข้อมูลจากใบเบิก<span className="font-medium">ซ่อม</span>
        <span className="mx-2 text-blue-300 dark:text-blue-500">·</span>ไม่รวม<span className="font-medium">ยางและ PM</span>
        <span className="mx-2 text-blue-300 dark:text-blue-500">·</span>ช่วงเวลา <span className="font-medium">{PERIOD_LABEL} (40 เดือน)</span>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/20"
          >
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            โหลดใหม่
          </button>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border bg-white py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          กำลังโหลด…
        </div>
      ) : (
        <>
          {/* Filter */}
          <div className="rounded-xl border bg-white p-4 space-y-4">
            {/* Age filter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">กรองอายุรถ (ปี)</span>
                {(minAge !== "" || maxAge !== "") && (
                  <button
                    type="button"
                    onClick={() => { setPage(0); setMinAge(""); setMaxAge("") }}
                    className="text-xs text-gray-500 underline hover:text-black dark:hover:text-white"
                  >
                    ล้าง
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  placeholder="อายุน้อยสุด"
                  aria-label="อายุรถน้อยสุด (ปี)"
                  value={minAge}
                  onChange={(e) => { setPage(0); setMinAge(e.target.value) }}
                  className="w-32 rounded-lg border px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                />
                <span className="text-gray-400 text-sm">—</span>
                <input
                  type="number"
                  min={0}
                  placeholder="อายุมากสุด"
                  aria-label="อายุรถมากสุด (ปี)"
                  value={maxAge}
                  onChange={(e) => { setPage(0); setMaxAge(e.target.value) }}
                  className="w-32 rounded-lg border px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                />
                <span className="text-xs text-gray-400">ปี</span>
              </div>
              {ageRangeInvalid && (
                <p className="text-xs text-red-600 dark:text-red-400">อายุน้อยสุดมากกว่าอายุมากสุด ลองสลับค่า</p>
              )}
            </div>

            {/* Vehicle type chips */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">กรองประเภทรถ</span>
                {selectedTypes.size > 0 && (
                  <button
                    type="button"
                    onClick={() => { setPage(0); setSelectedTypes(new Set()) }}
                    className="text-xs text-gray-500 underline hover:text-black dark:hover:text-white"
                  >
                    ล้างทั้งหมด ({selectedTypes.size})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {allTypes.map((type) => {
                  const active = selectedTypes.has(type)
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleType(type)}
                      className={`rounded-full border px-3 py-1 text-xs transition ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400"
                      }`}
                    >
                      {type}
                    </button>
                  )
                })}
              </div>
            </div>

            {isFiltered && (
              <p className="text-xs text-gray-400">
                แสดง {filtered.length} แถว จากทั้งหมด {data.length} แถว
                {(minAge !== "" || maxAge !== "") && (
                  <span className="ml-2">· อายุรถ {minAge || "0"}–{maxAge || "∞"} ปี</span>
                )}
              </p>
            )}
          </div>

          {/* Scatter chart */}
          {filtered.length === 0 ? (
            <div className="rounded-xl border bg-white p-8 text-center text-sm text-gray-500">
              {data.length === 0 ? (
                "ยังไม่มีข้อมูลค่าซ่อม"
              ) : (
                <>
                  ไม่มีรถตามตัวกรองนี้{" "}
                  <button type="button" onClick={clearAll} className="underline hover:text-black dark:hover:text-white">
                    ล้างตัวกรอง
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-xl border bg-white p-5 space-y-4">
              {/* Chart header */}
              <div>
                <h2 className="text-base font-bold text-gray-900">ค่าซ่อมกับอายุรถ</h2>
                <p className="text-xs text-gray-400 mt-0.5">รถยิ่งเก่า ค่าซ่อมเฉลี่ยต่อคันเปลี่ยนไปแค่ไหน</p>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">เฉลี่ย / คัน vs อายุรถ</p>
                  <p className="text-xs text-gray-400">X = อายุรถ ({CURRENT_YEAR} − ปีรถ) &nbsp;·&nbsp; Y = เฉลี่ย/คัน (บาท)</p>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-gray-500">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-indigo-500 opacity-80 shrink-0" />
                    <span>แต่ละจุด = ประเภทรถ × ปีรถ</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <svg width="24" height="10" className="shrink-0" aria-hidden="true">
                      <line x1="0" y1="5" x2="24" y2="5" stroke="#ef4444" strokeWidth="2" strokeDasharray="6 3" />
                    </svg>
                    <span>เส้นแนวโน้ม ยิ่งชันมาก ค่าซ่อมยิ่งเปลี่ยนเร็วตามอายุ</span>
                  </div>
                </div>
              </div>

              {/* Insight cards */}
              {trendInsight && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className={`rounded-lg border px-4 py-3 ${trendTone.card}`}>
                    <p className="text-xs text-gray-500">ทุกๆ 1 ปีที่รถอายุมากขึ้น</p>
                    <p className={`mt-1 text-lg font-bold tabular-nums ${trendTone.value}`}>
                      {trendTone.icon} {fmt(trendInsight.slope)} บาท/คัน
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {trendInsight.direction === "flat"
                        ? `ค่าซ่อมเฉลี่ยต่อคันแทบไม่เปลี่ยนตามอายุ (${fmt(trendInsight.slope)} บาท ต่อปีอายุ)`
                        : `ค่าซ่อมเฉลี่ยต่อคัน${trendTone.word} ${fmt(Math.abs(trendInsight.slope))} บาท ต่อปีอายุ`}
                    </p>
                  </div>

                  <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                    <p className="text-xs text-gray-500">
                      รถอายุ {trendInsight.minAge} ปี (ใหม่สุด) vs {trendInsight.maxAge} ปี (เก่าสุด)
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-gray-800 dark:text-gray-100">
                      ต่างกัน {fmt(Math.abs(trendInsight.totalDiff))} บาท
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {fmt(trendInsight.valAtMin)} → {fmt(trendInsight.valAtMax)} บาท
                    </p>
                  </div>

                  <div className={`relative rounded-lg border px-4 py-3 space-y-1 ${trendTone.card}`}>
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs text-gray-500">ค่าซ่อมเปลี่ยนเฉลี่ยต่อปีอายุรถ</p>
                      <InfoTip label="ดูวิธีคิด % ต่อปี" className="bg-orange-200 text-orange-700 dark:bg-orange-500/30 dark:text-orange-200">
                        <p className="text-sm font-semibold text-gray-900 mb-2">ทำไมใช้ slope ÷ mean?</p>
                        <div className="space-y-2 text-sm text-gray-600">
                          <p>วิธีนี้เรียกว่า <span className="font-semibold text-gray-800 dark:text-gray-100">Relative Rate of Change</span></p>
                          <p>แทนที่จะหาร endpoint ของเส้นแนวโน้ม (ซึ่งอาจต่ำหรือสูงผิดปกติ) เราหารด้วย <span className="font-medium">ค่าเฉลี่ยจริงของทุกจุด</span> แทน</p>
                          <div className="rounded-lg bg-orange-50 px-3 py-2 text-xs dark:bg-orange-500/10">
                            <p className="font-medium text-gray-700">สูตร</p>
                            <p className="mt-0.5 text-gray-600">{fmt(trendInsight.slope)} ÷ {fmt(trendInsight.meanCost)} × 100</p>
                            <p className="mt-0.5 font-bold text-orange-700 dark:text-orange-300">= {trendInsight.pctPerYear.toFixed(1)}% ต่อปี</p>
                          </div>
                          <p className="text-xs text-gray-500">ความหมาย: ทุกๆ 1 ปีที่รถอายุมากขึ้น ค่าซ่อม{trendInsight.slope >= 0 ? "เพิ่มขึ้น" : "ลดลง"} <span className="font-semibold">{Math.abs(trendInsight.pctPerYear).toFixed(1)}%</span> ของค่าเฉลี่ยทั้งกลุ่ม ตัวเลขนี้นิ่งกว่าและเทียบข้ามกลุ่มรถได้</p>
                        </div>
                      </InfoTip>
                    </div>
                    <p className={`text-lg font-bold tabular-nums ${trendTone.value}`}>
                      {trendTone.icon} {trendInsight.pctPerYear > 0 ? "+" : ""}{trendInsight.pctPerYear.toFixed(1)}% / ปี
                    </p>
                    <p className="text-xs text-gray-500">
                      slope ({fmt(trendInsight.slope)}) ÷ mean ({fmt(trendInsight.meanCost)}) × 100
                    </p>
                  </div>
                </div>
              )}

              {/* Chart */}
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart margin={{ top: showPointLabels ? 20 : 8, right: 16, bottom: 32, left: 60 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      type="number"
                      dataKey="truck_age"
                      domain={["auto", "auto"]}
                      allowDuplicatedCategory={false}
                      ticks={xTicks}
                      interval={0}
                      tickFormatter={(v) => `${Math.round(v)}`}
                      angle={-40}
                      textAnchor="end"
                      height={48}
                      axisLine={{ stroke: "var(--muted-foreground)", strokeWidth: 1.5 }}
                      tickLine={{ stroke: "var(--muted-foreground)" }}
                      tick={{ fontSize: 12, fill: "var(--foreground)", fontWeight: 600 }}
                      label={{ value: "อายุรถ (ปี)", position: "insideBottom", offset: -8, fontSize: 11, fill: "var(--muted-foreground)" }}
                    />
                    <YAxis
                      type="number"
                      dataKey="avg_cost_per_ทะเบียน"
                      tickFormatter={(v) => (v / 1000).toFixed(0) + "K"}
                      axisLine={{ stroke: "var(--muted-foreground)", strokeWidth: 1.5 }}
                      tickLine={{ stroke: "var(--muted-foreground)" }}
                      tick={{ fontSize: 12, fill: "var(--foreground)" }}
                      label={{
                        value: "เฉลี่ย/คัน (บาท)",
                        angle: -90,
                        position: "insideLeft",
                        offset: -44,
                        fontSize: 11,
                        fill: "var(--muted-foreground)",
                      }}
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: "3 3" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0].payload as TruckYearRow & { truck_age: number }
                        if (!d.ประเภทยานพาหนะ) return null
                        return (
                          <div className="rounded-lg border bg-white p-3 text-xs shadow-lg space-y-1 max-w-[220px]">
                            <p className="font-semibold text-sm leading-tight">{d.ประเภทยานพาหนะ}</p>
                            <p className="text-gray-500">อายุรถ: <span className="font-medium text-gray-800 dark:text-gray-100">{d.truck_age} ปี</span> <span className="text-gray-400">(ปีรถ {d.ปี})</span></p>
                            <p className="text-gray-500">เฉลี่ย/คัน: <span className="font-medium text-gray-800 dark:text-gray-100">{fmt(d.avg_cost_per_ทะเบียน)}</span></p>
                            <p className="text-gray-500">จำนวนคัน: <span className="font-medium text-gray-800 dark:text-gray-100">{fmtInt(d.count_ทะเบียน)}</span></p>
                            <p className="text-gray-500">ต้นทุนรวม: <span className="font-medium text-gray-800 dark:text-gray-100">{fmt(d.total_cost)}</span></p>
                          </div>
                        )
                      }}
                    />
                    <Scatter data={filteredWithAge} fill="#4f46e5" fillOpacity={0.75} r={5}>
                      {showPointLabels && (
                        <LabelList
                          dataKey="avg_cost_per_ทะเบียน"
                          position="top"
                          offset={8}
                          formatter={(v) => fmtK(Number(v))}
                          style={{ fontSize: 11, fill: "var(--foreground)", fontWeight: 600 }}
                        />
                      )}
                    </Scatter>
                    <Line
                      data={trendData}
                      type="linear"
                      dataKey="trend"
                      stroke="#ef4444"
                      strokeWidth={2}
                      strokeDasharray="6 3"
                      dot={false}
                      activeDot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="overflow-hidden rounded-xl border bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <p className="text-sm font-medium">
                {filtered.length.toLocaleString()} แถว{isFiltered && " (กรองแล้ว)"}
              </p>
              <p className="text-xs text-gray-500">
                ช่องสีม่วง = ประมาณการ คิดจากเฉลี่ย/คัน ÷ 40 เดือน
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr className="border-b">
                    <th className="sticky left-0 z-10 bg-gray-50 px-3 py-3 text-left font-semibold align-bottom min-w-[160px]">
                      ประเภทรถ
                    </th>
                    <th className={thBase} title="Model Year">ปีรถ</th>
                    <th className={thBase}>
                      <div>อายุรถ</div>
                      <div className="text-xs font-normal text-gray-400">{CURRENT_YEAR} − ปีรถ</div>
                    </th>
                    <th className={thBase} title="Actual Total Cost">ต้นทุนรวม</th>
                    <th className={thBase} title="# Trucks">จำนวนคัน</th>
                    <th className={thBase}>
                      <div>เฉลี่ย / คัน</div>
                      <div className="text-xs font-normal text-gray-400">ต้นทุนรวม ÷ คัน</div>
                    </th>
                    <th className={`${thBase} bg-indigo-50 dark:bg-indigo-500/20 dark:text-indigo-100`}>
                      <div>เฉลี่ย / คัน / เดือน</div>
                      <div className="text-xs font-normal text-indigo-400 dark:text-indigo-300">÷ 40 เดือน</div>
                    </th>
                    <th className={`${thBase} bg-indigo-50 dark:bg-indigo-500/20 dark:text-indigo-100`}>
                      <div>ประมาณการ / คัน / ปี</div>
                      <div className="text-xs font-normal text-indigo-400 dark:text-indigo-300">× 12 เดือน</div>
                    </th>
                    <th className={`${thBase} bg-indigo-50 dark:bg-indigo-500/20 dark:text-indigo-100`}>
                      <div>ประมาณค่าซ่อมต่อปี</div>
                      <div className="text-xs font-normal text-indigo-400 dark:text-indigo-300">× จำนวนคัน</div>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                        {data.length === 0 ? "ยังไม่มีข้อมูล" : "ไม่มีรถตามตัวกรองนี้"}
                      </td>
                    </tr>
                  )}
                  {pageRows.map((row, i) => {
                    // Opaque stripe so the sticky first column hides cells scrolling under it.
                    const rowBg = i % 2 === 0 ? "bg-white" : "bg-gray-50"
                    return (
                      <tr key={`${row.ประเภทยานพาหนะ}-${row.ปี}`} className={`border-b hover:bg-blue-50/30 ${rowBg}`}>
                        <td className={`sticky left-0 z-10 whitespace-nowrap px-3 py-2.5 font-medium ${rowBg}`}>
                          <span className="block max-w-[180px] truncate" title={row.ประเภทยานพาหนะ}>{row.ประเภทยานพาหนะ}</span>
                        </td>
                        <td className={tdBase}>{row.ปี}</td>
                        <td className={`${tdBase} font-medium text-gray-700`}>{CURRENT_YEAR - row.ปี} ปี</td>
                        <td className={tdBase}>{fmt(row.total_cost)}</td>
                        <td className={tdBase}>{fmtInt(row.count_ทะเบียน)}</td>
                        <td className={tdBase}>{fmt(row.avg_cost_per_ทะเบียน)}</td>
                        <td className={tdEst}>{fmt(row.avg_per_month)}</td>
                        <td className={tdEst}>{fmt(row.estimate_per_year)}</td>
                        <td className={tdEst}>{fmt(row.year_x_truck)}</td>
                      </tr>
                    )
                  })}

                  {/* Total row: always the whole filtered set, not just this page */}
                  {filtered.length > 0 && (
                    <tr className="border-t-2 border-gray-400 bg-gray-100 font-bold">
                      <td className="sticky left-0 z-10 bg-gray-100 px-3 py-3">
                        รวม{isFiltered ? " (ตามตัวกรอง)" : "ทั้งหมด"}
                      </td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3" />
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{fmt(totals.total_cost)}</td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3" />
                      <td className="bg-indigo-100 px-3 py-3 dark:bg-indigo-500/20" />
                      <td className="bg-indigo-100 px-3 py-3 dark:bg-indigo-500/20" />
                      <td className="whitespace-nowrap bg-indigo-100 px-3 py-3 text-right tabular-nums dark:bg-indigo-500/20 dark:text-indigo-100">{fmt(totals.year_x_truck)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {pageCount > 1 && (
              <div className="flex items-center justify-between gap-2 border-t px-4 py-2.5 text-xs text-gray-500">
                <span>
                  แถว {(safePage * PAGE_SIZE + 1).toLocaleString()}–{Math.min((safePage + 1) * PAGE_SIZE, filtered.length).toLocaleString()} จาก {filtered.length.toLocaleString()}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="หน้าก่อน"
                    onClick={() => setPage(Math.max(0, safePage - 1))}
                    disabled={safePage === 0}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-gray-100 disabled:opacity-40 dark:hover:bg-white/10"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 tabular-nums">หน้า {safePage + 1} / {pageCount}</span>
                  <button
                    type="button"
                    aria-label="หน้าถัดไป"
                    onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
                    disabled={safePage >= pageCount - 1}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-gray-100 disabled:opacity-40 dark:hover:bg-white/10"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
