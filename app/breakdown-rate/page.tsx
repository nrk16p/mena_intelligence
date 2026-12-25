"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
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

// ─────────────────────────────────────────────────────────────────────────────
// Breakdown Rate — ลูกค้าโครงการ (TDM · BTG · TFG · SCCC · DHL · KN)
// ฟอร์แมตเดียวกับสไลด์ Fleet Reliability ใน /cost-report แต่ไม่มี ML/MS
// % = จำนวน breakdown (status B/BA) ÷ (จำนวนรถ × วันในเดือน) · ตัวเลขเล็ก = ครั้ง/วัน
// เดือนที่ยังไม่จบ (เดือนนี้) หารด้วยจำนวนวันที่ผ่านมาแล้ว — performance_vehicle_daily
// มีแถวถึงวันนี้เท่านั้น หารเต็มเดือนจะได้ % ต่ำกว่าจริง
// ─────────────────────────────────────────────────────────────────────────────

type ApiRow = {
  code:            string
  month_year:      string   // "MM-YY"
  truck_count:     number
  breakdown_count: number | string
}

const CUSTOMERS = [
  { code: "TDM",  name: "ทีดีเอ็ม ลอจิสติกส์",      color: "#2563EB" },
  { code: "BTG",  name: "เบทาโกร",                  color: "#F97316" },
  { code: "TFG",  name: "ไทย ฟู้ดส์ สไวน ฟาร์ม",     color: "#10B981" },
  { code: "SCCC", name: "ปูนซีเมนต์นครหลวง",         color: "#8B5CF6" },
  { code: "DHL",  name: "ดีเอชแอล ดิสทริบิวชั่น",    color: "#DC2626" },
  { code: "KN",   name: "คูห์เน่ แอนด์ นาเกิ้ล",     color: "#0891B2" },
] as const

const MONTH_LABEL: Record<string, string> = {
  "01": "Jan", "02": "Feb", "03": "Mar", "04": "Apr", "05": "May", "06": "Jun",
  "07": "Jul", "08": "Aug", "09": "Sep", "10": "Oct", "11": "Nov", "12": "Dec",
}

const daysInMonth = (year: number, mm: string) => new Date(year, Number(mm), 0).getDate()

// earliest month the pickers accept (also blocks Chrome's partial-year values
// like 0002/0020/0202 that fire onChange while the user is typing a year)
const MIN_MONTH = "2020-01"
const isValidMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= MIN_MONTH

// partner_flag vocabulary (dw_stockmovement) — flags present in these 6 fleets
const FLAG_OPTIONS = ["รถมีนา", "รถร่วมมีนา", "รถร่วมภายนอกบริษัท", "รถสำนักงาน"]

type MonthCell = {
  mm: string
  pCurr: number | null
  pPrev: number | null
  nCurr: number | null   // ครั้ง/วัน current year
  nPrev: number | null   // ครั้ง/วัน previous year
}

// parse one API response; a non-JSON body (e.g. a 502 page) or success:false throws
const readRows = async (r: Response): Promise<ApiRow[]> => {
  let j: { success?: boolean; error?: string; data?: unknown } | null = null
  try { j = await r.json() } catch { /* non-JSON body */ }
  if (!r.ok || !j?.success) throw new Error(`HTTP ${r.status}: ${j?.error ?? "non-JSON response"}`)
  return Array.isArray(j.data) ? (j.data as ApiRow[]) : []
}

