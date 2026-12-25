"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Bar,
  ComposedChart,
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  FLEET_MAP, FLEET_ORDER, FLEET_COLORS,
  BUCKET_OFFICE, BUCKET_PARTNER, BUCKET_NEW, BUCKET_UNKNOWN,
  fleetKey, fleetLabel, allocateOffice,
} from "@/lib/fleets"
// normPlate lives in lib/plate-partner (dependency-free). Never import
// lib/plate-partner-server here — it pulls in Mongo and breaks the client build.
import { normPlate } from "@/lib/plate-partner"
import { getCostGroup } from "@/lib/cost-groups"

// ── Types ─────────────────────────────────────────────────────────────────────

type SummaryRow = {
  month_year:   string
  warehouse:    string
  partner_flag: string
  group_value:  string
  total_cost:   number
  record_count: number
}

type DetailLine = {
  จุดประสงค์:  string
  กลุ่มสินค้า:  string
  รหัสสินค้า:   string
  ชื่อสินค้า:   string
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

type CountsResult = {
  wd_count:      number
  plate_count:   number
  product_count: number
  total_cost:    number
  record_count:  number
}

// /api/cost/repair-type rows — ประเภทการซ่อม straight off the MR, one row per
// (ทะเบียน × เดือน × อู่ใน/อู่นอก × ประเภท). A DIFFERENT cost basis from the
// stockmovement rows above: see the note rendered on the workshop slide.
type RepairTypeRow = {
  plate:       string
  month_year:  string
  garage:      "อู่ใน" | "อู่นอก"
  repair_type: string
  total:       number
}

// truck-utilize/breakdown rows — month_year format "MM-YY"
type BDRow = {
  fleet_group_id:  string | number
  month_year:      string
  truck_count:     number
  breakdown_count: number
}

// Selectable fleet pills. BUCKET_OFFICE is normally empty — office cost is split
// across the real fleets during tagging (see allocateOfficeRows) — but it is
// listed anyway as a safety net: if a month yields no allocation denominator at
// all, the row stays in BUCKET_OFFICE and must remain selectable, or "All" would
// filter out cost that "Clear" includes. "All" and "Clear" must always total the
// same, so every bucket a row can hold needs a pill here.
const FLEET_PILLS = [...FLEET_ORDER, BUCKET_PARTNER, BUCKET_NEW, BUCKET_UNKNOWN, BUCKET_OFFICE]

// ── Cost Group mapping (same as /cost, incl. the เเย็น double-sara-e variant) ──


const GROUP_ORDER = [
  "CM - Corrective Maintenance",
  "PM - Preventive Maintenance",
  "T - Tire",
  "AC - Accident Repair",
  "Tools & Equipment",
  "Other",
]

const GROUP_COLOR: Record<string, string> = {
  "CM - Corrective Maintenance": "#EF4444",
  "PM - Preventive Maintenance": "#10B981",
  "T - Tire":                    "#F59E0B",
  "AC - Accident Repair":        "#8B5CF6",
  "Tools & Equipment":           "#3B82F6",
  "Other":                       "#9CA3AF",
}

const GROUP_THAI: Record<string, string> = {
  "CM - Corrective Maintenance": "ซ่อมแซม/แก้ไข",
  "PM - Preventive Maintenance": "บำรุงรักษาตามระยะ",
  "T - Tire":                    "ยาง",
  "AC - Accident Repair":        "ซ่อมเคสอุบัติเหตุ",
  "Tools & Equipment":           "เครื่องมือช่าง",
  "Other":                       "อื่นๆ",
}

const MONTH_LABEL: Record<string, string> = {
  "01": "Jan", "02": "Feb", "03": "Mar", "04": "Apr", "05": "May", "06": "Jun",
  "07": "Jul", "08": "Aug", "09": "Sep", "10": "Oct", "11": "Nov", "12": "Dec",
}

// Thai month abbreviations — used for the Excel export's month columns, where
// the audience is Thai-reading and the sheet is read without the page around it.
const MONTH_TH: Record<string, string> = {
  "01": "ม.ค.", "02": "ก.พ.", "03": "มี.ค.", "04": "เม.ย.", "05": "พ.ค.", "06": "มิ.ย.",
  "07": "ก.ค.", "08": "ส.ค.", "09": "ก.ย.", "10": "ต.ค.", "11": "พ.ย.", "12": "ธ.ค.",
}
const monthTh = (my: string) => MONTH_TH[my.split("-")[1]] ?? my

// MR repair_type values kept out of the ประเภทการซ่อม table, for two reasons:
//
//   not repair work at all — ATMS raises ใบแจ้งซ่อม for these too, and left in
//   they distort a slide titled ค่าซ่อม (น้ำมันเชื้อเพลิง alone was ฿10.26M,
//   second-largest of 32 types over Jan–Jul 2026)
//
//   reported on their own elsewhere — ยาง and อุปกรณ์เสริม are large enough to
//   crowd out the actual repair systems, and ยาง already has its own cost group
//
// PMช่างมีนา (งาน PM ที่ช่างในอู่ทำเอง) ตัดออก — เป็นงานตามแผน ไม่ใช่ซ่อม และ
// มีสไลด์กลุ่มต้นทุน PM ของตัวเองอยู่แล้ว พร้อมชื่อชุดใหม่ที่หมายถึงงานเดียวกัน
// (อู่ใน-PM-*) ตามนโยบายเติมชื่อให้ครบ
// PMศูนย์บริการ / อู่นอก-PM-* ยังอยู่: เป็น PM ที่จ้างศูนย์ทำ ซึ่งเป็นค่าใช้จ่าย
// ที่ต้องเห็นในตารางอู่ใน-vs-อู่นอก
// วัสดุสิ้นเปลือง ยังอยู่เช่นกัน — เป็นค่าบำรุงรักษาจริงและฝั่ง stockmovement ก็นับ
// Compared with whitespace collapsed — the NGV value ships with padded brackets.
const EXCLUDED_TYPES = new Set([
  "น้ำมันเชื้อเพลิง",
  "ทำความสะอาด",
  "ต่อภาษี",
  "ตรวจสภาพถังก๊าซ NGV ( ประจำปี )",
  "ยาง",
  "อุปกรณ์เสริม",

  // ATMS เริ่มใช้ชื่อชุดใหม่ "อู่ใน-/อู่นอก- <หมวด> - <งาน>" ราว ส.ค. 2026
  // ควบคู่ชื่อเดิม ช่วงเดือนที่ยังไม่ถึงจะไม่เห็นชื่อพวกนี้เลย แต่พอขยับช่วง
  // มาถึง ส.ค. จะโผล่เป็นแถวแยกทันทีถ้าไม่ตัดไว้ก่อน (ฟิลด์เดียวกับที่
  // lib/repeat-repair.ts ตัด — คนละเหตุผล จึงคนละลิสต์)
  "ปะยาง",
  "อู่ใน-T-เปลี่ยนยาง",
  "อู่นอก-T-เปลี่ยนยาง",
  "อู่นอก-T-เปลี่ยนยางใน",
  "อู่นอก-T-เปลี่ยนยางรองคอ",
  "อู่ใน-OTH-อุปกรณ์เสริม",
  "อู่นอก-OTH-อุปกรณ์เสริม",
  "อู่ใน-ทำความสะอาด",
  "อู่นอก-ทำความสะอาด",
  "PMช่างมีนา",
  "อู่ใน-PM-1",
  "อู่ใน-PM-3",
  "อู่ใน-PM-ช่วงล่าง",
  "อู่ใน-PM-ลิฟต์ท้าย",
].map((t) => t.replace(/\s+/g, " ").trim()))

const isExcludedType = (t: string) => EXCLUDED_TYPES.has(t.replace(/\s+/g, " ").trim())

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmtShort = (v: number) => {
  const abs = Math.abs(v)
  const sign = v < 0 ? "−" : ""
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`
  if (abs >= 1_000)     return `${sign}${(abs / 1_000).toFixed(0)}K`
  return `${sign}${abs.toFixed(0)}`
}

const fmtNum = (v: number) =>
  Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })

// อู่นอก = คัน-เดือนที่มีรายการ "ค่าแรง" (จ้างซ่อมภายนอก) — same rule as
// /transaction-detail. The side is a property of the whole plate-month row, so
// every line inside it inherits that side.
const isOutsideRow = (r: PlateDetailRow) =>
  (r.lines || []).some((l) => (l.ชื่อสินค้า || "").includes("ค่าแรง"))

function getMonthsInRange(start: string, end: string): string[] {
  if (!start || !end) return []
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

const shiftYear = (ym: string, d: number) => `${Number(ym.split("-")[0]) + d}-${ym.split("-")[1]}`

// "YYYY-MM" → breakdown-API key "MM-YY"
const toBdKey = (ym: string) => `${ym.split("-")[1]}-${ym.split("-")[0].slice(2)}`
const daysInMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number)
  return new Date(y, m, 0).getDate()
}

const pctOf = (curr: number, prev: number) => (prev > 0 ? ((curr - prev) / prev) * 100 : null)

const PctBadge = ({ pct, size = "text-xs" }: { pct: number | null; size?: string }) => {
  if (pct === null) return <span className={`${size} text-gray-300`}>—</span>
  const up = pct > 0
  return (
    <span className={`${size} font-bold ${up ? "text-red-500" : "text-emerald-600"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
    </span>
  )
}

// ── PNG export frame ──────────────────────────────────────────────────────────
// Slides get pasted straight into the MM deck, so every exported PNG has to come
// out 16:9 whatever height the tables happened to run to on screen. 1920×1080 at
// 2x = a 3840×2160 file.
const PNG_FRAME_W = 1920
const PNG_FRAME_H = 1080
const PNG_SCALE = 2

const loadImage = (blob: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("could not decode the captured slide"))
    img.src = URL.createObjectURL(blob)
  })

// ── API response guard ────────────────────────────────────────────────────────
// Every call goes through this so one bad response (a 502/504 HTML page from the
// backend proxy, a dropped connection) becomes { success: false } for THAT call
// only, instead of a SyntaxError that takes the whole load down with it.
type ApiJson<T = unknown> = {
  success: boolean
  error?: string
  data?: T
  count?: number
  flags?: Record<string, string>
}

