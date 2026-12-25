"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LabelList, Cell,
} from "recharts"

type Row = {
  plate: string
  year: number
  cost: number
  months: number
  vehicle_type: string
  model_year: number | null
  ownership: string
  fleet_no: string
  brand: string
  warehouse: string
  is_trailer: boolean
}

const FALLBACK_CUR = 2026 // ใช้เมื่อ API ไม่ส่ง data_through และไม่มีข้อมูล
const MIN_TRUCK_MONTHS = 24 // กลุ่มที่เดือนรวมน้อยกว่านี้ ตัวเลขแกว่ง แสดงเป็นสีจาง
const DEFAULT_OWNERSHIP = ["รถมีนา", "รถขายแล้ว"]
const LOAD_ERROR = "โหลดข้อมูลค่าซ่อมไม่สำเร็จ ลองกดโหลดใหม่ ถ้ายังไม่ได้แจ้งทีม IT"

type Agg = { cost: number; months: number; trucks: number; perYear: number | null }
function agg(rows: Row[]): Agg {
  const cost = rows.reduce((s, r) => s + r.cost, 0)
  const months = rows.reduce((s, r) => s + r.months, 0)
  const trucks = new Set(rows.map((r) => r.plate)).size
  return { cost, months, trucks, perYear: months > 0 ? (cost / months) * 12 : null }
}
function groupBy<K>(rows: Row[], key: (r: Row) => K): Map<K, Row[]> {
  const m = new Map<K, Row[]>()
  for (const r of rows) {
    const k = key(r)
    const g = m.get(k)
    if (g) g.push(r); else m.set(k, [r])
  }
  return m
}
const baht = (v: number | null) => (v == null ? "–" : `฿${Math.round(v).toLocaleString()}`)
const roundOrNull = (v: number | null) => (v == null ? null : Math.round(v))
const shortK = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}K` : `${Math.round(v)}`)
const pct = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : ((a - b) / b) * 100)
function PctTag({ v }: { v: number | null }) {
  if (v == null) return <span className="text-gray-300">–</span>
  if (Math.abs(v) < 0.05) return <span className="tabular-nums font-medium text-gray-500">0.0%</span>
  const up = v > 0
  return (
    <span className={`tabular-nums font-medium ${up ? "text-red-600" : "text-emerald-600"}`}>
      {up ? "▲" : "▼"} {Math.abs(v).toFixed(1)}%
    </span>
  )
}

export default function TruckRepairCostPage() {
  const [data, setData] = useState<Row[]>([])
  const [through, setThrough] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [owners, setOwners] = useState<Set<string>>(new Set(DEFAULT_OWNERSHIP))
  const [types, setTypes] = useState<Set<string>>(new Set())
  const [noTrailer, setNoTrailer] = useState(false)

  const load = useCallback((signal?: AbortSignal) => {
    fetch("/api/truck-repair-cost", { cache: "no-store", signal })
      .then((r) => {
        const ct = r.headers.get("content-type") ?? ""
        if (!r.ok || !ct.includes("json")) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((j) => {
        if (!j?.success) throw new Error(j?.error || "success:false")
        setData(Array.isArray(j.data) ? j.data : [])
        setThrough(typeof j.data_through === "string" ? j.data_through : null)
      })
      .catch((e: unknown) => {
        if (signal?.aborted) return
        console.error("truck-repair-cost: load failed", e)
        const msg = e instanceof Error ? e.message : ""
        setError(msg.startsWith("HTTP ") ? `${LOAD_ERROR} (รหัส ${msg.slice(5)})` : LOAD_ERROR)
      })
      .finally(() => { if (!signal?.aborted) setLoading(false) })
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    load(ac.signal)
    return () => ac.abort()
  }, [load])

  const reload = () => { setLoading(true); setError(""); load() }

  // ปีปัจจุบันตามเดือนล่าสุดที่มีข้อมูล ฐานเทียบ = 3 ปีก่อนหน้า
  const cur = useMemo(() => {
    const y = Number(through?.slice(0, 4))
    if (Number.isInteger(y) && y > 2000) return y
    const mx = data.reduce((m, r) => Math.max(m, r.year), 0)
    return mx || FALLBACK_CUR
  }, [through, data])
  const baseYears = useMemo(() => [cur - 3, cur - 2, cur - 1], [cur])
  const baseLabel = `${baseYears[0]}–${baseYears[2]}`

  const allOwners = useMemo(() => {
    const m = new Map<string, number>()
    data.forEach((r) => m.set(r.ownership, (m.get(r.ownership) ?? 0) + r.cost))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
  }, [data])

  const base = useMemo(
    () => data.filter((r) => owners.has(r.ownership) && !(noTrailer && r.is_trailer)),
    [data, owners, noTrailer],
  )
  const allTypes = useMemo(() => {
    const m = new Map<string, number>()
    base.forEach((r) => m.set(r.vehicle_type, (m.get(r.vehicle_type) ?? 0) + r.cost))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
  }, [base])
  // ประเภทที่เลือกไว้แต่ไม่มีรถเหลือหลังกรองกรรมสิทธิ์/หาง ไม่นับเป็นตัวกรอง (ไม่งั้นหน้าว่างโดยไม่รู้สาเหตุ)
  const activeTypes = useMemo(() => allTypes.filter((t) => types.has(t)), [allTypes, types])
  const rows = useMemo(() => {
    if (!activeTypes.length) return base
    const s = new Set(activeTypes)
    return base.filter((r) => s.has(r.vehicle_type))
  }, [base, activeTypes])

  const byYear = useMemo(() => {
    const o: Record<number, Agg> = {}
    for (const y of [...baseYears, cur]) o[y] = agg(rows.filter((r) => r.year === y))
    return o
  }, [rows, baseYears, cur])
  const avg3 = useMemo(() => agg(rows.filter((r) => baseYears.includes(r.year))), [rows, baseYears])

  // แยกตามประเภทรถ
  const typeTable = useMemo(() => {
    return [...groupBy(rows, (r) => r.vehicle_type)]
      .map(([t, rs]) => {
        const y: Record<number, Agg> = {}
        for (const yy of [...baseYears, cur]) y[yy] = agg(rs.filter((r) => r.year === yy))
        const a3 = agg(rs.filter((r) => baseYears.includes(r.year)))
        return { type: t, y, a3, change: pct(y[cur].perYear, a3.perYear) }
      })
      .sort((a, b) => b.y[cur].cost - a.y[cur].cost)
  }, [rows, baseYears, cur])

  // แยกตามอายุรถ ณ ปีนั้น (เทียบรถอายุเท่ากัน)
  const ageChart = useMemo(() => {
    const bucket = (a: number) => (a <= 2 ? "0–2" : a <= 5 ? "3–5" : a <= 8 ? "6–8" : a <= 11 ? "9–11" : a <= 14 ? "12–14" : "15+")
    const order = ["0–2", "3–5", "6–8", "9–11", "12–14", "15+"]
    const groups = groupBy<string>(rows.filter((r) => r.model_year != null), (r) => bucket(r.year - (r.model_year as number)))
    return order.map((b) => {
      const rs = groups.get(b) ?? []
      const a3 = agg(rs.filter((r) => baseYears.includes(r.year)))
      const c = agg(rs.filter((r) => r.year === cur))
      // ไม่มีเดือนใช้งาน = null (ไม่วาดแท่ง) ไม่ใช่ ฿0
      return { age: `${b} ปี`, avg3: roundOrNull(a3.perYear), cur: roundOrNull(c.perYear), n3: a3.months, nc: c.months }
    })
  }, [rows, baseYears, cur])

  // รายคัน: ปีนี้แพงสุด เทียบค่าเฉลี่ย 3 ปีของคันเดียวกัน
  const topTrucks = useMemo(() => {
    const out = []
    for (const [p, rs] of groupBy(rows, (r) => r.plate)) {
      const cr = rs.filter((r) => r.year === cur)
      if (!cr.length) continue
      const c = agg(cr)
      if (c.months < 3) continue
      const a3 = agg(rs.filter((r) => baseYears.includes(r.year)))
      const r0 = rs[0]
      out.push({ plate: p, fleet_no: r0.fleet_no, type: r0.vehicle_type, model_year: r0.model_year, cur: c, a3, change: pct(c.perYear, a3.perYear) })
    }
    return out.sort((a, b) => (b.cur.perYear ?? 0) - (a.cur.perYear ?? 0)).slice(0, 20)
  }, [rows, baseYears, cur])

  const thLabel = through ? `${through.slice(5)}/${through.slice(0, 4)}` : "–"

  function exportExcel() {
    const wb = XLSX.utils.book_new()
    const t = typeTable.map((r) => ({
      ประเภทรถ: r.type,
      [`จำนวนคัน ${cur}`]: r.y[cur].trucks,
      ...Object.fromEntries(baseYears.map((y) => [`ต่อคันต่อปี ${y}`, roundOrNull(r.y[y].perYear)])),
      [`เฉลี่ย ${baseLabel}`]: roundOrNull(r.a3.perYear),
      [`ต่อคันต่อปี ${cur}`]: roundOrNull(r.y[cur].perYear),
      [`${cur} เทียบเฉลี่ย 3 ปี (%)`]: r.change == null ? null : Number(r.change.toFixed(1)),
      [`เดือนใช้งานรวม ${baseLabel}`]: r.a3.months,
      [`เดือนใช้งาน ${cur}`]: r.y[cur].months,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(t), "ตามประเภทรถ")
    const p = rows.map((r) => ({
      ทะเบียน: r.plate, เลขรถ: r.fleet_no, ประเภทรถ: r.vehicle_type, ปีรถ: r.model_year, กรรมสิทธิ์: r.ownership,
      ปี: r.year, ค่าซ่อม: Math.round(r.cost), เดือนใช้งาน: r.months, ต่อคันต่อปี: r.months ? Math.round((r.cost / r.months) * 12) : null,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(p), "รายคันรายปี")
    const f = [
      { หัวข้อ: "กรรมสิทธิ์รถ", ค่า: [...owners].join(", ") || "ไม่ได้เลือก" },
      { หัวข้อ: "ประเภทรถ", ค่า: activeTypes.join(", ") || "ทั้งหมด" },
      { หัวข้อ: "ไม่รวมหาง", ค่า: noTrailer ? "ใช่" : "ไม่" },
      { หัวข้อ: "ข้อมูลถึง", ค่า: thLabel },
      { หัวข้อ: "ส่งออกเมื่อ", ค่า: new Date().toLocaleString("th-TH") },
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(f), "ตัวกรอง")
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    const suffix = through ? `_ถึง${through}` : ""
    saveAs(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `ค่าซ่อมต่อคัน_${baseYears[0]}-${cur}${suffix}.xlsx`)
  }

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, k: string) => {
    const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); setter(n)
  }
  const isDefault =
    owners.size === DEFAULT_OWNERSHIP.length && DEFAULT_OWNERSHIP.every((o) => owners.has(o)) && !activeTypes.length && !noTrailer
  const resetFilters = () => { setOwners(new Set(DEFAULT_OWNERSHIP)); setTypes(new Set()); setNoTrailer(false) }
  const chg = pct(byYear[cur]?.perYear ?? null, avg3.perYear)
  const ready = !loading && !error

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ค่าซ่อมต่อคัน {baseLabel} เทียบ {cur}</h1>
          <p className="text-sm text-muted-foreground">ค่าซ่อมแซมเฉลี่ยต่อคันต่อปี แยกประเภทรถและอายุรถ</p>
        </div>
        <button type="button" onClick={exportExcel} disabled={!ready || !rows.length}
          className="rounded-lg border bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-40">
          ส่งออก Excel
        </button>
      </div>

      <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs leading-relaxed text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
        นับเฉพาะใบเบิกกลุ่มซ่อมแซม (ซ่อม · CM-งานซ่อม · ค่าซ่อมรถร่วม · อะไหล่/วัสดุสิ้นเปลือง) ไม่รวมยาง PM อุบัติเหตุ และน้ำมัน ·
        ต่อคันต่อปี = ค่าซ่อม ÷ เดือนที่รถใช้งาน × 12 ปี {cur} มีข้อมูลถึง {thLabel} จึงคิดเต็มปีด้วยวิธีเดียวกัน ·
        เดือนใช้งาน = ตั้งแต่ใบเบิกแรกถึงใบเบิกสุดท้ายของคันนั้น · ที่มา ATMS stockmovement + ทะเบียนรถ ATMS
      </div>

      {loading && <p className="text-sm text-gray-400" role="status">กำลังโหลด…</p>}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={reload}
            className="rounded-md border border-red-300 px-3 py-1 text-xs font-medium hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-red-800 dark:hover:bg-red-900/40">
            โหลดใหม่
          </button>
        </div>
      )}

      {/* ตัวกรอง */}
      {ready && data.length > 0 && (
        <div className="space-y-4 rounded-xl border bg-white p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span id="trc-owner-label" className="text-sm font-medium">กรรมสิทธิ์รถ</span>
              {!isDefault && (
                <button type="button" onClick={resetFilters} className="text-xs text-gray-500 underline hover:text-black dark:hover:text-white">
                  คืนค่าเริ่มต้น
                </button>
              )}
            </div>
            <div role="group" aria-labelledby="trc-owner-label" className="flex flex-wrap gap-2">
              {allOwners.map((o) => (
                <Chip key={o} on={owners.has(o)} onClick={() => toggle(owners, setOwners, o)}>{o}</Chip>
              ))}
            </div>
            <p className="text-xs text-gray-400">ค่าเริ่มต้นคือรถมีนา รวมคันที่ขายไปแล้ว เพราะปีก่อน ๆ ยังวิ่งอยู่</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span id="trc-type-label" className="text-sm font-medium">ประเภทรถ</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-gray-600">
                  <input type="checkbox" checked={noTrailer} onChange={(e) => setNoTrailer(e.target.checked)} /> ไม่รวมหาง
                </label>
                {activeTypes.length > 0 && (
                  <button type="button" onClick={() => setTypes(new Set())} className="text-xs text-gray-500 underline hover:text-black dark:hover:text-white">
                    ล้าง ({activeTypes.length})
                  </button>
                )}
              </div>
            </div>
            <div role="group" aria-labelledby="trc-type-label" className="flex flex-wrap gap-2">
              {allTypes.map((t) => (
                <Chip key={t} on={types.has(t)} onClick={() => toggle(new Set(activeTypes), setTypes, t)}>{t}</Chip>
              ))}
            </div>
          </div>
        </div>
      )}

      {ready && rows.length === 0 && (
        <div className="rounded-xl border bg-white px-5 py-10 text-center">
          <p className="text-sm text-gray-600">
            {data.length === 0 ? "ยังไม่มีข้อมูลค่าซ่อม ถ้าคิดว่าควรมีแล้ว แจ้งทีม IT" : "ไม่มีข้อมูลตามตัวกรองนี้ ลองเลือกกรรมสิทธิ์หรือประเภทรถเพิ่ม"}
          </p>
          {data.length > 0 && !isDefault && (
            <button type="button" onClick={resetFilters}
              className="mt-3 rounded-lg border px-3 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-white/5">
              คืนค่าเริ่มต้น
            </button>
          )}
        </div>
      )}

      {ready && rows.length > 0 && (
        <>
          {/* การ์ด */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {baseYears.map((y) => (
              <Card key={y} label={`ต่อคันต่อปี ${y}`} value={baht(byYear[y]?.perYear ?? null)}
                sub={`${byYear[y]?.trucks ?? 0} คัน · ${(byYear[y]?.months ?? 0).toLocaleString()} เดือนใช้งาน`} />
            ))}
            <Card label={`เฉลี่ย ${baseLabel}`} value={baht(avg3.perYear)} sub="รวม 3 ปี ถ่วงตามเดือนใช้งาน" strong />
            <Card label={`ปี ${cur} (ถึง ${thLabel})`} value={baht(byYear[cur]?.perYear ?? null)}
              sub={<>เทียบเฉลี่ย 3 ปี <PctTag v={chg} /></>} strong accent />
          </div>

          {/* อายุรถ */}
          <div className="space-y-3 rounded-xl border bg-white p-5">
            <div>
              <h2 className="text-base font-bold">ต่อคันต่อปี แยกตามอายุรถ</h2>
              <p className="text-xs text-gray-400">
                อายุ = ปีที่เกิดค่าซ่อม − ปีรถ เทียบรถอายุเท่ากันข้ามปี · แท่งเทา = เฉลี่ย {baseLabel} · แท่งน้ำเงิน = {cur} ·
                แท่งจาง = เดือนใช้งานไม่ถึง {MIN_TRUCK_MONTHS} เดือน ตัวเลขยังแกว่ง · ไม่มีแท่ง = ไม่มีรถอายุนั้น
              </p>
            </div>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ageChart} margin={{ top: 24, right: 16, bottom: 8, left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} vertical={false} />
                  <XAxis dataKey="age" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={(v) => shortK(Number(v))} tick={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", color: "var(--popover-foreground)", borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: "var(--popover-foreground)", fontWeight: 600 }}
                    formatter={(v, name, item) => {
                      const p = item?.payload as { n3?: number; nc?: number } | undefined
                      const n = item?.dataKey === "avg3" ? p?.n3 : p?.nc
                      if (v == null) return ["ไม่มีข้อมูล", name]
                      return [`฿${Number(v).toLocaleString()} · ${(n ?? 0).toLocaleString()} เดือนใช้งาน`, name]
                    }}
                  />
                  <Legend />
                  <Bar dataKey="avg3" name={`เฉลี่ย ${baseLabel}`} fill="#9ca3af" radius={[3, 3, 0, 0]}>
                    {ageChart.map((d) => <Cell key={d.age} fill={d.n3 < MIN_TRUCK_MONTHS ? "#d1d5db" : "#9ca3af"} />)}
                    <LabelList dataKey="avg3" position="top" fontSize={11} fill="currentColor"
                      formatter={(v) => (v == null ? "" : shortK(Number(v)))} />
                  </Bar>
                  <Bar dataKey="cur" name={`${cur}`} fill="#2563eb" radius={[3, 3, 0, 0]}>
                    {ageChart.map((d) => <Cell key={d.age} fill={d.nc < MIN_TRUCK_MONTHS ? "#93c5fd" : "#2563eb"} />)}
                    <LabelList dataKey="cur" position="top" fontSize={11} fill="currentColor"
                      formatter={(v) => (v == null ? "" : shortK(Number(v)))} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ตามประเภทรถ */}
          <div className="overflow-x-auto rounded-xl border bg-white">
            <div className="px-5 pt-4">
              <h2 className="text-base font-bold">ตามประเภทรถ</h2>
              <p className="text-xs text-gray-400">เรียงตามค่าซ่อมรวมปี {cur} · แถวจาง = เดือนใช้งานรวมไม่ถึง {MIN_TRUCK_MONTHS} เดือน ตัวเลขยังแกว่ง</p>
            </div>
            <table className="mt-3 w-full text-sm">
              <thead className="border-y bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-4 py-2 text-left">ประเภทรถ</th>
                  <th className="px-3 py-2 text-right">คัน {cur}</th>
                  {baseYears.map((y) => <th key={y} className="px-3 py-2 text-right">{y}</th>)}
                  <th className="px-3 py-2 text-right">เฉลี่ย 3 ปี</th>
                  <th className="px-3 py-2 text-right">{cur}</th>
                  <th className="px-4 py-2 text-right">เทียบเฉลี่ย</th>
                </tr>
              </thead>
              <tbody>
                {typeTable.map((r) => {
                  const thin = r.y[cur].months < MIN_TRUCK_MONTHS || r.a3.months < MIN_TRUCK_MONTHS
                  return (
                    <tr key={r.type} className={`border-b last:border-0 ${thin ? "text-gray-400" : ""}`}>
                      <td className="px-4 py-2">{r.type}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.y[cur].trucks || "–"}</td>
                      {baseYears.map((y) => <td key={y} className="px-3 py-2 text-right tabular-nums">{baht(r.y[y].perYear)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{baht(r.a3.perYear)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{baht(r.y[cur].perYear)}</td>
                      <td className="px-4 py-2 text-right">{thin ? <span>–</span> : <PctTag v={r.change} />}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* รายคัน */}
          <div className="overflow-x-auto rounded-xl border bg-white">
            <div className="px-5 pt-4">
              <h2 className="text-base font-bold">20 คันที่ค่าซ่อมปี {cur} สูงสุด</h2>
              <p className="text-xs text-gray-400">คิดต่อปีแล้ว เทียบกับค่าเฉลี่ย 3 ปีของคันเดียวกัน · เฉพาะคันที่ใช้งานปีนี้อย่างน้อย 3 เดือน</p>
            </div>
            {topTrucks.length === 0 ? (
              <p className="px-5 py-6 text-sm text-gray-400">ยังไม่มีคันที่ใช้งานปี {cur} ครบ 3 เดือนตามตัวกรองนี้</p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <thead className="border-y bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="px-4 py-2 text-left">ทะเบียน</th>
                    <th className="px-3 py-2 text-left">เลขรถ</th>
                    <th className="px-3 py-2 text-left">ประเภทรถ</th>
                    <th className="px-3 py-2 text-right">ปีรถ</th>
                    <th className="px-3 py-2 text-right">ค่าซ่อม {cur}</th>
                    <th className="px-3 py-2 text-right">ต่อปี {cur}</th>
                    <th className="px-3 py-2 text-right">เฉลี่ย 3 ปี</th>
                    <th className="px-4 py-2 text-right">เทียบ</th>
                  </tr>
                </thead>
                <tbody>
                  {topTrucks.map((t) => (
                    <tr key={t.plate} className="border-b last:border-0">
                      <td className="px-4 py-2">{t.plate}</td>
                      <td className="px-3 py-2 text-gray-500">{t.fleet_no || "–"}</td>
                      <td className="px-3 py-2">{t.type}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{t.model_year ?? "–"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{baht(t.cur.cost)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{baht(t.cur.perYear)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{baht(t.a3.perYear)}</td>
                      <td className="px-4 py-2 text-right"><PctTag v={t.change} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`rounded-full border px-3 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400"}`}>
      {children}
    </button>
  )
}

function Card({ label, value, sub, strong, accent }: { label: string; value: string; sub: React.ReactNode; strong?: boolean; accent?: boolean }) {
  // การ์ดเน้นใช้สีฟ้าของตัวเอง ไม่ใช้ text-gray-* เพราะ globals.css บังคับสีเทาใน dark mode (!important)
  return (
    <div className={`rounded-xl border px-4 py-3 ${accent ? "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40" : strong ? "bg-gray-50" : "bg-white"}`}>
      <p className={`text-xs ${accent ? "text-blue-900/70 dark:text-blue-200" : "text-gray-500"}`}>{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${accent ? "text-blue-700 dark:text-blue-300" : "text-gray-900"}`}>{value}</p>
      <p className={`mt-0.5 text-xs ${accent ? "text-blue-900/60 dark:text-blue-200/80" : "text-gray-400"}`}>{sub}</p>
    </div>
  )
}
