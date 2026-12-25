"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import { AlertTriangle, Download, RefreshCw } from "lucide-react"
import { GroupFilter } from "@/components/kpi-group-filter"
import { defaultKeptGroups } from "@/lib/kpi-excluded-groups"
import { cn } from "@/lib/utils"

// ─────────────────────────────────────────────────────────────────────────────
// KPI: มูลค่าสินค้าคงคลัง >12 เดือน (Dead Stock) — ไม่เกิน 2% ของยอดควบคุม
// นิยาม (proxy): ยังมีคงเหลือ แต่ไม่มีการเคลื่อนไหว >=12 เดือน · ยิ่งน้อยยิ่งดี
// ─────────────────────────────────────────────────────────────────────────────

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
const FONT_HEAD: React.CSSProperties = { fontFamily: "'Red Hat Display', sans-serif" }
const FONT_MONO: React.CSSProperties = { fontFamily: "'Fira Code', monospace" }

type MonthRow = { ym: string; value: number; grade: number; score: number }
type Center = {
  key: string
  label: string
  target: number
  bands: { grade4: number; grade3: number; grade2: number }
  warehouses: string[]
  months: MonthRow[]
}
type ApiData = { success: boolean; years: number[]; centers: Center[]; error?: string }

type BdCenter = { key: string; months: string[]; productGroups: { name: string; cells: Record<string, number> }[] }
type BdData = { success: boolean; years: number[]; centers: BdCenter[]; error?: string }
type BdStatus = "loading" | "ok" | "error"
const TOP_N = 12

