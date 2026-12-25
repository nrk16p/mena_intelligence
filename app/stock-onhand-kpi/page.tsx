"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import { Download, RotateCw } from "lucide-react"
import { GroupFilter } from "@/components/kpi-group-filter"
import { defaultKeptGroups } from "@/lib/kpi-excluded-groups"

// ─────────────────────────────────────────────────────────────────────────────
// KPI ควบคุมสต๊อกคงเหลือ (Stock On-hand) — ศลบ. / สสบ.
// คงเหลือสิ้นเดือน = running balance = Σ(รับ−จ่าย)×ราคาทุน สะสมจาก 2023-01
// ยิ่งน้อยยิ่งดี · แสดงตั้งแต่ปี 2025 · ดูทีละปี (pivot) · โหลด raw ได้
// ─────────────────────────────────────────────────────────────────────────────

const PV = {
  blue: "#2563EB",
  ink: "#111827",
  sub: "#6B7280",
  border: "#E5E7EB",
  bg: "#F9FAFB",
  surface: "#FFFFFF",
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

type MonthRow = { ym: string; monthNet: number; balance: number; grade: number; score: number }
type Group = {
  key: string
  label: string
  target: number
  bands: { grade4: number; grade3: number; grade2: number }
  warehouses: string[]
  months: MonthRow[]
}
type ApiData = { success: boolean; years: number[]; groups: Group[]; error?: string }

type BdCell = { recv: number; issue: number; balance: number }
type BdGroup = { key: string; months: string[]; productGroups: { name: string; cells: Record<string, BdCell> }[] }
type BdData = { success: boolean; years: number[]; groups: BdGroup[]; error?: string }

type ItemGroup = { key: string; months: string[]; items: { code: string; name: string; group: string; cells: Record<string, number> }[] }
type ItemData = { success: boolean; years: number[]; groups: ItemGroup[]; error?: string }
type LoadState = "loading" | "ok" | "error"
const TOP_ITEMS = 30
type BdMetric = "balance" | "recv" | "issue"
const BD_METRICS: { key: BdMetric; label: string }[] = [
  { key: "balance", label: "คงเหลือ" },
  { key: "recv", label: "ยอดรับ" },
  { key: "issue", label: "ยอดเบิก" },
]
const TOP_N = 12
// ความกว้างคอลัมน์ — 12 เดือนต้องพอดีจอโน้ตบุ๊ก (ไม่ต้องเลื่อนซ้ายขวา)
const MONTH_W = 76

const GRADE_STYLE: Record<number, { bg: string; fg: string; label: string }> = {
  4: { bg: "#DCFCE7", fg: "#15803D", label: "เกรด 4" },
  3: { bg: "#ECFCCB", fg: "#4D7C0F", label: "เกรด 3" },
  2: { bg: "#FEF3C7", fg: "#B45309", label: "เกรด 2" },
  0: { bg: "#FEE2E2", fg: "#B91C1C", label: "ตก (0 คะแนน)" },
}

// `|| 0` กัน "-0" จากเศษทศนิยมของยอดสะสม
const baht = (n: number) => (Math.round(n) || 0).toLocaleString("en-US")
const isNeg = (n: number) => Math.round(n) < 0
const beYear = (y: number) => y + 543
const monthIdx = (ym: string) => Number(ym.slice(5, 7)) - 1
const gradeLocal = (b: { grade4: number; grade3: number; grade2: number }, v: number) =>
  v <= b.grade4 ? 4 : v <= b.grade3 ? 3 : v <= b.grade2 ? 2 : 0

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) */
const bangkokToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
/** เดือนที่ยังไม่ปิด = ยังไม่พ้นวันที่ 5 ของเดือนถัดไป (ยอด ณ วันที่ 5 ยังไม่ครบ ตัวเลข/เกรดยังเปลี่ยนได้) */
const isOpenMonth = (ym: string, today: string) => {
  const y = Number(ym.slice(0, 4))
  const m = Number(ym.slice(5, 7))
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`
  return today <= `${next}-05`
}

/** fetch + เช็ค HTTP status ก่อนอ่าน JSON — ได้ข้อความไทยแทน "Unexpected token '<'" */
async function getJson<T extends { success: boolean; error?: string }>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`โหลดข้อมูลไม่สำเร็จ (HTTP ${r.status}) กดลองใหม่อีกครั้ง`)
  let d: T
  try {
    d = (await r.json()) as T
  } catch {
    throw new Error("ข้อมูลที่ได้กลับมาอ่านไม่ได้ กดลองใหม่อีกครั้ง")
  }
  if (!d.success) throw new Error(d.error || "โหลดข้อมูลไม่สำเร็จ กดลองใหม่อีกครั้ง")
  return d
}

const bdGroupNames = (d: BdData) => {
  const s = new Set<string>()
  for (const g of d.groups) for (const p of g.productGroups) s.add(p.name)
  return [...s].sort()
}

export default function StockOnhandKpiPage() {
  const [data, setData] = useState<ApiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [rawGroup, setRawGroup] = useState<string>("all")
  const [bd, setBd] = useState<BdData | null>(null)
  const [bdState, setBdState] = useState<LoadState>("loading")
  const [items, setItems] = useState<ItemData | null>(null)
  const [itemsState, setItemsState] = useState<LoadState>("loading")
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [today] = useState(bangkokToday)

  const loadMain = useCallback((signal?: AbortSignal) => {
    getJson<ApiData>("/api/stock-onhand-kpi", signal)
      .then((d) => {
        setData(d)
        setErr(null)
        setYear((y) => y ?? d.years[d.years.length - 1] ?? null)
      })
      .catch((e: Error) => { if (!signal?.aborted) setErr(e.message) })
      .finally(() => { if (!signal?.aborted) setLoading(false) })
  }, [])
  const loadBd = useCallback((signal?: AbortSignal) => {
    getJson<BdData>("/api/stock-onhand-kpi/breakdown", signal)
      .then((d) => {
        setBd(d)
        setBdState("ok")
        // default = เฉพาะอะไหล่ (ตัด 26 กลุ่ม) · โหลดซ้ำแล้วคงที่ผู้ใช้เลือกไว้
        setSelected((prev) => prev ?? new Set(defaultKeptGroups(bdGroupNames(d))))
      })
      .catch(() => { if (!signal?.aborted) setBdState("error") })
  }, [])
  const loadItems = useCallback((signal?: AbortSignal) => {
    getJson<ItemData>("/api/stock-onhand-kpi/items", signal)
      .then((d) => { setItems(d); setItemsState("ok") })
      .catch(() => { if (!signal?.aborted) setItemsState("error") })
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    loadMain(ac.signal)
    loadBd(ac.signal)
    loadItems(ac.signal)
    return () => ac.abort()
  }, [loadMain, loadBd, loadItems])

  const retryMain = () => { setErr(null); setLoading(true); loadMain() }
  const retryBd = () => { setBdState("loading"); loadBd() }
  const retryItems = () => { setItemsState("loading"); loadItems() }

  const allGroups = useMemo(() => (bd ? bdGroupNames(bd) : ([] as string[])), [bd])
  const defaultGroups = useMemo(() => defaultKeptGroups(allGroups), [allGroups])

  // ยอด KPI (คงเหลือ) คิดใหม่จาก breakdown ตามกลุ่มสินค้าที่เลือก — filter กระทบ KPI ด้วย
  // ถ้า breakdown โหลดไม่สำเร็จ ใช้ยอดรวมทุกกลุ่มจาก API หลัก (มีแถบเตือนบอกผู้ใช้)
  const viewGroups = useMemo<Group[]>(() => {
    if (!data) return []
    if (!bd) return data.groups
    const sel = selected ?? new Set(allGroups)
    return bd.groups.flatMap((bg) => {
      const spec = data.groups.find((g) => g.key === bg.key)
      if (!spec) return []
      const months: MonthRow[] = bg.months.map((ym) => {
        const balance = bg.productGroups.reduce((s, pg) => s + (sel.has(pg.name) ? pg.cells[ym]?.balance ?? 0 : 0), 0)
        const grade = gradeLocal(spec.bands, balance)
        return { ym, monthNet: 0, balance: Math.round(balance), grade, score: grade * 4 }
      })
      return [{ ...spec, months }]
    })
  }, [data, bd, selected, allGroups])

  const yearMonths = useMemo(() => {
    if (year == null) return [] as string[]
    const s = new Set<string>()
    for (const g of viewGroups) for (const m of g.months) if (Number(m.ym.slice(0, 4)) === year) s.add(m.ym)
    return [...s].sort()
  }, [viewGroups, year])
  const openMonths = useMemo(() => new Set(yearMonths.filter((ym) => isOpenMonth(ym, today))), [yearMonths, today])

  const rowByYm = (g: Group) => {
    const map = new Map<string, MonthRow>()
    for (const m of g.months) map.set(m.ym, m)
    return map
  }
  const sel = selected ?? new Set(allGroups)
  const bdOk = bdState === "ok"
  const noneSelected = bdOk && sel.size === 0
  const filtered = bdOk && sel.size > 0 && sel.size < allGroups.length
  const isDefaultSel = bdOk && sel.size === defaultGroups.length && defaultGroups.every((g) => sel.has(g))
  const filterLabel = !bdOk
    ? "ทุกกลุ่ม (ยังไม่ได้กรอง — โหลดยอดแยกกลุ่มไม่สำเร็จ)"
    : sel.size === allGroups.length
      ? `ทุกกลุ่ม (${allGroups.length} กลุ่ม)`
      : `${sel.size}/${allGroups.length} กลุ่ม${isDefaultSel ? " · เฉพาะอะไหล่ (ตัดค่าแรง/น้ำมัน/ยาง ฯลฯ)" : ""}`
  const pgParam = filtered ? `&pg=${encodeURIComponent([...sel].join(","))}` : ""
  const openNote = openMonths.size ? `เดือนที่ยังไม่ปิด (ตัวเลขชั่วคราว): ${[...openMonths].map((ym) => TH_MONTHS[monthIdx(ym)]).join(", ")}` : ""

  // export pivot ตัวชี้วัด ของปีที่เลือก เป็น Excel
  const exportExcel = () => {
    if (!data || year == null) return
    const monthLabels = yearMonths.map((ym) => TH_MONTHS[monthIdx(ym)])
    const aoa: (string | number)[][] = [
      [`KPI ควบคุมสต๊อกคงเหลือ — ปี ${beYear(year)}`],
      ["มูลค่าสต๊อกคงค้าง ณ วันที่ 5 ของเดือนถัดไป (ระบบ ATMS) · ยิ่งน้อยยิ่งดี"],
      [`กรองกลุ่มสินค้า: ${filterLabel}`],
      ...(openNote ? [[openNote]] : []),
      [],
      ["ตัวชี้วัด", "เป้าหมาย", "น้ำหนัก", "คะแนนเต็ม", "Min (เกรด 2)", "Target (เกรด 3)", "Max (เกรด 4)", "ความถี่"],
    ]
    for (const g of data.groups)
      aoa.push([g.label, g.target, 4, 16, g.bands.grade2, g.bands.grade3, g.bands.grade4, "รายเดือน"])
    aoa.push([], ["ตัวชี้วัด", ...monthLabels])
    for (const g of viewGroups) {
      const map = rowByYm(g)
      aoa.push([`${g.key} · เป้า ${g.target}`])
      aoa.push(["คงเหลือ (บาท)", ...yearMonths.map((ym) => { const m = map.get(ym); return m ? Math.round(m.balance) : "" })])
      aoa.push(["เกรด", ...yearMonths.map((ym) => { const m = map.get(ym); return m ? m.grade : "" })])
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!cols"] = [{ wch: 46 }, ...monthLabels.map(() => ({ wch: 12 }))]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `KPI ${year}`)
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/octet-stream" }), `KPI_stock_onhand_${year}.xlsx`)
  }

  if (loading)
    return <Shell><div style={{ padding: 40, color: PV.sub }}>กำลังโหลดข้อมูล…</div></Shell>
  if (err)
    return (
      <Shell>
        <div role="alert" style={{ padding: 40, color: "#B91C1C" }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>โหลด KPI สต๊อกคงเหลือไม่สำเร็จ</div>
          <div style={{ fontSize: 14, marginBottom: 14 }}>{err}</div>
          <button onClick={retryMain} style={{ ...pillStyle(true), display: "inline-flex", alignItems: "center", gap: 6 }}>
            <RotateCw size={14} aria-hidden /> โหลดใหม่
          </button>
        </div>
      </Shell>
    )
  if (!data || year == null) return <Shell><div style={{ padding: 40, color: PV.sub }}>ยังไม่มีข้อมูลสต๊อกคงเหลือ</div></Shell>

  const exportDisabled = bdState === "loading" || noneSelected
  const colSpan = yearMonths.length + 1

  return (
    <Shell>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontFamily: "'Red Hat Display', sans-serif", fontWeight: 900, fontSize: 26, color: PV.ink, margin: 0 }}>
          KPI ควบคุมสต๊อกคงเหลือ
        </h1>
        <p style={{ color: PV.sub, margin: "6px 0 0", fontSize: 14 }}>
          มูลค่าสต๊อกคงค้าง ณ วันที่ 5 ของเดือนถัดไป (ระบบ ATMS) · วัดรายเดือน · ยิ่งน้อยยิ่งดี (คุมทุนจม)
        </p>
        {openMonths.size > 0 && (
          <p style={{ color: "#B45309", margin: "4px 0 0", fontSize: 13 }}>
            {openNote} — ยังไม่ถึงวันที่ 5 ของเดือนถัดไป ตัวเลขและเกรดยังเปลี่ยนได้
          </p>
        )}
      </div>

      {/* Year selector */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, color: PV.sub, marginRight: 4 }}>ปี:</span>
        {data.years.map((y) => (
          <button
            key={y}
            onClick={() => setYear(y)}
            aria-pressed={y === year}
            style={{
              padding: "6px 16px", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer",
              border: `1px solid ${y === year ? PV.blue : PV.border}`,
              background: y === year ? PV.blue : PV.surface, color: y === year ? "#fff" : PV.ink,
            }}
          >{beYear(y)}</button>
        ))}
        <span style={{ marginLeft: "auto" }} />
        {bdOk && <GroupFilter allGroups={allGroups} selected={sel} onChange={setSelected} defaultGroups={defaultGroups} />}
        <button
          onClick={exportExcel}
          disabled={exportDisabled}
          title={noneSelected ? "เลือกกลุ่มสินค้าอย่างน้อย 1 กลุ่มก่อน" : bdState === "loading" ? "รอโหลดยอดแยกกลุ่มสินค้าสักครู่" : `Export ตามตัวกรอง: ${filterLabel}`}
          style={{
            padding: "6px 16px", borderRadius: 8, fontSize: 14, fontWeight: 600,
            cursor: exportDisabled ? "not-allowed" : "pointer", border: "none", background: "#16A34A", color: "#fff",
            opacity: exportDisabled ? 0.5 : 1, display: "inline-flex", alignItems: "center", gap: 6,
          }}
        ><Download size={15} aria-hidden /> Export Excel</button>
      </div>

      {bdState === "error" && (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12.5, color: "#92400E", background: "#FFFBEB", border: "1px solid #FCD34D", borderRadius: 8, padding: "6px 12px", marginBottom: 12 }}>
          <span>โหลดยอดแยกกลุ่มสินค้าไม่สำเร็จ — ตัวเลขด้านล่างรวมทุกกลุ่ม (ยังไม่ตัดค่าแรง/น้ำมัน/ยาง ฯลฯ) และกรองกลุ่มไม่ได้</span>
          <button onClick={retryBd} style={{ ...pillStyle(false), padding: "3px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <RotateCw size={12} aria-hidden /> ลองใหม่
          </button>
        </div>
      )}
      {filtered && (
        <div style={{ fontSize: 12.5, color: "#1E3A8A", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 8, padding: "6px 12px", marginBottom: 12 }}>
          กำลังกรอง {sel.size}/{allGroups.length} กลุ่มสินค้า{isDefaultSel ? " (เฉพาะอะไหล่)" : ""} — ยอด KPI + เกรด + breakdown + raw คิดเฉพาะกลุ่มที่เลือก
        </div>
      )}

      {/* Pivot table */}
      <div style={{ overflowX: "auto", background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14 }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13, minWidth: 720 }}>
          <thead>
            <tr style={{ background: "#F3F4F6" }}>
              <th style={{ ...thStyle, textAlign: "left", position: "sticky", left: 0, background: "#F3F4F6", minWidth: 140 }}>ตัวชี้วัด</th>
              {yearMonths.map((ym) => <MonthTh key={ym} ym={ym} open={openMonths.has(ym)} />)}
            </tr>
          </thead>
          <tbody>
            {bdState === "loading" ? (
              <tr><td colSpan={colSpan} style={{ ...tdBase, padding: 24, color: PV.sub }}>กำลังคิดยอดเฉพาะอะไหล่…</td></tr>
            ) : noneSelected ? (
              <tr><td colSpan={colSpan} style={{ ...tdBase, padding: 24, color: PV.sub, whiteSpace: "normal" }}>
                ยังไม่ได้เลือกกลุ่มสินค้า — กด &quot;กรองกลุ่มสินค้า&quot; แล้วเลือก &quot;เฉพาะอะไหล่&quot; หรือ &quot;เลือกทั้งหมด&quot;
              </td></tr>
            ) : (
              viewGroups.map((g) => (
                <GroupRows key={g.key} group={g} yearMonths={yearMonths} rowMap={rowByYm(g)} openMonths={openMonths} />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: 14, marginTop: 12, flexWrap: "wrap", fontSize: 12, color: PV.sub }}>
        {[4, 3, 2, 0].map((g) => (
          <span key={g} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 14, height: 14, borderRadius: 4, background: GRADE_STYLE[g].bg, border: `1px solid ${PV.border}` }} />
            {GRADE_STYLE[g].label}
          </span>
        ))}
        {openMonths.size > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 14, height: 14, borderRadius: 4, border: "1.5px dashed #B45309" }} />
            ยังไม่ปิดเดือน (ชั่วคราว)
          </span>
        )}
      </div>

      {/* Breakdown by product group */}
      {bd && <BreakdownSection bd={bd} year={year} selected={sel} openMonths={openMonths} filterLabel={filterLabel} />}

      {/* Breakdown by product code (item) */}
      {items && bdState !== "loading" ? (
        // breakdown โหลดไม่สำเร็จ → ไม่กรอง (null = ทุกกลุ่ม) ให้ตรงกับตัวเลข KPI ด้านบน
        <ItemBreakdownSection data={items} year={year} selected={bdOk ? sel : null} openMonths={openMonths} filterLabel={filterLabel} />
      ) : (
        <div style={{ marginTop: 28 }}>
          <h2 style={{ fontFamily: "'Red Hat Display', sans-serif", fontWeight: 800, fontSize: 19, color: PV.ink, margin: "0 0 8px" }}>รายละเอียดตามรหัสสินค้า (คงเหลือ)</h2>
          {itemsState === "error" ? (
            <div role="alert" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 18, background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14, color: "#B91C1C", fontSize: 13 }}>
              <span>โหลดรายละเอียดตามรหัสสินค้าไม่สำเร็จ</span>
              <button onClick={retryItems} style={{ ...pillStyle(false), padding: "4px 12px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <RotateCw size={13} aria-hidden /> ลองใหม่
              </button>
            </div>
          ) : (
            <div style={{ padding: 18, background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14, color: PV.sub, fontSize: 13 }}>
              กำลังโหลดรายละเอียดตามรหัสสินค้า… (ข้อมูลเยอะ อาจใช้เวลา ~10 วินาที)
            </div>
          )}
        </div>
      )}

      {/* Raw data download */}
      <div style={{ marginTop: 24, background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14, padding: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: PV.ink, marginBottom: 4 }}>ดาวน์โหลดข้อมูลดิบ (Raw Data)</div>
        <div style={{ fontSize: 13, color: PV.sub, marginBottom: 12 }}>movement รายรายการ (รับ/จ่าย/ราคาทุน/รหัสสินค้า) ของปี {beYear(year)} เป็นไฟล์ CSV{filtered ? " · เฉพาะกลุ่มสินค้าที่เลือก" : ""}</div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <select aria-label="ศูนย์ที่จะดาวน์โหลด" value={rawGroup} onChange={(e) => setRawGroup(e.target.value)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${PV.border}`, background: PV.surface, color: PV.ink, fontSize: 14 }}>
            <option value="all">ทั้ง {data.groups.length} ศูนย์ ({data.groups.map((g) => g.key).join(" + ")})</option>
            {data.groups.map((g) => <option key={g.key} value={g.key}>{g.key} ({g.warehouses.join("+")})</option>)}
          </select>
          {noneSelected || bdState === "loading" ? (
            <>
              <span aria-disabled="true" style={{ padding: "8px 18px", borderRadius: 8, background: PV.blue, color: "#fff", fontWeight: 600, fontSize: 14, opacity: 0.5, cursor: "not-allowed", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Download size={15} aria-hidden /> ดาวน์โหลด CSV
              </span>
              <span style={{ fontSize: 12.5, color: PV.sub }}>{noneSelected ? "เลือกกลุ่มสินค้าก่อนดาวน์โหลด" : "รอโหลดกลุ่มสินค้าสักครู่"}</span>
            </>
          ) : (
            <a
              href={`/api/stock-onhand-kpi/raw?year=${year}&group=${encodeURIComponent(rawGroup)}${pgParam}`}
              style={{ padding: "8px 18px", borderRadius: 8, background: PV.blue, color: "#fff", fontWeight: 600, fontSize: 14, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
            ><Download size={15} aria-hidden /> ดาวน์โหลด CSV</a>
          )}
        </div>
      </div>
    </Shell>
  )
}

const thStyle: React.CSSProperties = {
  padding: "10px 8px", textAlign: "center", fontWeight: 700, color: "#374151", background: "#F3F4F6",
  borderBottom: "1px solid #E5E7EB", whiteSpace: "nowrap",
}
// พื้นหลังใส่ไว้ทุกช่อง กันโหมดมืด (.dark table tr:hover) ทำแถวเป็นสีเข้มแต่ตัวหนังสือยังสีเข้ม
const tdBase: React.CSSProperties = {
  padding: "8px", textAlign: "center", borderBottom: "1px solid #F3F4F6", whiteSpace: "nowrap", background: PV.surface,
}
const tdNum: React.CSSProperties = { ...tdBase, padding: "8px 4px", fontSize: 12 }
const labelCell: React.CSSProperties = {
  ...tdBase, textAlign: "left", position: "sticky", left: 0, background: "#fff", fontWeight: 500,
}
const openTagStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: "#B45309" }

function MonthTh({ ym, open }: { ym: string; open: boolean }) {
  return (
    <th style={{ ...thStyle, padding: "8px 4px", minWidth: MONTH_W }}>
      {TH_MONTHS[monthIdx(ym)]}
      {open && <div style={openTagStyle}>ยังไม่ปิด</div>}
    </th>
  )
}

function GroupRows({ group, yearMonths, rowMap, openMonths }: { group: Group; yearMonths: string[]; rowMap: Map<string, MonthRow>; openMonths: Set<string> }) {
  return (
    <>
      {/* group header */}
      <tr style={{ background: "#EEF2FF" }}>
        <td style={{ ...labelCell, background: "#EEF2FF", fontWeight: 800, color: "#1E3A8A" }}>
          {group.key} · เป้า ฿{baht(group.target)}
        </td>
        {yearMonths.map((ym) => <td key={ym} style={{ ...tdBase, background: "#EEF2FF" }} />)}
      </tr>
      {/* คงเหลือ */}
      <tr>
        <td style={labelCell}>คงเหลือ (บาท)</td>
        {yearMonths.map((ym) => {
          const m = rowMap.get(ym)
          if (!m) return <td key={ym} style={tdNum}>–</td>
          const gs = GRADE_STYLE[m.grade]
          const open = openMonths.has(ym)
          return (
            <td
              key={ym}
              title={open ? "ยังไม่ปิดเดือน ตัวเลขยังเปลี่ยนได้" : undefined}
              style={{
                ...tdNum, background: gs.bg, color: gs.fg, fontWeight: 700, fontFamily: "'Fira Code', monospace",
                ...(open ? { outline: "1.5px dashed #B45309", outlineOffset: -3, fontStyle: "italic" } : {}),
              }}
            >{baht(m.balance)}</td>
          )
        })}
      </tr>
      {/* เกรด */}
      <tr>
        <td style={labelCell}>เกรด</td>
        {yearMonths.map((ym) => {
          const m = rowMap.get(ym)
          if (!m) return <td key={ym} style={tdNum}>–</td>
          const gs = GRADE_STYLE[m.grade]
          return (
            <td key={ym} style={{ ...tdNum, color: gs.fg, fontWeight: 700 }}>
              {m.grade}
              {openMonths.has(ym) && <div style={openTagStyle}>ชั่วคราว</div>}
            </td>
          )
        })}
      </tr>
    </>
  )
}

// บรรทัด MoM (เทียบเดือนก่อน) — ▲ เพิ่ม (แดง) / ▼ ลด (เขียว) เพราะยิ่งน้อยยิ่งดี
function MomLine({ m }: { m: number | null }) {
  if (m == null) return <div style={{ fontSize: 10, color: "#CBD5E1" }}>–</div>
  const up = m > 0.05, down = m < -0.05
  const color = up ? "#B91C1C" : down ? "#15803D" : "#94A3B8"
  return (
    <div style={{ fontSize: 10, fontWeight: 600, color }}>
      {up ? "▲" : down ? "▼" : "="}{Math.abs(m).toFixed(1)}%
    </div>
  )
}

function pillStyle(active: boolean, activeColor = PV.blue): React.CSSProperties {
  return {
    padding: "6px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
    border: `1px solid ${active ? activeColor : PV.border}`,
    background: active ? activeColor : PV.surface, color: active ? "#fff" : PV.ink,
  }
}


function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return <tr><td colSpan={colSpan} style={{ ...tdBase, padding: 20, color: PV.sub, whiteSpace: "normal" }}>{text}</td></tr>
}