const getJson = async <T,>(url: string): Promise<ApiJson<T>> => {
  try {
    const res = await fetch(url, { cache: "no-store" })
    let body: ApiJson<T> | null = null
    try { body = await res.json() } catch { /* not JSON — handled below */ }
    if (!res.ok || !body || typeof body !== "object") {
      return { success: false, error: body?.error || `HTTP ${res.status}` }
    }
    return body
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// Current month in Bangkok, for the "month not finished yet" note.
const bkkToday = () => {
  // en-CA formats as YYYY-MM-DD
  const s = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date())
  return { ym: s.slice(0, 7), day: Number(s.slice(8, 10)) }
}

// ── Staged load progress ──────────────────────────────────────────────────────
// A bare "Loading…" over a 2–4s load reads as a hang. The four MySQL scans
// behind it are ~700–930ms each and cannot be indexed away (cardinality 18 on
// a 390k-row table), so the honest fix is to show what is happening.
//
// The requests stay in ONE Promise.all — splitting them into sequential
// stages to show progress would make the page slower, which defeats the
// point. Each stage instead hangs a .then() off its own fetches and flips
// when they really resolve.
//
// Because they run in parallel the stages can finish out of order — the fleet
// bridge often beats the cost scans. So each stage renders its OWN state
// independently rather than as a strict sequence: a finished later stage
// shows ✓ while an earlier one still spins, and nothing ever jumps backwards.
//
// The elapsed-time ticker lives in this small component on purpose: held in
// the page it re-rendered every slide and chart ten times a second while a
// reload ran.
type LoadStage = "cost" | "fleet" | "compute"

const LOAD_STAGES: { key: LoadStage; label: string }[] = [
  { key: "cost",    label: "ดึงข้อมูลต้นทุน" },
  { key: "fleet",   label: "เชื่อมข้อมูลฟลีต" },
  { key: "compute", label: "คำนวณและจัดกลุ่ม" },
]

function LoadProgress({ startedAt, stagesDone }: { startedAt: number; stagesDone: Record<LoadStage, boolean> }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 100)
    return () => clearInterval(id)
  }, [startedAt])
  return (
    <div role="status" aria-live="polite" className="print:hidden mx-auto mb-5 max-w-[420px] rounded-2xl border bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-gray-700"><span aria-hidden>⏳ </span>กำลังโหลดข้อมูล…</p>
        <p className="text-sm tabular-nums text-gray-400">{elapsed.toFixed(1)}ว</p>
      </div>
      <ul className="mt-3 space-y-1.5">
        {LOAD_STAGES.map((s) => {
          const done = stagesDone[s.key]
          // "คำนวณ" genuinely cannot start until both fetch stages land, so
          // it is the one stage with a real not-yet-started state. The two
          // fetch stages are always in flight together while loading.
          const active = !done && (s.key !== "compute" || (stagesDone.cost && stagesDone.fleet))
          return (
            <li key={s.key} className={`flex items-center gap-2 text-[13px] ${
              done ? "text-gray-700" : active ? "text-gray-500" : "text-gray-300"
            }`}>
              <span aria-hidden className={done ? "text-emerald-500" : active ? "animate-pulse text-gray-400" : "text-gray-300"}>
                {done ? "✓" : active ? "●" : "○"}
              </span>
              {s.label}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 border-t pt-2.5 text-[11px] text-gray-400">ช่วงเวลากว้างอาจใช้ 3–5 วินาที</p>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CostReportPage() {
  const today = new Date()
  const cy = today.getFullYear()
  const cm = String(today.getMonth() + 1).padStart(2, "0")

  // startMonth / endMonth are the DRAFT the inputs edit. `applied` is the range
  // the slides were actually built from — fetchAll copies the draft into it on
  // success only. Every label, the month axis, the chip refetch and the Excel
  // export read `applied`, so editing a date without pressing สร้างรายงาน can
  // never put new year/month labels over the old numbers.
  const [startMonth, setStartMonth] = useState(`${cy}-01`)
  const [endMonth, setEndMonth]     = useState(`${cy}-${cm}`)
  const [applied, setApplied]       = useState({ start: `${cy}-01`, end: `${cy}-${cm}` })

  // An empty <input type=month> sends end='' and the detail route then returns
  // everything from start onward while every chart is empty; start > end comes
  // back blank. Neither is ever sent.
  const rangeError =
    !startMonth || !endMonth ? "เลือกเดือนเริ่มและเดือนสิ้นสุดให้ครบ"
    : startMonth > endMonth ? "เดือนเริ่มต้องไม่เกินเดือนสิ้นสุด"
    : null

  // sumCurr drives the warehouse + partner-flag chip lists only (see below); the
  // headline figures come from the fleet-tagged detail rows. There is no prior-
  // year summary state on purpose — nothing reads it, so the aggregation is not
  // run.
  const [sumCurr, setSumCurr]       = useState<SummaryRow[]>([])
  const [detCurr, setDetCurr]       = useState<PlateDetailRow[]>([])
  const [detPrev, setDetPrev]       = useState<PlateDetailRow[]>([])
  const [rtCurr, setRtCurr]         = useState<RepairTypeRow[]>([])
  const [bdCurr, setBdCurr]         = useState<BDRow[]>([])
  const [bdPrev, setBdPrev]         = useState<BDRow[]>([])

  // plate+month → fleet_group_id bridge (MySQL), plus the per-plate partner_flag
  // used to bucket plates the bridge has no row for.
  const [fleetMapCurr, setFleetMapCurr] = useState<Record<string, string>>({})
  const [fleetMapPrev, setFleetMapPrev] = useState<Record<string, string>>({})
  // flags are keyed plate|MM-YY and are range-specific: the current-range
  // response must not bucket prior-year rows (a truck can change flag).
  const [flagMapCurr, setFlagMapCurr]   = useState<Record<string, string>>({})
  const [flagMapPrev, setFlagMapPrev]   = useState<Record<string, string>>({})
  const [selectedFleets, setSelectedFleets] = useState<Set<string>>(new Set())
  // "failed" = the plate-map call errored (retrying may help); "empty" = it
  // succeeded but MySQL has no operations rows for the range (retrying will not).
  const [fleetBridgeStatus, setFleetBridgeStatus] = useState<"ok" | "failed" | "empty">("ok")

  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [hasData, setHasData] = useState(false)
  // Non-fatal load problems (prior year, breakdown, MR types…). The slides still
  // render; this says which numbers may be short.
  const [warnings, setWarnings] = useState<string[]>([])
  // Chip-change refetch (warehouse / partner flag) in flight, and its failure.
  const [refreshing, setRefreshing]   = useState(false)
  const [filterError, setFilterError] = useState<string | null>(null)

  const [stagesDone, setStagesDone] = useState<Record<LoadStage, boolean>>({
    cost: false, fleet: false, compute: false,
  })
  const [loadStartedAt, setLoadStartedAt] = useState<number | null>(null)
  const markStage = (s: LoadStage) => setStagesDone((p) => (p[s] ? p : { ...p, [s]: true }))

  const [selectedWh, setSelectedWh]     = useState<Set<string>>(new Set())
  const [selectedFlag, setSelectedFlag] = useState<Set<string>>(new Set())
  // Cost group is the only LINE-level filter on this page — see cgFilter below.
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(new Set())

  // Every request that writes detCurr/detPrev/bdCurr/bdPrev takes a number from
  // here, and its result is applied only if no newer request has started since.
  // Without it a slow older response (fast chip clicks, or a chip click during
  // a load) could land last and win.
  const reqSeq = useRef(0)
  // The warehouse / partner-flag chips the loaded detail rows were fetched with.
  // The chip effect compares against this, and a failed refetch reverts to it.
  const loadedChips = useRef<{ wh: Set<string>; flag: Set<string> }>({ wh: new Set(), flag: new Set() })

  // ── Year / month labels — always from the APPLIED range ─────────────────────
  // A range over a year boundary (Nov 2025 – Feb 2026, or more than 12 months)
  // labels its months with the year as well, or two "Jan" columns collide —
  // in the Excel sheets they overwrote each other while รวม still had both.
  const startYear = Number(applied.start.split("-")[0])
  const endYear   = Number(applied.end.split("-")[0])
  const multiYear = startYear !== endYear
  const yy = (y: number) => String(y).slice(2)
  // Display strings, not numbers: "2026", or "2025–26" across a year boundary.
  const year     = multiYear ? `${startYear}–${yy(endYear)}` : `${startYear}`
  const prevYear = multiYear ? `${startYear - 1}–${yy(endYear - 1)}` : `${startYear - 1}`
  const yearBE     = multiYear ? `${startYear + 543}–${yy(endYear + 543)}` : `${startYear + 543}`
  const prevYearBE = multiYear ? `${startYear + 542}–${yy(endYear + 542)}` : `${startYear + 542}`
  // "Jan", or "Jan 26" when the range spans years
  const monthLabel = (my: string) => {
    const [y, m] = my.split("-")
    const base = MONTH_LABEL[m] ?? my
    return multiYear ? `${base} ${y.slice(2)}` : base
  }
  // Excel column key: "ม.ค.", or "ม.ค. 69" (พ.ศ.) when the range spans years
  const monthThKey = (my: string) =>
    multiYear ? `${monthTh(my)} ${yy(Number(my.split("-")[0]) + 543)}` : monthTh(my)

  // shared by counts + detail — both APIs accept comma-separated warehouse / partner_flag
  const countsParams = (s: string, e: string, wh: Set<string>, flag: Set<string>) => {
    const p = new URLSearchParams({ start: s, end: e })
    if (wh.size > 0)   p.set("warehouse", [...wh].join(","))
    if (flag.size > 0) p.set("partner_flag", [...flag].join(","))
    return p.toString()
  }

  // breakdown follows the partner-flag chips only (MySQL has no warehouse dimension)
  const bdParams = (s: string, e: string, flag: Set<string>) => {
    const p = new URLSearchParams({ start: s, end: e })
    if (flag.size > 0) p.set("partner_flag", [...flag].join(","))
    return p.toString()
  }

  const LOAD_FAILED = "โหลดข้อมูลไม่สำเร็จ ลองกด สร้างรายงาน อีกครั้ง"

  const fetchAll = async () => {
    if (rangeError) return
    // snapshot what this load is for — state can move while it is in flight
    const start = startMonth, end = endMonth
    const wh = selectedWh, flag = selectedFlag
    const seq = ++reqSeq.current
    setLoading(true)
    setRefreshing(false)
    setError(null)
    setFilterError(null)
    setStagesDone({ cost: false, fleet: false, compute: false })
    setLoadStartedAt(Date.now())
    try {
      const gp = encodeURIComponent("จุดประสงค์ในการเบิก")
      const pS = shiftYear(start, -1), pE = shiftYear(end, -1)
      // Fleet mapping does not depend on the warehouse / partner_flag chips, so
      // it is fetched here only — never in the chip-change effect below.
      const pSum  = getJson<SummaryRow[]>(`/api/cost/summary?group_by=${gp}&start=${start}&end=${end}`)
      const pDet1 = getJson<PlateDetailRow[]>(`/api/cost/detail?${countsParams(start, end, wh, flag)}`)
      const pDet2 = getJson<PlateDetailRow[]>(`/api/cost/detail?${countsParams(pS, pE, wh, flag)}`)
      const pBd1  = getJson<BDRow[]>(`/api/truck-utilize/breakdown?${bdParams(toBdKey(start), toBdKey(end), flag)}`)
      const pBd2  = getJson<BDRow[]>(`/api/truck-utilize/breakdown?${bdParams(toBdKey(pS), toBdKey(pE), flag)}`)
      const pFl1  = getJson<Record<string, string>>(`/api/fleet/plate-map?start=${toBdKey(start)}&end=${toBdKey(end)}`)
      const pFl2  = getJson<Record<string, string>>(`/api/fleet/plate-map?start=${toBdKey(pS)}&end=${toBdKey(pE)}`)
      // MR repair types are aggregated wholly server-side and depend on neither
      // the warehouse nor the partner_flag chips, so like the fleet bridge this
      // is fetched here only.
      const pRt   = getJson<RepairTypeRow[]>(`/api/cost/repair-type?start=${start}&end=${end}`)

      // Stage ticks hang off the SAME promises the await below consumes — the
      // requests are not re-issued and not serialised. getJson never rejects.
      Promise.all([pSum, pDet1, pDet2]).then(() => markStage("cost"))
      Promise.all([pBd1, pBd2, pFl1, pFl2]).then(() => markStage("fleet"))

      const [j1, j2, j3, j4, j5, j6, j7, j8] = await Promise.all([
        pSum, pDet1, pDet2, pBd1, pBd2, pFl1, pFl2, pRt,
      ])
      if (seq !== reqSeq.current) return
      // Summary feeds the chip lists and current-year detail feeds every
      // headline figure. Either one missing would show ฿0 as if it were real,
      // so both are fatal. Everything else degrades to a warning.
      if (!j1.success) throw new Error(`summary: ${j1.error}`)
      if (!j2.success) throw new Error(`detail: ${j2.error}`)

      const warn: string[] = []
      if (!j3.success) warn.push("โหลดค่าใช้จ่ายปีก่อนไม่สำเร็จ ตัวเลขเทียบปีก่อนอาจไม่ครบ")
      if (!j4.success || !j5.success) warn.push("โหลดจำนวนรถและรถเสียไม่สำเร็จ สไลด์ Break Rate และต้นทุนต่อคันอาจไม่ครบ")
      if (j6.success && !j7.success) warn.push("โหลดข้อมูลฟลีทของปีก่อนไม่สำเร็จ ตัวเลขปีก่อนรายฟลีทอาจไม่ครบ")
      if (!j8.success) warn.push("โหลดประเภทการซ่อม (MR) ไม่สำเร็จ ตารางประเภทการซ่อมจะว่าง")
      const failed = [j3, j4, j5, j6, j7, j8].filter((j) => !j.success).map((j) => j.error)
      if (failed.length) console.error("cost-report: partial load", failed)

      setSumCurr(j1.data ?? [])
      setDetCurr(j2.data ?? []); setDetPrev(j3.success ? j3.data ?? [] : [])
      setBdCurr(j4.success ? j4.data ?? [] : []); setBdPrev(j5.success ? j5.data ?? [] : [])
      setFleetMapCurr(j6.success ? j6.data ?? {} : {}); setFleetMapPrev(j7.success ? j7.data ?? {} : {})
      // count comes straight from the route; it is the only way to tell a failed
      // bridge apart from a range that genuinely has no MySQL operations rows.
      const bridgeCount = j6.count ?? Object.keys(j6.data ?? {}).length
      setFleetBridgeStatus(
        !j6.success ? "failed" : bridgeCount === 0 ? "empty" : "ok",
      )
      // A failed MR join must not take the slide down — the table renders empty
      // and every other panel on it still has its stockmovement numbers.
      setRtCurr(j8.success ? j8.data ?? [] : [])
      setFlagMapCurr(j6.success ? (j6.flags ?? {}) : {})
      setFlagMapPrev(j7.success ? (j7.flags ?? {}) : {})
      setWarnings(warn)
      setApplied({ start, end })
      loadedChips.current = { wh, flag }
      setHasData(true)
      markStage("compute")
    } catch (e) {
      if (seq !== reqSeq.current) return
      // technical detail to the console; the card says what to do
      console.error("cost-report: load failed", e)
      // the old slides (if any) stay up, still labelled with their own range
      setError(LOAD_FAILED)
    } finally {
      setLoading(false)
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchAll() }, [])

  // detail + breakdown are aggregated server-side → refetch when the warehouse
  // or partner-flag chips change. Always for the APPLIED range, never the draft
  // dates. Skipped while fetchAll runs: when it lands (or fails) `loading` flips
  // and this runs again against whatever the chips say by then.
  useEffect(() => {
    if (!hasData || loading) return
    const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((v) => b.has(v))
    if (sameSet(loadedChips.current.wh, selectedWh) && sameSet(loadedChips.current.flag, selectedFlag)) {
      // Chips clicked back to what is on screen while a refetch was still in
      // flight: drop that refetch, or it lands later with the in-between chips
      // and the numbers no longer match the chips shown.
      ++reqSeq.current
      setRefreshing(false)
      return
    }
    const wh = selectedWh, flag = selectedFlag
    const { start, end } = applied
    const pS = shiftYear(start, -1), pE = shiftYear(end, -1)
    const seq = ++reqSeq.current
    setRefreshing(true)
    setFilterError(null)
    ;(async () => {
      const [j1, j2, j3, j4] = await Promise.all([
        getJson<PlateDetailRow[]>(`/api/cost/detail?${countsParams(start, end, wh, flag)}`),
        getJson<PlateDetailRow[]>(`/api/cost/detail?${countsParams(pS, pE, wh, flag)}`),
        getJson<BDRow[]>(`/api/truck-utilize/breakdown?${bdParams(toBdKey(start), toBdKey(end), flag)}`),
        getJson<BDRow[]>(`/api/truck-utilize/breakdown?${bdParams(toBdKey(pS), toBdKey(pE), flag)}`),
      ])
      if (seq !== reqSeq.current) return
      setRefreshing(false)
      // All four or nothing: applying them one by one put filtered numbers
      // next to unfiltered ones (e.g. a filtered year against an unfiltered
      // prior year, so the YoY % was wrong).
      if (!j1.success || !j2.success || !j3.success || !j4.success) {
        console.error("cost-report: filter refetch failed", [j1, j2, j3, j4].map((j) => j.error))
        // put the chips back to what the numbers on screen were fetched with
        setSelectedWh(new Set(loadedChips.current.wh))
        setSelectedFlag(new Set(loadedChips.current.flag))
        setFilterError("กรองข้อมูลไม่สำเร็จ ตัวกรองคลังสินค้า/Partner Flag กลับเป็นแบบเดิม ลองกดใหม่")
        return
      }
      setDetCurr(j1.data ?? []); setDetPrev(j2.data ?? [])
      setBdCurr(j3.data ?? []); setBdPrev(j4.data ?? [])
      loadedChips.current = { wh, flag }
    })()
  }, [selectedWh, selectedFlag, applied, hasData, loading])

  // ── Filters ─────────────────────────────────────────────────────────────────
  const warehouses = useMemo(
    () => Array.from(new Set(sumCurr.map((r) => r.warehouse || "ไม่ระบุ"))).sort(),
    [sumCurr]
  )
  const flags = useMemo(
    () => Array.from(new Set(sumCurr.map((r) => r.partner_flag || "ไม่ระบุ"))).sort(),
    [sumCurr]
  )

  // detail rows are filtered server-side (warehouse/partner_flag passed on fetch),
  // so detail-driven slides (workshop split, top items) follow the chips too

  // ── Fleet tagging ───────────────────────────────────────────────────────────
  // Every detail row gets a fleet id from the plate+month bridge. Rows the
  // bridge has no entry for (no MySQL operations record that month) fall back
  // to a bucket derived from partner_flag — nothing is ever dropped.
  // isAllocated marks a synthetic row produced by splitting an office row across
  // fleets. It carries cost but NOT a vehicle, so countsFrom must keep it out of
  // the distinct wd / plate / product sets.
  type TaggedPlateRow = PlateDetailRow & { fleet: string; isAllocated?: boolean }

  const tagFleet = <T extends { plate: string; month_year: string }>(
    rows: T[],
    fleetMap: Record<string, string>,
    flags: Record<string, string>,
  ): (T & { fleet: string })[] => {
    // flags are keyed plate|MM-YY. A plate can be missing in one month (it drew
    // no parts that month) while present in another — without a per-plate
    // fallback those rows would newly drop to ไม่ระบุ and shift the split.
    const anyFlagForPlate: Record<string, string> = {}
    for (const [k, v] of Object.entries(flags)) {
      const plate = k.slice(0, k.lastIndexOf("|"))
      if (plate && anyFlagForPlate[plate] === undefined) anyFlagForPlate[plate] = v
    }

    return rows.map((r) => {
      // cost month_year is "YYYY-MM"; the bridge is keyed "MM-YY" — passing the
      // raw value here silently misses 100% of plates.
      const f = fleetMap[fleetKey(r.plate, toBdKey(r.month_year))]
      // Only ids the UI can actually render are accepted. An unrecognised id
      // (e.g. a 9th fleet added to performance_vehicle_daily) has no pill and no
      // pivot row, so totalCurr would count it while the pivot รวม would not.
      // Fall through to the partner_flag bucket instead.
      if (f && FLEET_ORDER.includes(f)) return { ...r, fleet: f }
      const np = normPlate(r.plate)
      const flag = flags[fleetKey(r.plate, toBdKey(r.month_year))] ?? anyFlagForPlate[np] ?? ""
      const bucket =
        flag === "รถสำนักงาน" ? BUCKET_OFFICE
        : flag.startsWith("รถร่วม") ? BUCKET_PARTNER
        : flag === "รถมีนา" ? BUCKET_NEW
        : BUCKET_UNKNOWN
      return { ...r, fleet: bucket }
    })
  }

  // ── Office cost allocation ──────────────────────────────────────────────────
  // รถสำนักงาน is central overhead with no vehicle of its own. Left as its own
  // bucket it has no pill, so ANY non-empty fleet filter silently drops it and
  // the filtered total falls short of the unfiltered one. Instead each office
  // row is expanded here, once, into one fractional row per fleet — upstream of
  // every consumer, so the KPI row, the pivot and the charts cannot disagree.
  //
  // Allocation is PER MONTH: truck counts move month to month and an annual
  // split would misattribute cost to fleets that grew or shrank mid-range.
  const allocateOfficeRows = (rows: TaggedPlateRow[], bd: BDRow[]): TaggedPlateRow[] => {
    // "MM-YY" → { fleet id → truck_count }, real fleets only
    const trucksByMonth: Record<string, Record<string, number>> = {}
    for (const b of bd) {
      const fleet = String(b.fleet_group_id)
      if (!FLEET_ORDER.includes(fleet)) continue
      const n = Number(b.truck_count) || 0
      if (n <= 0) continue
      const bucket = (trucksByMonth[b.month_year] ??= {})
      bucket[fleet] = (bucket[fleet] ?? 0) + n
    }

    // Fallback denominator: "MM-YY" → { fleet id → non-office cost }. Truck
    // counts come from MySQL and can be missing for a month the cost side does
    // have (a year-boundary range used to empty them entirely). Splitting by
    // each fleet's share of that month's own cost keeps office overhead
    // distributed instead of stranding it in an unattributed bucket.
    const costByMonth: Record<string, Record<string, number>> = {}
    for (const r of rows) {
      if (!FLEET_ORDER.includes(r.fleet)) continue
      const v = Number(r.plate_total) || 0
      if (v <= 0) continue
      const bucket = (costByMonth[toBdKey(r.month_year)] ??= {})
      bucket[r.fleet] = (bucket[r.fleet] ?? 0) + v
    }

    const out: TaggedPlateRow[] = []
    for (const r of rows) {
      if (r.fleet !== BUCKET_OFFICE) { out.push(r); continue }
      const mk = toBdKey(r.month_year)
      // share of 1 = fraction of the month's trucks belonging to each fleet
      let shares = allocateOffice(1, trucksByMonth[mk] ?? {})
      // No truck data this month — fall back to the month's cost split.
      if (Object.keys(shares).length === 0) {
        shares = allocateOffice(1, costByMonth[mk] ?? {})
      }
      // Neither denominator available (no trucks AND no fleet cost this month) —
      // keep the row in BUCKET_OFFICE rather than drop it. Cost must never
      // vanish, even if it stays unattributed; the office pill and pivot row
      // exist precisely so it stays visible when this happens.
      if (Object.keys(shares).length === 0) { out.push(r); continue }
      for (const [fleet, share] of Object.entries(shares)) {
        out.push({
          ...r,
          fleet,
          isAllocated: true,
          plate_total: r.plate_total * share,
          // records is scaled alongside cost: the row is duplicated once per
          // fleet, so carrying the full count on each copy would multiply
          // record_count by the number of fleets.
          lines: (r.lines ?? []).map((ln) => ({
            ...ln,
            cost:    ln.cost * share,
            records: (ln.records ?? 0) * share,
            sum_actual_issue: ln.sum_actual_issue == null ? ln.sum_actual_issue : ln.sum_actual_issue * share,
          })),
        })
      }
    }
    return out
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const taggedCurr = useMemo(() => allocateOfficeRows(tagFleet(detCurr, fleetMapCurr, flagMapCurr), bdCurr), [detCurr, fleetMapCurr, flagMapCurr, bdCurr])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const taggedPrev = useMemo(() => allocateOfficeRows(tagFleet(detPrev, fleetMapPrev, flagMapPrev), bdPrev), [detPrev, fleetMapPrev, flagMapPrev, bdPrev])

  // empty selection = no filter, matching the warehouse / partner-flag chips
  const fleetFilter = (rows: TaggedPlateRow[]) =>
    selectedFleets.size === 0 ? rows : rows.filter((r) => selectedFleets.has(r.fleet))

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ffCurr = useMemo(() => fleetFilter(taggedCurr), [taggedCurr, selectedFleets])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ffPrev = useMemo(() => fleetFilter(taggedPrev), [taggedPrev, selectedFleets])

  // ── Cost-group filter (LINE level) ──────────────────────────────────────────
  // The warehouse / partner-flag / fleet filters are row predicates: a plate-row
  // has exactly one of each. Cost group is not — one truck-month's lines[] spans
  // CM, PM, tyre… at once, so there is no row-level group to test. This filter
  // therefore reaches inside the row, keeps the matching lines and rebuilds
  // plate_total from the survivors; a row with nothing left drops out.
  //
  // Office-allocated rows need no special handling: their lines are already
  // scaled by the allocation share, so a line-level filter scales with them.
  //
  // Applied AFTER fleetFilter so the two compose.
  const cgFilter = (rows: TaggedPlateRow[]): TaggedPlateRow[] => {
    if (selectedGroups.size === 0) return rows
    const out: TaggedPlateRow[] = []
    for (const r of rows) {
      const lines = (r.lines ?? []).filter((ln) => selectedGroups.has(getCostGroup(ln.จุดประสงค์)))
      if (lines.length === 0) continue
      out.push({ ...r, lines, plate_total: lines.reduce((s, ln) => s + ln.cost, 0) })
    }
    return out
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fdCurr = useMemo(() => cgFilter(ffCurr), [ffCurr, selectedGroups])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fdPrev = useMemo(() => cgFilter(ffPrev), [ffPrev, selectedGroups])

  // /api/cost/counts returns one unfiltered aggregate ({_id: null}) and cannot be
  // fleet-filtered, so the KPI counts are recomputed from the fleet-filtered rows.
  const countsFrom = (rows: TaggedPlateRow[]): CountsResult => {
    const wd = new Set<string>(), plates = new Set<string>(), products = new Set<string>()
    let total = 0, records = 0
    rows.forEach((r) => {
      // Synthetic office-allocation rows carry the office plate, not a vehicle
      // of this fleet. They contribute cost and records but must stay out of the
      // distinct sets, or plate_count jumps for every fleet.
      const counts = !r.isAllocated
      if (counts && r.wd) wd.add(String(r.wd))
      if (counts && r.plate) plates.add(String(r.plate))
      total += r.plate_total
      r.lines?.forEach((ln) => {
        if (counts && ln.รหัสสินค้า) products.add(String(ln.รหัสสินค้า))
        records += ln.records ?? 0
      })
    })
    return {
      wd_count:      wd.size,
      plate_count:   plates.size,
      product_count: products.size,
      total_cost:    total,
      record_count:  records,
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const countsCurrLocal = useMemo(() => countsFrom(fdCurr), [fdCurr])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const countsPrevLocal = useMemo(() => countsFrom(fdPrev), [fdPrev])

  const months = useMemo(() => getMonthsInRange(applied.start, applied.end), [applied.start, applied.end])

  // ── Overview aggregates ─────────────────────────────────────────────────────
  // Sourced from the fleet-tagged detail rows (not /api/cost/summary) so the
  // fleet chips reach every headline number. Verified identical to the baht.
  const totalCurr = useMemo(() => fdCurr.reduce((s, r) => s + r.plate_total, 0), [fdCurr])
  const totalPrev = useMemo(() => fdPrev.reduce((s, r) => s + r.plate_total, 0), [fdPrev])

  type GroupAgg = {
    group: string; curr: number; prev: number
    byMonth: Record<string, number>; byMonthPrev: Record<string, number>
  }
  const buildGroupAggs = (curr: TaggedPlateRow[], prev: TaggedPlateRow[]): GroupAgg[] => {
    const m = new Map<string, GroupAgg>()
    const ensure = (g: string) => {
      if (!m.has(g)) m.set(g, { group: g, curr: 0, prev: 0, byMonth: {}, byMonthPrev: {} })
      return m.get(g)!
    }
    // line.จุดประสงค์ is the same field /api/cost/summary grouped by (group_value)
    curr.forEach((row) => {
      row.lines?.forEach((ln) => {
        const e = ensure(getCostGroup(ln.จุดประสงค์))
        e.curr += ln.cost
        e.byMonth[row.month_year] = (e.byMonth[row.month_year] || 0) + ln.cost
      })
    })
    prev.forEach((row) => {
      const aligned = shiftYear(row.month_year, 1)
      row.lines?.forEach((ln) => {
        const e = ensure(getCostGroup(ln.จุดประสงค์))
        e.prev += ln.cost
        e.byMonthPrev[aligned] = (e.byMonthPrev[aligned] || 0) + ln.cost
      })
    })
    return GROUP_ORDER.filter((g) => m.has(g)).map((g) => m.get(g)!)
      .sort((a, b) => b.curr - a.curr)
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groupAggs = useMemo(() => buildGroupAggs(fdCurr, fdPrev), [fdCurr, fdPrev])

  // Same aggregation over the fleet-filtered but cost-group-UNFILTERED rows.
  // Bucketing is per-group, so every selected group's figures here are identical
  // to groupAggs; the extra entries are exactly the unselected groups, which the
  // slide deck still renders (muted) so the printed page count stays stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groupAggsAll = useMemo(() => buildGroupAggs(ffCurr, ffPrev), [ffCurr, ffPrev])
  // denominator for a muted slide's "สัดส่วนของทั้งหมด" — its own group is not in
  // totalCurr under a filter, so measuring it against totalCurr would be nonsense
  const totalAllGroups = useMemo(() => ffCurr.reduce((s, r) => s + r.plate_total, 0), [ffCurr])

  // Chart shows only the top 3 groups; the rest collapse into "อื่นๆ" so the
  // stack stays readable. The comparison table keeps all groups.
  const CHART_SHORT: Record<string, string> = {
    "CM - Corrective Maintenance": "CM ซ่อมแซม",
    "PM - Preventive Maintenance": "PM บำรุงรักษา",
    "T - Tire":                    "ยาง",
    "AC - Accident Repair":        "อุบัติเหตุ",
    "Tools & Equipment":           "เครื่องมือ",
    "Other":                       "อื่นๆ",
  }

  const chartSeries = useMemo(() => {
    // PM is always its own series (the deck's focus), plus the top groups by
    // cost; everything else folds into "อื่นๆ"
    const topKeys = new Set(groupAggs.slice(0, 3).map((g) => g.group))
    groupAggs.forEach((g) => { if (g.group.startsWith("PM")) topKeys.add(g.group) })
    const top = groupAggs.filter((g) => topKeys.has(g.group))
    const rest = groupAggs.filter((g) => !topKeys.has(g.group))
    return {
      top,
      rest,
      restLabel: rest.length ? "อื่นๆ" : null,
      restNote:  rest.length ? rest.map((g) => CHART_SHORT[g.group] ?? g.group).join(" + ") : null,
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupAggs])

  const overviewChart = useMemo(() => months.map((my) => {
    const row: Record<string, number | string> = { month: monthLabel(my) }
    let total = 0, prevTotal = 0
    chartSeries.top.forEach((g) => {
      const v = g.byMonth[my] || 0
      row[CHART_SHORT[g.group] ?? g.group] = v
      total += v
    })
    if (chartSeries.restLabel) {
      const v = chartSeries.rest.reduce((s, g) => s + (g.byMonth[my] || 0), 0)
      row[chartSeries.restLabel] = v
      total += v
    }
    groupAggs.forEach((g) => { prevTotal += g.byMonthPrev[my] || 0 })
    row.total = total
    row[`รวม ${prevYear}`] = prevTotal
    return row
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [months, groupAggs, chartSeries, prevYear, multiYear])

  // ── Detail breakdown per cost group (from /api/cost/detail lines) ───────────
  type ItemAgg = { code: string; name: string; pg: string; curr: number; prev: number; qty: number }
  type PgAgg   = { pg: string; curr: number; prev: number; items: ItemAgg[] }

  const detailByGroup = useMemo(() => {
    const items = new Map<string, Map<string, ItemAgg>>()   // group → itemKey → agg
    const walk = (rows: PlateDetailRow[], side: "curr" | "prev") => {
      rows.forEach((r) => r.lines?.forEach((l) => {
        const g = getCostGroup(l.จุดประสงค์)
        if (!items.has(g)) items.set(g, new Map())
        const key = `${l.กลุ่มสินค้า}|${l.รหัสสินค้า}`
        const im = items.get(g)!
        if (!im.has(key)) im.set(key, { code: l.รหัสสินค้า, name: l.ชื่อสินค้า, pg: l.กลุ่มสินค้า || "ไม่ระบุ", curr: 0, prev: 0, qty: 0 })
        const e = im.get(key)!
        e[side] += l.cost
        if (side === "curr") e.qty += Number(l.sum_actual_issue) || 0
      }))
    }
    // ffCurr/ffPrev, not the raw detail: this slide's header uses groupAggs,
    // which is fleet-filtered. Walking the untagged rows here made the table
    // contradict its own header under a fleet filter.
    //
    // The cost-group filter is deliberately NOT applied: this map is keyed by
    // group, so dropping other groups' lines cannot change a group's own bucket.
    // Skipping it keeps the muted slides of unselected groups populated.
    walk(ffCurr, "curr")
    walk(ffPrev, "prev")

    const out = new Map<string, { pgs: PgAgg[]; items: ItemAgg[] }>()
    items.forEach((im, g) => {
      const all = Array.from(im.values())
      const pgMap = new Map<string, PgAgg>()
      all.forEach((it) => {
        if (!pgMap.has(it.pg)) pgMap.set(it.pg, { pg: it.pg, curr: 0, prev: 0, items: [] })
        const p = pgMap.get(it.pg)!
        p.curr += it.curr
        p.prev += it.prev
        p.items.push(it)
      })
      out.set(g, {
        pgs: Array.from(pgMap.values()).sort((a, b) => b.curr - a.curr),
        items: all.sort((a, b) => b.curr - a.curr),
      })
    })
    return out
  }, [ffCurr, ffPrev])

  // ── Breakdown rate (ML / MS fleets, same math as /fleet-report) ─────────────
  type BdMonthRow = { my: string; pCurr: number | null; pPrev: number | null; yoy: number | null; nCurr: number | null; nPrev: number | null }
  const bdFleets = useMemo(() => {
    const calc = (fleet: string) => {
      const find = (data: BDRow[], key: string) =>
        data.find((r) => String(r.fleet_group_id) === fleet && r.month_year === key)
      const rows: BdMonthRow[] = months.map((my) => {
        const pm = shiftYear(my, -1)
        const rc = find(bdCurr, toBdKey(my))
        const rp = find(bdPrev, toBdKey(pm))
        const pCurr = rc && Number(rc.truck_count) > 0
          ? (Number(rc.breakdown_count) / (Number(rc.truck_count) * daysInMonth(my))) * 100 : null
        const pPrev = rp && Number(rp.truck_count) > 0
          ? (Number(rp.breakdown_count) / (Number(rp.truck_count) * daysInMonth(pm))) * 100 : null
        return {
          my, pCurr, pPrev,
          yoy: pCurr !== null && pPrev !== null && pPrev > 0 ? ((pCurr - pPrev) / pPrev) * 100 : null,
          nCurr: rc ? Number(rc.breakdown_count) / daysInMonth(my) : null,
          nPrev: rp ? Number(rp.breakdown_count) / daysInMonth(pm) : null,
        }
      })
      const withP = rows.filter((r) => r.pCurr !== null)
      return {
        rows,
        best:  withP.length ? withP.reduce((b, r) => (r.pCurr! < b.pCurr! ? r : b)) : null,
        worst: withP.length ? withP.reduce((w, r) => (r.pCurr! > w.pCurr! ? r : w)) : null,
      }
    }
    return [
      { key: FLEET_MAP["1"], name: `${FLEET_MAP["1"]} · Mixer Large`, ...calc("1") },
      { key: FLEET_MAP["2"], name: `${FLEET_MAP["2"]} · Mixer Small`, ...calc("2") },
    ]
  }, [bdCurr, bdPrev, months])

  const hasBd = bdFleets.some((f) => f.rows.some((r) => r.pCurr !== null))
  const bdPctColor = (p: number | null) =>
    p === null ? "text-gray-300" : p >= 10 ? "text-red-500" : p >= 5 ? "text-amber-600" : "text-emerald-700"

  const BD_FLEET_COLOR: Record<string, string> = { ML: "#0ea5e9", MS: "#f97316" }

  const bdChart = useMemo(() => months.map((my) => {
    // "*" = the running Bangkok month (not finished yet), same marker as /fleet-report
    const row: Record<string, number | string | null> = { month: `${monthLabel(my)}${my === bkkToday().ym ? "*" : ""}` }
    bdFleets.forEach((f) => {
      const r = f.rows.find((x) => x.my === my)
      row[f.key] = r?.pCurr ?? null
      row[`${f.key} ${prevYear}`] = r?.pPrev ?? null
    })
    return row
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [months, bdFleets, prevYear, multiYear])

  // ── Workshop split: อู่ใน vs อู่นอก (from /api/cost/detail rows) ────────────
  // อู่นอก = คัน-เดือนที่มีรายการ "ค่าแรง" (จ้างซ่อมภายนอก) — same rule as /transaction-detail
  type WsMonth = { nai: number; nok: number; naiPlates: number; nokPlates: number }
  type WsSide = { nai: number; nok: number; naiPlates: number; nokPlates: number; byMonth: Record<string, WsMonth> }
  const wsAgg = useMemo(() => {
    const agg = (rows: PlateDetailRow[], align: boolean): WsSide => {
      const byMonthSets: Record<string, { nai: number; nok: number; naiP: Set<string>; nokP: Set<string> }> = {}
      let nai = 0, nok = 0
      const naiP = new Set<string>(), nokP = new Set<string>()
      rows.forEach((r) => {
        const my = align ? shiftYear(r.month_year, 1) : r.month_year
        if (!byMonthSets[my]) byMonthSets[my] = { nai: 0, nok: 0, naiP: new Set(), nokP: new Set() }
        const e = byMonthSets[my]
        if (isOutsideRow(r)) { e.nok += r.plate_total; e.nokP.add(r.plate); nok += r.plate_total; nokP.add(r.plate) }
        else                 { e.nai += r.plate_total; e.naiP.add(r.plate); nai += r.plate_total; naiP.add(r.plate) }
      })
      const byMonth: Record<string, WsMonth> = {}
      Object.entries(byMonthSets).forEach(([my, e]) => {
        byMonth[my] = { nai: e.nai, nok: e.nok, naiPlates: e.naiP.size, nokPlates: e.nokP.size }
      })
      return { nai, nok, naiPlates: naiP.size, nokPlates: nokP.size, byMonth }
    }
    // fleet-filtered, like every other slide — the workshop split must follow
    // the pills or it reports the whole company under a single-fleet heading.
    return { curr: agg(fdCurr, false), prev: agg(fdPrev, true) }
  }, [fdCurr, fdPrev])

  const hasWs = fdCurr.length > 0
  const wsNaiAvg = wsAgg.curr.naiPlates > 0 ? wsAgg.curr.nai / wsAgg.curr.naiPlates : 0
  const wsNokAvg = wsAgg.curr.nokPlates > 0 ? wsAgg.curr.nok / wsAgg.curr.nokPlates : 0
  const wsTotal  = wsAgg.curr.nai + wsAgg.curr.nok
  const wsTotalPrev = wsAgg.prev.nai + wsAgg.prev.nok
  const wsShare  = wsTotal > 0 ? (wsAgg.curr.nok / wsTotal) * 100 : 0
  const wsSharePrev = wsTotalPrev > 0 ? (wsAgg.prev.nok / wsTotalPrev) * 100 : null

  const wsChart = useMemo(() => months.map((my) => ({
    month:  monthLabel(my),
    auNai:  wsAgg.curr.byMonth[my]?.nai ?? 0,
    auNok:  wsAgg.curr.byMonth[my]?.nok ?? 0,
    prevNai: wsAgg.prev.byMonth[my]?.nai ?? 0,
    prevNok: wsAgg.prev.byMonth[my]?.nok ?? 0,
    naiPlates: wsAgg.curr.byMonth[my]?.naiPlates ?? 0,
    nokPlates: wsAgg.curr.byMonth[my]?.nokPlates ?? 0,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [months, wsAgg, multiYear])

  // ประเภทการซ่อม comes off the MR itself (maint_tasks.repair_type via
  // /api/cost/repair-type), NOT from stockmovement's จุดประสงค์ — see that
  // route for why the two cost bases do not total the same. The rows go through
  // the same plate+month fleet bridge as every other slide so the fleet pills
  // still apply; the warehouse and cost-group chips have no MR equivalent and
  // deliberately do not touch this table.
  const wsByType = useMemo(() => {
    const tagged = tagFleet(rtCurr, fleetMapCurr, flagMapCurr)
    const rows = selectedFleets.size === 0
      ? tagged
      : tagged.filter((r) => selectedFleets.has(r.fleet))
    const m = new Map<string, { type: string; nai: number; nok: number }>()
    rows.forEach((r) => {
      const t = (r.repair_type || "").trim() || "ไม่ระบุประเภท"
      if (isExcludedType(t)) return
      let e = m.get(t)
      if (!e) { e = { type: t, nai: 0, nok: 0 }; m.set(t, e) }
      if (r.garage === "อู่นอก") e.nok += r.total
      else                       e.nai += r.total
    })
    const all = [...m.values()]
      .map((e) => ({ ...e, total: e.nai + e.nok }))
      .sort((a, b) => b.total - a.total)
    const rest = all.slice(5)
    return {
      top: all.slice(0, 5),
      // Kept so the five rows are not mistaken for the whole MR spend.
      rest: rest.length
        ? {
            count: rest.length,
            total: rest.reduce((sum, e) => sum + e.total, 0),
            nai:   rest.reduce((sum, e) => sum + e.nai, 0),
            nok:   rest.reduce((sum, e) => sum + e.nok, 0),
          }
        : null,
      grand: all.reduce((sum, e) => sum + e.total, 0),
    }
  }, [rtCurr, fleetMapCurr, flagMapCurr, selectedFleets])

  // ── Fleet × Month pivot ─────────────────────────────────────────────────────
  // Aggregation only. Office (รถสำนักงาน) cost has ALREADY been split across the
  // fleet rows by allocateOfficeRows, upstream of fdCurr/fdPrev, so BUCKET_OFFICE
  // is normally empty here. Re-allocating at this level would double-count. A
  // BUCKET_OFFICE row is still built (and dropped when zero) so that any cost
  // allocateOfficeRows could not distribute still lands in the รวม.
  type PivotRow = {
    key: string; label: string; color: string; isFleet: boolean
    curr: Record<string, number>; prev: Record<string, number>
    currTotal: number; prevTotal: number
    trucks: Record<string, number>; trucksPrev: Record<string, number>
  }

  const fleetPivot = useMemo(() => {
    // fleet id → "MM-YY" → truck_count, from the MySQL breakdown rows
    const truckIndex = (bd: BDRow[]) => {
      const out: Record<string, Record<string, number>> = {}
      for (const b of bd) {
        const id = String(b.fleet_group_id)
        ;(out[id] ??= {})[b.month_year] = (out[id][b.month_year] ?? 0) + (Number(b.truck_count) || 0)
      }
      return out
    }
    const tCurr = truckIndex(bdCurr), tPrev = truckIndex(bdPrev)

    // fleet id → "YYYY-MM" → cost
    const cost = (rows: TaggedPlateRow[]) => {
      const m: Record<string, Record<string, number>> = {}
      for (const r of rows) {
        const bucket = (m[r.fleet] ??= {})
        bucket[r.month_year] = (bucket[r.month_year] ?? 0) + r.plate_total
      }
      return m
    }
    const cCurr = cost(fdCurr), cPrev = cost(fdPrev)

    const mk = (key: string, isFleet: boolean): PivotRow => {
      const curr: Record<string, number> = {}, prev: Record<string, number> = {}
      const trucks: Record<string, number> = {}, trucksPrev: Record<string, number> = {}
      months.forEach((my) => {
        curr[my] = cCurr[key]?.[my] ?? 0
        prev[my] = cPrev[key]?.[shiftYear(my, -1)] ?? 0
        // trucks are keyed by the current-range month so both year rows line up
        // against the same column; the prev row uses the prior year's own count.
        trucks[my]     = tCurr[key]?.[toBdKey(my)] ?? 0
        trucksPrev[my] = tPrev[key]?.[toBdKey(shiftYear(my, -1))] ?? 0
      })
      return {
        key, label: fleetLabel(key), color: FLEET_COLORS[key] ?? "#9ca3af", isFleet,
        curr, prev,
        currTotal: Object.values(curr).reduce((s, v) => s + v, 0),
        prevTotal: Object.values(prev).reduce((s, v) => s + v, 0),
        trucks, trucksPrev,
      }
    }

    const rows = [
      ...FLEET_ORDER.map((f) => mk(f, true)),
      mk(BUCKET_PARTNER, false),
      mk(BUCKET_NEW, false),
      mk(BUCKET_UNKNOWN, false),
      // Normally allocated away to zero and dropped by the filter below. It is
      // listed so that office cost which could not be allocated (no truck count
      // AND no fleet cost that month) still reaches the รวม row instead of
      // silently undercounting the KPI total.
      mk(BUCKET_OFFICE, false),
    ].filter((r) => r.currTotal !== 0 || r.prevTotal !== 0)

    const totals = {
      curr: {} as Record<string, number>,
      prev: {} as Record<string, number>,
      trucks: {} as Record<string, number>,
      trucksPrev: {} as Record<string, number>,
      currTotal: 0,
      prevTotal: 0,
    }
    months.forEach((my) => {
      totals.curr[my]       = rows.reduce((s, r) => s + (r.curr[my] || 0), 0)
      totals.prev[my]       = rows.reduce((s, r) => s + (r.prev[my] || 0), 0)
      // only real fleets carry a truck count — the three fallback buckets have none
      totals.trucks[my]     = rows.filter((r) => r.isFleet).reduce((s, r) => s + (r.trucks[my] || 0), 0)
      totals.trucksPrev[my] = rows.filter((r) => r.isFleet).reduce((s, r) => s + (r.trucksPrev[my] || 0), 0)
    })
    totals.currTotal = rows.reduce((s, r) => s + r.currTotal, 0)
    totals.prevTotal = rows.reduce((s, r) => s + r.prevTotal, 0)

    return { rows, totals }
  }, [fdCurr, fdPrev, bdCurr, bdPrev, months])

  const [pivotMetric, setPivotMetric] = useState<"total" | "perTruck">("total")

  // null renders as "—" (no truck count), never 0 and never NaN.
  const pivotCell = (
    cost: number,
    trucks: number,
    isFleet: boolean,
  ): number | null => {
    if (pivotMetric === "total") return cost
    return isFleet && trucks > 0 ? cost / trucks : null
  }

  // Range total for the รวม column. In per-truck mode the month cells are
  // ฿/คัน, so the total is cost ÷ total truck-months — the same unit averaged
  // over the range, not a sum of per-truck figures (which would be meaningless).
  const pivotRowTotal = (
    cost: number,
    trucksByMonth: Record<string, number>,
    isFleet: boolean,
  ): number | null => {
    if (pivotMetric === "total") return cost
    if (!isFleet) return null
    const truckMonths = months.reduce((s, my) => s + (trucksByMonth[my] || 0), 0)
    return truckMonths > 0 ? cost / truckMonths : null
  }

  const hasPivot = fleetPivot.rows.length > 0

  // same rule as the row cells: a net-negative (credit) month shows its value,
  // or the รวม row would not add up to the รวม column
  const footCell = (v: number | null) =>
    v === null || v === 0 ? <span className="text-gray-300">—</span> : fmtShort(v)

  // "Jan – Dec 2026", or "Nov 2025 – Feb 2026" across a year boundary
  const [aSy, aSm] = applied.start.split("-"), [aEy, aEm] = applied.end.split("-")
  const periodLabel = multiYear
    ? `${MONTH_LABEL[aSm]} ${aSy} – ${MONTH_LABEL[aEm]} ${aEy}`
    : `${MONTH_LABEL[aSm]} – ${MONTH_LABEL[aEm]} ${aSy}`

  // The current Bangkok month is only partly done, but YoY compares it with a
  // full month last year and break rate divides by the whole month's days. The
  // formulas stay as they are; the slides just say so.
  const bkk = bkkToday()
  const partialNote = applied.start <= bkk.ym && applied.end >= bkk.ym ? (
    <p className="mt-1 text-[16px] text-amber-600">
      * {monthLabel(bkk.ym)} ยังไม่จบเดือน (วันนี้วันที่ {bkk.day}) ส่วนปีก่อนนับเต็มเดือน
    </p>
  ) : null

  // the date inputs moved but สร้างรายงาน was not pressed yet
  const draftChanged = hasData && (startMonth !== applied.start || endMonth !== applied.end)

  // Longer X-axis labels ("Jan 26" across a year boundary, more than 12
  // months) get a smaller tick so every month still fits — interval={0} on the
  // axes means no month is ever skipped.
  const xTick = (base: number) =>
    months.length > 12 ? Math.min(base, 12) : multiYear ? Math.min(base, 14) : base

  const toggleSet = (set: Set<string>, setter: (s: Set<string>) => void, v: string) => {
    const next = new Set(set)
    if (next.has(v)) next.delete(v)
    else next.add(v)
    setter(next)
  }

  const toggleFleet = (id: string) =>
    setSelectedFleets((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // empty = no filter, matching the warehouse / partner-flag chips, so "Clear"
  // returns the full unfiltered view rather than an empty one
  const toggleAllFleets = () =>
    setSelectedFleets((prev) => (prev.size === 0 ? new Set(FLEET_PILLS) : new Set()))

  const toggleAllGroups = () =>
    setSelectedGroups((prev) => (prev.size === 0 ? new Set(GROUP_ORDER) : new Set()))

  const fmtLabel = (v: unknown) => {
    const n = Number(v)
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`
    return n > 0 ? String(Math.round(n)) : ""
  }

  // ── Export Excel ────────────────────────────────────────────────────────────
  // Every sheet is built from the fleet-tagged, fleet-FILTERED arrays (fdCurr /
  // fdPrev) and the memos the on-screen slides already use — fleetPivot,
  // groupAggs, wsAgg, countsCurrLocal / countsPrevLocal. Re-deriving anything
  // from the raw detCurr / detPrev would bypass the fleet pills and produce a
  // file that silently disagrees with the screen it was exported from.
  //
  // Cell styling is deliberately absent: the community build of xlsx@0.18.5
  // supports only "!cols" — no bold headers, number formats or merges.
  const writeExcel = async () => {
    // xlsx (~276 KB) and file-saver are pulled in on demand, not at page load —
    // same pattern as the html-to-image import in savePng below.
    const XLSX = await import("xlsx")
    const { saveAs } = await import("file-saver")

    const num = (n: number) => +(Number(n) || 0).toFixed(2)
    // พ.ศ. labels of the APPLIED range ("2569", or "2568–69" across a year boundary)
    // (single-year ranges keep a numeric cell, as before)
    const yBE: string | number = multiYear ? yearBE : startYear + 543
    const pBE: string | number = multiYear ? prevYearBE : startYear + 542
    const pctStr = (curr: number, prev: number) => {
      const p = pctOf(curr, prev)
      return p === null ? "" : num(p)
    }

    // ── Sheet 1: สรุป ─────────────────────────────────────────────────────────
    // The filter block leads the sheet on purpose. A workbook gets forwarded and
    // re-read out of context far more readily than the on-screen deck, so a file
    // narrowed to one fleet has to say so on its face.
    const K_ITEM = "รายการ", K_CURR = `ปี ${yBE}`, K_PREV = `ปี ${pBE}`, K_YOY = "YoY %"
    const listOr = (s: Set<string>, label: (v: string) => string) =>
      s.size === 0 ? "ทั้งหมด" : [...s].map(label).join(", ")

    const summaryRows: Record<string, string | number>[] = [
      { [K_ITEM]: "ช่วงเดือน",       [K_CURR]: `${applied.start} ถึง ${applied.end}`, [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "ฟลีตที่เลือก",    [K_CURR]: listOr(selectedFleets, fleetLabel), [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "คลังสินค้าที่เลือก", [K_CURR]: listOr(selectedWh, (v) => v), [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "Partner Flag ที่เลือก", [K_CURR]: listOr(selectedFlag, (v) => v), [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "กลุ่มต้นทุนที่เลือก", [K_CURR]: listOr(selectedGroups, (g) => GROUP_THAI[g] ?? g), [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "", [K_CURR]: "", [K_PREV]: "", [K_YOY]: "" },
      { [K_ITEM]: "ค่าใช้จ่ายรวม (฿)", [K_CURR]: num(totalCurr), [K_PREV]: num(totalPrev), [K_YOY]: pctStr(totalCurr, totalPrev) },
      { [K_ITEM]: "จำนวนคัน",         [K_CURR]: countsCurrLocal.plate_count, [K_PREV]: countsPrevLocal.plate_count, [K_YOY]: pctStr(countsCurrLocal.plate_count, countsPrevLocal.plate_count) },
      { [K_ITEM]: "จำนวนใบเบิก (WD)", [K_CURR]: countsCurrLocal.wd_count, [K_PREV]: countsPrevLocal.wd_count, [K_YOY]: pctStr(countsCurrLocal.wd_count, countsPrevLocal.wd_count) },
      { [K_ITEM]: "จำนวนรหัสสินค้า",  [K_CURR]: countsCurrLocal.product_count, [K_PREV]: countsPrevLocal.product_count, [K_YOY]: pctStr(countsCurrLocal.product_count, countsPrevLocal.product_count) },
      { [K_ITEM]: "จำนวนรายการเบิก",  [K_CURR]: num(countsCurrLocal.record_count), [K_PREV]: num(countsPrevLocal.record_count), [K_YOY]: pctStr(countsCurrLocal.record_count, countsPrevLocal.record_count) },
      {
        [K_ITEM]: "ค่าเฉลี่ยต่อคัน (฿)",
        [K_CURR]: countsCurrLocal.plate_count > 0 ? num(totalCurr / countsCurrLocal.plate_count) : "",
        [K_PREV]: countsPrevLocal.plate_count > 0 ? num(totalPrev / countsPrevLocal.plate_count) : "",
        [K_YOY]: countsCurrLocal.plate_count > 0 && countsPrevLocal.plate_count > 0
          ? pctStr(totalCurr / countsCurrLocal.plate_count, totalPrev / countsPrevLocal.plate_count) : "",
      },
      { [K_ITEM]: "ค่าซ่อมอู่ใน (฿)",  [K_CURR]: num(wsAgg.curr.nai), [K_PREV]: num(wsAgg.prev.nai), [K_YOY]: pctStr(wsAgg.curr.nai, wsAgg.prev.nai) },
      { [K_ITEM]: "ค่าซ่อมอู่นอก (฿)", [K_CURR]: num(wsAgg.curr.nok), [K_PREV]: num(wsAgg.prev.nok), [K_YOY]: pctStr(wsAgg.curr.nok, wsAgg.prev.nok) },
    ]
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows)
    wsSummary["!cols"] = [{ wch: 26 }, { wch: 30 }, { wch: 18 }, { wch: 12 }]

    // ── Sheet 2: ตามฟลีต — fleet × month, one row per fleet per year ──────────
    const K_FLEET = "ฟลีต", K_YEAR = "ปี", K_TOTAL = "รวม"
    const pivotRow = (label: string, be: string | number, byMonth: Record<string, number>, total: number) => {
      const o: Record<string, string | number> = { [K_FLEET]: label, [K_YEAR]: be }
      // prev-year cells are already aligned onto the current-range month keys by
      // fleetPivot, so both year rows line up under the same column.
      months.forEach((my) => { o[monthThKey(my)] = num(byMonth[my] || 0) })
      o[K_TOTAL] = num(total)
      return o
    }
    const fleetRows = fleetPivot.rows.flatMap((r) => [
      pivotRow(r.label, yBE, r.curr, r.currTotal),
      pivotRow(r.label, pBE, r.prev, r.prevTotal),
    ])
    fleetRows.push(pivotRow("รวมทั้งหมด", yBE, fleetPivot.totals.curr, fleetPivot.totals.currTotal))
    fleetRows.push(pivotRow("รวมทั้งหมด", pBE, fleetPivot.totals.prev, fleetPivot.totals.prevTotal))
    const wsFleet = XLSX.utils.json_to_sheet(fleetRows)
    wsFleet["!cols"] = [{ wch: 16 }, { wch: 8 }, ...months.map(() => ({ wch: 14 })), { wch: 16 }]

    // ── Sheet 3: กลุ่มต้นทุน — cost group × month, both years ─────────────────
    const K_GROUP = "กลุ่มต้นทุน"
    const groupRow = (label: string, be: string | number, byMonth: Record<string, number>, total: number) => {
      const o: Record<string, string | number> = { [K_GROUP]: label, [K_YEAR]: be }
      months.forEach((my) => { o[monthThKey(my)] = num(byMonth[my] || 0) })
      o[K_TOTAL] = num(total)
      return o
    }
    const groupRows = groupAggs.flatMap((g) => [
      groupRow(GROUP_THAI[g.group] ?? g.group, yBE, g.byMonth, g.curr),
      groupRow(GROUP_THAI[g.group] ?? g.group, pBE, g.byMonthPrev, g.prev),
    ])
    const groupTotCurr: Record<string, number> = {}, groupTotPrev: Record<string, number> = {}
    months.forEach((my) => {
      groupTotCurr[my] = groupAggs.reduce((s, g) => s + (g.byMonth[my] || 0), 0)
      groupTotPrev[my] = groupAggs.reduce((s, g) => s + (g.byMonthPrev[my] || 0), 0)
    })
    groupRows.push(groupRow("รวมทั้งหมด", yBE, groupTotCurr, groupAggs.reduce((s, g) => s + g.curr, 0)))
    groupRows.push(groupRow("รวมทั้งหมด", pBE, groupTotPrev, groupAggs.reduce((s, g) => s + g.prev, 0)))
    const wsGroup = XLSX.utils.json_to_sheet(groupRows)
    wsGroup["!cols"] = [{ wch: 22 }, { wch: 8 }, ...months.map(() => ({ wch: 14 })), { wch: 16 }]

    // ── Sheet 4: อู่ใน-อู่นอก — in-house vs outside workshop, per month ───────
    const wsRows = months.map((my) => {
      const c = wsAgg.curr.byMonth[my] ?? { nai: 0, nok: 0, naiPlates: 0, nokPlates: 0 }
      const p = wsAgg.prev.byMonth[my] ?? { nai: 0, nok: 0, naiPlates: 0, nokPlates: 0 }
      const tot = c.nai + c.nok, totP = p.nai + p.nok
      return {
        "เดือน": monthThKey(my),
        [`อู่ใน ${yBE} (฿)`]:  num(c.nai),
        [`อู่นอก ${yBE} (฿)`]: num(c.nok),
        [`รวม ${yBE} (฿)`]:    num(tot),
        [`สัดส่วนอู่นอก ${yBE} (%)`]: tot > 0 ? num((c.nok / tot) * 100) : "",
        "คันอู่ใน":  c.naiPlates,
        "คันอู่นอก": c.nokPlates,
        [`อู่ใน ${pBE} (฿)`]:  num(p.nai),
        [`อู่นอก ${pBE} (฿)`]: num(p.nok),
        [`สัดส่วนอู่นอก ${pBE} (%)`]: totP > 0 ? num((p.nok / totP) * 100) : "",
      }
    })
    const totNai = wsAgg.curr.nai, totNok = wsAgg.curr.nok, totAll = totNai + totNok
    const totNaiP = wsAgg.prev.nai, totNokP = wsAgg.prev.nok, totAllP = totNaiP + totNokP
    wsRows.push({
      "เดือน": "รวม",
      [`อู่ใน ${yBE} (฿)`]:  num(totNai),
      [`อู่นอก ${yBE} (฿)`]: num(totNok),
      [`รวม ${yBE} (฿)`]:    num(totAll),
      [`สัดส่วนอู่นอก ${yBE} (%)`]: totAll > 0 ? num((totNok / totAll) * 100) : "",
      "คันอู่ใน":  wsAgg.curr.naiPlates,
      "คันอู่นอก": wsAgg.curr.nokPlates,
      [`อู่ใน ${pBE} (฿)`]:  num(totNaiP),
      [`อู่นอก ${pBE} (฿)`]: num(totNokP),
      [`สัดส่วนอู่นอก ${pBE} (%)`]: totAllP > 0 ? num((totNokP / totAllP) * 100) : "",
    })
    const wsWorkshop = XLSX.utils.json_to_sheet(wsRows)
    wsWorkshop["!cols"] = [{ wch: 10 }, ...Array.from({ length: 9 }, () => ({ wch: 16 }))]

    // ── Sheet 5: รายคัน — plate × month, months as columns ────────────────────
    // isAllocated rows are excluded: they are synthetic office-allocation slices
    // carrying an office plate, not a vehicle. Including them would put phantom
    // trucks in the sheet and make its plate count disagree with the KPI.
    type PlateAgg = { fleet: string; fleetCost: Record<string, number>; byMonth: Record<string, number>; total: number }
    const plateMap = new Map<string, PlateAgg>()
    fdCurr.forEach((r) => {
      if (r.isAllocated || !r.plate) return
      let e = plateMap.get(r.plate)
      if (!e) { e = { fleet: r.fleet, fleetCost: {}, byMonth: {}, total: 0 }; plateMap.set(r.plate, e) }
      e.byMonth[r.month_year] = (e.byMonth[r.month_year] || 0) + r.plate_total
      e.total += r.plate_total
      // a plate can change fleet mid-range; label it with the fleet that carries
      // most of its cost rather than whichever month happened to be seen first
      e.fleetCost[r.fleet] = (e.fleetCost[r.fleet] || 0) + r.plate_total
    })
    const plateRows = [...plateMap.entries()]
      .map(([plate, e]) => {
        const dominant = Object.entries(e.fleetCost).sort((a, b) => b[1] - a[1])[0]?.[0] ?? e.fleet
        const o: Record<string, string | number> = { "ทะเบียน": plate, [K_FLEET]: fleetLabel(dominant) }
        months.forEach((my) => { o[monthThKey(my)] = num(e.byMonth[my] || 0) })
        o[K_TOTAL] = num(e.total)
        return o
      })
      .sort((a, b) => Number(b[K_TOTAL]) - Number(a[K_TOTAL]))
    const wsPlate = XLSX.utils.json_to_sheet(plateRows)
    wsPlate["!cols"] = [{ wch: 16 }, { wch: 12 }, ...months.map(() => ({ wch: 14 })), { wch: 16 }]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, wsSummary,  "สรุป")
    XLSX.utils.book_append_sheet(wb, wsFleet,    "ตามฟลีต")
    XLSX.utils.book_append_sheet(wb, wsGroup,    "กลุ่มต้นทุน")
    XLSX.utils.book_append_sheet(wb, wsWorkshop, "อู่ใน-อู่นอก")
    XLSX.utils.book_append_sheet(wb, wsPlate,    "รายคัน")

    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    saveAs(blob, `mm-report_${applied.start}_${applied.end}.xlsx`)
  }

  // Busy state + visible failure: a failed dynamic import or a double click
  // used to fail silently or build the workbook twice.
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const exportExcel = async () => {
    if (exporting) return
    setExporting(true)
    setExportError(null)
    try {
      await writeExcel()
    } catch (e) {
      console.error("export excel failed", e)
      setExportError("สร้างไฟล์ Excel ไม่สำเร็จ ลองกดอีกครั้ง")
    } finally {
      setExporting(false)
    }
  }

  // ── Save slide as PNG (16:9 frame, 2x resolution) ───────────────────────────
  const slideRefs = useRef<Record<string, HTMLElement | null>>({})
  const setSlideRef = (key: string) => (el: HTMLElement | null) => { slideRefs.current[key] = el }
  const [savingPng, setSavingPng] = useState<string | null>(null)

  const savePng = async (key: string, name: string) => {
    const el = slideRefs.current[key]
    if (!el) return
    setSavingPng(key)
    setExportError(null)
    const restore: (() => void)[] = []
    try {
      const { toBlob } = await import("html-to-image")
      // A table that scrolls sideways on screen (data-export-wide) is captured
      // clipped — the fleet × month PNG lost its right-hand months and รวม.
      // Widen the slide just enough for it and let it overflow for the
      // capture; everything is put back in finally.
      const wide = Array.from(el.querySelectorAll<HTMLElement>("[data-export-wide]"))
      const extra = Math.max(0, ...wide.map((n) => n.scrollWidth - n.clientWidth))
      if (extra > 0) {
        const prevW = el.style.width, prevMax = el.style.maxWidth
        el.style.width = `${el.offsetWidth + extra}px`
        el.style.maxWidth = "none"
        restore.push(() => { el.style.width = prevW; el.style.maxWidth = prevMax })
        wide.forEach((n) => {
          const prev = n.style.overflow
          n.style.overflow = "visible"
          restore.push(() => { n.style.overflow = prev })
        })
      }
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (!w || !h) throw new Error("slide has no size to capture")
      // Fit the whole slide inside the 16:9 frame — nothing may be cropped, the
      // ML/MS break-rate tables sit at the very bottom of their slide and have
      // to survive the export. Rendering at the fitted scale (rather than
      // capturing 1:1 and resizing the bitmap afterwards) keeps text sharp,
      // because html-to-image rasterises from SVG at whatever pixelRatio it is
      // given.
      const fit = Math.min(PNG_FRAME_W / w, PNG_FRAME_H / h)
      const opts = {
        pixelRatio: PNG_SCALE * fit,
        backgroundColor: "#ffffff",
        // slides use system fonts — skip web-font embedding, which throws a
        // CORS SecurityError on the Google Fonts stylesheet and slows capture
        skipFonts: true,
        // keep the PNG button itself out of the capture
        filter: (node: Node) => !(node instanceof HTMLElement && node.dataset.noExport !== undefined),
      }
      // WebKit/Safari: first capture can come back blank — warm up, then capture
      await toBlob(el, opts)
      const shot = await toBlob(el, opts)
      if (!shot) throw new Error("capture returned empty image")

      // Compose onto the 16:9 canvas, centred, with the leftover on either the
      // sides or the top and bottom left white — the slide's own background.
      const img = await loadImage(shot)
      const canvas = document.createElement("canvas")
      canvas.width = PNG_FRAME_W * PNG_SCALE
      canvas.height = PNG_FRAME_H * PNG_SCALE
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("could not open a 2d canvas")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      // re-derive the scale from the bitmap actually produced: html-to-image
      // floors its canvas dimensions, so the capture can land a pixel or two
      // over the frame it was sized to fit
      const contain = Math.min(canvas.width / img.width, canvas.height / img.height)
      const dw = img.width * contain
      const dh = img.height * contain
      ctx.drawImage(img, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh)
      URL.revokeObjectURL(img.src)

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
      if (!blob) throw new Error("could not encode the 16:9 frame")
      // blob + object URL downloads reliably across Chrome/Safari/Firefox
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.download = `${name}.png`
      a.href = url
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      console.error("save png failed", e)
      setExportError("บันทึกรูปสไลด์ไม่สำเร็จ ลองกดอีกครั้ง")
    } finally {
      restore.reverse().forEach((fn) => fn())
      setSavingPng(null)
    }
  }

  // Plain render helpers, not components: defined inside the page as
  // components they were a new type on every render, so React remounted them.
  // `label` names the slide for screen readers.
  const pngButton = (slideKey: string, name: string, label: string) => (
    <button
      type="button"
      data-no-export
      onClick={() => savePng(slideKey, name)}
      // disabled mid-refresh too: the slides are dimmed then
      disabled={savingPng !== null || refreshing}
      title="บันทึกสไลด์นี้เป็นรูป PNG"
      aria-label={`บันทึกสไลด์ ${label} เป็นรูป`}
      className="print:hidden inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-gray-500 transition hover:border-gray-400 hover:text-gray-800 disabled:opacity-40"
    >
      {savingPng === slideKey ? "กำลังบันทึก…" : <><span aria-hidden>⬇</span> PNG</>}
    </button>
  )

  // /api/fleet/plate-map failing is not fatal — fetchAll only throws on the
  // summary and current-year detail calls — so the page still renders correct-looking totals while every
  // row silently falls back to ไม่ระบุ and the whole fleet feature is dead. Say
  // so instead of failing quietly.
  const fleetBridgeDown = taggedCurr.length > 0 && Object.keys(fleetMapCurr).length === 0

  // active-filter tags shown on every slide (visible in PDF export too).
  // selectedFleets counts as a filter: without it an exported deck narrowed to
  // one fleet is labelled identically to the full-company deck.
  const hasFilters =
    selectedWh.size > 0 || selectedFlag.size > 0 || selectedFleets.size > 0 || selectedGroups.size > 0
  const filterTags = (note?: string) => {
    if (!hasFilters) return null
    return (
      <div className="flex max-w-[260px] flex-wrap justify-end gap-1">
        {/* a full selection shows the same data as an empty one, so it is not a
            filter — rendering 12 chips for it just crowds the box. */}
        {selectedFleets.size < FLEET_PILLS.length && [...selectedFleets].map((g) => (
          <span key={g} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[15px] font-medium text-emerald-700">{fleetLabel(g)}</span>
        ))}
        {/* likewise: all six groups selected is the same view as none */}
        {selectedGroups.size < GROUP_ORDER.length && [...selectedGroups].map((g) => (
          <span key={g} className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[15px] font-medium text-violet-700">{GROUP_THAI[g] ?? g}</span>
        ))}
        {[...selectedWh].map((w) => (
          <span key={w} className="rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-[15px] font-medium text-gray-600">{w}</span>
        ))}
        {[...selectedFlag].map((f) => (
          <span key={f} className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[15px] font-medium text-amber-700">{f}</span>
        ))}
        {note && <p className="w-full text-right text-[14px] text-amber-500">{note}</p>}
      </div>
    )
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#f0f0f0] p-3 md:p-6 print:bg-white print:p-0">

      {/* Controls (hidden in print) */}
      <div className="print:hidden mx-auto mb-5 max-w-[1400px] rounded-2xl border bg-white p-4">
        {/* Row 1: title + date range + actions */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-base font-semibold text-gray-700">MM Report — by Cost Group</h1>
            <p className="mt-0.5 text-[11px] text-gray-400">เลือกช่วงเดือนและตัวกรอง แล้วกด สร้างรายงาน</p>
          </div>
          <div>
            <label htmlFor="cr-start" className="mb-1 block text-[10px] font-medium text-gray-400">เดือนเริ่ม</label>
            <input id="cr-start" type="month" value={startMonth} max={endMonth || undefined}
              onChange={(e) => setStartMonth(e.target.value)}
              aria-invalid={rangeError !== null}
              className="rounded-xl border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300" />
          </div>
          <div>
            <label htmlFor="cr-end" className="mb-1 block text-[10px] font-medium text-gray-400">เดือนสิ้นสุด</label>
            <input id="cr-end" type="month" value={endMonth} min={startMonth || undefined}
              onChange={(e) => setEndMonth(e.target.value)}
              aria-invalid={rangeError !== null}
              className="rounded-xl border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300" />
          </div>
          <button type="button" onClick={fetchAll} disabled={loading || rangeError !== null}
            className="rounded-xl bg-gray-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:opacity-40">
            {loading ? "กำลังโหลด…" : "สร้างรายงาน"}
          </button>
          <button type="button" onClick={() => window.print()} disabled={!hasData || loading || refreshing}
            className="rounded-xl border bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40">
            <span aria-hidden>🖨 </span>Export PDF
          </button>
          <button type="button" onClick={exportExcel} disabled={!hasData || loading || refreshing || exporting}
            className="rounded-xl border bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40">
            {exporting ? "กำลังสร้างไฟล์…" : <><span aria-hidden>📊 </span>Export Excel</>}
          </button>
        </div>
        {(rangeError || draftChanged) && (
          <p role="status" className={`mt-2 text-right text-[12px] ${rangeError ? "text-red-600" : "text-amber-600"}`}>
            {rangeError ?? `ยังไม่ได้กด สร้างรายงาน — ตัวเลขด้านล่างยังเป็นช่วง ${periodLabel}`}
          </p>
        )}

        {/* Row 2: warehouse chips */}
        {warehouses.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-3">
            <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-gray-400">คลังสินค้า</span>
            {warehouses.map((w) => (
              <button type="button" key={w} onClick={() => toggleSet(selectedWh, setSelectedWh, w)}
                aria-pressed={selectedWh.has(w)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  selectedWh.has(w) ? "border-gray-800 bg-gray-900 text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}>{w}</button>
            ))}
            {selectedWh.size > 0 && (
              <button type="button" onClick={() => setSelectedWh(new Set())}
                className="ml-1 text-[11px] text-gray-400 underline hover:text-gray-600">
                ล้าง
              </button>
            )}
          </div>
        )}

        {/* Row 3: partner flag chips */}
        {flags.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2.5">
            <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Partner Flag</span>
            {flags.map((f) => (
              <button type="button" key={f} onClick={() => toggleSet(selectedFlag, setSelectedFlag, f)}
                aria-pressed={selectedFlag.has(f)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  selectedFlag.has(f) ? "border-gray-800 bg-gray-900 text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}>{f}</button>
            ))}
            {selectedFlag.size > 0 && (
              <button type="button" onClick={() => setSelectedFlag(new Set())}
                className="ml-1 text-[11px] text-gray-400 underline hover:text-gray-600">
                ล้าง
              </button>
            )}
          </div>
        )}

        {/* Row 4: fleet pills — client-side filter only, never triggers a refetch */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2.5">
          <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-gray-400">ฟลีท</span>
          <button type="button" onClick={toggleAllFleets}
            className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-500 transition hover:bg-gray-50">
            {selectedFleets.size === 0 ? "เลือกทั้งหมด" : "ล้าง"}
          </button>
          {FLEET_PILLS.map((g) => {
            const on = selectedFleets.has(g)
            const color = FLEET_COLORS[g]
            return (
              <button type="button" key={g} onClick={() => toggleFleet(g)}
                aria-pressed={on}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  on
                    ? color ? "border-transparent text-white" : "border-gray-700 bg-gray-600 text-white"
                    : "bg-white text-gray-500 hover:bg-gray-50"
                }`}
                style={on && color ? { backgroundColor: color, borderColor: color } : {}}>
                {/* disambiguated from the Partner Flag "ไม่ระบุ" chip a row above.
                    The label is overridden here only — BUCKET_LABELS is shared. */}
                {g === BUCKET_UNKNOWN ? "ไม่ระบุฟลีท" : fleetLabel(g)}
              </button>
            )
          })}
        </div>

        {/* Row 5: cost-group chips — client-side, line-level filter (see cgFilter) */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2.5">
          <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-gray-400">กลุ่มต้นทุน</span>
          <button type="button" onClick={toggleAllGroups}
            className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-500 transition hover:bg-gray-50">
            {selectedGroups.size === 0 ? "เลือกทั้งหมด" : "ล้าง"}
          </button>
          {GROUP_ORDER.map((g) => {
            const on = selectedGroups.has(g)
            const color = GROUP_COLOR[g]
            return (
              <button type="button" key={g} onClick={() => toggleSet(selectedGroups, setSelectedGroups, g)}
                aria-pressed={on}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  on ? "border-transparent text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}
                style={on ? { backgroundColor: color, borderColor: color } : {}}>
                {CHART_SHORT[g] ?? g}
              </button>
            )
          })}
        </div>

        {(refreshing || filterError) && (
          <p role="status" className={`mt-2 text-[12px] ${filterError ? "text-red-600" : "text-gray-500"}`}>
            {filterError ?? "กำลังกรองข้อมูล…"}
          </p>
        )}
      </div>

      {error && (
        <div role="alert" className="print:hidden mx-auto mb-4 flex max-w-[1400px] flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          <span>{error}{hasData && " ตัวเลขด้านล่างยังเป็นของช่วงเดิม"}</span>
          <button type="button" onClick={fetchAll} disabled={loading || rangeError !== null}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-[13px] font-semibold text-red-600 hover:bg-red-100 disabled:opacity-40">
            ลองอีกครั้ง
          </button>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="print:hidden mx-auto mb-4 max-w-[1400px] rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {warnings.map((w) => <p key={w}>{w}</p>)}
          <p className="mt-1 text-[12px] text-amber-600">ลองกด สร้างรายงาน อีกครั้ง</p>
        </div>
      )}

      {exportError && (
        <div role="alert" className="print:hidden fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-red-600 shadow-lg">
          <span>{exportError}</span>
          <button type="button" onClick={() => setExportError(null)} aria-label="ปิดข้อความ"
            className="text-gray-400 hover:text-gray-700">✕</button>
        </div>
      )}

      {fleetBridgeDown && (
        <div className="mx-auto mb-4 max-w-[1400px] rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {fleetBridgeStatus === "empty" ? (
            <>
              ไม่พบข้อมูลจับคู่ทะเบียน–ฟลีท (plate-map) ในช่วงเดือนที่เลือก — ยอดรวมยังถูกต้อง
              แต่ทุกคันจะถูกจัดอยู่ในกลุ่ม “ไม่ระบุฟลีท” และการกรองตามฟลีทจะใช้งานไม่ได้ กรุณาเลือกช่วงเดือนอื่น
            </>
          ) : (
            <>
              ไม่สามารถโหลดข้อมูลจับคู่ทะเบียน–ฟลีท (plate-map) ได้ — ยอดรวมยังถูกต้อง
              แต่ทุกคันจะถูกจัดอยู่ในกลุ่ม “ไม่ระบุฟลีท” และการกรองตามฟลีทจะใช้งานไม่ได้ ลองกด สร้างรายงาน อีกครั้ง
            </>
          )}
        </div>
      )}

      {loading && loadStartedAt !== null && (
        <LoadProgress key={loadStartedAt} startedAt={loadStartedAt} stagesDone={stagesDone} />
      )}

      {/* No cost rows for the range (a future month, a month before ETL, or a
          filter that matches nothing). Without this slide 1 rendered ฿0 / ฿0
          over an empty chart, which reads as a real figure. */}
      {hasData && fdCurr.length === 0 && (
        <div className="mx-auto max-w-[1400px] rounded-2xl border bg-white px-6 py-10 text-center">
          <p className="text-base font-semibold text-gray-700">ไม่มีข้อมูลค่าใช้จ่ายในช่วง {periodLabel}</p>
          <p className="mt-1 text-sm text-gray-400">
            {hasFilters ? "ลองล้างตัวกรอง หรือเลือกช่วงเดือนอื่น" : "ลองเลือกช่วงเดือนอื่น แล้วกด สร้างรายงาน"}
          </p>
        </div>
      )}

      {hasData && fdCurr.length > 0 && (
        <div aria-busy={refreshing}
          className={`mx-auto max-w-[1400px] space-y-6 transition-opacity ${refreshing ? "opacity-50" : ""}`}>

          {/* ══ SLIDE 1: Executive Overview ══════════════════════════════════ */}
          <section ref={setSlideRef("overview")} className="slide rounded-2xl bg-white p-4 shadow-sm md:p-8 print:rounded-none print:shadow-none">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4 md:flex-nowrap">
              <div>
                <p className="text-[16px] font-semibold uppercase tracking-widest text-emerald-600">Mena Transport — Manager Meeting</p>
                <h2 className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">MM Report — Maintenance Cost by Cost Group</h2>
                <p className="mt-0.5 text-[21px] text-gray-400">{periodLabel} เทียบกับ {prevYear}</p>
                {partialNote}
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-2">
                  <p className="text-[18px] text-gray-300">Slide 1 — Executive Overview</p>
                  {pngButton("overview", `mm-report-1-overview-${year}`, "ภาพรวม")}
                </div>
                {filterTags()}
              </div>
            </div>

            {/* KPI row */}
            <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-2xl border px-5 py-4">
                <p className="text-[18px] text-gray-400">{year} Total Cost</p>
                <p className="mt-1 text-[32px] font-bold md:text-[45px] text-gray-900">{fmtShort(totalCurr)}</p>
                <p className="mt-0.5 text-[18px] text-gray-400">฿{fmtNum(totalCurr)}</p>
              </div>
              <div className="rounded-2xl border px-5 py-4">
                <p className="text-[18px] text-gray-400">{prevYear} Total Cost</p>
                <p className="mt-1 text-[32px] font-bold md:text-[45px] text-gray-400">{fmtShort(totalPrev)}</p>
                <p className="mt-0.5 text-[18px] text-gray-400">฿{fmtNum(totalPrev)}</p>
              </div>
              <div className="rounded-2xl border px-5 py-4">
                <p className="text-[18px] text-gray-400">YoY Change</p>
                <p className="mt-1 text-[36px] font-bold"><PctBadge pct={pctOf(totalCurr, totalPrev)} size="text-[36px]" /></p>
                <p className="mt-0.5 text-[18px] text-gray-400">
                  {totalPrev > 0 ? `${totalCurr - totalPrev >= 0 ? "+" : "−"}฿${fmtNum(Math.abs(totalCurr - totalPrev))}` : "—"}
                </p>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-5">
              {/* Monthly stacked chart — top 3 groups + อื่นๆ, total labeled on top */}
              <div className="lg:col-span-3">
                <p className="mb-2 text-[18px] font-semibold text-gray-700">
                  ค่าใช้จ่ายรายเดือน แยกตาม Cost Group
                  <span className="ml-2 font-normal text-gray-400">ตัวเลขบนแท่ง = รวมทั้งเดือน · เส้นประ = รวม {prevYear}</span>
                </p>
                <ResponsiveContainer width="100%" height={300}>
                  <ComposedChart data={overviewChart} barCategoryGap="28%" margin={{ top: 22, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="month" interval={0} tick={{ fontSize: xTick(18), fill: "#6b7280" }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={fmtLabel} tick={{ fontSize: 15, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={46} />
                    <Tooltip
                      formatter={(v, n) => [`฿${fmtNum(Number(v))}`, n]}
                      labelStyle={{ fontWeight: 600, fontSize: 12 }}
                      contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #e5e7eb" }}
                    />
                    <Legend formatter={(v) => <span style={{ fontSize: 16, color: "#6b7280" }}>{v}</span>} />
                    {chartSeries.top.map((g, i) => {
                      const isLast = !chartSeries.restLabel && i === chartSeries.top.length - 1
                      return (
                        <Bar key={g.group} dataKey={CHART_SHORT[g.group] ?? g.group} stackId="cg" isAnimationActive={false}
                          fill={GROUP_COLOR[g.group]} radius={isLast ? [4, 4, 0, 0] : 0}>
                          {isLast && (
                            <LabelList dataKey="total" position="top"
                              style={{ fontSize: 16, fill: "#111827", fontWeight: 700 }} formatter={fmtLabel} />
                          )}
                        </Bar>
                      )
                    })}
                    {chartSeries.restLabel && (
                      <Bar dataKey={chartSeries.restLabel} stackId="cg" fill="#cbd5e1" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="total" position="top"
                          style={{ fontSize: 16, fill: "#111827", fontWeight: 700 }} formatter={fmtLabel} />
                      </Bar>
                    )}
                    <Line dataKey={`รวม ${prevYear}`} type="monotone" stroke="#111827" strokeWidth={2} isAnimationActive={false}
                      strokeDasharray="4 3" dot={{ r: 3, fill: "#111827", strokeWidth: 0 }} />
                  </ComposedChart>
                </ResponsiveContainer>
                {chartSeries.restNote && (
                  <p className="mt-1 text-[15px] text-gray-400">อื่นๆ = {chartSeries.restNote} (ดูรายละเอียดครบทุกกลุ่มในตารางขวา)</p>
                )}
              </div>

              {/* Comparison table */}
              <div className="lg:col-span-2">
                <p className="mb-2 text-[18px] font-semibold text-gray-700">Cost Group — YoY</p>
                <div data-export-wide className="overflow-x-auto">
                  <table className="w-full text-[18px]">
                    <thead>
                      <tr className="border-b text-left text-[15px] text-gray-400">
                        <th className="py-1.5 pr-1 font-medium">Group</th>
                        <th className="py-1.5 pr-1 text-right font-medium">{year}</th>
                        <th className="py-1.5 pr-1 text-right font-medium">{prevYear}</th>
                        <th className="py-1.5 pr-1 text-right font-medium">%YoY</th>
                        <th className="py-1.5 text-right font-medium">สัดส่วน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupAggs.map((g) => (
                        <tr key={g.group} className="border-b last:border-b-0">
                          <td className="py-1.5 pr-1">
                            <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: GROUP_COLOR[g.group] }} />
                            <span className="font-medium text-gray-700">{g.group.split(" - ")[0]}</span>
                            <span className="ml-1 text-[14px] text-gray-400">{GROUP_THAI[g.group]}</span>
                          </td>
                          <td className="py-1.5 pr-1 text-right tabular-nums font-semibold text-gray-800">{fmtShort(g.curr)}</td>
                          <td className="py-1.5 pr-1 text-right tabular-nums text-gray-400">{fmtShort(g.prev)}</td>
                          <td className="py-1.5 pr-1 text-right"><PctBadge pct={pctOf(g.curr, g.prev)} size="text-[15px]" /></td>
                          <td className="py-1.5 text-right tabular-nums text-gray-500">
                            {totalCurr > 0 ? `${(g.curr / totalCurr * 100).toFixed(0)}%` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* ══ SLIDE 2: Break Rate (ML / MS) ═════════════════════════════ */}
          {hasBd && (
            <section ref={setSlideRef("breakdown")} className="slide rounded-2xl bg-white p-4 shadow-sm md:p-8 print:rounded-none print:shadow-none">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4 md:flex-nowrap">
                <div>
                  <p className="text-[16px] font-semibold uppercase tracking-widest text-emerald-600">Fleet Reliability</p>
                  <h2 className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">Break Rate</h2>
                  <p className="mt-0.5 text-[21px] text-gray-400">
                    {periodLabel} เทียบกับ {prevYear} · % = จำนวน breakdown ÷ (จำนวนรถ × วันในเดือน) · ตัวเลขเล็ก = ครั้ง/วัน
                  </p>
                  {partialNote}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-2">
                    <p className="text-[18px] text-gray-300">Slide 2 — Break Rate</p>
                    {pngButton("breakdown", `mm-report-2-breakdown-${year}`, "Break Rate")}
                  </div>
                  {filterTags("* Break Rate ตาม filter รถมีนา/รถร่วม — ไม่ตามคลัง (ข้อมูลรถไม่มีมิติคลัง)")}
                </div>
              </div>

              {/* Trend chart — full width now that the insights box is gone */}
              <div className="mb-5">
                <div>
                  <p className="mb-2 text-[18px] font-semibold text-gray-700">Break Rate รายเดือน — {year} (เส้นทึบ) vs {prevYear} (เส้นประ)</p>
                  <ResponsiveContainer width="100%" height={240}>
                    <ComposedChart data={bdChart} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                      <XAxis dataKey="month" interval={0} tick={{ fontSize: xTick(16), fill: "#9ca3af" }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 15, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={40} />
                      <Tooltip
                        formatter={(v, n) => [v !== null ? `${Number(v).toFixed(2)}%` : "—", n]}
                        labelStyle={{ fontWeight: 600, fontSize: 12 }}
                        contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #e5e7eb" }}
                      />
                      <Legend formatter={(v) => <span style={{ fontSize: 15, color: "#6b7280" }}>{v}</span>} />
                      {bdFleets.map((f) => (
                        <React.Fragment key={f.key}>
                          <Line dataKey={f.key} name={`${f.key} ${year}`} type="monotone" connectNulls isAnimationActive={false}
                            stroke={BD_FLEET_COLOR[f.key]} strokeWidth={2.5}
                            dot={{ r: 3.5, fill: BD_FLEET_COLOR[f.key], strokeWidth: 0 }} activeDot={{ r: 5 }}>
                            <LabelList dataKey={f.key} position="top" offset={8}
                              style={{ fontSize: 14, fill: BD_FLEET_COLOR[f.key], fontWeight: 600 }}
                              formatter={(v) => (v === null || v === undefined ? "" : `${Number(v).toFixed(1)}%`)} />
                          </Line>
                          <Line dataKey={`${f.key} ${prevYear}`} name={`${f.key} ${prevYear}`} type="monotone" connectNulls isAnimationActive={false}
                            stroke={BD_FLEET_COLOR[f.key]} strokeWidth={1.5} strokeDasharray="5 4" strokeOpacity={0.45}
                            dot={{ r: 2, fill: BD_FLEET_COLOR[f.key], strokeWidth: 0, fillOpacity: 0.45 }} />
                        </React.Fragment>
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                {bdFleets.map((f) => (
                  <div key={f.key} className="rounded-2xl border border-emerald-100 border-l-4 border-l-emerald-500 p-5">
                    <p className="mb-3 text-[21px] font-bold text-emerald-700">{f.name}</p>

                    <table className="w-full text-[18px]">
                      <thead>
                        <tr className="border-b text-left text-[15px] text-gray-400">
                          <th className="py-1.5 pr-2 font-medium">Mo</th>
                          <th className="py-1.5 pr-2 font-medium">{String(year).slice(2)}</th>
                          <th className="py-1.5 font-medium">{String(prevYear).slice(2)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {f.rows.map((r) => (
                          <tr key={r.my} className="border-b last:border-b-0">
                            <td className="py-1.5 pr-2 text-gray-600">{monthLabel(r.my)}{r.my === bkk.ym ? "*" : ""}</td>
                            <td className={`py-1.5 pr-2 tabular-nums font-semibold ${bdPctColor(r.pCurr)}`}>
                              {r.pCurr !== null ? `${r.pCurr.toFixed(2)}%` : "—"}
                              {r.nCurr !== null && <div className="text-[14px] font-normal leading-normal text-gray-400">{r.nCurr.toFixed(1)}</div>}
                            </td>
                            <td className="py-1.5 tabular-nums text-gray-500">
                              {r.pPrev !== null ? `${r.pPrev.toFixed(2)}%` : "—"}
                              {r.nPrev !== null && <div className="text-[14px] leading-normal text-gray-300">{r.nPrev.toFixed(1)}</div>}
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

          {/* ══ SLIDE: อู่ใน vs อู่นอก ════════════════════════════════════════ */}
          {hasWs && (
            <section ref={setSlideRef("workshop")} className="slide rounded-2xl bg-white p-4 shadow-sm md:p-8 print:rounded-none print:shadow-none">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4 md:flex-nowrap">
                <div>
                  <p className="text-[16px] font-semibold uppercase tracking-widest text-sky-600">Workshop Split</p>
                  <h2 className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">ค่าซ่อม อู่ใน vs อู่นอก</h2>
                  <p className="mt-0.5 text-[21px] text-gray-400">
                    {periodLabel} เทียบกับ {prevYear} · <span className="font-semibold text-sky-500">อู่ใน</span> = ซ่อมภายใน (ไม่มีค่าแรง) · <span className="font-semibold text-orange-500">อู่นอก</span> = จ้างซ่อมภายนอก (มีรายการค่าแรง)
                  </p>
                  {partialNote}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-2">
                    <p className="text-[18px] text-gray-300">Slide {hasBd ? 3 : 2} — อู่ใน vs อู่นอก</p>
                    {pngButton("workshop", `mm-report-${hasBd ? 3 : 2}-workshop-${year}`, "อู่ใน vs อู่นอก")}
                  </div>
                  {filterTags()}
                </div>
              </div>

              {/* KPI row */}
              <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-sky-100 px-5 py-4">
                  <p className="text-[18px] text-gray-400"><span className="rounded bg-sky-100 px-1.5 py-0.5 text-[15px] font-bold text-sky-600">อู่ใน</span> {year}</p>
                  <p className="mt-1 text-[32px] font-bold md:text-[45px] text-sky-700">{fmtShort(wsAgg.curr.nai)}</p>
                  <p className="mt-0.5 text-[18px] text-gray-400">
                    {wsAgg.curr.naiPlates} คัน · {prevYear}: {fmtShort(wsAgg.prev.nai)} <PctBadge pct={pctOf(wsAgg.curr.nai, wsAgg.prev.nai)} size="text-[15px]" />
                  </p>
                </div>
                <div className="rounded-2xl border border-orange-100 px-5 py-4">
                  <p className="text-[18px] text-gray-400"><span className="rounded bg-orange-100 px-1.5 py-0.5 text-[15px] font-bold text-orange-600">อู่นอก</span> {year}</p>
                  <p className="mt-1 text-[32px] font-bold md:text-[45px] text-orange-600">{fmtShort(wsAgg.curr.nok)}</p>
                  <p className="mt-0.5 text-[18px] text-gray-400">
                    {wsAgg.curr.nokPlates} คัน · {prevYear}: {fmtShort(wsAgg.prev.nok)} <PctBadge pct={pctOf(wsAgg.curr.nok, wsAgg.prev.nok)} size="text-[15px]" />
                  </p>
                </div>
                <div className="rounded-2xl border px-5 py-4">
                  <p className="text-[18px] text-gray-400">เฉลี่ย / คัน</p>
                  <p className="mt-1 text-[30px] font-bold">
                    <span className="text-sky-700">{wsNaiAvg > 0 ? fmtShort(wsNaiAvg) : "—"}</span>
                    <span className="mx-1.5 text-[21px] font-normal text-gray-300">vs</span>
                    <span className="text-orange-600">{wsNokAvg > 0 ? fmtShort(wsNokAvg) : "—"}</span>
                  </p>
                  <p className="mt-0.5 text-[18px] text-gray-400">
                    {wsNaiAvg > 0 && wsNokAvg > 0
                      ? `อู่นอก${wsNokAvg >= wsNaiAvg ? "แพงกว่า +" : "ถูกกว่า −"}${Math.abs(((wsNokAvg - wsNaiAvg) / wsNaiAvg) * 100).toFixed(0)}% ต่อคัน`
                      : "—"}
                  </p>
                </div>
                <div className="rounded-2xl border px-5 py-4">
                  <p className="text-[18px] text-gray-400">สัดส่วนอู่นอก</p>
                  <p className="mt-1 text-[32px] font-bold md:text-[45px] text-gray-900">{wsShare.toFixed(0)}%</p>
                  <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                    <div className="bg-sky-400" style={{ width: `${100 - wsShare}%` }} />
                    <div className="bg-orange-400" style={{ width: `${wsShare}%` }} />
                  </div>
                  <p className="mt-1 text-[18px] text-gray-400">{wsSharePrev !== null ? `ปี ${prevYear}: ${wsSharePrev.toFixed(0)}%` : "—"}</p>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-5">
                {/* Monthly chart */}
                <div className="lg:col-span-3">
                  <p className="mb-2 text-[18px] font-semibold text-gray-700">
                    รายเดือน {year}
                    <span className="ml-2 font-normal text-gray-400">แท่ง = {year} · เส้นประ = {prevYear}</span>
                  </p>
                  <ResponsiveContainer width="100%" height={300}>
                    <ComposedChart data={wsChart} barCategoryGap="28%" barGap={4} margin={{ top: 20, right: 12, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                      <XAxis dataKey="month" interval={0} tick={{ fontSize: xTick(18), fill: "#6b7280" }} axisLine={false} tickLine={false} />
                      <YAxis yAxisId="cost" tickFormatter={fmtLabel} tick={{ fontSize: 15, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={46} />
                      <YAxis yAxisId="plates" orientation="right" allowDecimals={false}
                        tick={{ fontSize: 15, fill: "#a78bfa" }} axisLine={false} tickLine={false} width={34} />
                      <Tooltip
                        formatter={(v, n) => {
                          if (n === "naiPlates") return [`${v} คัน`, `อู่ใน (คัน)`]
                          if (n === "nokPlates") return [`${v} คัน`, `อู่นอก (คัน)`]
                          const map: Record<string, string> = {
                            auNai: `อู่ใน ${year}`, auNok: `อู่นอก ${year}`,
                            prevNai: `อู่ใน ${prevYear}`, prevNok: `อู่นอก ${prevYear}`,
                          }
                          return [`฿${fmtNum(Number(v))}`, map[String(n)] ?? n]
                        }}
                        labelStyle={{ fontWeight: 600, fontSize: 12 }}
                        contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #e5e7eb" }}
                      />
                      <Legend
                        formatter={(v) => {
                          const map: Record<string, string> = {
                            auNai: `อู่ใน ${year}`, auNok: `อู่นอก ${year}`,
                            prevNai: `อู่ใน ${prevYear}`, prevNok: `อู่นอก ${prevYear}`,
                            naiPlates: "อู่ใน (คัน)", nokPlates: "อู่นอก (คัน)",
                          }
                          return <span style={{ fontSize: 16, color: "#6b7280" }}>{map[v] ?? v}</span>
                        }}
                      />
                      <Bar yAxisId="cost" dataKey="auNai" name="auNai" fill="#0ea5e9" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="auNai" position="top" style={{ fontSize: 14, fill: "#0284c7", fontWeight: 600 }} formatter={fmtLabel} />
                      </Bar>
                      <Bar yAxisId="cost" dataKey="auNok" name="auNok" fill="#f97316" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="auNok" position="top" style={{ fontSize: 14, fill: "#ea580c", fontWeight: 600 }} formatter={fmtLabel} />
                      </Bar>
                      <Line yAxisId="cost" dataKey="prevNai" name="prevNai" type="monotone" stroke="#0ea5e9" strokeWidth={1.5} isAnimationActive={false}
                        strokeDasharray="5 4" strokeOpacity={0.45} dot={{ r: 2, fill: "#0ea5e9", strokeWidth: 0, fillOpacity: 0.45 }} />
                      <Line yAxisId="cost" dataKey="prevNok" name="prevNok" type="monotone" stroke="#f97316" strokeWidth={1.5} isAnimationActive={false}
                        strokeDasharray="5 4" strokeOpacity={0.45} dot={{ r: 2, fill: "#f97316", strokeWidth: 0, fillOpacity: 0.45 }} />
                      <Line yAxisId="plates" dataKey="naiPlates" name="naiPlates" type="monotone" stroke="#0369a1" isAnimationActive={false}
                        strokeWidth={2} dot={{ r: 3, fill: "#0369a1", strokeWidth: 0 }} activeDot={{ r: 5 }}>
                        <LabelList dataKey="naiPlates" position="top" offset={8}
                          style={{ fontSize: 14, fill: "#0369a1", fontWeight: 700 }} formatter={(v) => (Number(v) > 0 ? v : "")} />
                      </Line>
                      <Line yAxisId="plates" dataKey="nokPlates" name="nokPlates" type="monotone" stroke="#9a3412" isAnimationActive={false}
                        strokeWidth={2} dot={{ r: 3, fill: "#9a3412", strokeWidth: 0 }} activeDot={{ r: 5 }}>
                        <LabelList dataKey="nokPlates" position="bottom" offset={8}
                          style={{ fontSize: 14, fill: "#9a3412", fontWeight: 700 }} formatter={(v) => (Number(v) > 0 ? v : "")} />
                      </Line>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* Repair-type table */}
                <div className="lg:col-span-2">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <p className="text-[18px] font-semibold text-gray-700">ประเภทการซ่อม · Top 5</p>
                    <p className="text-[15px] tabular-nums text-gray-400">รวม {fmtShort(wsByType.grand)}</p>
                  </div>
                  <div data-export-wide className="overflow-x-auto">
                    <table className="w-full text-[18px]">
                      <thead>
                        <tr className="border-b text-left text-[15px] text-gray-400">
                          <th className="w-6 py-1.5 pr-1 font-medium">#</th>
                          <th className="py-1.5 pr-1 font-medium">ประเภทการซ่อม</th>
                          <th className="py-1.5 pr-1 text-right font-medium">ยอดรวม</th>
                          <th className="py-1.5 pr-1 text-right font-medium">อู่ใน</th>
                          <th className="py-1.5 text-right font-medium">อู่นอก</th>
                        </tr>
                      </thead>
                      <tbody>
                        {wsByType.top.map((t, i) => (
                          <tr key={t.type} className="border-b last:border-b-0">
                            <td className="py-1.5 pr-1 tabular-nums text-gray-400">{i + 1}</td>
                            <td className="py-1.5 pr-1 text-gray-600">{t.type}</td>
                            <td className="py-1.5 pr-1 text-right tabular-nums font-semibold text-gray-800">{fmtShort(t.total)}</td>
                            <td className="py-1.5 pr-1 text-right tabular-nums text-sky-700">{t.nai > 0 ? fmtShort(t.nai) : "—"}</td>
                            <td className="py-1.5 text-right tabular-nums text-orange-600">{t.nok > 0 ? fmtShort(t.nok) : "—"}</td>
                          </tr>
                        ))}
                        {wsByType.rest && (
                          <tr className="border-b text-gray-400 last:border-b-0">
                            <td className="py-1.5 pr-1" />
                            <td className="py-1.5 pr-1">อื่นๆ ({wsByType.rest.count} ประเภท)</td>
                            <td className="py-1.5 pr-1 text-right tabular-nums">{fmtShort(wsByType.rest.total)}</td>
                            <td className="py-1.5 pr-1 text-right tabular-nums">{wsByType.rest.nai > 0 ? fmtShort(wsByType.rest.nai) : "—"}</td>
                            <td className="py-1.5 text-right tabular-nums">{wsByType.rest.nok > 0 ? fmtShort(wsByType.rest.nok) : "—"}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <p className="mt-2 text-[15px] leading-normal text-gray-400">
                    * ตารางนี้มาจาก<strong className="font-semibold text-gray-500">ใบแจ้งซ่อม (MR)</strong> คนละฐานกับการ์ดด้านบนที่มาจากการเบิกของจากคลัง
                    — MR รวมค่าแรงอู่นอกและอะไหล่ศูนย์ที่ไม่ผ่านคลัง แต่ไม่รวมการเบิกที่ไม่ผูกใบแจ้งซ่อม (เครื่องมือช่าง วัสดุสิ้นเปลือง)
                    · นับตามวันแจ้งซ่อม · ไม่รวมยาง อุปกรณ์เสริม PM ช่างมีนา และงานที่ไม่ใช่การซ่อม (น้ำมันเชื้อเพลิง ทำความสะอาด ต่อภาษี ตรวจ NGV)
                    · กรองตามฟลีทได้ แต่ไม่ตามคลังสินค้า/กลุ่มต้นทุน
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* ══ SLIDE: ต้นทุนรายฟลีท × เดือน ═══════════════════════════════════ */}
          {hasPivot && (
            <section ref={setSlideRef("fleetPivot")} className="slide rounded-2xl bg-white p-4 shadow-sm md:p-8 print:rounded-none print:shadow-none">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4 md:flex-nowrap">
                <div>
                  <p className="text-[16px] font-semibold uppercase tracking-widest text-indigo-600">Fleet × Month</p>
                  <h2 className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">ต้นทุนรายฟลีท แยกตามเดือน</h2>
                  <p className="mt-0.5 text-[21px] text-gray-400">
                    {periodLabel} เทียบกับ {prevYear} · ค่าใช้จ่ายรถสำนักงานถูกเฉลี่ยเข้าแต่ละฟลีทตามจำนวนรถแล้ว
                  </p>
                  {partialNote}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-2">
                    <p className="text-[18px] text-gray-300">Slide {2 + (hasBd ? 1 : 0) + (hasWs ? 1 : 0)} — Fleet × Month</p>
                    {pngButton("fleetPivot", `mm-report-${2 + (hasBd ? 1 : 0) + (hasWs ? 1 : 0)}-fleet-pivot-${year}`, "ต้นทุนรายฟลีท")}
                  </div>
                  {filterTags()}
                </div>
              </div>

              {/* metric toggle */}
              <div className="mb-3 flex items-center gap-1.5">
                {([["total", "ต้นทุนรวม"], ["perTruck", "ต้นทุนต่อคัน"]] as const).map(([m, label]) => (
                  <button type="button" key={m} onClick={() => setPivotMetric(m)}
                    aria-pressed={pivotMetric === m}
                    className={`rounded-full border px-3 py-1 text-[16px] font-semibold transition ${
                      pivotMetric === m
                        ? "border-indigo-500 bg-indigo-500 text-white"
                        : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
                    }`}>
                    {label}
                  </button>
                ))}
                <span className="ml-2 text-[16px] text-gray-400">
                  {pivotMetric === "perTruck" ? "หารด้วยจำนวนรถของฟลีทในเดือนนั้น · กลุ่มที่ไม่มีจำนวนรถแสดง —" : "หน่วย: บาท (M = ล้าน, K = พัน)"}
                </span>
              </div>

              {/* Font stays at the 1.5x slide size the user asked for (ef5c3ff),
                  so a long range scrolls the table, not the page. savePng
                  un-clips anything marked data-export-wide for the capture. */}
              <div data-export-wide className="overflow-x-auto rounded-xl border">
                <table className="w-full border-separate border-spacing-0 text-[18px]">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="sticky left-0 min-w-[190px] border-b border-r bg-gray-50 px-3 py-2 text-left font-semibold uppercase tracking-wide text-gray-500">Fleet</th>
                      <th className="border-b border-r px-2 py-2 text-center font-semibold uppercase tracking-wide text-gray-500">ปี</th>
                      {months.map((my) => (
                        <th key={my} className="min-w-[78px] whitespace-nowrap border-b px-2 py-2 text-right font-semibold text-gray-400">
                          {monthLabel(my)}
                        </th>
                      ))}
                      <th className="min-w-[96px] border-b border-l px-2 py-2 text-right font-semibold uppercase tracking-wide text-gray-500">รวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetPivot.rows.map((r, idx) => {
                      const prevRow = fleetPivot.rows[idx - 1]
                      // divider where the fleet rows end and the fallback buckets begin
                      const startsBuckets = !r.isFleet && (!prevRow || prevRow.isFleet)
                      const muted = r.isFleet ? "" : "text-gray-400"
                      const cell = (v: number | null, extra: string) =>
                        v === null
                          ? <span className="text-gray-300">—</span>
                          // v !== 0, not v > 0: a credit/adjustment makes a month
                          // negative, and hiding it as "—" while it still counts
                          // in the รวม makes the row visibly not add up.
                          : <span className={extra}>{v !== 0 ? fmtShort(v) : "—"}</span>
                      return (
                        <React.Fragment key={r.key}>
                          <tr className={startsBuckets ? "border-t-4 border-t-gray-300" : undefined}>
                            <td rowSpan={2}
                              className={`sticky left-0 border-b-2 border-r bg-white px-3 align-middle ${startsBuckets ? "border-t-4 border-t-gray-300" : ""}`}>
                              <div className="flex items-center gap-2">
                                {r.isFleet && (
                                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                                )}
                                <span className={`text-[18px] ${r.isFleet ? "font-bold text-gray-800" : "font-medium text-gray-400"}`}>
                                  {r.label}
                                </span>
                              </div>
                            </td>
                            <td className={`border-r px-2 py-1.5 text-center ${startsBuckets ? "border-t-4 border-t-gray-300" : ""}`}>
                              <span className="inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[15px] font-semibold text-blue-600">{yearBE}</span>
                            </td>
                            {months.map((my) => (
                              <td key={my} className={`px-2 py-1.5 text-right tabular-nums ${startsBuckets ? "border-t-4 border-t-gray-300" : ""} ${muted || "text-gray-800"}`}>
                                {cell(pivotCell(r.curr[my] || 0, r.trucks[my] || 0, r.isFleet), "font-semibold")}
                              </td>
                            ))}
                            <td className={`border-l px-2 py-1.5 text-right tabular-nums ${startsBuckets ? "border-t-4 border-t-gray-300" : ""} ${muted || "text-gray-900"}`}>
                              {cell(pivotRowTotal(r.currTotal, r.trucks, r.isFleet), "font-bold")}
                            </td>
                          </tr>
                          <tr className="border-b-2">
                            <td className="border-b-2 border-r px-2 py-1.5 text-center">
                              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[15px] font-medium text-slate-500">{prevYearBE}</span>
                            </td>
                            {months.map((my) => (
                              <td key={my} className="border-b-2 px-2 py-1.5 text-right tabular-nums text-gray-400">
                                {cell(pivotCell(r.prev[my] || 0, r.trucksPrev[my] || 0, r.isFleet), "")}
                              </td>
                            ))}
                            <td className="border-b-2 border-l px-2 py-1.5 text-right tabular-nums text-gray-500">
                              {cell(pivotRowTotal(r.prevTotal, r.trucksPrev, r.isFleet), "font-semibold")}
                            </td>
                          </tr>
                        </React.Fragment>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50">
                      <td rowSpan={2} className="sticky left-0 border-r border-t-2 bg-gray-50 px-3 align-middle text-[18px] font-bold text-gray-900">รวม</td>
                      <td className="border-r border-t-2 px-2 py-1.5 text-center">
                        <span className="inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[15px] font-semibold text-blue-600">{yearBE}</span>
                      </td>
                      {months.map((my) => (
                        <td key={my} className="border-t-2 px-2 py-1.5 text-right font-bold tabular-nums text-gray-900">
                          {(() => {
                            const v = pivotCell(fleetPivot.totals.curr[my] || 0, fleetPivot.totals.trucks[my] || 0, true)
                            return footCell(v)
                          })()}
                        </td>
                      ))}
                      <td className="border-l border-t-2 px-2 py-1.5 text-right font-bold tabular-nums text-gray-900">
                        {(() => {
                          const v = pivotRowTotal(fleetPivot.totals.currTotal, fleetPivot.totals.trucks, true)
                          return footCell(v)
                        })()}
                      </td>
                    </tr>
                    <tr className="bg-gray-50">
                      <td className="border-r px-2 py-1.5 text-center">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[15px] font-medium text-slate-500">{prevYearBE}</span>
                      </td>
                      {months.map((my) => (
                        <td key={my} className="px-2 py-1.5 text-right font-semibold tabular-nums text-gray-500">
                          {(() => {
                            const v = pivotCell(fleetPivot.totals.prev[my] || 0, fleetPivot.totals.trucksPrev[my] || 0, true)
                            return footCell(v)
                          })()}
                        </td>
                      ))}
                      <td className="border-l px-2 py-1.5 text-right font-semibold tabular-nums text-gray-500">
                        {(() => {
                          const v = pivotRowTotal(fleetPivot.totals.prevTotal, fleetPivot.totals.trucksPrev, true)
                          return footCell(v)
                        })()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* ══ SLIDES 3+: one per cost group ═════════════════════════════════ */}
          {/* groupAggsAll, not groupAggs: an unselected group keeps its slide so
              the printed page count does not move with the filter. It renders
              muted with a badge rather than as a chart of zeros, which would
              read as a data fault. */}
          {groupAggsAll.map((g, idx) => {
            const picked = selectedGroups.size === 0 || selectedGroups.has(g.group)
            const det = detailByGroup.get(g.group)
            const monthly = months.map((my) => ({
              month: monthLabel(my),
              curr:  g.byMonth[my] || 0,
              prev:  g.byMonthPrev[my] || 0,
            }))
            // a muted group is not part of totalCurr, so it is measured against
            // the cost-group-unfiltered total instead
            const denom = picked ? totalCurr : totalAllGroups
            const share = denom > 0 ? (g.curr / denom) * 100 : 0
            // biggest item mover (needs meaningful prev base)
            const mover = det?.items
              .filter((it) => it.prev > 20_000 || it.curr > 20_000)
              .sort((a, b) => Math.abs(b.curr - b.prev) - Math.abs(a.curr - a.prev))[0]
            return (
              <section key={g.group} ref={setSlideRef(`cg-${g.group}`)}
                className={`slide rounded-2xl bg-white p-4 shadow-sm md:p-8 print:rounded-none print:shadow-none ${
                  picked ? "" : "opacity-45 saturate-50"
                }`}>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4 md:flex-nowrap">
                  <div>
                    <p className="text-[16px] font-semibold uppercase tracking-widest" style={{ color: GROUP_COLOR[g.group] }}>
                      Cost Group Breakdown
                    </p>
                    <h2 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-bold text-gray-900 md:text-[36px]">
                      <span className="inline-block h-3.5 w-3.5 rounded-full" style={{ background: GROUP_COLOR[g.group] }} />
                      {g.group}
                      <span className="text-[24px] font-medium text-gray-400">{GROUP_THAI[g.group]}</span>
                      {!picked && (
                        <span className="rounded-full border border-gray-300 bg-gray-100 px-2.5 py-1 text-[16px] font-semibold text-gray-500">
                          ไม่ได้เลือกในตัวกรอง
                        </span>
                      )}
                    </h2>
                    <p className="mt-0.5 text-[21px] text-gray-400">{periodLabel} เทียบกับ {prevYear}</p>
                    {partialNote}
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-2">
                      <p className="text-[18px] text-gray-300">Slide {idx + 2 + (hasBd ? 1 : 0) + (hasWs ? 1 : 0) + (hasPivot ? 1 : 0)}</p>
                      {pngButton(
                        `cg-${g.group}`,
                        `mm-report-${idx + 2 + (hasBd ? 1 : 0) + (hasWs ? 1 : 0) + (hasPivot ? 1 : 0)}-${g.group.split(" - ")[0].replace(/\s+/g, "").toLowerCase()}-${year}`,
                        GROUP_THAI[g.group] ?? g.group,
                      )}
                    </div>
                    {filterTags()}
                  </div>
                </div>

                {/* group KPIs */}
                <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border px-5 py-3.5">
                    <p className="text-[18px] text-gray-400">{year} Cost</p>
                    <p className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">{fmtShort(g.curr)}</p>
                    <p className="mt-0.5 text-[16px] text-gray-400">฿{fmtNum(g.curr)}</p>
                  </div>
                  <div className="rounded-2xl border px-5 py-3.5">
                    <p className="text-[18px] text-gray-400">{prevYear} Cost</p>
                    <p className="mt-1 text-[36px] font-bold text-gray-400">{fmtShort(g.prev)}</p>
                    <p className="mt-0.5 text-[16px] text-gray-400">฿{fmtNum(g.prev)}</p>
                  </div>
                  <div className="rounded-2xl border px-5 py-3.5">
                    <p className="text-[18px] text-gray-400">YoY</p>
                    <p className="mt-1"><PctBadge pct={pctOf(g.curr, g.prev)} size="text-[36px]" /></p>
                    <p className="mt-0.5 text-[16px] text-gray-400">
                      {g.prev > 0 ? `${g.curr - g.prev >= 0 ? "+" : "−"}฿${fmtNum(Math.abs(g.curr - g.prev))}` : "—"}
                    </p>
                  </div>
                  <div className="rounded-2xl border px-5 py-3.5">
                    <p className="text-[18px] text-gray-400">สัดส่วนของทั้งหมด</p>
                    <p className="mt-1 text-[26px] font-bold text-gray-900 md:text-[36px]">{share.toFixed(1)}%</p>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(share, 100)}%`, background: GROUP_COLOR[g.group] }} />
                    </div>
                  </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                  {/* monthly trend */}
                  <div>
                    <p className="mb-2 text-[18px] font-semibold text-gray-700">รายเดือน {year} vs {prevYear}</p>
                    <ResponsiveContainer width="100%" height={230}>
                      <ComposedChart data={monthly} barCategoryGap="30%" margin={{ top: 18, right: 8, left: 4, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                        <XAxis dataKey="month" interval={0} tick={{ fontSize: xTick(15), fill: "#9ca3af" }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={fmtLabel} tick={{ fontSize: 15, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={44} />
                        <Tooltip formatter={(v, n) => [`฿${fmtNum(Number(v))}`, n === "curr" ? `${year}` : `${prevYear}`]}
                          contentStyle={{ borderRadius: 12, fontSize: 11, border: "1px solid #e5e7eb" }} />
                        <Bar dataKey="curr" fill={GROUP_COLOR[g.group]} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                          <LabelList dataKey="curr" position="top" style={{ fontSize: 14, fill: "#6b7280", fontWeight: 600 }} formatter={fmtLabel} />
                        </Bar>
                        <Line dataKey="prev" type="monotone" stroke="#111827" strokeWidth={2} isAnimationActive={false}
                          strokeDasharray="4 3" dot={{ r: 2.5, fill: "#111827", strokeWidth: 0 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                    {mover && (
                      <div className="mt-2 rounded-xl bg-gray-50 px-3 py-2 text-[16px] leading-normal text-gray-600">
                        <span className="font-semibold text-gray-700">Insight: </span>
                        ตัวขับเคลื่อนหลัก{mover.curr - mover.prev >= 0 ? "ที่เพิ่มขึ้น" : "ที่ลดลง"}: {mover.name}
                        {" "}({fmtShort(mover.prev)} → {fmtShort(mover.curr)}, {mover.curr - mover.prev >= 0 ? "+" : "−"}฿{fmtNum(Math.abs(mover.curr - mover.prev))})
                      </div>
                    )}
                  </div>

                  {/* top product groups */}
                  <div>
                    <p className="mb-2 text-[18px] font-semibold text-gray-700">Top กลุ่มสินค้า</p>
                    <div data-export-wide className="overflow-x-auto">
                      <table className="w-full text-[18px]">
                        <thead>
                          <tr className="border-b text-left text-[15px] text-gray-400">
                            <th className="py-1.5 pr-1 font-medium">กลุ่มสินค้า</th>
                            <th className="py-1.5 pr-1 text-right font-medium">{year}</th>
                            <th className="py-1.5 pr-1 text-right font-medium">{prevYear}</th>
                            <th className="py-1.5 pr-1 text-right font-medium">%YoY</th>
                            <th className="w-1/5 py-1.5 font-medium"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(det?.pgs.slice(0, 8) ?? []).map((p) => {
                            const w = det!.pgs[0].curr > 0 ? (p.curr / det!.pgs[0].curr) * 100 : 0
                            return (
                              <tr key={p.pg} className="border-b last:border-b-0">
                                <td className="max-w-[180px] truncate py-1.5 pr-1 text-gray-700" title={p.pg}>{p.pg}</td>
                                <td className="py-1.5 pr-1 text-right tabular-nums font-semibold text-gray-800">{fmtShort(p.curr)}</td>
                                <td className="py-1.5 pr-1 text-right tabular-nums text-gray-400">{fmtShort(p.prev)}</td>
                                <td className="py-1.5 pr-1 text-right"><PctBadge pct={pctOf(p.curr, p.prev)} size="text-[15px]" /></td>
                                <td className="py-1.5">
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                                    <div className="h-full rounded-full" style={{ width: `${Math.min(w, 100)}%`, background: GROUP_COLOR[g.group] }} />
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                          {!det?.pgs.length && (
                            <tr><td colSpan={5} className="py-4 text-center text-gray-300">ไม่มีข้อมูล detail</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* top items */}
                {det && det.items.length > 0 && (
                  <div className="mt-5">
                    <p className="mb-2 text-[18px] font-semibold text-gray-700">Top 10 รายการ (รหัสสินค้า)</p>
                    <div data-export-wide className="overflow-x-auto">
                      <table className="w-full text-[18px]">
                        <thead>
                          <tr className="border-b text-left text-[15px] text-gray-400">
                            <th className="py-1.5 pr-2 font-medium">รหัส</th>
                            <th className="py-1.5 pr-2 font-medium">ชื่อสินค้า</th>
                            <th className="py-1.5 pr-2 font-medium">กลุ่มสินค้า</th>
                            <th className="py-1.5 pr-2 text-right font-medium">จำนวน</th>
                            <th className="py-1.5 pr-2 text-right font-medium">{year}</th>
                            <th className="py-1.5 pr-2 text-right font-medium">{prevYear}</th>
                            <th className="py-1.5 text-right font-medium">%YoY</th>
                          </tr>
                        </thead>
                        <tbody>
                          {det.items.slice(0, 10).map((it) => (
                            <tr key={`${it.pg}|${it.code}`} className="border-b last:border-b-0">
                              <td className="py-1.5 pr-2 font-mono text-[15px] text-gray-500">{it.code}</td>
                              <td className="max-w-[280px] truncate py-1.5 pr-2 text-gray-700" title={it.name}>{it.name}</td>
                              <td className="max-w-[140px] truncate py-1.5 pr-2 text-gray-400">{it.pg}</td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-gray-500">{fmtNum(it.qty)}</td>
                              <td className="py-1.5 pr-2 text-right tabular-nums font-semibold text-gray-800">{fmtShort(it.curr)}</td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-gray-400">{fmtShort(it.prev)}</td>
                              <td className="py-1.5 text-right"><PctBadge pct={pctOf(it.curr, it.prev)} size="text-[15px]" /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      {/* print styles (same pattern as /fleet-report) */}
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 8mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .print\\:hidden { display: none !important; }
          .slide { page-break-after: always; break-after: page; }
          .slide:last-child { page-break-after: auto; }
        }
      `}</style>
    </div>
  )
}
