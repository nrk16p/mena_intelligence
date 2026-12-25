"use client"

import { useEffect, useMemo, useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import {
  Bar, CartesianGrid, ComposedChart, LabelList, Legend, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts"

// ─────────────────────────────────────────────────────────────────────────────
// PM มิกเซอร์ — คลังลาดกระบัง
// ฐานข้อมูล = ใบแจ้งซ่อม (MR) + ประเภทการซ่อม ไม่ใช่จุดประสงค์ในการเบิก
// เพราะปี 2026 มีเพียง 53% ของใบ PM จริงที่ถูกคีย์จุดประสงค์เป็น "PM"
// ─────────────────────────────────────────────────────────────────────────────

// สีของกราฟ (recharts ต้องใช้ค่าสีตรง ๆ) — ใช้ได้ทั้งโหมดสว่างและมืด
const PV = { blue: "#2563EB", blueSoft: "#93C5FD", amber: "#D97706", grey: "#9CA3AF" }
// สีข้อความ/พื้นหลังเป็นคลาส Tailwind เพื่อให้มีโหมดมืด
const C = {
  ink: "text-gray-900 dark:text-gray-100",
  sub: "text-gray-500 dark:text-gray-400",
  grey: "text-gray-400 dark:text-gray-500",
  red: "text-red-600 dark:text-red-400",
  green: "text-green-600 dark:text-green-400",
  amber: "text-amber-600 dark:text-amber-400",
  blue: "text-blue-600 dark:text-blue-400",
  border: "border-gray-200 dark:border-gray-800",
  soft: "bg-gray-50 dark:bg-gray-800/60",
  field: "rounded-lg border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100",
  focus: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
}
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
const FIRST_YEAR = 2025
const RISK_PAGE = 50
const num = (n: number) => Math.round(n).toLocaleString("en-US")
const baht = (n: number) => `฿${num(n)}`
const short = (n: number) => (Math.abs(n) >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `฿${(n / 1e3).toFixed(0)}K` : `฿${num(n)}`)
const pc = (n: number | null, d = 1) => (n === null || !Number.isFinite(n) ? "—" : `${n.toFixed(d)}%`)
const fmtDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—")
const delta = (cur: number, prev: number) => (prev > 0 ? ((cur / prev - 1) * 100) : null)
const signed = (d: number | null, suffix = "%") => (d === null ? "—" : `${d > 0 ? "+" : ""}${d.toFixed(1)}${suffix}`)
const normPlate = (s: string) => s.replace(/[\s-]/g, "").toLowerCase()
/** คำบอกทิศทาง: เพิ่มขึ้น / ลดลง / เท่าเดิม */
const trend = (d: number | null, flat = 0.5) => (d === null ? null : Math.abs(d) < flat ? "เท่าเดิม" : d > 0 ? "เพิ่มขึ้น" : "ลดลง")

// ── shapes (mirror lib/pm-mixer.ts) ─────────────────────────────────────────
type YearStat = {
  year: number; pmMrs: number; pmTasks: number; platesPm: number; platesAll: number
  coverage: number; freq: number; cost: number; perMr: number; perPlate: number
  mrsAll: number; costAll: number; shareMrs: number; shareCost: number
}
type Side = { trucks: number; pmTrucks: number; pmMrs: number; cost: number }
type SplitRow = { key: string; cur: Side; prev: Side }
type MonthRow = { month: number; curMrs: number; curCost: number; prevMrs: number; prevCost: number }
type IntervalRow = { year: number; pairs: number; kmPairs: number
                     medianDays: number | null; medianKm: number | null
                     over15k: number; over20k: number; over30k: number }
type BasketRow = { year: number; repairType: string; mrs: number; noPartsPct: number
                   avgItems: number; items: Record<string, number>; laborPct: number }
// vehicleNo อาจยังไม่มาจาก backend ที่ยังไม่ sync lib รุ่นใหม่ — ทำเป็น optional
type RiskRow = { plate: string; vehicleNo?: string; customer: string; age: number | null; mrs: number; pmCount: number
                 lastPm: string | null; daysSince: number | null; kmSince: number | null
                 kmNow: number | null; level: "A" | "B" | "C"; kmSuspect: boolean }
type Api = {
  success: boolean; error?: string; cached?: boolean
  meta: { branch: string; curYear: number; prevYear: number; monthTo: number; asOf: string
          mrTotal: number; mrMixer: number; mixerPct: number; generatedAt: string }
  overview: YearStat[]
  byType: SplitRow[]; byFleet: SplitRow[]; byAge: SplitRow[]; byOwner: SplitRow[]; byBrand: SplitRow[]
  monthly: MonthRow[]; interval: IntervalRow[]; basket: BasketRow[]; risk: RiskRow[]
  riskSummary: { fleetSize: number; never: number; overKm: number; overDays: number; kmSuspect: number
                 total: number; byLevel: Record<string, number>; byFleet: { key: string; n: number }[] }
}

const ITEM_COLS = [
  { key: "engineOil", label: "น้ำมันเครื่อง" }, { key: "oilFilter", label: "กรองเครื่อง" },
  { key: "fuelFilter", label: "กรองโซล่า" }, { key: "gearOil", label: "น้ำมันเกียร์" },
  { key: "diffOil", label: "เฟืองท้าย" }, { key: "grease", label: "จารบี" },
]
const SPLITS = [
  { key: "byFleet", label: "ฟลีต/ลูกค้า" }, { key: "byAge", label: "อายุรถ" },
  { key: "byOwner", label: "เจ้าของรถ" }, { key: "byBrand", label: "ยี่ห้อ" },
] as const
const LEVELS: Record<RiskRow["level"], { label: string; bg: string }> = {
  A: { label: "A ไม่ได้ทำ PM เลย", bg: "bg-red-600 border-red-600" },
  B: { label: "B วิ่งเกิน 25,000 กม.", bg: "bg-amber-600 border-amber-600" },
  C: { label: "C เกินเกณฑ์", bg: "bg-blue-600 border-blue-600" },
}
const pillOff = `border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400 ${C.focus}`

// ปี/เดือนปัจจุบันตามเวลาไทย — server (UTC) กับเบราว์เซอร์ได้ค่าเดียวกัน ไม่เพี้ยนช่วงตี 0–7 ของวันที่ 1
function bkkNow() {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit" })
    .format(new Date()).split("-").map(Number)
  return { y, m }
}
// ค่าเริ่มต้น: เดือนที่จบแล้วล่าสุด · เดือน ม.ค. ยังไม่มีเดือนที่จบในปีนี้ → ดูทั้งปีก่อน
function defaultFilter({ y, m }: { y: number; m: number }) {
  return m === 1
    ? { year: String(y - 1), monthTo: "12" }
    : { year: String(y), monthTo: String(m - 1) }
}

// ── small presentational bits ───────────────────────────────────────────────
function Card({ title, value, sub, tone = "ink", foot }: {
  title: string; value: string; sub?: string; tone?: "ink" | "red" | "green" | "amber"; foot?: string
}) {
  return (
    <div className={`min-w-0 rounded-2xl border bg-white px-4 py-4 sm:px-5 ${C.border}`}>
      <p className={`text-xs ${C.sub}`}>{title}</p>
      <p className={`mt-1 break-words text-2xl font-bold tabular-nums sm:text-3xl ${C[tone]}`}>{value}</p>
      {sub && <p className={`mt-0.5 text-xs ${C.sub}`}>{sub}</p>}
      {foot && <p className={`mt-1.5 border-t pt-1.5 text-[10px] leading-snug ${C.sub} ${C.border}`}>{foot}</p>}
    </div>
  )
}
function Delta({ cur, prev, invert = false, suffix = "%" }: { cur: number; prev: number; invert?: boolean; suffix?: string }) {
  const d = delta(cur, prev)
  if (d === null) return <span className={C.grey}>—</span>
  const good = invert ? d < 0 : d > 0
  return <span className={Math.abs(d) < 0.5 ? C.sub : good ? C.green : C.red}>{signed(d, suffix)}</span>
}
function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl border bg-white p-4 sm:p-5 ${C.border}`}>
      <div className="mb-3">
        <h2 className={`text-sm font-bold ${C.ink}`}>{title}</h2>
        {note && <p className={`mt-0.5 text-xs ${C.sub}`}>{note}</p>}
      </div>
      {children}
    </section>
  )
}

type Result = { key: string; data?: Api; err?: string }

export default function PmMixerPage() {
  const [init] = useState(() => defaultFilter(bkkNow()))
  const [year, setYear] = useState(init.year)
  const [monthTo, setMonthTo] = useState(init.monthTo)
  const [reloadN, setReloadN] = useState(0)
  const [res, setRes] = useState<Result | null>(null)
  const [split, setSplit] = useState<(typeof SPLITS)[number]["key"]>("byFleet")
  const [riskLevel, setRiskLevel] = useState<"all" | RiskRow["level"]>("all")
  const [riskFleet, setRiskFleet] = useState("all")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(0)

  const { y: thisYear, m: thisMonth } = bkkNow()
  const yearOptions = Array.from({ length: Math.max(1, thisYear - FIRST_YEAR + 1) }, (_, i) => String(thisYear - i))

  // ผลลัพธ์ผูกกับตัวกรองที่ขอ — เปลี่ยนตัวกรองแล้วข้อมูลชุดเก่าจะไม่โชว์ใต้ตัวกรองใหม่
  const reqKey = `${year}|${monthTo}|${reloadN}`
  const loading = res?.key !== reqKey
  const data = !loading ? res?.data ?? null : null
  const err = !loading ? res?.err ?? null : null

  useEffect(() => {
    const ac = new AbortController()
    const key = `${year}|${monthTo}|${reloadN}`
    fetch(`/api/pm-mixer?year=${year}&monthTo=${monthTo}`, { cache: "no-store", signal: ac.signal })
      .then(async r => {
        if (ac.signal.aborted) return
        // 502/504 จาก rewrite ไป backend เป็นหน้า HTML ไม่ใช่ JSON — อย่าโชว์ข้อความดิบ
        const j = (await r.json().catch(() => null)) as Api | null
        if (ac.signal.aborted) return
        if (r.status === 401) setRes({ key, err: "หลุดจากระบบ รีเฟรชหน้าแล้วเข้าสู่ระบบใหม่" })
        else if (r.status === 403) setRes({ key, err: "ไม่มีสิทธิ์ดูหน้านี้ ติดต่อแอดมิน" })
        else if (!r.ok || !j?.success) setRes({ key, err: `โหลดข้อมูลไม่สำเร็จ (รหัส ${r.status}) ลองกดโหลดใหม่` })
        else setRes({ key, data: j })
      })
      .catch(() => {
        if (ac.signal.aborted) return
        setRes({ key, err: "โหลดข้อมูลไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองกดโหลดใหม่" })
      })
    return () => ac.abort()
  }, [year, monthTo, reloadN])

  const prev = data?.overview[0]
  const cur = data?.overview[1]

  // แสดงทุกเดือนในช่วงที่เลือก (ม.ค.–ถึงเดือน) รวมเดือนที่เป็น 0
  const chart = useMemo(() => (data?.monthly ?? [])
    .filter(m => m.month <= (data?.meta.monthTo ?? 12))
    .map(m => ({ month: TH_MONTHS[m.month - 1], cur: m.curMrs, prev: m.prevMrs,
                 curCost: m.curCost, prevCost: m.prevCost })), [data])

  // ฟลีตที่เลือกไว้ไม่มีในข้อมูลชุดใหม่ → กลับเป็นทุกฟลีต
  const fleet = data?.riskSummary.byFleet.some(f => f.key === riskFleet) ? riskFleet : "all"
  const risk = useMemo(() => {
    const q = normPlate(search.trim())
    return (data?.risk ?? []).filter(r =>
      (riskLevel === "all" || r.level === riskLevel) &&
      (fleet === "all" || r.customer === fleet) &&
      (!q || normPlate(r.plate).includes(q) || normPlate(r.vehicleNo ?? "").includes(q)))
  }, [data, riskLevel, fleet, search])
  const pageCount = Math.max(1, Math.ceil(risk.length / RISK_PAGE))
  const pg = Math.min(page, pageCount - 1)
  const riskPage = risk.slice(pg * RISK_PAGE, (pg + 1) * RISK_PAGE)

  function changeYear(y: string) {
    setYear(y)
    // ปีนี้ยังไม่ถึงเดือนข้างหน้า — ดึงเดือนกลับมาไม่เกินเดือนปัจจุบัน
    if (Number(y) === thisYear && Number(monthTo) > thisMonth) setMonthTo(String(thisMonth))
    setPage(0)
  }

  function exportXlsx() {
    if (!data) return
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.overview.map(o => ({
      ปี: o.year, "ใบ PM": o.pmMrs, "คันที่ได้ PM": o.platesPm, "รถทั้งหมด": o.platesAll,
      "%ครอบคลุม": +o.coverage.toFixed(1), "ครั้ง/คัน": +o.freq.toFixed(2), "ค่าใช้จ่าย": Math.round(o.cost),
      "บาท/ใบ": Math.round(o.perMr), "%ของใบซ่อมทั้งหมด": +o.shareMrs.toFixed(1),
      "%ของค่าซ่อมทั้งหมด": +o.shareCost.toFixed(1),
    }))), "ภาพรวม")
    const splitSheet = (rows: SplitRow[]) => rows.map(r => ({
      รายการ: r.key,
      [`รถ ${data.meta.prevYear}`]: r.prev.trucks, [`ได้ PM ${data.meta.prevYear}`]: r.prev.pmTrucks,
      [`%ครอบคลุม ${data.meta.prevYear}`]: r.prev.trucks ? +(r.prev.pmTrucks / r.prev.trucks * 100).toFixed(1) : "",
      [`ใบ PM ${data.meta.prevYear}`]: r.prev.pmMrs, [`บาท ${data.meta.prevYear}`]: Math.round(r.prev.cost),
      [`รถ ${data.meta.curYear}`]: r.cur.trucks, [`ได้ PM ${data.meta.curYear}`]: r.cur.pmTrucks,
      [`%ครอบคลุม ${data.meta.curYear}`]: r.cur.trucks ? +(r.cur.pmTrucks / r.cur.trucks * 100).toFixed(1) : "",
      [`ใบ PM ${data.meta.curYear}`]: r.cur.pmMrs, [`บาท ${data.meta.curYear}`]: Math.round(r.cur.cost),
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(splitSheet(data.byFleet)), "ตามฟลีต")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(splitSheet(data.byAge)), "ตามอายุรถ")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.basket.map(b => ({
      ปี: b.year, ชนิด: b.repairType, "ใบ PM": b.mrs, "รายการเฉลี่ย/ใบ": +b.avgItems.toFixed(2),
      ...Object.fromEntries(ITEM_COLS.map(c => [c.label, +(b.items[c.key] ?? 0).toFixed(1)])),
      "%มีค่าแรง/เหมา": +b.laborPct.toFixed(1), "%ใบไม่มีรายการ": +b.noPartsPct.toFixed(1),
    }))), "ความครบถ้วน")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.risk.map(r => ({
      ระดับ: LEVELS[r.level].label, ทะเบียน: r.plate, เบอร์รถ: r.vehicleNo ?? "", ฟลีต: r.customer, อายุ: r.age ?? "",
      "ใบซ่อมปีนี้": r.mrs, "จำนวน PM": r.pmCount, "PM ล่าสุด": fmtDate(r.lastPm),
      "วันตั้งแต่ PM": r.daysSince ?? "", "กม.ตั้งแต่ PM": r.kmSince ?? "",
      "เลขไมล์ล่าสุด": r.kmNow ?? "", "เลขไมล์น่าสงสัย": r.kmSuspect ? "ใช่" : "",
    }))), "รถหลุด PM")
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    const mm = String(data.meta.monthTo).padStart(2, "0")
    saveAs(new Blob([buf], { type: "application/octet-stream" }), `pm-mixer-ladkrabang-${data.meta.curYear}-01-${mm}.xlsx`)
  }

  // ── สรุปสำหรับที่ประชุม: เลือกคำตามทิศทางของตัวเลขจริง ─────────────────────
  const summary = (() => {
    if (!data || !cur || !prev) return null
    const iv0 = data.interval[0], iv1 = data.interval[1]
    const dCov = cur.coverage - prev.coverage
    const covWord = trend(dCov)
    const fleetFlat = prev.platesAll > 0 && Math.abs(cur.platesAll - prev.platesAll) <= prev.platesAll * 0.02
    const fleetWord = fleetFlat ? "ขนาดฟลีตใกล้เคียงเดิม" : cur.platesAll > prev.platesAll ? "รถเข้าซ่อมมากขึ้น" : "รถเข้าซ่อมน้อยลง"
    const dCost = delta(cur.cost, prev.cost)
    const dPer = delta(cur.perMr, prev.perMr)
    const kmWord = iv0.medianKm !== null && iv1.medianKm !== null ? trend(delta(iv1.medianKm, iv0.medianKm)) : null
    const over20Word = trend(iv1.over20k - iv0.over20k)
    return { dCov, covWord, fleetWord, dCost, dPer, kmWord, over20Word, iv0, iv1 }
  })()

  return (
    <div className="min-h-screen bg-gray-50 p-3 sm:p-6 dark:bg-gray-950">
      <div className="mx-auto max-w-[1400px] space-y-5">

        {/* ── header ─────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-widest ${C.green}`}>
              Preventive Maintenance
            </p>
            <h1 className={`mt-1 text-xl font-bold sm:text-2xl ${C.ink}`}>PM มิกเซอร์ — คลังลาดกระบัง</h1>
            <p className={`mt-0.5 text-sm ${C.sub}`}>
              ม.ค.–{TH_MONTHS[Number(monthTo) - 1]} {year} เทียบ {Number(year) - 1} · นับจากใบแจ้งซ่อม (MR) และประเภทการซ่อม
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="ปี" value={year} onChange={e => changeYear(e.target.value)}
              className={`${C.field} ${C.focus} px-3 py-1.5 text-sm`}>
              {yearOptions.map(y => <option key={y} value={y}>ปี {y}</option>)}
            </select>
            <select aria-label="ถึงเดือน" value={monthTo} onChange={e => { setMonthTo(e.target.value); setPage(0) }}
              className={`${C.field} ${C.focus} px-3 py-1.5 text-sm`}>
              {TH_MONTHS.map((m, i) => {
                const isThisYear = Number(year) === thisYear
                return (
                  <option key={m} value={i + 1} disabled={isThisYear && i + 1 > thisMonth}>
                    ถึง {m}{isThisYear && i + 1 === thisMonth ? " (ยังไม่จบเดือน)" : ""}
                  </option>
                )
              })}
            </select>
            <button type="button" onClick={exportXlsx} disabled={!data}
              className={`${C.field} ${C.focus} px-3 py-1.5 text-sm font-medium disabled:opacity-40`}>ดาวน์โหลด Excel</button>
          </div>
        </div>

        {loading && (
          <div role="status" className={`rounded-2xl border bg-white p-10 text-center text-sm ${C.border} ${C.sub}`}>
            กำลังคำนวณจากใบแจ้งซ่อม…
          </div>
        )}
        {err && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <span>{err}</span>
            <button type="button" onClick={() => setReloadN(n => n + 1)}
              className={`rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-transparent dark:text-red-300 ${C.focus}`}>
              โหลดใหม่
            </button>
          </div>
        )}

        {data && cur && prev && summary && (
          <>
            {cur.mrsAll === 0 && (
              <div className={`rounded-2xl border bg-white p-4 text-sm ${C.border} ${C.sub}`}>
                ยังไม่มีใบแจ้งซ่อมมิกเซอร์ในช่วง ม.ค.–{TH_MONTHS[data.meta.monthTo - 1]} {data.meta.curYear} ตัวเลขด้านล่างจึงเป็น 0
              </div>
            )}

            {/* ── KPI ───────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Card title="ความครอบคลุม PM" value={pc(cur.coverage)}
                tone={cur.coverage >= 95 ? "green" : cur.coverage >= 85 ? "amber" : "red"}
                sub={`${num(cur.platesPm)} จาก ${num(cur.platesAll)} คัน · ปี ${data.meta.prevYear}: ${pc(prev.coverage)}`}
                foot="นับรถที่เข้าซ่อมในช่วงเดียวกัน — เป้าหมายที่เสนอคือ ≥95%" />
              <Card title="ใบ PM" value={num(cur.pmMrs)}
                sub={`ปี ${data.meta.prevYear}: ${num(prev.pmMrs)} ใบ · ${signed(delta(cur.pmMrs, prev.pmMrs))}`}
                foot={`คิดเป็น ${pc(cur.shareMrs)} ของใบซ่อมทั้งหมด (ปีก่อน ${pc(prev.shareMrs)})`} />
              <Card title="ค่าใช้จ่าย PM" value={short(cur.cost)}
                sub={`${baht(cur.perMr)}/ใบ · ปีก่อน ${baht(prev.perMr)}/ใบ`}
                foot={`คิดเป็น ${pc(cur.shareCost)} ของค่าซ่อมทั้งหมด`} />
              <Card title="รถที่หลุด PM" value={num(data.riskSummary.total)} tone="red"
                sub={`${pc(data.riskSummary.total / data.riskSummary.fleetSize * 100, 0)} ของ ${num(data.riskSummary.fleetSize)} คัน`}
                foot={`ไม่ได้ทำเลย ${data.riskSummary.never} · เกิน 15,000 กม. ${data.riskSummary.overKm} · เกิน 180 วัน ${data.riskSummary.overDays}`} />
            </div>

            {/* ── monthly ───────────────────────────────────────────────── */}
            <Section title="จำนวนใบ PM รายเดือน" note={`แท่ง = ${data.meta.curYear} · แท่งจาง = ${data.meta.prevYear} · เส้น = ค่าใช้จ่าย ${data.meta.curYear}`}>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={chart} margin={{ top: 24, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={PV.grey} strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="month" interval={0} tick={{ fontSize: 11, fill: PV.grey }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="l" tick={{ fontSize: 10, fill: PV.grey }} axisLine={false} tickLine={false} width={38} />
                  <YAxis yAxisId="r" orientation="right" tickFormatter={v => short(Number(v))}
                    tick={{ fontSize: 10, fill: PV.grey }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip formatter={(v, n) => [String(n).includes("บาท") ? baht(Number(v)) : `${num(Number(v))} ใบ`, String(n)]}
                    contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #E5E7EB", color: "#111827" }} />
                  <Legend formatter={v => <span style={{ fontSize: 11, color: PV.grey }}>{v}</span>} />
                  <Bar yAxisId="l" dataKey="prev" name={`ใบ PM ${data.meta.prevYear}`} fill={PV.blueSoft} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    <LabelList dataKey="prev" position="top" style={{ fontSize: 9, fill: PV.grey }} />
                  </Bar>
                  <Bar yAxisId="l" dataKey="cur" name={`ใบ PM ${data.meta.curYear}`} fill={PV.blue} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    <LabelList dataKey="cur" position="top" style={{ fontSize: 10, fontWeight: 600, fill: PV.blue }} />
                  </Bar>
                  <Line yAxisId="r" dataKey="curCost" name={`บาท ${data.meta.curYear}`} stroke={PV.amber}
                    strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false}>
                    <LabelList dataKey="curCost" position="top" offset={8} formatter={v => short(Number(v))}
                      style={{ fontSize: 9, fill: PV.amber }} />
                  </Line>
                </ComposedChart>
              </ResponsiveContainer>
            </Section>

            {/* ── PM type + interval ────────────────────────────────────── */}
            <div className="grid gap-5 lg:grid-cols-2">
              <Section title="ชนิดของงาน PM" note="นับเป็นจำนวนงาน (task) — ใบเดียวมีงาน PM ได้หลายชนิด">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className={`border-b text-left ${C.sub} ${C.border}`}>
                        <th className="py-2 font-medium">ประเภท</th>
                        <th className="py-2 text-right font-medium">งาน {data.meta.prevYear}</th>
                        <th className="py-2 text-right font-medium">งาน {data.meta.curYear}</th>
                        <th className="py-2 text-right font-medium">บาท {data.meta.prevYear}</th>
                        <th className="py-2 text-right font-medium">บาท {data.meta.curYear}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byType.map(r => (
                        <tr key={r.key} className={`border-b last:border-0 ${C.border}`}>
                          <td className={`py-2 ${C.ink}`}>{r.key}</td>
                          <td className={`py-2 text-right tabular-nums ${C.sub}`}>{num(r.prev.pmTrucks)}</td>
                          <td className={`py-2 text-right font-semibold tabular-nums ${C.ink}`}>{num(r.cur.pmTrucks)}
                            <span className="ml-1 text-[10px]"><Delta cur={r.cur.pmTrucks} prev={r.prev.pmTrucks} /></span>
                          </td>
                          <td className={`py-2 text-right tabular-nums ${C.sub}`}>{short(r.prev.cost)}</td>
                          <td className={`py-2 text-right font-semibold tabular-nums ${C.ink}`}>{short(r.cur.cost)}</td>
                        </tr>
                      ))}
                      {!data.byType.length && (
                        <tr><td colSpan={5} className={`py-6 text-center ${C.sub}`}>ไม่มีงาน PM ในช่วงนี้</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Section>

              <Section title="ระยะห่างระหว่าง PM แต่ละครั้ง"
                note={`ช่วง ม.ค.–${TH_MONTHS[data.meta.monthTo - 1]} ของแต่ละปี · วัดจากเลขไมล์ในใบแจ้งซ่อม — ตัดใบที่ไม่ได้กรอกเลขไมล์ออก`}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {data.interval.map(iv => (
                    <div key={iv.year} className={`rounded-xl p-4 ${C.soft}`}>
                      <p className={`text-xs font-bold ${iv.year === data.meta.curYear ? C.blue : C.sub}`}>ปี {iv.year}</p>
                      <p className={`mt-2 text-2xl font-bold tabular-nums ${C.ink}`}>
                        {iv.medianKm !== null ? num(iv.medianKm) : "—"} <span className={`text-sm font-normal ${C.sub}`}>กม.</span>
                      </p>
                      <p className={`text-xs ${C.sub}`}>มัธยฐาน · {iv.medianDays ?? "—"} วัน</p>
                      <p className={`text-[10px] ${C.grey}`}>{num(iv.pairs)} ช่วง PM · วัดเลขไมล์ได้ {num(iv.kmPairs)}</p>
                      <div className={`mt-3 space-y-1 border-t pt-2 text-[11px] ${C.border}`}>
                        {([["เกิน 15,000 กม.", iv.over15k], ["เกิน 20,000 กม.", iv.over20k], ["เกิน 30,000 กม.", iv.over30k]] as const).map(([l, v]) => (
                          <div key={l} className="flex justify-between">
                            <span className={C.sub}>{l}</span>
                            <span className={`font-semibold tabular-nums ${v > 20 ? C.red : v > 10 ? C.amber : C.ink}`}>{pc(v)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            </div>

            {/* ── splits ────────────────────────────────────────────────── */}
            <Section title="ความครอบคลุม PM แยกตามมิติ" note="ครอบคลุม = คันที่ได้ทำ PM ÷ คันที่เข้าซ่อมในช่วงเดียวกัน">
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="แยกตาม">
                {SPLITS.map(s => (
                  <button key={s.key} type="button" onClick={() => setSplit(s.key)} aria-pressed={split === s.key}
                    className={`rounded-full border px-3 py-1 text-xs font-medium ${split === s.key
                      ? `border-blue-600 bg-blue-600 text-white ${C.focus}` : pillOff}`}>{s.label}</button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-xs">
                  <thead>
                    <tr className={`border-b text-left ${C.sub} ${C.border}`}>
                      <th className="py-2 font-medium">รายการ</th>
                      <th className="py-2 text-right font-medium">รถ {data.meta.prevYear}</th>
                      <th className="py-2 text-right font-medium">ครอบคลุม {data.meta.prevYear}</th>
                      <th className="py-2 text-right font-medium">รถ {data.meta.curYear}</th>
                      <th className="py-2 text-right font-medium">ครอบคลุม {data.meta.curYear}</th>
                      <th className="py-2 text-right font-medium">Δ จุด</th>
                      <th className="py-2 text-right font-medium">ใบ PM</th>
                      <th className="py-2 text-right font-medium">บาท {data.meta.curYear}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data[split] as SplitRow[]).filter(r => r.cur.trucks + r.prev.trucks >= 3).map(r => {
                      const cp = r.prev.trucks ? r.prev.pmTrucks / r.prev.trucks * 100 : null
                      const cc = r.cur.trucks ? r.cur.pmTrucks / r.cur.trucks * 100 : null
                      const dd = cp !== null && cc !== null ? cc - cp : null
                      return (
                        <tr key={r.key} className={`border-b last:border-0 ${C.border}`}>
                          <td className={`py-2 ${C.ink}`}>{r.key}</td>
                          <td className={`py-2 text-right tabular-nums ${C.sub}`}>{num(r.prev.trucks)}</td>
                          <td className={`py-2 text-right tabular-nums ${C.sub}`}>{pc(cp, 0)}</td>
                          <td className={`py-2 text-right tabular-nums ${C.ink}`}>{num(r.cur.trucks)}</td>
                          <td className={`py-2 text-right font-semibold tabular-nums ${cc === null ? C.grey : cc >= 95 ? C.green : cc >= 85 ? C.ink : C.red}`}>{pc(cc, 0)}</td>
                          <td className={`py-2 text-right font-semibold tabular-nums ${dd === null ? C.grey : dd >= 0 ? C.green : C.red}`}>
                            {dd === null ? "—" : `${dd > 0 ? "+" : ""}${dd.toFixed(0)}`}
                          </td>
                          <td className={`py-2 text-right tabular-nums ${C.sub}`}>{num(r.prev.pmMrs)} → {num(r.cur.pmMrs)}</td>
                          <td className={`py-2 text-right tabular-nums ${C.ink}`}>{short(r.cur.cost)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Section>

            {/* ── basket ────────────────────────────────────────────────── */}
            <Section title="ความครบถ้วนของรายการในใบ PM"
              note="% ของใบ PM ที่มีรายการนั้นเบิกจริง — ใบที่จ่ายเหมาให้ศูนย์บริการจะไม่มีรายการอะไหล่ในระบบ จึงต้องอ่านคู่กับคอลัมน์ค่าแรง/เหมา">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs">
                  <thead>
                    <tr className={`border-b text-left ${C.sub} ${C.border}`}>
                      <th className="py-2 font-medium">ปี</th>
                      <th className="py-2 font-medium">ชนิด PM</th>
                      <th className="py-2 text-right font-medium">ใบ</th>
                      {ITEM_COLS.map(c => <th key={c.key} className="py-2 text-right font-medium">{c.label}</th>)}
                      <th className="py-2 text-right font-medium">รายการ/ใบ</th>
                      <th className="py-2 text-right font-medium">ค่าแรง/เหมา</th>
                      <th className="py-2 text-right font-medium">ใบไม่มีรายการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.basket.map(b => (
                      <tr key={`${b.year}-${b.repairType}`} className={`border-b last:border-0 ${C.border}`}>
                        <td className={`py-2 tabular-nums ${b.year === data.meta.curYear ? C.ink : C.sub}`}>{b.year}</td>
                        <td className={`py-2 ${C.ink}`}>{b.repairType}</td>
                        <td className={`py-2 text-right tabular-nums ${C.ink}`}>{num(b.mrs)}</td>
                        {ITEM_COLS.map(c => {
                          const v = b.items[c.key] ?? 0
                          return <td key={c.key}
                            className={`py-2 text-right tabular-nums ${v >= 90 ? C.green : v >= 50 ? C.ink : v >= 20 ? C.amber : C.grey}`}>{pc(v, 0)}</td>
                        })}
                        <td className={`py-2 text-right font-semibold tabular-nums ${C.ink}`}>{b.avgItems.toFixed(2)}</td>
                        <td className={`py-2 text-right tabular-nums ${b.laborPct > 50 ? C.amber : C.sub}`}>{pc(b.laborPct, 0)}</td>
                        <td className={`py-2 text-right tabular-nums ${b.noPartsPct > 20 ? C.amber : C.sub}`}>{pc(b.noPartsPct, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={`mt-3 rounded-xl p-3 text-[11px] leading-relaxed ${C.soft} ${C.sub}`}>
                <b className={C.ink}>วิธีอ่าน:</b> แถว PMศูนย์บริการที่มีค่าแรง/เหมาเกือบ 100% แต่รายการอะไหล่ต่ำ
                ไม่ได้แปลว่าศูนย์ไม่ได้เปลี่ยนอะไหล่ — แต่แปลว่าอะไหล่ไม่ได้ผ่านสต็อกเรา จึงไม่ปรากฏในระบบ
                ส่วน &ldquo;ระบบบำรุงรักษา&rdquo; ที่แทบไม่มีน้ำมันเครื่องเลย คืองานบำรุงรักษาย่อย ไม่ใช่การเปลี่ยนถ่าย
              </p>
            </Section>

            {/* ── risk ──────────────────────────────────────────────────── */}
            <Section title={`รถที่ต้องตามเก็บ PM — ${num(data.risk.length)} คัน`}
              note={`ณ ${fmtDate(data.meta.asOf)} · เกณฑ์ที่ใช้: ไม่ได้ทำ PM เลยในปี ${data.meta.curYear} หรือวิ่งเกิน 15,000 กม. หรือเกิน 180 วันนับจาก PM ครั้งล่าสุด`}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => { setRiskLevel("all"); setPage(0) }} aria-pressed={riskLevel === "all"}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${riskLevel === "all"
                    ? `border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900 ${C.focus}` : pillOff}`}>
                  ทั้งหมด {data.risk.length}
                </button>
                {(Object.keys(LEVELS) as RiskRow["level"][]).map(l => (
                  <button key={l} type="button" onClick={() => { setRiskLevel(l); setPage(0) }} aria-pressed={riskLevel === l}
                    className={`rounded-full border px-3 py-1 text-xs font-medium ${riskLevel === l
                      ? `${LEVELS[l].bg} text-white ${C.focus}` : pillOff}`}>
                    {LEVELS[l].label} {data.riskSummary.byLevel[l] ?? 0}
                  </button>
                ))}
                <select aria-label="ฟลีต" value={fleet} onChange={e => { setRiskFleet(e.target.value); setPage(0) }}
                  className={`${C.field} ${C.focus} px-2 py-1 text-xs`}>
                  <option value="all">ทุกฟลีต</option>
                  {data.riskSummary.byFleet.map(f => <option key={f.key} value={f.key}>{f.key} ({f.n})</option>)}
                </select>
                <input type="search" aria-label="ค้นทะเบียนหรือเบอร์รถ" value={search}
                  onChange={e => { setSearch(e.target.value); setPage(0) }} placeholder="ค้นทะเบียน / เบอร์รถ"
                  className={`${C.field} ${C.focus} w-40 px-2 py-1 text-xs`} />
                <span className={`text-xs ${C.sub}`}>แสดง {risk.length} คัน</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs">
                  <thead>
                    <tr className={`border-b text-left ${C.sub} ${C.border}`}>
                      <th className="py-2 font-medium">ระดับ</th>
                      <th className="py-2 font-medium">ทะเบียน</th>
                      <th className="py-2 font-medium">เบอร์รถ</th>
                      <th className="py-2 font-medium">ฟลีต</th>
                      <th className="py-2 text-right font-medium">อายุ</th>
                      <th className="py-2 text-right font-medium">ใบซ่อมปีนี้</th>
                      <th className="py-2 text-right font-medium">PM ปีนี้</th>
                      <th className="py-2 font-medium">PM ล่าสุด</th>
                      <th className="py-2 text-right font-medium">วันที่ผ่านมา</th>
                      <th className="py-2 text-right font-medium">กม. ตั้งแต่ PM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riskPage.map(r => (
                      <tr key={r.plate} className={`border-b last:border-0 ${C.border}`}>
                        <td className="py-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${LEVELS[r.level].bg}`}>{r.level}</span>
                        </td>
                        <td className={`py-1.5 font-medium ${C.ink}`}>{r.plate}</td>
                        <td className={`py-1.5 ${C.sub}`}>{r.vehicleNo || "—"}</td>
                        <td className={`py-1.5 ${C.sub}`}>{r.customer}</td>
                        <td className={`py-1.5 text-right tabular-nums ${C.sub}`}>{r.age ?? "—"}</td>
                        <td className={`py-1.5 text-right tabular-nums ${C.ink}`}>{num(r.mrs)}</td>
                        <td className={`py-1.5 text-right tabular-nums ${r.pmCount === 0 ? C.red : C.ink}`}>{r.pmCount}</td>
                        <td className={`py-1.5 ${C.sub}`}>{fmtDate(r.lastPm)}</td>
                        <td className={`py-1.5 text-right tabular-nums ${(r.daysSince ?? 0) > 180 ? C.red : C.ink}`}>{r.daysSince ?? "—"}</td>
                        <td className={`py-1.5 text-right tabular-nums ${(r.kmSince ?? 0) > 25000 ? C.red : (r.kmSince ?? 0) > 15000 ? C.amber : C.ink}`}>
                          {r.kmSince !== null ? num(r.kmSince) : r.kmSuspect ? "เลขไมล์ผิดปกติ" : "—"}
                        </td>
                      </tr>
                    ))}
                    {!risk.length && (
                      <tr><td colSpan={10} className={`py-8 text-center ${C.sub}`}>
                        {data.risk.length ? "ไม่มีรถในเงื่อนไขนี้ ลองเปลี่ยนระดับ ฟลีต หรือคำค้น" : "ไม่มีรถที่หลุด PM"}
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {risk.length > RISK_PAGE && (
                <div className={`mt-3 flex items-center justify-end gap-2 text-xs ${C.sub}`}>
                  <span>แสดง {num(pg * RISK_PAGE + 1)}–{num(Math.min(risk.length, (pg + 1) * RISK_PAGE))} จาก {num(risk.length)}</span>
                  <button type="button" onClick={() => setPage(pg - 1)} disabled={pg === 0}
                    className={`${C.field} ${C.focus} px-2.5 py-1 disabled:opacity-40`}>ก่อนหน้า</button>
                  <span className="tabular-nums">{pg + 1}/{pageCount}</span>
                  <button type="button" onClick={() => setPage(pg + 1)} disabled={pg >= pageCount - 1}
                    className={`${C.field} ${C.focus} px-2.5 py-1 disabled:opacity-40`}>ถัดไป</button>
                </div>
              )}
            </Section>

            {/* ── takeaways ─────────────────────────────────────────────── */}
            <Section title="สรุปสำหรับที่ประชุม" note={`ม.ค.–${TH_MONTHS[data.meta.monthTo - 1]} ${data.meta.curYear} เทียบช่วงเดียวกันปี ${data.meta.prevYear}`}>
              <ul className={`space-y-2 text-xs leading-relaxed ${C.ink}`}>
                <li>• <b>ความครอบคลุม{summary.covWord === "เท่าเดิม" ? "เท่าเดิม" : `${summary.covWord} ${Math.abs(summary.dCov).toFixed(1)} จุด`}</b> ({pc(prev.coverage)} → {pc(cur.coverage)})
                  ขณะที่{summary.fleetWord} ({num(prev.platesAll)} → {num(cur.platesAll)} คัน) — มี <b className={C.red}>{data.riskSummary.never} คันที่ไม่ได้ทำ PM เลย</b></li>
                <li>• <b>ค่าใช้จ่าย PM รวม{summary.dCost === null ? " —" : trend(summary.dCost) === "เท่าเดิม" ? "เท่าเดิม" : `${trend(summary.dCost)} ${Math.abs(summary.dCost).toFixed(1)}%`}</b>
                  {" "}· <b>ต่อใบ{summary.dPer === null ? " —" : trend(summary.dPer) === "เท่าเดิม" ? "เท่าเดิม" : `${trend(summary.dPer)} ${Math.abs(summary.dPer).toFixed(1)}%`}</b>
                  {" "}({baht(prev.perMr)} → {baht(cur.perMr)})
                  {cur.pmMrs < prev.pmMrs && (summary.dPer ?? 0) >= 0.5 ? " — ทำน้อยครั้งลงแต่ครบชุดขึ้น" : ""}</li>
                <li>• <b>ระยะห่างระหว่าง PM {summary.kmWord === null ? "—" : summary.kmWord === "เท่าเดิม" ? "ใกล้เคียงเดิม" : summary.kmWord}</b>
                  {" "}({summary.iv0.medianKm !== null ? num(summary.iv0.medianKm) : "—"} → {summary.iv1.medianKm !== null ? num(summary.iv1.medianKm) : "—"} กม.)
                  และสัดส่วนที่ปล่อยเกิน 20,000 กม. {summary.over20Word === "เท่าเดิม" ? "ใกล้เคียงเดิม" : summary.over20Word} ({pc(summary.iv0.over20k)} → {pc(summary.iv1.over20k)})</li>
                {prev.coverage > cur.coverage && prev.freq >= cur.freq && (
                  <li>• ปี {data.meta.prevYear} <b>ไม่ได้ทำ PM น้อยกว่า</b> — ครอบคลุมมากกว่าและถี่กว่า
                    ({prev.freq.toFixed(2)} → {cur.freq.toFixed(2)} ครั้ง/คัน)</li>
                )}
                <li>• ตัวเลข &ldquo;รายการไม่ครบ&rdquo; ของ PMศูนย์บริการเป็นข้อจำกัดของการบันทึก ไม่ใช่หลักฐานว่าไม่ได้ทำ —
                  ต้องแก้ที่การลงรายการก่อนถึงจะเทียบข้ามปีได้เต็มที่</li>
              </ul>
              {data.meta.curYear === 2026 && (
                <p className={`mt-3 rounded-xl p-3 text-[11px] leading-relaxed ${C.soft} ${C.sub}`}>
                  <b className={C.ink}>ข้อสังเกตจากการวิเคราะห์ ม.ค.–ก.ค. 2026</b> (ไม่เปลี่ยนตามตัวกรอง):
                  สิ่งที่ต่างจากปี 2025 คือขอบเขตงานต่อครั้ง (น้ำมันเกียร์/เฟืองท้ายเพิ่มจากราว 28% เป็นราว 78% ของใบ)
                  และงานที่เคยส่งศูนย์บริการถูกดึงกลับมาทำเอง
                </p>
              )}
              <p className={`mt-3 text-[10px] ${C.grey}`}>
                ข้อมูล {num(data.meta.mrMixer)} ใบแจ้งซ่อมมิกเซอร์ ({pc(data.meta.mixerPct)} ของใบซ่อมที่คลังลาดกระบัง) ·
                คำนวณเมื่อ {new Date(data.meta.generatedAt).toLocaleString("th-TH")} {data.cached ? "(จากแคช)" : ""}
              </p>
            </Section>
          </>
        )}
      </div>
    </div>
  )
}