// สีเกรด (cell = พื้น+ตัวอักษร, fg = ตัวอักษร, swatch = กล่องสีในคำอธิบาย)
const GRADE_STYLE: Record<number, { cell: string; fg: string; swatch: string; label: string }> = {
  4: { cell: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300", fg: "text-green-700 dark:text-green-300", swatch: "bg-green-100 dark:bg-green-500/30", label: "เกรด 4" },
  3: { cell: "bg-lime-100 text-lime-700 dark:bg-lime-500/15 dark:text-lime-300", fg: "text-lime-700 dark:text-lime-300", swatch: "bg-lime-100 dark:bg-lime-500/30", label: "เกรด 3" },
  2: { cell: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", fg: "text-amber-700 dark:text-amber-300", swatch: "bg-amber-100 dark:bg-amber-500/30", label: "เกรด 2" },
  0: { cell: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300", fg: "text-red-700 dark:text-red-300", swatch: "bg-red-100 dark:bg-red-500/30", label: "ตก (0 คะแนน)" },
}
const baht = (n: number) => Math.round(n).toLocaleString("en-US")
const monthIdx = (ym: string) => Number(ym.slice(5, 7)) - 1
const gradeLocal = (b: { grade4: number; grade3: number; grade2: number }, v: number) =>
  v <= b.grade4 ? 4 : v <= b.grade3 ? 3 : v <= b.grade2 ? 2 : 0
// เดือนปัจจุบันตามเวลาไทย (YYYY-MM) — เดือนนี้ยังไม่จบ ตัวเลข/เกรดยังเปลี่ยนได้
const bangkokYm = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7)
const PARTIAL_TITLE = "เดือนนี้ยังไม่จบ ตัวเลขยังเปลี่ยนได้"

/** fetch JSON + เช็ค HTTP status ก่อน parse (backend ตอบ HTML ตอน timeout จะไม่โชว์ parse error ดิบ) */
async function getJson<T extends { success: boolean; error?: string }>(url: string, signal: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  let d: T
  try {
    d = (await r.json()) as T
  } catch {
    throw new Error("ข้อมูลที่ได้ไม่ใช่ JSON")
  }
  if (!d.success) throw new Error(d.error || "load failed")
  return d
}

const btnBase = "inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
const btnGreen = `${btnBase} bg-green-600 text-white hover:bg-green-700`
const pill = (active: boolean) =>
  `rounded-lg border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
    active
      ? "border-blue-600 bg-blue-600 text-white"
      : "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-white/10 dark:bg-white/5 dark:text-gray-100"
  }`
const surface = "rounded-2xl border border-gray-200 bg-white dark:border-white/10 dark:bg-neutral-900"
const thCls = "whitespace-nowrap border-b border-gray-200 px-1 py-2 text-center font-bold text-gray-700 dark:border-white/10 dark:text-gray-300"
const tdCls = "whitespace-nowrap border-b border-gray-100 px-1 py-1.5 text-center dark:border-white/5"
// sticky label column ต้องมีพื้นทึบ ไม่งั้นตัวเลขที่เลื่อนผ่านจะทับกัน
// ใช้ cn (tailwind-merge) ตอนต่อ class ที่ชนกัน ไม่งั้น Tailwind v4 เลือกตามลำดับใน CSS ไม่ใช่ลำดับใน className
const labelCls = cn(tdCls, "sticky left-0 z-[1] bg-white text-left font-medium dark:bg-neutral-900")
const groupRowBg = "bg-indigo-50 dark:bg-indigo-950"

export default function DeadstockKpiPage() {
  const [data, setData] = useState<ApiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [bd, setBd] = useState<BdData | null>(null)
  const [bdStatus, setBdStatus] = useState<BdStatus>("loading")
  const [bdErr, setBdErr] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [curYm] = useState(bangkokYm)

  // fetch* ไม่ set state แบบ sync (เรียกจาก effect ได้) · ปุ่มลองใหม่เป็นคน reset สถานะเอง
  const fetchKpi = useCallback((signal: AbortSignal) => {
    getJson<ApiData>("/api/deadstock-kpi", signal)
      .then((d) => {
        setData(d)
        setYear((y) => (y != null && d.years.includes(y) ? y : d.years[d.years.length - 1] ?? null))
      })
      .catch((e: Error) => {
        if (!signal.aborted) setErr(e.message)
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
  }, [])

  const fetchBd = useCallback((signal: AbortSignal) => {
    getJson<BdData>("/api/deadstock-kpi/breakdown", signal)
      .then((d) => {
        setBd(d)
        const all = new Set<string>()
        for (const c of d.centers) for (const p of c.productGroups) all.add(p.name)
        setSelected(new Set(defaultKeptGroups([...all]))) // default = เฉพาะอะไหล่ (ตัด 26 กลุ่ม)
        setBdErr(null)
        setBdStatus("ok")
      })
      .catch((e: Error) => {
        if (signal.aborted) return
        setBdErr(e.message)
        setBdStatus("error")
      })
  }, [])

  const newSignal = () => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    return ac.signal
  }

  const loadAll = () => {
    setLoading(true)
    setErr(null)
    setBdStatus("loading")
    setBdErr(null)
    const s = newSignal()
    fetchKpi(s)
    fetchBd(s)
  }

  // ลองใหม่เฉพาะ breakdown: เก็บ bdErr ไว้ หน้าจะไม่กลับไปจอโหลดทั้งหน้า (แถบเตือนยังอยู่จนโหลดได้)
  const retryBd = () => {
    setBdStatus("loading")
    fetchBd(newSignal())
  }

  useEffect(() => {
    const ac = new AbortController()
    abortRef.current = ac
    fetchKpi(ac.signal)
    fetchBd(ac.signal)
    return () => abortRef.current?.abort()
  }, [fetchKpi, fetchBd])

  const allGroups = useMemo(() => {
    if (!bd) return [] as string[]
    const s = new Set<string>()
    for (const c of bd.centers) for (const p of c.productGroups) s.add(p.name)
    return [...s].sort()
  }, [bd])
  const defaultGroups = useMemo(() => defaultKeptGroups(allGroups), [allGroups])

  const bdOk = bdStatus === "ok" && bd != null
  const sel = useMemo(() => selected ?? new Set(allGroups), [selected, allGroups])
  const noneSelected = bdOk && sel.size === 0
  const isFiltered = bdOk && sel.size < allGroups.length
  const isDefaultSel = bdOk && sel.size === defaultGroups.length && defaultGroups.every((g) => sel.has(g))

  // ยอด KPI คิดใหม่จาก breakdown ตามกลุ่มสินค้าที่เลือก (Σ selected pg) — filter กระทบ KPI ด้วย
  // ถ้าโหลด breakdown ไม่ได้ → ใช้ยอดรวมทุกกลุ่มจาก KPI (มีแถบเตือนบอกผู้ใช้)
  const viewCenters = useMemo<Center[]>(() => {
    if (!data) return []
    if (!bd || bdStatus !== "ok") return data.centers
    const out: Center[] = []
    for (const bc of bd.centers) {
      const spec = data.centers.find((c) => c.key === bc.key)
      if (!spec) continue // ศูนย์ที่ไม่มี spec (เกณฑ์เกรด) ข้ามไป ไม่ให้ทั้งหน้าพัง
      const months = bc.months.map((ym) => {
        const value = bc.productGroups.reduce((s, pg) => s + (sel.has(pg.name) ? pg.cells[ym] ?? 0 : 0), 0)
        const grade = gradeLocal(spec.bands, value)
        return { ym, value: Math.round(value), grade, score: grade * 3 }
      })
      out.push({ ...spec, months })
    }
    return out
  }, [data, bd, bdStatus, sel])

  const yearMonths = useMemo(() => {
    if (year == null) return [] as string[]
    const s = new Set<string>()
    for (const c of viewCenters) for (const m of c.months) if (Number(m.ym.slice(0, 4)) === year) s.add(m.ym)
    return [...s].sort()
  }, [viewCenters, year])

  const rowByYm = (c: Center) => new Map(c.months.map((m) => [m.ym, m]))
  const pgParam = isFiltered && sel.size > 0 ? `&pg=${encodeURIComponent([...sel].join(","))}` : ""
  const filterLabel = !bdOk
    ? "ทุกกลุ่ม (โหลดตัวกรองไม่ได้)"
    : !isFiltered
      ? `ทุกกลุ่ม (${allGroups.length} กลุ่ม)`
      : isDefaultSel
        ? `เฉพาะอะไหล่ (${sel.size}/${allGroups.length} กลุ่ม)`
        : `เลือกเอง ${sel.size}/${allGroups.length} กลุ่ม`
  const monthLabel = (ym: string) => `${TH_MONTHS[monthIdx(ym)]}${ym === curYm ? " (ยังไม่จบเดือน)" : ""}`

  const exportExcel = () => {
    if (!data || year == null || noneSelected) return
    const monthLabels = yearMonths.map(monthLabel)
    const aoa: (string | number)[][] = [
      [`KPI มูลค่าสินค้าคงคลัง >12 เดือน — ปี ${year}`],
      ["ไม่เกิน 2% ของยอดควบคุมในแต่ละศูนย์ · วัดรายเดือน · ยิ่งน้อยยิ่งดี"],
      [`กลุ่มสินค้า: ${filterLabel}`],
      [],
      ["ตัวชี้วัด", "เป้าหมาย", "น้ำหนัก", "คะแนนเต็ม", "Min (เกรด 2)", "Target (เกรด 3)", "Max (เกรด 4)", "ความถี่"],
    ]
    for (const c of data.centers)
      aoa.push([c.label, c.target, 3, 12, c.bands.grade2, c.bands.grade3, c.bands.grade4, "รายเดือน"])
    aoa.push([], ["ตัวชี้วัด", ...monthLabels])
    for (const c of viewCenters) {
      const map = rowByYm(c)
      aoa.push([`${c.key} · เป้า ${c.target}`])
      aoa.push(["มูลค่า (บาท)", ...yearMonths.map((ym) => { const m = map.get(ym); return m ? m.value : "" })])
      aoa.push(["เกรด", ...yearMonths.map((ym) => { const m = map.get(ym); return m ? m.grade : "" })])
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!cols"] = [{ wch: 50 }, ...monthLabels.map(() => ({ wch: 12 }))]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `DeadStock ${year}`)
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/octet-stream" }), `KPI_deadstock_${year}.xlsx`)
  }

  if (loading || (bdStatus === "loading" && bdErr == null && !err))
    return <Shell><div className="p-10 text-gray-500" role="status">กำลังโหลดข้อมูล…</div></Shell>
  if (err)
    return (
      <Shell>
        <div className="p-10" role="alert">
          <div className="font-semibold text-red-700 dark:text-red-400">โหลดข้อมูล Dead Stock ไม่สำเร็จ เซิร์ฟเวอร์อาจตอบช้าหรือล่มอยู่ กดลองใหม่อีกครั้ง</div>
          <div className="mt-1 text-xs text-gray-400">รายละเอียด: {err}</div>
          <button onClick={loadAll} className={`${btnBase} mt-4 bg-blue-600 text-white hover:bg-blue-700`}>
            <RefreshCw className="h-4 w-4" aria-hidden /> ลองใหม่
          </button>
        </div>
      </Shell>
    )
  if (!data || year == null) return <Shell><div className="p-10 text-gray-500">ยังไม่มีข้อมูล Dead Stock</div></Shell>

  const hasPartial = yearMonths.includes(curYm)

  return (
    <Shell>
      <div className="mb-4">
        <h1 className="m-0 text-[26px] font-black text-gray-900 dark:text-gray-100" style={FONT_HEAD}>
          KPI มูลค่าสินค้าคงคลัง &gt;12 เดือน (Dead Stock)
        </h1>
        <p className="mt-1.5 text-sm text-gray-500">ไม่เกิน 2% ของยอดควบคุมในแต่ละศูนย์ · วัดรายเดือน · ยิ่งน้อยยิ่งดี</p>
      </div>

      {/* note about proxy */}
      <div className="mb-5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
        คำนวณจาก movement (ยังมีคงเหลือ + ไม่เคลื่อนไหว ≥12 เดือน)
      </div>

      {/* spec scorecard */}
      <div className={`${surface} mb-6 overflow-x-auto`}>
        <table className="w-full min-w-[760px] border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-[#1F4E78] text-white">
              {["ตัวชี้วัด", "เป้าหมาย", "น้ำหนัก", "คะแนนเต็ม", "Min (เกรด 2)", "Target (เกรด 3)", "Max (เกรด 4)", "ความถี่"].map((h) => (
                <th key={h} className={`whitespace-nowrap px-2 py-2 font-bold ${h === "ตัวชี้วัด" ? "text-left" : "text-center"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="text-gray-900 dark:text-gray-100">
            {data.centers.map((c) => (
              <tr key={c.key} className="border-b border-gray-200 dark:border-white/10">
                <td className="px-2 py-2 font-medium">{c.label}</td>
                {[c.target, 3, 12, c.bands.grade2, c.bands.grade3, c.bands.grade4].map((v, i) => (
                  <td key={i} className="px-2 py-2 text-center" style={FONT_MONO}>{typeof v === "number" && v >= 100 ? baht(v) : v}</td>
                ))}
                <td className="px-2 py-2 text-center">รายเดือน</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* year selector + filter + export */}
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-gray-500">ปี:</span>
        {data.years.map((y) => (
          <button key={y} onClick={() => setYear(y)} aria-pressed={y === year} className={pill(y === year)}>{y}</button>
        ))}
        <span className="ml-auto" />
        {bdOk && <GroupFilter allGroups={allGroups} selected={sel} onChange={setSelected} defaultGroups={defaultGroups} />}
        <button
          onClick={exportExcel}
          disabled={noneSelected}
          title={noneSelected ? "เลือกกลุ่มสินค้าอย่างน้อย 1 กลุ่มก่อน" : `Export ตามตัวกรอง: ${filterLabel}`}
          className={btnGreen}
        >
          <Download className="h-4 w-4" aria-hidden /> Export Excel
        </button>
      </div>

      {bdErr != null && bdStatus !== "ok" && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span>
            โหลดข้อมูลแยกกลุ่มสินค้าไม่ได้ ตัวเลขตอนนี้รวมทุกกลุ่ม ยังไม่ได้ตัดกลุ่มที่ไม่ใช่อะไหล่ ใช้เทียบกับเป้าไม่ได้
            {bdErr && <span className="ml-1 text-gray-400">({bdErr})</span>}
          </span>
          <button onClick={retryBd} disabled={bdStatus === "loading"} className="ml-auto disabled:cursor-wait disabled:opacity-60 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-transparent dark:text-amber-300">
            <RefreshCw className={cn("h-3.5 w-3.5", bdStatus === "loading" && "animate-spin")} aria-hidden />
            {bdStatus === "loading" ? "กำลังโหลด…" : "ลองใหม่"}
          </button>
        </div>
      )}

      {bdOk && (
        <div className={`mb-3 rounded-lg border px-3 py-1.5 text-[12.5px] ${
          noneSelected
            ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            : "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200"
        }`}>
          {noneSelected
            ? "ยังไม่ได้เลือกกลุ่มสินค้า เลือกอย่างน้อย 1 กลุ่ม หรือกด \"เฉพาะอะไหล่\" ในตัวกรอง"
            : `กลุ่มสินค้า: ${filterLabel}${isFiltered ? " · ยอด KPI เกรด แยกกลุ่ม และไฟล์ดิบ คิดเฉพาะกลุ่มที่เลือก" : ""}`}
        </div>
      )}

      {/* monthly pivot */}
      <div className={`${surface} overflow-x-auto`}>
        <table className="w-full min-w-[720px] border-collapse text-xs text-gray-900 dark:text-gray-100">
          <thead>
            <tr className="bg-gray-100">
              <th className={cn(thCls, "sticky left-0 z-[1] min-w-[130px] bg-gray-100 px-2 text-left")}>ตัวชี้วัด</th>
              {yearMonths.map((ym) => (
                <th key={ym} className={thCls} title={ym === curYm ? PARTIAL_TITLE : undefined}>
                  {TH_MONTHS[monthIdx(ym)]}
                  {ym === curYm && <div className="text-[10px] font-normal text-amber-600 dark:text-amber-400">ยังไม่จบเดือน</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {noneSelected ? (
              <tr>
                <td colSpan={yearMonths.length + 1} className="px-4 py-8 text-center text-sm text-gray-500">
                  ยังไม่ได้เลือกกลุ่มสินค้า เลือกอย่างน้อย 1 กลุ่มเพื่อดูยอดและเกรด
                </td>
              </tr>
            ) : (
              viewCenters.map((c) => <CenterRows key={c.key} center={c} yearMonths={yearMonths} rowMap={rowByYm(c)} curYm={curYm} />)
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap gap-3.5 text-xs text-gray-500">
        {[4, 3, 2, 0].map((g) => (
          <span key={g} className="inline-flex items-center gap-1.5">
            <span className={`h-3.5 w-3.5 rounded border border-gray-200 dark:border-white/10 ${GRADE_STYLE[g].swatch}`} />
            {GRADE_STYLE[g].label}
          </span>
        ))}
        {hasPartial && <span>· สีจาง = เดือนนี้ยังไม่จบ ตัวเลขยังเปลี่ยนได้</span>}
      </div>

      {bdOk && year != null && (
        <DsBreakdownSection bd={bd} year={year} selected={sel} filterLabel={filterLabel} curYm={curYm} />
      )}

      {/* raw data download */}
      <div className={`${surface} mt-6 p-4`}>
        <div className="mb-1 text-[15px] font-bold text-gray-900 dark:text-gray-100">ดาวน์โหลดข้อมูลดิบ (Raw Data)</div>
        <div className="mb-3 text-[13px] text-gray-500">
          movement รายรายการ (รับ/จ่าย/ราคาทุน/รหัสสินค้า) ของปี {year} เป็นไฟล์ CSV
          {noneSelected ? " · เลือกกลุ่มสินค้าก่อนจึงจะโหลดได้" : isFiltered ? " · เฉพาะกลุ่มสินค้าที่เลือก" : ""}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {["all", ...data.centers.map((c) => c.key)].map((g) => {
            const label = g === "all" ? "ทุกศูนย์" : g
            const cls = "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold"
            return noneSelected ? (
              <span key={g} aria-disabled="true" className={`${cls} cursor-not-allowed bg-gray-200 text-gray-400 dark:bg-white/10`}>
                <Download className="h-4 w-4" aria-hidden /> {label}
              </span>
            ) : (
              <a
                key={g}
                href={`/api/stock-onhand-kpi/raw?year=${year}&group=${encodeURIComponent(g)}${pgParam}`}
                className={`${cls} bg-blue-600 text-white no-underline hover:bg-blue-700`}
              >
                <Download className="h-4 w-4" aria-hidden /> {label}
              </a>
            )
          })}
        </div>
      </div>
    </Shell>
  )
}

function DsBreakdownSection({ bd, year, selected, filterLabel, curYm }: { bd: BdData; year: number; selected: Set<string>; filterLabel: string; curYm: string }) {
  const [cKey, setCKey] = useState<string>(bd.centers[0]?.key ?? "")
  const center: BdCenter | undefined = bd.centers.find((c) => c.key === cKey) ?? bd.centers[0]
  const months = useMemo(() => (center ? center.months.filter((m) => Number(m.slice(0, 4)) === year) : []), [center, year])

  const { rows, totals } = useMemo(() => {
    const val = (pg: BdCenter["productGroups"][number], ym: string) => pg.cells[ym] ?? 0
    const pgs = (center?.productGroups ?? []).filter((pg) => selected.has(pg.name))
    const ranked = pgs
      .map((pg) => ({ pg, score: months.reduce((s, ym) => s + Math.abs(val(pg, ym)), 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
    const top = ranked.slice(0, TOP_N).map((x) => x.pg)
    const rest = ranked.slice(TOP_N).map((x) => x.pg)
    const rows: { name: string; byMonth: Record<string, number> }[] = top.map((pg) => ({
      name: pg.name,
      byMonth: Object.fromEntries(months.map((ym) => [ym, val(pg, ym)])),
    }))
    if (rest.length)
      rows.push({ name: `อื่นๆ (${rest.length} กลุ่ม)`, byMonth: Object.fromEntries(months.map((ym) => [ym, rest.reduce((s, pg) => s + val(pg, ym), 0)])) })
    const totals: Record<string, number> = Object.fromEntries(months.map((ym) => [ym, pgs.reduce((s, pg) => s + val(pg, ym), 0)]))
    return { rows, totals }
  }, [center, months, selected])

  if (!center) return null
  const noneSelected = selected.size === 0

  const exportBd = () => {
    if (noneSelected) return
    const header = ["กลุ่มสินค้า", ...months.flatMap((ym) => {
      const l = `${TH_MONTHS[monthIdx(ym)]}${ym === curYm ? " (ยังไม่จบเดือน)" : ""}`
      return [`${l} (บาท)`, `${l} %`]
    })]
    const aoa: (string | number)[][] = [
      [`Dead Stock แตกตามกลุ่มสินค้า — ${center.key}`],
      [`ปี ${year} · ตัวเลข (บาท) + สัดส่วน % ต่อเดือน`],
      [`กลุ่มสินค้า: ${filterLabel}`],
      [],
      header,
    ]
    for (const r of rows) {
      const line: (string | number)[] = [r.name]
      for (const ym of months) {
        const v = r.byMonth[ym] ?? 0
        const tot = totals[ym] || 0
        line.push(Math.round(v), Number((tot !== 0 ? (v / tot) * 100 : 0).toFixed(1)))
      }
      aoa.push(line)
    }
    const totalLine: (string | number)[] = ["รวม"]
    for (const ym of months) totalLine.push(Math.round(totals[ym] || 0), 100)
    aoa.push(totalLine)
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!cols"] = [{ wch: 26 }, ...months.flatMap(() => [{ wch: 13 }, { wch: 7 }])]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `DeadStock ${center.key}`.slice(0, 31))
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/octet-stream" }), `KPI_deadstock_breakdown_${center.key.replace(/\./g, "")}_${year}.xlsx`)
  }

  return (
    <div className="mt-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="m-0 text-[19px] font-extrabold text-gray-900 dark:text-gray-100" style={FONT_HEAD}>
            Dead Stock แตกตามกลุ่มสินค้า
          </h2>
          <div className="mt-0.5 text-[13px] text-gray-500">ปี {year} · ตัวเลข (บาท) + สัดส่วน % ต่อเดือน</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {bd.centers.map((c) => (
            <button key={c.key} onClick={() => setCKey(c.key)} aria-pressed={c.key === center.key} className={pill(c.key === center.key)}>{c.key}</button>
          ))}
          <span className="mx-0.5 h-[22px] w-px bg-gray-200 dark:bg-white/10" />
          <button
            onClick={exportBd}
            disabled={noneSelected}
            title={noneSelected ? "เลือกกลุ่มสินค้าอย่างน้อย 1 กลุ่มก่อน" : undefined}
            className={cn(btnGreen, "px-3.5 text-[13px]")}
          >
            <Download className="h-4 w-4" aria-hidden /> Excel
          </button>
        </div>
      </div>

      <div className={`${surface} overflow-x-auto`}>
        <table className="w-full min-w-[720px] border-collapse text-xs text-gray-900 dark:text-gray-100">
          <thead>
            <tr className="bg-gray-100">
              <th className={cn(thCls, "sticky left-0 z-[1] min-w-[130px] bg-gray-100 px-2 text-left")}>กลุ่มสินค้า</th>
              {months.map((ym) => (
                <th key={ym} className={thCls} title={ym === curYm ? PARTIAL_TITLE : undefined}>
                  {TH_MONTHS[monthIdx(ym)]}
                  {ym === curYm && <div className="text-[10px] font-normal text-amber-600 dark:text-amber-400">ยังไม่จบเดือน</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={months.length + 1} className="px-4 py-8 text-center text-sm text-gray-500">
                  {noneSelected ? "ยังไม่ได้เลือกกลุ่มสินค้า เลือกอย่างน้อย 1 กลุ่ม" : `ไม่มี Dead Stock ของ ${center.key} ในกลุ่มที่เลือก ปี ${year}`}
                </td>
              </tr>
            ) : (
              <>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td className={cn(labelCls, "max-w-[200px] whitespace-normal px-2")}>{r.name}</td>
                    {months.map((ym) => {
                      const v = r.byMonth[ym] ?? 0
                      const tot = totals[ym] || 0
                      const pct = tot !== 0 ? (v / tot) * 100 : 0
                      return (
                        <td key={ym} className={`${tdCls} ${ym === curYm ? "opacity-60" : ""}`}>
                          <div className="font-semibold" style={FONT_MONO}>{baht(v)}</div>
                          <div className="text-[11px] text-gray-500">{pct.toFixed(1)}%</div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr className={groupRowBg}>
                  <td className={cn(labelCls, groupRowBg, "px-2 font-extrabold text-blue-900 dark:text-blue-200")}>รวม</td>
                  {months.map((ym) => (
                    <td key={ym} className={`${tdCls} font-bold text-blue-900 dark:text-blue-200 ${ym === curYm ? "opacity-60" : ""}`} style={FONT_MONO}>{baht(totals[ym] || 0)}</td>
                  ))}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function CenterRows({ center, yearMonths, rowMap, curYm }: { center: Center; yearMonths: string[]; rowMap: Map<string, MonthRow>; curYm: string }) {
  return (
    <>
      <tr className={groupRowBg}>
        <td className={cn(labelCls, groupRowBg, "px-2 font-extrabold text-blue-900 dark:text-blue-200")}>{center.key} · เป้า ฿{baht(center.target)}</td>
        {yearMonths.map((ym) => <td key={ym} className={`${tdCls} ${groupRowBg}`} />)}
      </tr>
      <tr>
        <td className={cn(labelCls, "px-2")}>มูลค่า (บาท)</td>
        {yearMonths.map((ym) => {
          const m = rowMap.get(ym)
          if (!m) return <td key={ym} className={tdCls}>–</td>
          const partial = ym === curYm
          return (
            <td key={ym} className={`${tdCls} font-bold ${GRADE_STYLE[m.grade].cell} ${partial ? "opacity-60" : ""}`} style={FONT_MONO}
              title={`${GRADE_STYLE[m.grade].label}${partial ? ` · ${PARTIAL_TITLE}` : ""}`}>
              {baht(m.value)}
            </td>
          )
        })}
      </tr>
      <tr>
        <td className={cn(labelCls, "px-2")}>เกรด</td>
        {yearMonths.map((ym) => {
          const m = rowMap.get(ym)
          if (!m) return <td key={ym} className={tdCls}>–</td>
          return <td key={ym} className={`${tdCls} font-bold ${GRADE_STYLE[m.grade].fg} ${ym === curYm ? "opacity-60" : ""}`}>{m.grade}</td>
        })}
      </tr>
    </>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-7">{children}</div>
    </div>
  )
}