export default function BreakdownRatePage() {
  // today in Asia/Bangkok — "YYYY-MM-DD"
  const todayBkk = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" })
  const cy = Number(todayBkk.slice(0, 4))
  const cm = todayBkk.slice(5, 7)
  const cd = Number(todayBkk.slice(8, 10))
  const currentMonth = `${cy}-${cm}`

  // committed months drive the fetch; drafts mirror the inputs while typing
  const [startMonth, setStartMonth] = useState(`${cy}-01`)
  const [endMonth, setEndMonth]     = useState(currentMonth)
  const [startDraft, setStartDraft] = useState(`${cy}-01`)
  const [endDraft, setEndDraft]     = useState(currentMonth)
  const [curr, setCurr]             = useState<ApiRow[]>([])
  const [prev, setPrev]             = useState<ApiRow[]>([])
  const [loading, setLoading]       = useState(true)
  const [error, setError]           = useState("")
  const [reloadKey, setReloadKey]   = useState(0)
  const [pngError, setPngError]     = useState("")
  const [focusFleet, setFocusFleet] = useState<string | null>(null)
  const [flagFilter, setFlagFilter] = useState<Set<string>>(new Set())
  const [savingPng, setSavingPng]   = useState(false)
  const slideRef = useRef<HTMLDivElement | null>(null)

  const year     = Number(startMonth.split("-")[0])
  const prevYear = year - 1
  const yy = (y: number) => String(y).slice(-2)

  const onStartChange = (v: string) => {
    setStartDraft(v)
    if (!isValidMonth(v) || v > currentMonth) return
    setStartMonth(v)
    // range stays inside one year: move the end month when it falls outside
    const y = v.slice(0, 4)
    if (endMonth.slice(0, 4) !== y || endMonth < v) {
      const nextEnd = Number(y) === cy ? currentMonth : `${y}-12`
      setEndMonth(nextEnd); setEndDraft(nextEnd)
    }
  }
  const onEndChange = (v: string) => {
    setEndDraft(v)
    if (!isValidMonth(v) || v.slice(0, 4) !== startMonth.slice(0, 4) || v < startMonth) return
    setEndMonth(v)
  }

  // months in range (same year as startMonth; end is kept in that year above)
  const months = useMemo(() => {
    const sm = Number(startMonth.split("-")[1])
    const em = Math.max(sm, Number(endMonth.split("-")[1]))
    const out: string[] = []
    for (let m = sm; m <= em; m++) out.push(String(m).padStart(2, "0"))
    return out
  }, [startMonth, endMonth])

  // running month is in range → mark it "*" in chart and tables
  const partialMm = year === cy && months.includes(cm) ? cm : null
  const monthLabel = (mm: string) => `${MONTH_LABEL[mm]}${mm === partialMm ? "*" : ""}`

  const periodLabel = months.length
    ? `${MONTH_LABEL[months[0]]} – ${MONTH_LABEL[months[months.length - 1]]} ${year}`
    : String(year)

  const flagParam = flagFilter.size > 0 ? `&partner_flag=${encodeURIComponent([...flagFilter].join(","))}` : ""

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true); setError("")
      try {
        const [rc, rp] = await Promise.all([
          fetch(`/api/breakdown-rate/customers?year=${yy(year)}${flagParam}`,     { cache: "no-store" }),
          fetch(`/api/breakdown-rate/customers?year=${yy(prevYear)}${flagParam}`, { cache: "no-store" }),
        ])
        const [dc, dp] = await Promise.all([readRows(rc), readRows(rp)])
        if (!cancelled) { setCurr(dc); setPrev(dp) }
      } catch (e) {
        console.error("breakdown-rate load failed", e)
        if (!cancelled) {
          // don't leave the old year's rows on screen under the new labels
          setCurr([]); setPrev([])
          setError("โหลดข้อมูลไม่ได้ กด “ลองอีกครั้ง” หรือรีเฟรชหน้า")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [year, prevYear, flagParam, reloadKey])

  // ── Per-customer monthly stats (same math as /fleet-report + MM Report) ─────
  const fleets = useMemo(() => CUSTOMERS.map((c) => {
    const find = (data: ApiRow[], mm: string, y: number) =>
      data.find((r) => r.code === c.code && r.month_year === `${mm}-${String(y).slice(-2)}`)
    const rows: MonthCell[] = months.map((mm) => {
      const rc = find(curr, mm, year)
      const rp = find(prev, mm, prevYear)
      // days with data so far: the running month counts only up to today
      const dCurr = year === cy && mm === cm ? cd : daysInMonth(year, mm)
      const pCurr = rc && Number(rc.truck_count) > 0
        ? (Number(rc.breakdown_count) / (Number(rc.truck_count) * dCurr)) * 100 : null
      const pPrev = rp && Number(rp.truck_count) > 0
        ? (Number(rp.breakdown_count) / (Number(rp.truck_count) * daysInMonth(prevYear, mm))) * 100 : null
      return {
        mm, pCurr, pPrev,
        nCurr: rc ? Number(rc.breakdown_count) / dCurr : null,
        nPrev: rp ? Number(rp.breakdown_count) / daysInMonth(prevYear, mm) : null,
      }
    })
    const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
    const withP = rows.filter((r) => r.pCurr !== null)
    const avg = mean(withP.map((r) => r.pCurr!))
    // YoY compares the same months in both years only
    const paired = withP.filter((r) => r.pPrev !== null)
    const avgPaired = mean(paired.map((r) => r.pCurr!))
    const avgPrev = mean(paired.map((r) => r.pPrev!))
    return {
      ...c,
      rows,
      avg,
      avgPaired,
      avgPrev,
      avgYoy: avgPaired !== null && avgPrev !== null && avgPrev > 0 ? ((avgPaired - avgPrev) / avgPrev) * 100 : null,
    }
  }), [curr, prev, months, year, prevYear, cy, cm, cd])

  const hasData = fleets.some((f) => f.rows.some((r) => r.pCurr !== null))
  const shownFleets = focusFleet ? fleets.filter((f) => f.code === focusFleet) : fleets

  // ── Chart: all fleets = solid current-year lines; focused = solid vs dashed ─
  const chartData = useMemo(() => months.map((mm) => {
    const row: Record<string, string | number | null> = {
      month: `${MONTH_LABEL[mm]}${mm === partialMm ? "*" : ""}`,
    }
    fleets.forEach((f) => {
      const r = f.rows.find((x) => x.mm === mm)
      row[f.code] = r?.pCurr ?? null
      row[`${f.code} ${prevYear}`] = r?.pPrev ?? null
    })
    return row
  }), [fleets, months, prevYear, partialMm])

  // ── Insights ────────────────────────────────────────────────────────────────
  const insights = useMemo(() => {
    const out: string[] = []
    const withAvg = fleets.filter((f) => f.avg !== null)
    if (!withAvg.length) return out
    const worst = [...withAvg].sort((a, b) => b.avg! - a.avg!)[0]
    const best  = [...withAvg].sort((a, b) => a.avg! - b.avg!)[0]
    out.push(`${worst.code} เฉลี่ยสูงสุด ${worst.avg!.toFixed(2)}% (${worst.name})`)
    if (withAvg.length > 1 && best.code !== worst.code) out.push(`${best.code} ต่ำสุด ${best.avg!.toFixed(2)}%`)
    // skip changes that round to 0%
    const moved = withAvg.filter((f) => f.avgYoy !== null && Math.abs(f.avgYoy) >= 0.5)
    const worsened = moved.filter((f) => f.avgYoy! > 0).sort((a, b) => b.avgYoy! - a.avgYoy!)[0]
    const improved = moved.filter((f) => f.avgYoy! < 0).sort((a, b) => a.avgYoy! - b.avgYoy!)[0]
    if (worsened) out.push(`${worsened.code} แย่กว่าปีก่อน +${worsened.avgYoy!.toFixed(0)}% (${worsened.avgPrev!.toFixed(2)}% → ${worsened.avgPaired!.toFixed(2)}%)`)
    if (improved) out.push(`${improved.code} ดีกว่าปีก่อน ${Math.abs(improved.avgYoy!).toFixed(0)}% (${improved.avgPrev!.toFixed(2)}% → ${improved.avgPaired!.toFixed(2)}%)`)
    return out
  }, [fleets])

  const pctColor = (p: number | null) =>
    p === null ? "text-gray-300" : p >= 10 ? "text-red-500" : p >= 5 ? "text-amber-600" : "text-emerald-700"

  const savePng = async () => {
    const el = slideRef.current
    if (!el || savingPng) return
    setSavingPng(true); setPngError("")
    try {
      const { toBlob } = await import("html-to-image")
      const opts = {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        // the slide uses system fonts — skip web-font embedding, which throws
        // CORS SecurityError on the Google Fonts stylesheet and slows capture
        skipFonts: true,
        filter: (node: Node) => !(node instanceof HTMLElement && node.dataset.noExport !== undefined),
      }
      // WebKit/Safari: first capture can come back blank — warm up, then capture
      await toBlob(el, opts)
      const blob = await toBlob(el, opts)
      if (!blob) throw new Error("capture returned empty image")
      // blob + object URL downloads reliably across Chrome/Safari/Firefox
      // (data: URLs on an un-attached anchor silently fail on Safari)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.download = `breakdown-rate-${year}-${months[0]}-${months[months.length - 1]}${focusFleet ? `-${focusFleet}` : ""}${flagFilter.size ? "-filtered" : ""}.png`
      a.href = url
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      console.error("save png failed", e)
      setPngError("บันทึกรูปไม่สำเร็จ ลองกดอีกครั้ง")
    } finally {
      setSavingPng(false)
    }
  }

  const inputCls =
    "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-gray-200 dark:[color-scheme:dark]"
  const chipOff = "border-gray-200 bg-white text-gray-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-gray-300"

  return (
    <div className="flex flex-col gap-5">
      {/* Controls (outside the exported slide) */}
      <div className="flex flex-wrap items-end gap-3" data-no-export>
        <div className="flex flex-col gap-1">
          <label htmlFor="br-start" className="text-[10px] font-bold uppercase tracking-widest text-gray-400">เดือนเริ่มต้น</label>
          <input
            id="br-start"
            type="month" value={startDraft} min={MIN_MONTH} max={currentMonth}
            onChange={(e) => onStartChange(e.target.value)}
            onBlur={() => setStartDraft(startMonth)}
            className={inputCls}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="br-end" className="text-[10px] font-bold uppercase tracking-widest text-gray-400">เดือนสิ้นสุด</label>
          <input
            id="br-end"
            type="month" value={endDraft} min={startMonth} max={`${year}-12`}
            onChange={(e) => onEndChange(e.target.value)}
            onBlur={() => setEndDraft(endMonth)}
            aria-describedby="br-range-hint"
            className={inputCls}
          />
        </div>
        <p id="br-range-hint" className="pb-2.5 text-[10px] text-gray-400">เลือกได้ในปีเดียวกัน</p>
        {/* Fleet focus chips */}
        <div className="flex w-full flex-wrap items-center gap-1.5 md:ml-auto md:w-auto">
          <button
            type="button"
            aria-pressed={focusFleet === null}
            onClick={() => setFocusFleet(null)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              focusFleet === null
                ? "border-transparent bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                : `${chipOff} hover:border-gray-400`
            }`}
          >
            ทั้งหมด
          </button>
          {CUSTOMERS.map((c) => (
            <button
              key={c.code}
              type="button"
              aria-pressed={focusFleet === c.code}
              title={c.name}
              onClick={() => setFocusFleet((f) => (f === c.code ? null : c.code))}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${focusFleet === c.code ? "" : "bg-white dark:bg-zinc-800"}`}
              style={focusFleet === c.code
                ? { background: c.color, color: "#fff", borderColor: "transparent" }
                : { color: c.color, borderColor: `${c.color}55` }}
            >
              {c.code}
            </button>
          ))}
        </div>
      </div>

      {/* Partner-flag filter */}
      <div className="flex flex-wrap items-center gap-1.5" data-no-export>
        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Partner Flag:</span>
        <button
          type="button"
          aria-pressed={flagFilter.size === 0}
          onClick={() => setFlagFilter(new Set())}
          className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
            flagFilter.size === 0 ? "border-transparent bg-emerald-600 text-white" : `${chipOff} hover:border-emerald-400`
          }`}
        >
          ทั้งหมด
        </button>
        {FLAG_OPTIONS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={flagFilter.has(f)}
            onClick={() => setFlagFilter((prev) => {
              const next = new Set(prev)
              if (next.has(f)) next.delete(f); else next.add(f)
              return next
            })}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              flagFilter.has(f) ? "border-transparent bg-emerald-600 text-white" : `${chipOff} hover:border-emerald-400`
            }`}
          >
            {f}
          </button>
        ))}
        {flagFilter.size > 0 && (
          <span className="text-[10px] text-amber-600 dark:text-amber-400">
            * รถที่ยังไม่มี flag ในคลังข้อมูลจะไม่ถูกนับเมื่อกรอง
          </span>
        )}
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="rounded-full border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-700 transition hover:border-red-500 dark:border-red-800 dark:bg-transparent dark:text-red-300"
          >
            ลองอีกครั้ง
          </button>
        </div>
      )}
      {pngError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" data-no-export>
          {pngError}
        </div>
      )}

      {loading && (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="กำลังโหลดข้อมูล">
          <div className="h-80 animate-pulse rounded-2xl bg-gray-200/60 dark:bg-white/5" />
          <div className="h-96 animate-pulse rounded-2xl bg-gray-200/60 dark:bg-white/5" />
        </div>
      )}

      {!loading && !error && !hasData && (
        <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-400 dark:border-zinc-800 dark:bg-zinc-900">
          ไม่พบข้อมูลช่วง {periodLabel}
          {flagFilter.size > 0 && " ลองกด “ทั้งหมด” ที่ Partner Flag"}
        </div>
      )}

      {!loading && !error && hasData && (
        <section ref={slideRef} className="rounded-2xl bg-white p-4 shadow-sm sm:p-6 2xl:aspect-video">
          {/* Slide header — same anatomy as cost-report slide 2 */}
          <div className="mb-4 flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600">Fleet Reliability</p>
              <h2 className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">Breakdown Rate — ลูกค้าโครงการ</h2>
              <p className="mt-0.5 text-sm text-gray-400">
                {periodLabel} เทียบกับ {prevYear} · % = จำนวน breakdown ÷ (จำนวนรถ × วันในเดือน) · ตัวเลขเล็ก = ครั้ง/วัน
                {partialMm && ` · * ${MONTH_LABEL[partialMm]} นับถึงวันที่ ${cd}`}
              </p>
            </div>
            <div className="flex flex-col gap-1.5 sm:items-end">
              <div className="flex items-center gap-2">
                <p className="text-xs text-gray-300">TDM · BTG · TFG · SCCC · DHL · KN</p>
                <button
                  type="button"
                  data-no-export
                  onClick={savePng}
                  disabled={savingPng}
                  aria-label="บันทึกสไลด์เป็นรูป PNG"
                  className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-gray-500 transition hover:border-gray-400 hover:text-gray-800 disabled:opacity-40"
                >
                  {savingPng ? "กำลังบันทึก…" : "⬇ PNG"}
                </button>
              </div>
              <p className="text-[10px] text-gray-300">รถลูกค้าโครงการ คลังขอนแก่น + คลังลาดกระบัง</p>
              {flagFilter.size > 0 && (
                <div className="flex flex-wrap gap-1 sm:justify-end">
                  {[...flagFilter].map((f) => (
                    <span key={f} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-semibold text-emerald-700">{f}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Trend chart + insights */}
          <div className="mb-5 grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <p className="mb-2 text-xs font-semibold text-gray-700">
                {focusFleet
                  ? `Breakdown Rate รายเดือน — ${focusFleet} · ${year} (เส้นทึบ) vs ${prevYear} (เส้นประ)`
                  : `Breakdown Rate รายเดือน — ${year} · 6 ลูกค้า (คลิกชื่อย่อเพื่อดูทีละราย เทียบกับ ${prevYear})`}
              </p>
              <ResponsiveContainer width="100%" height={focusFleet ? 300 : 260}>
                <ComposedChart data={chartData} margin={{ top: 12, right: 12, left: 0, bottom: focusFleet ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                  <XAxis dataKey="month" interval={0} tick={{ fontSize: 11, fill: "#9ca3af" }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip
                    formatter={(v: unknown, n: unknown) => [v !== null && v !== undefined ? `${Number(v).toFixed(2)}%` : "—", String(n)]}
                    labelStyle={{ fontWeight: 600, fontSize: 12 }}
                    contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #e5e7eb" }}
                  />
                  <Legend formatter={(v) => <span style={{ fontSize: 10, color: "#6b7280" }}>{v}</span>} />
                  {shownFleets.map((f) => (
                    <React.Fragment key={f.code}>
                      {/* isAnimationActive={false}: ⬇ PNG captures the DOM as it
                          stands, so an animating chart exports half-drawn */}
                      <Line dataKey={f.code} name={`${f.code} ${year}`} type="monotone" connectNulls isAnimationActive={false}
                        stroke={f.color} strokeWidth={2.5}
                        dot={{ r: 3.5, fill: f.color, strokeWidth: 0 }} activeDot={{ r: 5 }}>
                        <LabelList dataKey={f.code} position="top" offset={8}
                          style={{ fontSize: 9, fill: f.color, fontWeight: 600 }}
                          formatter={(v: unknown) => (v === null || v === undefined ? "" : `${Number(v).toFixed(1)}%`)} />
                      </Line>
                      {/* previous year only when one fleet is focused — 12 lines
                          with labels can't be read in the all-fleets view */}
                      {focusFleet && (
                        <Line dataKey={`${f.code} ${prevYear}`} name={`${f.code} ${prevYear}`} type="monotone" connectNulls isAnimationActive={false}
                          stroke={f.color} strokeWidth={1.5} strokeDasharray="5 4" strokeOpacity={0.45}
                          dot={{ r: 2, fill: f.color, strokeWidth: 0, fillOpacity: 0.45 }}>
                          <LabelList dataKey={`${f.code} ${prevYear}`} position="bottom" offset={8}
                            style={{ fontSize: 9, fill: "#9ca3af", fontWeight: 500 }}
                            formatter={(v: unknown) => (v === null || v === undefined ? "" : `${Number(v).toFixed(1)}%`)} />
                        </Line>
                      )}
                    </React.Fragment>
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-gray-500">Key Takeaways</p>
              <ul className="space-y-1.5">
                {insights.map((t, i) => (
                  <li key={i} className="flex gap-1.5 text-[11px] leading-snug text-gray-600">
                    <span className="text-emerald-500">•</span>{t}
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-gray-200 pt-2 text-[10px] leading-snug text-gray-400">
                เกณฑ์สี: <span className="font-semibold text-emerald-700">&lt; 5%</span> ·{" "}
                <span className="font-semibold text-amber-600">5–10%</span> ·{" "}
                <span className="font-semibold text-red-500">≥ 10%</span>
                {" "}· ▲▼ เทียบเฉพาะเดือนที่มีข้อมูลทั้งสองปี
              </p>
            </div>
          </div>

          {/* Per-customer cards — 6 in one row (16:9 slide layout) */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {fleets.map((f) => (
              <div key={f.code} className="rounded-xl border border-gray-100 p-3" style={{ borderTop: `3px solid ${f.color}` }}>
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-bold" style={{ color: f.color }}>{f.code}</p>
                  <p className="text-xs">
                    <span className={`font-bold ${pctColor(f.avg)}`}>{f.avg !== null ? `${f.avg.toFixed(2)}%` : "—"}</span>
                    {f.avgYoy !== null && (
                      <span
                        className={`ml-1 text-[10px] font-bold ${f.avgYoy > 0 ? "text-red-500" : "text-emerald-600"}`}
                        title={`เทียบเดือนเดียวกัน: ${f.avgPrev!.toFixed(2)}% → ${f.avgPaired!.toFixed(2)}%`}
                      >
                        {f.avgYoy > 0 ? "▲" : "▼"}{Math.abs(f.avgYoy).toFixed(0)}%
                      </span>
                    )}
                  </p>
                </div>
                <p className="truncate text-[9px] text-gray-400">{f.name}</p>

                <table className="mt-2 w-full text-[10px]">
                  <thead>
                    <tr className="border-b text-left text-[9px] text-gray-400">
                      <th className="py-1 pr-1 font-medium">Mo</th>
                      <th className="py-1 pr-1 font-medium">{yy(year)}</th>
                      <th className="py-1 font-medium">{yy(prevYear)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.map((r) => (
                      <tr key={r.mm} className="border-b last:border-b-0">
                        <td className="py-1 pr-1 text-gray-600">{monthLabel(r.mm)}</td>
                        <td className={`py-1 pr-1 font-semibold tabular-nums ${pctColor(r.pCurr)}`}>
                          {r.pCurr !== null ? `${r.pCurr.toFixed(1)}%` : "—"}
                          {r.nCurr !== null && <span className="ml-0.5 text-[8px] font-normal text-gray-400">{r.nCurr.toFixed(1)}</span>}
                        </td>
                        <td className="py-1 tabular-nums text-gray-500">
                          {r.pPrev !== null ? `${r.pPrev.toFixed(1)}%` : "—"}
                          {r.nPrev !== null && <span className="ml-0.5 text-[8px] text-gray-300">{r.nPrev.toFixed(1)}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
