"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts"

// xlsx (~400 KB) + file-saver ใช้แค่ตอนกดปุ่ม Excel — โหลดตอนกด ไม่ต้องติดมากับหน้าแรก
const loadXlsx = async () => {
  const [XLSX, { saveAs }] = await Promise.all([import("xlsx"), import("file-saver")])
  return { XLSX, saveAs }
}

// ─────────────────────────────────────────────────────────────────────────────
// KPI ซ่อมซ้ำ (Repeat Repair Rate)
// ซ่อมซ้ำ = ทะเบียนเดียวกัน + ประเภทงานซ่อมเดียวกัน + คนละใบ
//           แจ้งซ่อมใหม่ภายใน 30 วัน นับจาก "วันซ่อมเสร็จ" ของใบก่อนหน้า
// ─────────────────────────────────────────────────────────────────────────────

// สีพื้น/ตัวอักษร/เส้น อ่านจาก CSS variable ที่ตั้งไว้ที่ root ของหน้า (ROOT_VARS)
// เพื่อให้สลับ dark mode ได้ตาม html.dark — สีของซีรีส์/สถานะ (blue/red/amber/green)
// ใช้ค่าเดียวทั้งสองโหมด
const PV = {
  blue: "#2563EB",
  red: "#DC2626",
  amber: "#D97706",
  green: "#16A34A",
  grey: "#6B7280", // พื้นปุ่มรอง — คงที่ ตัวอักษรขาวอ่านได้ทั้งสองโหมด
  ink: "var(--rr-ink)",
  sub: "var(--rr-sub)",
  faint: "var(--rr-faint)",
  border: "var(--rr-border)",
  bg: "var(--rr-bg)",
  surface: "var(--rr-surface)",
  hover: "var(--rr-hover)",
  chip: "var(--rr-chip)",
  warnBg: "var(--rr-warn-bg)",
  warnBorder: "var(--rr-warn-border)",
  warnInk: "var(--rr-warn-ink)",
  badBg: "var(--rr-bad-bg)",
  goodBg: "var(--rr-good-bg)",
  bar1: "var(--rr-bar1)",
  bar2: "var(--rr-bar2)",
}
const ROOT_VARS = [
  "[--rr-ink:#111827] [--rr-sub:#6B7280] [--rr-faint:#9CA3AF] [--rr-border:#E5E7EB]",
  "[--rr-bg:#F9FAFB] [--rr-surface:#FFFFFF] [--rr-hover:#F3F4F6] [--rr-chip:#EFF6FF]",
  "[--rr-warn-bg:#FFFBEB] [--rr-warn-border:#FDE68A] [--rr-warn-ink:#92400E]",
  "[--rr-bad-bg:#FEF2F2] [--rr-good-bg:#F0FDF4] [--rr-bar1:#DBEAFE] [--rr-bar2:#93C5FD]",
  "dark:[--rr-ink:#F3F4F6] dark:[--rr-sub:#A1A1AA] dark:[--rr-faint:#71717A] dark:[--rr-border:#3F3F46]",
  "dark:[--rr-bg:#0a0a10] dark:[--rr-surface:#18181B] dark:[--rr-hover:#27272A] dark:[--rr-chip:#172554]",
  "dark:[--rr-warn-bg:#451A03] dark:[--rr-warn-border:#78350F] dark:[--rr-warn-ink:#FCD34D]",
  "dark:[--rr-bad-bg:#450A0A] dark:[--rr-good-bg:#052E16] dark:[--rr-bar1:#1E3A8A] dark:[--rr-bar2:#3B82F6]",
].join(" ")

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
// ปีย่อเป็น พ.ศ. ("ม.ค. 69") — คนในออฟฟิศอ่านเลขปีสองหลักเป็น พ.ศ. เสมอ
const beYear = (y: string) => String(Number(y) + 543)
const monthLabel = (ym: string) => `${TH_MONTHS[Number(ym.slice(5, 7)) - 1]} ${beYear(ym.slice(0, 4)).slice(2)}`
const pct = (n: number) => `${n.toFixed(1)}%`
const pctLabel = (v: unknown) => (typeof v === "number" ? pct(v) : "")
const numLabel = (v: unknown) => (typeof v === "number" && v > 0 ? v.toLocaleString("en-US") : "")
const thisYear = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric" }).format(new Date())
const axisTick = { fontSize: 12, fill: "var(--rr-sub)" }
const tooltipStyle = {
  contentStyle: { background: "var(--rr-surface)", border: "1px solid var(--rr-border)", borderRadius: 8 },
  labelStyle: { color: "var(--rr-ink)", fontWeight: 600 },
}
const num = (n: number) => n.toLocaleString("en-US")
const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—")

type Agg = { key: string; events: number; repeats: number; rate: number }
type MatrixRow = { branch: string; repairType: string; events: number; repeats: number; rate: number }
type Ev = {
  requestId: number; requestCode: string; truck: string; vehicleNo: string
  repairType: string; branch: string; reportedAt: string; finishAt: string | null
  ym: string; gapDays: number | null; prevCode: string | null; prevFinishAt: string | null
  prevType: string | null
  prevDescription: string | null
  description: string
}
type Api = {
  success: boolean
  error?: string
  windowDays: number
  options: { years: string[]; branches: string[]; types: string[] }
  total: number; repeats: number; rate: number
  monthly: Agg[]; byType: Agg[]; byBranch: Agg[]; matrix: MatrixRow[]
  maturity: { ym: string; pct: number }[]
  repeatEvents: Ev[]
}