function BreakdownSection({ bd, year, selected, openMonths, filterLabel }: { bd: BdData; year: number; selected: Set<string>; openMonths: Set<string>; filterLabel: string }) {
  const [gKey, setGKey] = useState<string>(bd.groups[0]?.key ?? "")
  const [metric, setMetric] = useState<BdMetric>("balance")

  const group = bd.groups.find((g) => g.key === gKey) ?? bd.groups[0]
  const months = useMemo(
    () => group.months.filter((m) => Number(m.slice(0, 4)) === year),
    [group, year]
  )

  const { rows, totals, totalsMom } = useMemo(() => {
    const val = (pg: BdGroup["productGroups"][number], ym: string) => pg.cells[ym]?.[metric] ?? 0
    const fullMonths = group.months // ทุกเดือน 2025+ (ใช้หา prev แม้ ม.ค. ของปีที่เลือก)
    const prevOf = (ym: string) => { const i = fullMonths.indexOf(ym); return i > 0 ? fullMonths[i - 1] : null }
    const mom = (cur: number, prev: number | null): number | null =>
      prev == null || prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100

    const pgs = group.productGroups.filter((pg) => selected.has(pg.name))
    const ranked = pgs
      .map((pg) => ({ pg, score: months.reduce((s, ym) => s + Math.abs(val(pg, ym)), 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
    const top = ranked.slice(0, TOP_N).map((x) => x.pg)
    const rest = ranked.slice(TOP_N).map((x) => x.pg)
    const sumRest = (ym: string) => rest.reduce((s, pg) => s + val(pg, ym), 0)

    type Row = { name: string; byMonth: Record<string, number>; momByMonth: Record<string, number | null> }
    const rows: Row[] = top.map((pg) => ({
      name: pg.name,
      byMonth: Object.fromEntries(months.map((ym) => [ym, val(pg, ym)])),
      momByMonth: Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(val(pg, ym), val(pg, p)) : null] })),
    }))
    if (rest.length)
      rows.push({
        name: `อื่นๆ (${rest.length} กลุ่ม)`,
        byMonth: Object.fromEntries(months.map((ym) => [ym, sumRest(ym)])),
        momByMonth: Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(sumRest(ym), sumRest(p)) : null] })),
      })
    const totalAt = (ym: string) => pgs.reduce((s, pg) => s + val(pg, ym), 0)
    const totals: Record<string, number> = Object.fromEntries(months.map((ym) => [ym, totalAt(ym)]))
    const totalsMom: Record<string, number | null> = Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(totalAt(ym), totalAt(p)) : null] }))
    return { rows, totals, totalsMom }
  }, [group, months, metric, selected])

  const metricLabel = BD_METRICS.find((m) => m.key === metric)!.label

  // export breakdown ปัจจุบัน (กลุ่มคลัง + metric + ปี) เป็น Excel — มีทั้งบาท + %
  const exportBd = () => {
    const header = ["กลุ่มสินค้า", ...months.flatMap((ym) => {
      const l = TH_MONTHS[monthIdx(ym)]
      return [`${l} (บาท)`, `${l} %`, `${l} MoM%`]
    })]
    const aoa: (string | number)[][] = [
      [`รายละเอียดตามกลุ่มสินค้า — ${metricLabel} — ${gKey}`],
      [`ปี ${beYear(year)} · ตัวเลข (บาท) + สัดส่วน % + MoM (เทียบเดือนก่อน) ต่อเดือน`],
      [`กรองกลุ่มสินค้า: ${filterLabel}`],
      [],
      header,
    ]
    for (const r of rows) {
      const line: (string | number)[] = [r.name]
      for (const ym of months) {
        const v = r.byMonth[ym] ?? 0
        const tot = totals[ym] || 0
        const m = r.momByMonth[ym]
        line.push(Math.round(v), Number((tot !== 0 ? (v / tot) * 100 : 0).toFixed(1)), m == null ? "" : Number(m.toFixed(1)))
      }
      aoa.push(line)
    }
    const totalLine: (string | number)[] = ["รวม"]
    for (const ym of months) { const m = totalsMom[ym]; totalLine.push(Math.round(totals[ym] || 0), 100, m == null ? "" : Number(m.toFixed(1))) }
    aoa.push(totalLine)
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!cols"] = [{ wch: 26 }, ...months.flatMap(() => [{ wch: 13 }, { wch: 7 }, { wch: 8 }])]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `${gKey} ${metricLabel}`.slice(0, 31))
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/octet-stream" }),
      `KPI_breakdown_${gKey.replace(/\./g, "")}_${metric}_${year}.xlsx`)
  }

  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <div>
          <h2 style={{ fontFamily: "'Red Hat Display', sans-serif", fontWeight: 800, fontSize: 19, color: PV.ink, margin: 0 }}>
            รายละเอียดตามกลุ่มสินค้า — {metricLabel}
          </h2>
          <div style={{ fontSize: 13, color: PV.sub, marginTop: 2 }}>ปี {beYear(year)} · บาท + สัดส่วน % + MoM (เทียบเดือนก่อน) ต่อเดือน</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {bd.groups.map((g) => (
            <button key={g.key} onClick={() => setGKey(g.key)} aria-pressed={g.key === gKey} style={pillStyle(g.key === gKey)}>{g.key}</button>
          ))}
          <span style={{ width: 1, height: 22, background: PV.border, margin: "0 2px" }} />
          {BD_METRICS.map((m) => (
            <button key={m.key} onClick={() => setMetric(m.key)} aria-pressed={m.key === metric} style={pillStyle(m.key === metric, "#16A34A")}>{m.label}</button>
          ))}
          <span style={{ width: 1, height: 22, background: PV.border, margin: "0 2px" }} />
          <button
            onClick={exportBd}
            disabled={rows.length === 0}
            style={{ ...pillStyle(false), background: "#16A34A", color: "#fff", border: "none", display: "inline-flex", alignItems: "center", gap: 5, opacity: rows.length === 0 ? 0.5 : 1, cursor: rows.length === 0 ? "not-allowed" : "pointer" }}
          ><Download size={14} aria-hidden /> Excel</button>
        </div>
      </div>

      <div style={{ overflowX: "auto", background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14 }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5, minWidth: 760 }}>
          <thead>
            <tr style={{ background: "#F3F4F6" }}>
              <th style={{ ...thStyle, textAlign: "left", position: "sticky", left: 0, background: "#F3F4F6", minWidth: 150 }}>กลุ่มสินค้า</th>
              {months.map((ym) => <MonthTh key={ym} ym={ym} open={openMonths.has(ym)} />)}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={months.length + 1} text={selected.size === 0 ? "ยังไม่ได้เลือกกลุ่มสินค้า" : `ไม่มีรายการของ ${gKey} ในปี ${beYear(year)}`} />
            ) : (
              <>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td style={{ ...labelCell, whiteSpace: "normal", maxWidth: 190 }}>{r.name}</td>
                    {months.map((ym) => {
                      const v = r.byMonth[ym] ?? 0
                      const tot = totals[ym] || 0
                      const pct = tot !== 0 ? (v / tot) * 100 : 0
                      return (
                        <td key={ym} style={tdNum}>
                          <div style={{ fontWeight: 600, fontFamily: "'Fira Code', monospace", color: isNeg(v) ? "#B91C1C" : PV.ink }}>{baht(v)}</div>
                          <div style={{ fontSize: 11, color: PV.sub }}>{pct.toFixed(1)}%</div>
                          <MomLine m={r.momByMonth[ym]} />
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr style={{ background: "#EEF2FF" }}>
                  <td style={{ ...labelCell, background: "#EEF2FF", fontWeight: 800, color: "#1E3A8A" }}>รวม</td>
                  {months.map((ym) => (
                    <td key={ym} style={{ ...tdNum, background: "#EEF2FF", fontWeight: 700, fontFamily: "'Fira Code', monospace", color: "#1E3A8A" }}>
                      <div>{baht(totals[ym] || 0)}</div>
                      <MomLine m={totalsMom[ym]} />
                    </td>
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

function ItemBreakdownSection({ data, year, selected, openMonths, filterLabel }: { data: ItemData; year: number; selected: Set<string> | null; openMonths: Set<string>; filterLabel: string }) {
  const [cKey, setCKey] = useState<string>(data.groups[0]?.key ?? "")
  const [gFilter, setGFilter] = useState<string>("")
  const group = data.groups.find((g) => g.key === cKey) ?? data.groups[0]
  const months = useMemo(() => group.months.filter((m) => Number(m.slice(0, 4)) === year), [group, year])
  // trim ชื่อกลุ่มให้ตรงกับชื่อใน breakdown (ที่ตัวกรองใช้)
  const inSel = useCallback((it: ItemGroup["items"][number]) => !selected || selected.has((it.group ?? "").trim() || "ไม่ระบุ"), [selected])
  const groupOptions = useMemo(
    () => [...new Set(group.items.filter(inSel).map((it) => (it.group ?? "").trim() || "ไม่ระบุ"))].sort(),
    [group, inSel]
  )
  // ถ้ากลุ่มที่เลือกใน dropdown ถูกเอาออกจากตัวกรองด้านบนแล้ว ให้ถือว่า "ทุกกลุ่ม" (ไม่ให้ตารางว่างเงียบ ๆ)
  const g = gFilter && groupOptions.includes(gFilter) ? gFilter : ""

  const { rows, totals, totalsMom, allFiltered } = useMemo(() => {
    const fullMonths = group.months
    const prevOf = (ym: string) => { const i = fullMonths.indexOf(ym); return i > 0 ? fullMonths[i - 1] : null }
    const mom = (cur: number, prev: number | null): number | null => (prev == null || prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100)
    const val = (it: ItemGroup["items"][number], ym: string) => it.cells[ym] ?? 0
    const filtered = group.items.filter((it) => inSel(it) && (!g || ((it.group ?? "").trim() || "ไม่ระบุ") === g))
    const lastYm = months[months.length - 1]
    const ranked = filtered
      .map((it) => ({ it, score: months.reduce((s, ym) => s + Math.abs(val(it, ym)), 0), last: lastYm ? val(it, lastYm) : 0 }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.last - a.last || b.score - a.score)
    const top = ranked.slice(0, TOP_ITEMS).map((x) => x.it)
    const rest = ranked.slice(TOP_ITEMS).map((x) => x.it)
    const sumRest = (ym: string) => rest.reduce((s, it) => s + val(it, ym), 0)

    type Row = { code: string; name: string; byMonth: Record<string, number>; momByMonth: Record<string, number | null> }
    const rows: Row[] = top.map((it) => ({
      code: it.code, name: it.name,
      byMonth: Object.fromEntries(months.map((ym) => [ym, val(it, ym)])),
      momByMonth: Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(val(it, ym), val(it, p)) : null] })),
    }))
    if (rest.length) rows.push({
      code: "อื่นๆ", name: `${rest.length} รายการ`,
      byMonth: Object.fromEntries(months.map((ym) => [ym, sumRest(ym)])),
      momByMonth: Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(sumRest(ym), sumRest(p)) : null] })),
    })
    const totalAt = (ym: string) => ranked.reduce((s, x) => s + val(x.it, ym), 0)
    const totals: Record<string, number> = Object.fromEntries(months.map((ym) => [ym, totalAt(ym)]))
    const totalsMom: Record<string, number | null> = Object.fromEntries(months.map((ym) => { const p = prevOf(ym); return [ym, p ? mom(totalAt(ym), totalAt(p)) : null] }))
    return { rows, totals, totalsMom, allFiltered: ranked.map((x) => x.it) }
  }, [group, months, inSel, g])

  const exportItems = () => {
    const header = ["รหัสสินค้า", "ชื่อสินค้า", "กลุ่ม", ...months.map((ym) => `${TH_MONTHS[monthIdx(ym)]} คงเหลือ`)]
    const aoa: (string | number)[][] = [
      [`คงเหลือรายรหัสสินค้า — ${cKey}`],
      [`ปี ${beYear(year)} · คงเหลือ (บาท) ต่อเดือน · เรียงมาก→น้อย`],
      [`กรองกลุ่มสินค้า: ${filterLabel}${g ? ` · เฉพาะกลุ่ม ${g}` : ""}`],
      [],
      header,
    ]
    for (const it of allFiltered) aoa.push([it.code, it.name, it.group, ...months.map((ym) => it.cells[ym] ?? 0)])
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!cols"] = [{ wch: 15 }, { wch: 34 }, { wch: 16 }, ...months.map(() => ({ wch: 12 }))]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `items ${cKey}`.slice(0, 31))
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/octet-stream" }), `KPI_items_${cKey.replace(/\./g, "")}_${year}.xlsx`)
  }

  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <div>
          <h2 style={{ fontFamily: "'Red Hat Display', sans-serif", fontWeight: 800, fontSize: 19, color: PV.ink, margin: 0 }}>รายละเอียดตามรหัสสินค้า (คงเหลือ)</h2>
          <div style={{ fontSize: 13, color: PV.sub, marginTop: 2 }}>ปี {beYear(year)} · Top {TOP_ITEMS} รหัสตามคงเหลือ + &quot;อื่นๆ&quot; · บาท + % + MoM · โหลด Excel ได้ครบทุกรหัส</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {data.groups.map((cg) => <button key={cg.key} onClick={() => { setCKey(cg.key); setGFilter("") }} aria-pressed={cg.key === cKey} style={pillStyle(cg.key === cKey)}>{cg.key}</button>)}
          <select
            aria-label="กรองตามกลุ่มสินค้า"
            value={g}
            onChange={(e) => setGFilter(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${g ? PV.blue : PV.border}`, background: g ? "#EFF6FF" : "#fff", fontSize: 13, fontWeight: 600, color: PV.ink, maxWidth: 200 }}
          >
            <option value="">ทุกกลุ่มสินค้า</option>
            {groupOptions.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <span style={{ width: 1, height: 22, background: PV.border, margin: "0 2px" }} />
          <button
            onClick={exportItems}
            disabled={allFiltered.length === 0}
            style={{ ...pillStyle(false), background: "#16A34A", color: "#fff", border: "none", display: "inline-flex", alignItems: "center", gap: 5, opacity: allFiltered.length === 0 ? 0.5 : 1, cursor: allFiltered.length === 0 ? "not-allowed" : "pointer" }}
          ><Download size={14} aria-hidden /> Excel (ครบ)</button>
        </div>
      </div>

      <div style={{ overflowX: "auto", background: PV.surface, border: `1px solid ${PV.border}`, borderRadius: 14 }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5, minWidth: 820 }}>
          <thead>
            <tr style={{ background: "#F3F4F6" }}>
              <th style={{ ...thStyle, textAlign: "left", position: "sticky", left: 0, background: "#F3F4F6", minWidth: 160 }}>รหัสสินค้า</th>
              {months.map((ym) => <MonthTh key={ym} ym={ym} open={openMonths.has(ym)} />)}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={months.length + 1} text={selected?.size === 0 ? "ยังไม่ได้เลือกกลุ่มสินค้า" : `ไม่มีรายการของ ${cKey} ในปี ${beYear(year)}`} />
            ) : (
              <>
                {rows.map((r) => (
                  <tr key={r.code}>
                    <td style={{ ...labelCell, maxWidth: 200 }}>
                      <div style={{ fontWeight: 600, fontFamily: "'Fira Code', monospace", color: PV.ink }}>{r.code}</div>
                      <div style={{ fontSize: 11, color: PV.sub, whiteSpace: "normal" }}>{r.name}</div>
                    </td>
                    {months.map((ym) => {
                      const v = r.byMonth[ym] ?? 0
                      const tot = totals[ym] || 0
                      const pct = tot !== 0 ? (v / tot) * 100 : 0
                      return (
                        <td key={ym} style={tdNum}>
                          <div style={{ fontWeight: 600, fontFamily: "'Fira Code', monospace", color: isNeg(v) ? "#B91C1C" : PV.ink }}>{baht(v)}</div>
                          <div style={{ fontSize: 11, color: PV.sub }}>{pct.toFixed(1)}%</div>
                          <MomLine m={r.momByMonth[ym]} />
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr style={{ background: "#EEF2FF" }}>
                  <td style={{ ...labelCell, background: "#EEF2FF", fontWeight: 800, color: "#1E3A8A" }}>รวม</td>
                  {months.map((ym) => (
                    <td key={ym} style={{ ...tdNum, background: "#EEF2FF", fontWeight: 700, fontFamily: "'Fira Code', monospace", color: "#1E3A8A" }}>
                      <div>{baht(totals[ym] || 0)}</div>
                      <MomLine m={totalsMom[ym]} />
                    </td>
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

function Shell({ children }: { children: React.ReactNode }) {
  // สีตัวหนังสือกำหนดเอง — หน้านี้พื้นสว่างเสมอ ไม่ให้รับ text-foreground (ขาว) จากโหมดมืด
  return (
    <div style={{ minHeight: "100vh", background: PV.bg, color: PV.ink, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1440, margin: "0 auto", padding: "28px 20px 60px" }}>{children}</div>
    </div>
  )
}