const rateColor = (r: number) => (r >= 35 ? PV.red : r >= 25 ? PV.amber : PV.green)

/** ข้อความ error ที่บอกว่าเกิดอะไร + ให้ทำอะไรต่อ (detail จาก server แสดงต่อท้ายไว้ให้ IT) */
const loadError = (status: number, detail?: string) =>
  `โหลดข้อมูลไม่สำเร็จ${status ? ` (รหัส ${status})` : " (ต่อเซิร์ฟเวอร์ไม่ได้)"} ลองกดโหลดใหม่ ถ้ายังไม่ได้ให้แจ้งทีม IT` +
  (detail ? ` · ${detail}` : "")

/** คืน set เดิมถ้าไม่มีอะไรต้องตัด — กัน re-render/โหลดซ้ำโดยไม่จำเป็น */
const keepKnown = (sel: Set<string>, known: string[]) => {
  if (![...sel].some((v) => !known.includes(v))) return sel
  return new Set([...sel].filter((v) => known.includes(v)))
}

export default function RepeatRepairPage() {
  const [data, setData] = useState<Api | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  // คำขอที่ตอบกลับล่าสุด — loading = ยังไม่ได้คำตอบของตัวกรองชุดปัจจุบัน
  const [doneKey, setDoneKey] = useState<string | null>(null)

  // ปีปัจจุบันตามเวลาไทย — ถ้าปีนี้ยังไม่มีข้อมูล จะถอยไปปีล่าสุดที่มีหลังโหลดครั้งแรก
  const [year, setYear] = useState(thisYear)
  const [windowDays, setWindowDays] = useState(30)
  const [planned, setPlanned] = useState(false)
  const [branches, setBranches] = useState<Set<string>>(new Set())
  const [types, setTypes] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState("")
  const [limit, setLimit] = useState(100)

  const qs = useMemo(() => {
    const p = new URLSearchParams({ year, window: String(windowDays) })
    if (planned) p.set("planned", "1")
    if (branches.size) p.set("branches", [...branches].join(","))
    if (types.size) p.set("types", [...types].join(","))
    return p.toString()
  }, [year, windowDays, planned, branches, types])

  const reqKey = `${qs}#${reload}`
  const loading = doneKey !== reqKey

  useEffect(() => {
    const ctl = new AbortController()
    const key = `${qs}#${reload}`
    ;(async () => {
      let status = 0
      try {
        const r = await fetch(`/api/repeat-repair?${qs}`, { signal: ctl.signal })
        status = r.status
        // gateway/Vercel timeout ตอบกลับเป็นหน้า HTML — อย่าโยน SyntaxError ใส่หน้าจอ
        const isJson = (r.headers.get("content-type") ?? "").includes("application/json")
        const j = isJson ? ((await r.json()) as Api) : null
        if (ctl.signal.aborted) return
        if (!r.ok || !j?.success) {
          setErr(loadError(status, j?.error))
          setDoneKey(key)
          return
        }
        // ปีที่ขอยังไม่มีข้อมูล (เช่น ต้นเดือน ม.ค.) → ถอยไปปีล่าสุดที่มี แล้วโหลดใหม่
        const years = j.options.years
        const asked = new URLSearchParams(qs).get("year") ?? ""
        if (years.length && !years.includes(asked)) {
          setYear(years[years.length - 1])
          return
        }
        // ตัดค่าที่เลือกไว้แต่ไม่มีในตัวเลือกแล้ว (เช่น เลือก PM แล้วเอาติ๊ก "รวมในการคำนวณ" ออก)
        setBranches((s) => keepKnown(s, j.options.branches))
        setTypes((s) => keepKnown(s, j.options.types))
        setData(j)
        setErr(null)
        setDoneKey(key)
      } catch (e) {
        if (ctl.signal.aborted) return
        console.error("[repeat-repair]", e)
        setErr(loadError(status))
        setDoneKey(key)
      }
    })()
    return () => ctl.abort()
  }, [qs, reload])

  const toggle = (set: Set<string>, v: string, fn: (s: Set<string>) => void) => {
    const next = new Set(set)
    if (next.has(v)) next.delete(v)
    else next.add(v)
    fn(next)
  }
  const clearFilters = () => { setBranches(new Set()); setTypes(new Set()) }

  const filteredEvents = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    if (!q) return data.repeatEvents
    return data.repeatEvents.filter((e) =>
      [e.truck, e.requestCode, e.repairType, e.branch, e.prevCode ?? "", e.description, e.prevDescription ?? ""]
        .join(" ").toLowerCase().includes(q)
    )
  }, [data, search])

  // สาขา/ประเภท ที่มีข้อมูลจริงในผลลัพธ์ (ไว้ทำ matrix)
  const matrixBranches = useMemo(() => {
    if (!data) return []
    return data.byBranch.filter((b) => b.events >= 20).map((b) => b.key)
  }, [data])
  const matrixTypes = useMemo(() => (data ? data.byType.slice(0, 14).map((t) => t.key) : []), [data])
  const matrixLookup = useMemo(() => {
    const m = new Map<string, MatrixRow>()
    data?.matrix.forEach((r) => m.set(`${r.branch}|${r.repairType}`, r))
    return m
  }, [data])

  // Shared by the workbook button at the top and the ⬇ Excel next to the raw
  // table — one definition so the two sheets cannot drift apart.
  const rawRow = (e: Ev) => ({
    วันแจ้งซ่อม: fmtDate(e.reportedAt), เลขที่ใบ: e.requestCode, ทะเบียน: e.truck,
    ประเภทงานซ่อม: e.repairType, สาขา: e.branch, "ใบก่อนหน้า": e.prevCode,
    "ประเภทใบก่อน": e.prevType, "วันเสร็จใบก่อน": fmtDate(e.prevFinishAt),
    "ห่าง (วัน)": e.gapDays, "อาการรอบก่อน": e.prevDescription, "อาการรอบนี้": e.description,
  })

  // Exports exactly what the table is showing — the search box included, and
  // without the display limit. "ที่เห็นอยู่" has to mean what it says.
  const exportRawExcel = async () => {
    if (!filteredEvents.length) return
    const { XLSX, saveAs } = await loadXlsx()
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredEvents.map(rawRow)), "รายการซ่อมซ้ำ")
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    const tag = search.trim() ? `_${search.trim().replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 30)}` : ""
    saveAs(new Blob([out], { type: "application/octet-stream" }), `repeat_repair_${year}${tag}.xlsx`)
  }

  const exportExcel = async () => {
    if (!data) return
    const { XLSX, saveAs } = await loadXlsx()
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ["KPI ซ่อมซ้ำ (Repeat Repair Rate)", ""],
      ["ปี", year], ["ช่วงนับซ้ำ (วัน)", windowDays],
      ["รวมงานที่ไม่สะท้อนคุณภาพซ่อม (PM/ยาง/อุปกรณ์เสริม/อุบัติเหตุ ฯลฯ)", planned ? "รวม" : "ไม่รวม"],
      [], ["งานซ่อมทั้งหมด", data.total], ["งานซ่อมซ้ำ", data.repeats], ["Rate %", Number(data.rate.toFixed(1))],
      [], ["นิยาม", "ซ่อมซ้ำ = ทะเบียนเดียวกัน + ประเภทงานซ่อมเดียวกัน + คนละใบ แจ้งใหม่ภายใน N วันนับจากวันซ่อมเสร็จของใบก่อนหน้า"],
    ]), "สรุป")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      data.monthly.map((m) => ({ เดือน: m.key, งานซ่อม: m.events, ซ่อมซ้ำ: m.repeats, "Rate %": Number(m.rate.toFixed(1)) }))
    ), "รายเดือน")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      data.byType.map((t) => ({ ประเภทงานซ่อม: t.key, งานซ่อม: t.events, ซ่อมซ้ำ: t.repeats, "Rate %": Number(t.rate.toFixed(1)) }))
    ), "ตามประเภท")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      data.byBranch.map((b) => ({ สาขา: b.key, งานซ่อม: b.events, ซ่อมซ้ำ: b.repeats, "Rate %": Number(b.rate.toFixed(1)) }))
    ), "ตามสาขา")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      data.repeatEvents.map(rawRow)
    ), "รายการซ่อมซ้ำ")
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([out], { type: "application/octet-stream" }), `KPI_repeat_repair_${year}.xlsx`)
  }

  const latestMaturity = data?.maturity.at(-1)
  // ตัวเลขบนจอยังไม่ใช่ของตัวกรองชุดปัจจุบัน (กำลังโหลด หรือโหลดรอบล่าสุดพลาด)
  const stale = loading || !!err
  const yearOpts = data?.options.years.length ? data.options.years : [year]
  const yearList = yearOpts.includes(year) ? yearOpts : [...yearOpts, year].sort()
  const hasFilter = branches.size > 0 || types.size > 0
  const csvOff = !data || loading

  return (
    <div className={`${ROOT_VARS} px-3 py-4 sm:px-7 sm:py-6`}
         style={{ background: PV.bg, minHeight: "100vh", color: PV.ink }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <header style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>KPI ซ่อมซ้ำ (Repeat Repair Rate)</h1>
          <p style={{ color: PV.sub, margin: "6px 0 0", fontSize: 14, lineHeight: 1.6 }}>
            <b>งานซ่อม</b> = 1 (ใบแจ้งซ่อม × ทะเบียน × ประเภทงานซ่อม) ·{" "}
            <b>ซ่อมซ้ำ</b> = ทะเบียนเดียวกัน + ประเภทงานซ่อมเดียวกัน + คนละใบ
            และแจ้งซ่อมใหม่ภายใน {windowDays} วัน นับจาก<b>วันซ่อมเสร็จ</b>ของใบก่อนหน้า
            <br />
            ตัดทะเบียนหลอก (สบ.0000) ออก · ค่าเริ่มต้นไม่รวมงานที่ไม่สะท้อนคุณภาพซ่อม (PM/ยาง/อุปกรณ์เสริม/เคสอุบัติเหตุ/ทำความสะอาด/วัสดุสิ้นเปลือง)
          </p>
        </header>

        {/* ── ตัวกรอง ─────────────────────────────────────────── */}
        <section style={card()}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
            <Field label="ปี">
              <select value={year} onChange={(e) => setYear(e.target.value)} style={input()} aria-label="ปี">
                {yearList.map((y) => <option key={y} value={y}>{beYear(y)} ({y})</option>)}
              </select>
            </Field>
            <Field label="ช่วงนับซ้ำ (วัน)">
              <select value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))} style={input()}
                      aria-label="ช่วงนับซ้ำ (วัน)">
                {[7, 14, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} วัน</option>)}
              </select>
            </Field>
            <Field label="งานที่ไม่สะท้อนคุณภาพซ่อม (PM/ยาง/อุบัติเหตุ ฯลฯ)">
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, height: 36 }}>
                <input type="checkbox" checked={planned} onChange={(e) => setPlanned(e.target.checked)} />
                รวมในการคำนวณ
              </label>
            </Field>
            <div style={{ flex: 1 }} />
            <button onClick={exportExcel} style={{ ...btn(PV.green), ...(!data || stale ? off : {}) }}
                    disabled={!data || stale}>⬇ Excel</button>
            {/* download: ถ้าเซิร์ฟเวอร์ตอบ error ไฟล์จะโหลดลงเครื่องแทน ไม่พาออกจากหน้านี้จนตัวกรองหาย */}
            <CsvLink href={`/api/repeat-repair/raw?${qs}&only=repeat`} off={csvOff} color={PV.blue}>
              ⬇ CSV เฉพาะซ้ำ
            </CsvLink>
            <CsvLink href={`/api/repeat-repair/raw?${qs}`} off={csvOff} color={PV.grey}>
              ⬇ CSV ทั้งหมด
            </CsvLink>
          </div>

          <ChipRow label="สาขา" all={data?.options.branches ?? []} sel={branches}
                   onToggle={(v) => toggle(branches, v, setBranches)} onClear={() => setBranches(new Set())} />
          <SearchSelect label="ประเภทงานซ่อม" all={data?.options.types ?? []} sel={types}
                        placeholder="พิมพ์เพื่อค้นหาประเภท เช่น เบรค, อู่นอก, PM…"
                        onToggle={(v) => toggle(types, v, setTypes)} onClear={() => setTypes(new Set())} />
        </section>

        {err && (
          <div role="alert" style={{ ...card(), background: PV.badBg, color: PV.red, display: "flex",
                                     flexWrap: "wrap", alignItems: "center", gap: 12, fontSize: 14 }}>
            <span style={{ flex: "1 1 280px" }}>
              {err}
              {data && <><br /><span style={{ fontSize: 12.5 }}>ตัวเลขด้านล่างยังเป็นของตัวกรองชุดก่อน</span></>}
            </span>
            <button onClick={() => setReload((n) => n + 1)} disabled={loading}
                    style={{ ...btn(PV.red), ...(loading ? off : {}) }}>
              {loading ? "กำลังโหลด…" : "โหลดใหม่"}
            </button>
          </div>
        )}
        {!data && loading && <div role="status" style={{ ...card(), color: PV.sub }}>กำลังโหลด…</div>}
        {data && loading && (
          <div role="status" style={{ color: PV.sub, fontSize: 13, margin: "-6px 0 10px" }}>
            กำลังโหลดตัวเลขตามตัวกรองใหม่…
          </div>
        )}

        {data && data.total === 0 && !stale && (
          <div style={{ ...card(), textAlign: "center", padding: 40, color: PV.sub, fontSize: 14 }}>
            {hasFilter ? (
              <>
                ไม่มีงานซ่อมตามตัวกรองนี้ ลองล้างตัวกรองสาขา/ประเภท
                <div style={{ marginTop: 12 }}>
                  <button onClick={clearFilters} style={btn(PV.blue)}>ล้างตัวกรอง</button>
                </div>
              </>
            ) : <>ปี {beYear(year)} ยังไม่มีงานซ่อม ลองเลือกปีอื่น</>}
          </div>
        )}

        {data && (data.total > 0 || stale) && (
          <div aria-busy={loading}
               style={{ opacity: stale ? 0.5 : 1, pointerEvents: loading ? "none" : undefined, transition: "opacity .15s" }}>
            {/* ── การ์ดสรุป ──────────────────────────────────── */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14, marginBottom: 16 }}>
              <Stat label="Repeat Repair Rate" value={data.total ? pct(data.rate) : "—"}
                    color={data.total ? rateColor(data.rate) : PV.sub}
                    sub={`${num(data.repeats)} จาก ${num(data.total)} งานซ่อม`} />
              <Stat label="งานซ่อมทั้งหมด" value={num(data.total)} sub={`ปี ${beYear(year)}`} />
              <Stat label="งานซ่อมซ้ำ" value={num(data.repeats)} sub={`ภายใน ${windowDays} วันหลังซ่อมเสร็จ`} />
              <Stat label="ใบที่ระบุวันเสร็จแล้ว" value={latestMaturity ? pct(latestMaturity.pct) : "—"}
                    sub={`เดือนล่าสุด (${latestMaturity ? monthLabel(latestMaturity.ym) : "—"})`}
                    color={latestMaturity && latestMaturity.pct < 60 ? PV.amber : undefined} />
            </div>

            {latestMaturity && latestMaturity.pct < 60 && (
              <div style={{ ...card(), background: PV.warnBg, borderColor: PV.warnBorder, color: PV.warnInk, fontSize: 13.5 }}>
                ⚠️ เดือนล่าสุดยังปิดใบไม่ครบ (ระบุวันซ่อมเสร็จแล้ว {pct(latestMaturity.pct)}) —
                ตัวเลข 1–2 เดือนท้ายจะ<b>ต่ำกว่าความจริง</b> และจะไต่ขึ้นย้อนหลังเมื่อ ATMS ทยอยปิดใบ
                จึงควรอ่าน KPI ทางการโดยตัดท้าย 30–45 วันออก
              </div>
            )}

            {/* ── แนวโน้มรายเดือน ────────────────────────────── */}
            <section style={card()}>
              <h2 style={h2()}>แนวโน้มรายเดือน</h2>
              {/* ComposedChart (ไม่ใช่ LineChart) — แกน X เป็น band แท่งไม่ล้นขอบ และเดือนเดียวก็ยังเห็นแท่ง
                  จอแคบเลื่อนข้างได้ เพื่อให้เห็นครบทุกเดือนพร้อมตัวเลข */}
              <div style={{ overflowX: "auto" }}>
                <div style={{ height: 320, minWidth: 560 }}>
                  <ResponsiveContainer>
                    <ComposedChart data={data.monthly.map((m) => ({ ...m, label: monthLabel(m.key) }))}
                                   margin={{ top: 22, right: 8, bottom: 4, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={PV.border} />
                      <XAxis dataKey="label" tick={axisTick} interval={0} />
                      <YAxis yAxisId="l" tick={axisTick} unit="%" />
                      <YAxis yAxisId="r" orientation="right" tick={axisTick} />
                      <Tooltip {...tooltipStyle} formatter={(v, n) =>
                        n === "Rate %" ? pct(Number(v)) : num(Number(v))} />
                      <Legend />
                      <Bar yAxisId="r" dataKey="events" name="งานซ่อม" fill={PV.bar1} isAnimationActive={false}>
                        <LabelList dataKey="events" position="insideTop" formatter={numLabel}
                                   style={{ fontSize: 10.5, fill: PV.sub }} />
                      </Bar>
                      <Bar yAxisId="r" dataKey="repeats" name="งานซ่อมซ้ำ" fill={PV.bar2} isAnimationActive={false}>
                        <LabelList dataKey="repeats" position="top" formatter={numLabel}
                                   style={{ fontSize: 10.5, fill: PV.sub }} />
                      </Bar>
                      <Line yAxisId="l" type="monotone" dataKey="rate" name="Rate %" stroke={PV.red}
                            strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false}>
                        <LabelList dataKey="rate" position="top" formatter={pctLabel}
                                   style={{ fontSize: 11, fontWeight: 700, fill: PV.red }} />
                      </Line>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* ── ตามประเภท + ตามสาขา ───────────────────────── */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 16 }}>
              <section style={card()}>
                <h2 style={h2()}>ตามประเภทงานซ่อม</h2>
                <div style={{ height: 340 }}>
                  <ResponsiveContainer>
                    <BarChart data={data.byType.slice(0, 12).map((t) => ({ ...t, short: t.key.length > 16 ? t.key.slice(0, 15) + "…" : t.key }))}
                              layout="vertical" margin={{ left: 8, right: 48, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={PV.border} horizontal={false} />
                      <XAxis type="number" tick={axisTick} unit="%" />
                      <YAxis type="category" dataKey="short" width={140} tick={{ ...axisTick, fontSize: 11.5 }}
                             interval={0} />
                      <Tooltip {...tooltipStyle} formatter={(v, _n, item) => {
                        const p = (item as { payload?: Agg }).payload
                        return [`${pct(Number(v))}${p ? ` (ซ้ำ ${num(p.repeats)}/${num(p.events)})` : ""}`, "Rate"]
                      }} />
                      <Bar dataKey="rate" isAnimationActive={false} radius={[0, 4, 4, 0]}>
                        {data.byType.slice(0, 12).map((t) => <Cell key={t.key} fill={rateColor(t.rate)} />)}
                        <LabelList dataKey="rate" position="right" formatter={pctLabel}
                                   style={{ fontSize: 11.5, fontWeight: 600, fill: PV.ink }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section style={card()}>
                <h2 style={h2()}>ตามสาขา (คลังสินค้า)</h2>
                <table style={table()}>
                  <thead><tr>{["สาขา", "งานซ่อม", "ซ้ำ", "Rate"].map((h, i) =>
                    <th key={h} style={th(i === 0 ? "left" : "right")}>{h}</th>)}</tr></thead>
                  <tbody>
                    {data.byBranch.map((b) => (
                      <tr key={b.key}>
                        <td style={td()}>{b.key}</td>
                        <td style={td("right")}>{num(b.events)}</td>
                        <td style={td("right")}>{num(b.repeats)}</td>
                        <td style={{ ...td("right"), fontWeight: 700, color: rateColor(b.rate) }}>
                          {b.events >= 20 ? pct(b.rate) : <span style={{ color: PV.sub, fontWeight: 400 }}>{pct(b.rate)}*</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p style={{ fontSize: 12, color: PV.sub, marginTop: 8 }}>* งานน้อยกว่า 20 รายการ — % ผันผวนสูง</p>
              </section>
            </div>

            {/* ── matrix สาขา × ประเภท ──────────────────────── */}
            <section style={card()}>
              <h2 style={h2()}>Rate % ตามสาขา × ประเภทงานซ่อม</h2>
              <div style={{ overflowX: "auto" }}>
                <table style={table()}>
                  <thead>
                    <tr>
                      <th style={th("left")}>ประเภทงานซ่อม</th>
                      {matrixBranches.map((b) => <th key={b} style={th("right")}>{b}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixTypes.map((t) => (
                      <tr key={t}>
                        <td style={{ ...td(), whiteSpace: "nowrap" }}>{t}</td>
                        {matrixBranches.map((b) => {
                          const cell = matrixLookup.get(`${b}|${t}`)
                          if (!cell || cell.events < 10)
                            return <td key={b} style={{ ...td("right"), color: PV.faint }}>—</td>
                          return (
                            <td key={b} style={{ ...td("right"), background: heat(cell.rate) }}>
                              <b style={{ color: rateColor(cell.rate) }}>{pct(cell.rate)}</b>
                              <div style={{ fontSize: 11, color: PV.sub }}>{cell.repeats}/{cell.events}</div>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: 12, color: PV.sub, marginTop: 8 }}>
                แสดงเฉพาะช่องที่มีงานซ่อม ≥ 10 รายการ · สาขาที่มีงาน ≥ 20 รายการ
              </p>
            </section>

            {/* ── raw detail ────────────────────────────────── */}
            <section style={card()}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 12 }}>
                <h2 style={{ ...h2(), margin: 0 }}>รายการงานซ่อมซ้ำ (raw data)</h2>
                <span style={{ color: PV.sub, fontSize: 13 }}>
                  {num(filteredEvents.length)} รายการ
                </span>
                <div style={{ flex: 1 }} />
                <input placeholder="ค้นหา ทะเบียน / เลขที่ใบ / ประเภท / อาการ…" value={search}
                       aria-label="ค้นหารายการงานซ่อมซ้ำ"
                       onChange={(e) => { setSearch(e.target.value); setLimit(100) }}
                       style={{ ...input(), flex: "1 1 220px", width: "100%", maxWidth: 320 }} />
                <button onClick={exportRawExcel} disabled={!filteredEvents.length}
                        style={{ ...btn(PV.green), ...(!filteredEvents.length ? off : {}) }}>
                  ⬇ Excel ({num(filteredEvents.length)})
                </button>
              </div>
              <div style={{ overflowX: "auto" }}>
                {/* 11 คอลัมน์เดิมกว้างจนต้องเลื่อนจอตลอด และ "ประเภทใบก่อน" ก็ซ้ำกับ
                    "ประเภทงานซ่อม" เสมอ — ยุบเหลือ 7 โดยอาการสองรอบวางคู่กันเป็น
                    คอลัมน์ท้าย กว้างเท่ากัน อ่านซ้าย → ขวาตามลำดับเวลา */}
                <table style={table()}>
                  <thead>
                    <tr>
                      {["วันแจ้งซ่อม", "ทะเบียน", "ประเภทงานซ่อม", "สาขา", "ห่าง (วัน)",
                        "รอบก่อน", "รอบนี้"].map((h) =>
                        <th key={h}
                            style={{ ...th(h === "ห่าง (วัน)" ? "right" : "left"),
                                     ...(h === "รอบก่อน" || h === "รอบนี้" ? { width: "30%" } : {}) }}>
                          {h}
                        </th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEvents.slice(0, limit).map((e, i) => (
                      <tr key={`${e.requestId}-${e.repairType}`}
                          style={{ background: i % 2 ? PV.bg : PV.surface }}>
                        <td style={{ ...td(), whiteSpace: "nowrap" }}>{fmtDate(e.reportedAt)}</td>
                        <td style={{ ...td(), whiteSpace: "nowrap", fontWeight: 600 }}>{e.truck}</td>
                        <td style={td()}>
                          {e.repairType}
                          {/* ประเภทของใบก่อนหน้าเท่ากับของแถวนี้เสมอโดยโครงสร้าง จึงไม่ต้อง
                              กินคอลัมน์ของตัวเอง — แต่ถ้าวันไหนไม่ตรง แปลว่าตรรกะจับคู่พัง
                              และต้องเห็นทันที */}
                          {e.prevType && e.prevType !== e.repairType && (
                            <span title={`ใบก่อนหน้าเป็น ${e.prevType}`}
                                  style={{ marginLeft: 6, padding: "1px 6px", borderRadius: 4, fontSize: 11,
                                           background: PV.badBg, color: PV.red, fontWeight: 600 }}>
                              ⚠ ประเภทไม่ตรง
                            </span>
                          )}
                        </td>
                        <td style={{ ...td(), whiteSpace: "nowrap" }}>{e.branch}</td>
                        <td style={{ ...td("right"), fontWeight: 700, whiteSpace: "nowrap",
                                     color: (e.gapDays ?? 99) <= 7 ? PV.red : PV.ink }}>
                          {e.gapDays?.toFixed(1)}
                        </td>
                        {/* วันแจ้งของรอบนี้อยู่คอลัมน์แรกแล้ว จึงไม่ซ้ำอีก — ส่วนรอบก่อน
                            ต้องมี "วันเสร็จ" ติดไว้ เพราะเป็นจุดที่นับ "ห่าง" มาจาก */}
                        <td style={{ ...td(), minWidth: 260, fontSize: 12.5 }}>
                          <RoundCell code={e.prevCode} meta={`เสร็จ ${fmtDate(e.prevFinishAt)}`}
                                     text={e.prevDescription} muted />
                        </td>
                        <td style={{ ...td(), minWidth: 260, fontSize: 12.5 }}>
                          <RoundCell code={e.requestCode} text={e.description} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredEvents.length > limit && (
                <div style={{ textAlign: "center", marginTop: 12 }}>
                  <button onClick={() => setLimit((l) => l + 200)} style={btn(PV.blue)}>
                    แสดงเพิ่ม (เหลืออีก {num(filteredEvents.length - limit)})
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

// ── UI helpers ───────────────────────────────────────────────────────────────
/** ปุ่มโหลด CSV — ปิดไว้ (ไม่มี href) ระหว่างโหลด */
function CsvLink({ href, off: disabled, color, children }: {
  href: string; off: boolean; color: string; children: React.ReactNode
}) {
  if (disabled)
    return <a aria-disabled="true" style={{ ...btn(color), textDecoration: "none", ...off }}>{children}</a>
  return <a href={href} download style={{ ...btn(color), textDecoration: "none" }}>{children}</a>
}

/** หนึ่งรอบของการเทียบอาการ — เลขที่ใบ/วันที่ บรรทัดบน อาการบรรทัดล่าง
 *  รอบก่อนใช้ muted ให้สายตาจับได้ทันทีว่าคอลัมน์ไหนคือของเก่า */
function RoundCell({ code, meta, text, muted }: {
  code: string | null; meta?: string; text: string | null; muted?: boolean
}) {
  return (
    <div style={{ color: muted ? PV.sub : PV.ink }}>
      <div style={{ fontFamily: "ui-monospace,monospace", fontSize: 11.5, color: PV.sub, marginBottom: 2 }}>
        {code}{meta ? ` · ${meta}` : ""}
      </div>
      {text || <span style={{ color: PV.faint }}>— ไม่มีรายละเอียด</span>}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: PV.sub, marginBottom: 4 }}>{label}</div>
      {children}
    </div>
  )
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ ...card(), margin: 0, padding: 16 }}>
      <div style={{ fontSize: 13, color: PV.sub }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 700, color: color ?? PV.ink, lineHeight: 1.25 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: PV.sub }}>{sub}</div>}
    </div>
  )
}

/**
 * Multi-select with a type-ahead filter. Same (all / sel / onToggle / onClear)
 * contract as ChipRow so the two are interchangeable — reach for this one once
 * the option list is too long to scan.
 */
function SearchSelect({ label, all, sel, onToggle, onClear, placeholder }: {
  label: string; all: string[]; sel: Set<string>
  onToggle: (v: string) => void; onClear: () => void; placeholder?: string
}) {
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const id = useId()
  const listId = `${id}-list`
  const optId = (i: number) => `${id}-opt-${i}`

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return all
    return all.filter((v) => v.toLowerCase().includes(needle))
  }, [all, q])

  // clicking anywhere else closes the list; without this it stays open behind
  // the rest of the filters and swallows clicks
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  // ลูกศรขึ้น/ลงเลยแถวที่ 8 ไปแล้ว ต้องเลื่อนรายการตาม ไม่งั้นแถวที่เลือกหลุดจอ
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" })
  }, [hi, open])

  if (!all.length) return null

  const pick = (v: string) => {
    onToggle(v)
    setQ("")          // ready for the next term; the list stays open for multi-select
    setHi(0)
    setOpen(true)
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" || e.key === "Tab") { setOpen(false); return }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!open) { setOpen(true); return }
      setHi((i) => {
        const n = matches.length
        if (!n) return 0
        return e.key === "ArrowDown" ? (i + 1) % n : (i - 1 + n) % n
      })
      return
    }
    if (e.key === "Enter" && open && matches[hi]) { e.preventDefault(); pick(matches[hi]) }
  }

  return (
    <div style={{ marginTop: 14 }} ref={boxRef}>
      <div style={{ fontSize: 12, color: PV.sub, marginBottom: 6 }}>
        {label} {sel.size > 0 ? (
          <button onClick={onClear} style={{ ...btn(PV.grey), padding: "1px 8px", fontSize: 11, marginLeft: 6 }}>
            ล้าง ({sel.size})
          </button>
        ) : <span style={{ color: PV.faint }}>— ทั้งหมด ({all.length} ประเภท)</span>}
      </div>

      {/* selected values stay visible as removable chips */}
      {sel.size > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
          {[...sel].map((v) => (
            <button key={v} onClick={() => onToggle(v)} title="คลิกเพื่อเอาออก" aria-label={`เอา ${v} ออก`}
              style={{
                padding: "4px 10px", borderRadius: 999, fontSize: 12.5, cursor: "pointer",
                border: `1px solid ${PV.blue}`, background: PV.chip, color: PV.blue, fontWeight: 600,
              }}>
              {v} <span style={{ opacity: 0.6 }}>×</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ position: "relative", maxWidth: 460 }}>
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[hi] ? optId(hi) : undefined}
          placeholder={placeholder ?? "พิมพ์เพื่อค้นหา…"}
          style={{ ...input(), width: "100%" }}
        />
        {open && (
          <div ref={listRef} id={listId} role="listbox" aria-label={label} aria-multiselectable="true"
               // กดแถบเลื่อนของรายการแล้วช่องค้นหาต้องไม่หลุด focus ไม่งั้น onBlur ปิดรายการทิ้ง
               onMouseDown={(e) => e.preventDefault()} style={{
            position: "absolute", zIndex: 20, top: 40, left: 0, right: 0,
            maxHeight: 260, overflowY: "auto", background: PV.surface,
            border: `1px solid ${PV.border}`, borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,.08)",
          }}>
            {matches.length === 0 && (
              <div style={{ padding: "10px 12px", fontSize: 13, color: PV.sub }}>ไม่พบประเภทที่ตรงกับ “{q}”</div>
            )}
            {matches.map((v, i) => {
              const on = sel.has(v)
              return (
                <div key={v} id={optId(i)} data-i={i} role="option" aria-selected={on}
                  onMouseEnter={() => setHi(i)}
                  onMouseDown={(e) => { e.preventDefault(); pick(v) }}
                  style={{
                    padding: "7px 12px", fontSize: 13.5, cursor: "pointer",
                    display: "flex", alignItems: "center", gap: 8,
                    background: i === hi ? PV.hover : "transparent",
                    color: on ? PV.blue : PV.ink, fontWeight: on ? 600 : 400,
                  }}>
                  <span style={{ width: 12 }}>{on ? "✓" : ""}</span>{v}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function ChipRow({ label, all, sel, onToggle, onClear }: {
  label: string; all: string[]; sel: Set<string>
  onToggle: (v: string) => void; onClear: () => void
}) {
  if (!all.length) return null
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, color: PV.sub, marginBottom: 6 }}>
        {label} {sel.size > 0 && (
          <button onClick={onClear} style={{ ...btn(PV.grey), padding: "1px 8px", fontSize: 11, marginLeft: 6 }}>
            ล้าง ({sel.size})
          </button>
        )}
        {sel.size === 0 && <span style={{ color: PV.faint }}>— ทั้งหมด</span>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {all.map((v) => {
          const on = sel.has(v)
          return (
            <button key={v} onClick={() => onToggle(v)} aria-pressed={on}
              style={{
                padding: "4px 10px", borderRadius: 999, fontSize: 12.5, cursor: "pointer",
                border: `1px solid ${on ? PV.blue : PV.border}`,
                background: on ? PV.chip : PV.surface, color: on ? PV.blue : PV.ink,
                fontWeight: on ? 600 : 400,
              }}>
              {v}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const off: React.CSSProperties = { opacity: 0.5, cursor: "not-allowed" }
const card = (): React.CSSProperties => ({
  background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 12,
  padding: 18, marginBottom: 16,
})
const h2 = (): React.CSSProperties => ({ fontSize: 16, fontWeight: 700, margin: "0 0 12px" })
const input = (): React.CSSProperties => ({
  border: `1px solid ${PV.border}`, borderRadius: 8, padding: "8px 10px",
  fontSize: 14, background: PV.surface, color: PV.ink, height: 36, maxWidth: "100%",
})
const btn = (c: string): React.CSSProperties => ({
  background: c, color: "#fff", border: "none", borderRadius: 8,
  padding: "8px 14px", fontSize: 13.5, fontWeight: 600, cursor: "pointer",
  display: "inline-block", lineHeight: 1.4,
})
const table = (): React.CSSProperties => ({ width: "100%", borderCollapse: "collapse", fontSize: 13.5 })
const th = (align: "left" | "right" = "left"): React.CSSProperties => ({
  textAlign: align, padding: "8px 10px", borderBottom: `2px solid ${PV.border}`,
  color: PV.sub, fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap",
})
const td = (align: "left" | "right" = "left"): React.CSSProperties => ({
  textAlign: align, padding: "7px 10px", borderBottom: `1px solid ${PV.border}`, verticalAlign: "top",
})
const heat = (rate: number) =>
  rate >= 35 ? PV.badBg : rate >= 25 ? PV.warnBg : rate > 0 ? PV.goodBg : PV.surface
