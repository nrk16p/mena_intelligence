"use client"

import Link from "next/link"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Download, Search } from "lucide-react"
import { EMPTY_FILTER, atmsCode, atmsMonth, truckListRows, deptKey, fmt, filterTrucks, groupBy, kpis, short, type Filter, type Note, type Scope, type Snapshot, type Truck } from "@/lib/loss-truck"
import { ATMS_CODES, ATMS_LABEL, clsMuted, clsPanel, monthLabel, notesByTruck } from "./helpers"
import { Detail } from "./Detail"
import { downloadXlsx } from "./excel"
import { Meeting } from "./Meeting"
import { AtmsChip, BarList, Chip, Ebit, EmptyBox, ErrorBox, Skeleton } from "./ui"

type Api = { data: Snapshot | null; months: string[]; me: string; isAdmin: boolean }
const sel = "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[13px] dark:border-white/10 dark:bg-[#14161f]"
/** "2026-12-01T20:54+07:00" → "1/12 20:54", "2026-11-28" → "28/11" */
const ddmmhm = (s?: string) => { const m = s?.match(/^\d{4}-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/); return m ? `${Number(m[2])}/${Number(m[1])}${m[3] ? ` ${m[3]}` : ""}` : "—" }

function Kpi({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`${clsPanel} px-4 py-3 ${warn ? "ring-1 ring-amber-300 dark:ring-amber-700/60" : ""}`}>
      <div className={`text-[12px] ${clsMuted}`}>{label}</div>
      <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{value}</div>
      {sub && <div className={`text-[12px] tabular-nums ${warn ? "font-medium text-amber-700 dark:text-amber-400" : clsMuted}`}>{sub}</div>}
    </div>
  )
}

const TruckRow = memo(function TruckRow({ t, picked, nNotes, onPick, am }: { t: Truck; picked: boolean; nNotes: number; onPick: (k: string, scroll: boolean) => void; am: string | null }) {
  const a = am ? atmsMonth(t, am) : null
  const c = atmsCode(t.atms.status)
  return (
    <tr tabIndex={0} aria-selected={picked} data-k={t.k} onClick={() => onPick(t.k, true)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(t.k, true) }
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault()
          const n = (e.key === "ArrowDown" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling) as HTMLElement | null
          if (n) { n.focus(); onPick(n.dataset.k!, false) }
        }
      }}
      className={`cursor-pointer border-t border-gray-100 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 dark:border-white/6 ${picked ? "bg-emerald-50 dark:bg-emerald-950/30" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}>
      <td className="whitespace-nowrap px-2 py-1.5"><b>{t.no}</b><span className={`ml-1.5 text-[12px] ${clsMuted}`}>{t.k}</span></td>
      <td className="px-2">{t.fleet}</td>
      <td className="whitespace-nowrap px-2">{t.atms.plant ?? t.plant}{t.atms.moved && <span className="ml-1"><Chip tone="amber" title={`GPM: ${t.plant}`}>ย้าย</Chip></span>}</td>
      <td className="px-2 text-right"><Ebit v={t.ebit} className="font-medium" /></td>
      <td className="px-2 text-right"><Ebit v={t.prev_ebit} /></td>
      <td className="px-2 text-right tabular-nums">{t.streak}</td>
      <td className="px-2 text-right tabular-nums">{t.loss_n}/{t.n_m}</td>
      <td className="max-w-[160px] truncate px-2" title={t.cause ?? ""}>{t.cause ?? "—"}</td>
      <td className="px-2 text-right tabular-nums">{fmt(t.rep.total)}</td>
      <td className="px-2"><AtmsChip code={c} title={t.atms.status ?? ""} /></td>
      <td className={`px-2 text-right tabular-nums ${a && a.share < 0.65 ? "font-semibold text-rose-600 dark:text-rose-400" : ""}`} title={a ? `วิ่ง ${a.work} จาก ${a.total} วันที่มีสถานะ` : "ATMS ไม่มีข้อมูลคันนี้"}>{a ? `${a.work}/${a.total}` : "—"}</td>
      <td className="whitespace-nowrap px-2">{nNotes > 0 ? <Chip tone="emerald">มติ {nNotes}</Chip> : t.streak >= 2 ? <Chip tone="amber">ยังไม่มีมติ</Chip> : <span className="text-gray-400">—</span>}</td>
    </tr>
  )
})

export default function LossMakingTruckPage() {
  const [month, setMonth] = useState<string | null>(null)
  const [months, setMonths] = useState<string[]>([])
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [state, setState] = useState<"loading" | "ok" | "error">("loading")
  const [error, setError] = useState(""); const [reload, setReload] = useState(0)
  const [notes, setNotes] = useState<Note[]>([]); const [notesErr, setNotesErr] = useState("")
  const [filter, setFilter] = useState<Filter>(EMPTY_FILTER)
  const [pickedK, setPickedK] = useState<string | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetch(`/api/loss-truck${month ? `?month=${month}` : ""}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok || !j?.success) throw new Error(j?.error || (r.status === 403 ? "ไม่มีสิทธิ์เปิดหน้านี้" : "โหลดข้อมูลไม่สำเร็จ")); return j as { success: true } & Api })
      .then((j) => { if (!alive) return; setMonths(j.months ?? []); setSnap(j.data); setPickedK(null); setError(""); setState("ok") })
      .catch((e: Error) => { if (alive) { setError(e.message); setState("error") } })
    return () => { alive = false }
  }, [month, reload])

  const snapMonth = snap?.month
  useEffect(() => {
    if (!snapMonth) return
    let alive = true
    fetch(`/api/loss-truck/notes?month=${snapMonth}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok || !j?.success) throw new Error(j?.error || "โหลดมติไม่สำเร็จ"); return j.data as Note[] })
      .then((d) => { if (alive) { setNotes(d); setNotesErr("") } }).catch((e: Error) => { if (alive) setNotesErr(e.message) })
    return () => { alive = false }
  }, [snapMonth])

  const trucks = useMemo(() => snap?.trucks ?? [], [snap])
  const K = useMemo(() => kpis(trucks), [trucks])
  /** latest ATMS month in the snapshot (can be after the GPM month), e.g. "2026-11" */
  const am = snap?.atms_months?.length ? snap.atms_months[snap.atms_months.length - 1].month : null
  const two = useMemo(() => trucks.filter((t) => t.streak >= 2), [trucks])
  const byDept = useMemo(() => groupBy(two, (t) => deptKey(t.dept)), [two])
  const byCause = useMemo(() => groupBy(two, (t) => t.cause ?? "ไม่ระบุ"), [two])
  const rows = useMemo(() => filterTrucks(trucks, filter), [trucks, filter])
  const nBy = useMemo(() => notesByTruck(notes), [notes])
  const noNote = useMemo(() => two.filter((t) => !nBy.has(t.k)).length, [two, nBy])
  const fleets = useMemo(() => [...new Set(trucks.map((t) => t.fleet))].sort(), [trucks])
  const nMonths = useMemo(() => Math.max(0, ...trucks.map((t) => t.n_m)), [trucks])
  const picked = useMemo(() => trucks.find((t) => t.k === pickedK) ?? null, [trucks, pickedK])
  const chart = useMemo(() => (snap?.fleet_month ?? []).map((f) => ({ th: f.th, n_loss: f.n_loss, ebit: Math.round(Math.abs(f.ebit_loss) / 1e4) / 100 })), [snap]) // ยอดที่เสียเป็นค่าบวก แกนขวาเรียง 0 → 5M จากล่างขึ้นบน

  const pick = useCallback((k: string, scroll: boolean) => {
    setPickedK(k)
    if (scroll) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50)
  }, [])
  const onCreated = useCallback((n: Note) => setNotes((a) => [...a, n]), [])
  const onStatus = useCallback((id: string, s: Note["status"]) => setNotes((a) => a.map((n) => (n._id === id ? { ...n, status: s } : n))), [])
  const onDeleted = useCallback((id: string) => setNotes((a) => a.filter((n) => n._id !== id)), [])
  const setF = (p: Partial<Filter>) => setFilter((f) => ({ ...f, ...p }))

  const headline = snap && two.length > 0
    ? `${snap.month_th} ขาดทุน ${K.n_loss} คัน ในนี้ ${K.n_two} คันขาดทุน 2 เดือนติด เสียไป ${short(Math.abs(K.ebit_two2))} บาท ส่วนใหญ่อยู่ที่${byDept[0]?.key ?? "—"}`
    : snap ? `${snap.month_th} ขาดทุน ${K.n_loss} คัน ไม่มีคันที่ขาดทุน 2 เดือนติด` : ""

  return (
    <div className="mx-auto max-w-[1376px] space-y-4 pb-16 tabular-nums">
      <header className="space-y-1.5">
        <nav aria-label="ตำแหน่ง" className={`text-[13px] ${clsMuted}`}><Link href="/" className="hover:text-gray-800 dark:hover:text-gray-200">หน้าแรก</Link> / ผู้บริหาร</nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">รถขาดทุน (Loss-Making Truck)</h1>
          <label className="flex items-center gap-2 text-[13px]"><span className={clsMuted}>เดือน</span>
            <select value={snap?.month ?? month ?? ""} onChange={(e) => { setState("loading"); setMonth(e.target.value) }} disabled={!months.length} className={sel}>
              {months.length === 0 && <option value="">—</option>}{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select></label>
        </div>
        {state === "ok" && snap && <p className="text-[16px] font-medium text-gray-800 dark:text-gray-100">{headline}</p>}
        {state === "ok" && snap && (
          <div className={`flex flex-wrap items-center gap-x-3 text-[12px] ${clsMuted}`}>
            <span>ข้อมูล ณ GPM ถึง {snap.month_th} · สถานะ ATMS {ddmmhm(snap.sources.atms_at)} · ใบเบิกซ่อมถึง {ddmmhm(snap.sources.wd_to)} · คาดการณ์แพล้นท์คลาดได้ราว 19%</span>
            <details className="inline"><summary className="inline cursor-pointer underline underline-offset-2">คำที่ใช้</summary>
              <span className="mt-1 block max-w-[720px] rounded-lg bg-gray-100 p-2.5 text-[12px] text-gray-700 dark:bg-white/6 dark:text-gray-300">
                EBIT = กำไรของรถคันนั้นหลังหักทุกอย่างรวมส่วนกลาง ติดลบคือขาดทุน · คันปกติ = ค่ากลางของรถบริษัทฟลีทเดียวกัน เดือนเดียวกัน ที่วิ่งได้ 20 วันขึ้นไป ใช้เป็นตัวเทียบ · ประมาณการ = ตัวเลขที่คิดจากงานย้อนหลัง ไม่ใช่ยอดจริง</span></details>
          </div>
        )}
      </header>

      {state === "error" && <ErrorBox msg={error} onRetry={() => { setState("loading"); setReload((n) => n + 1) }} />}
      {state === "loading" && (
        <div className="space-y-4"><div className="grid grid-cols-2 gap-3 lg:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div><Skeleton className="h-64" /><Skeleton className="h-96" /></div>
      )}
      {state === "ok" && !snap && <div className={`${clsPanel} p-6`}><EmptyBox>ยังไม่มีข้อมูลของเดือนนี้ ลองเลือกเดือนอื่น</EmptyBox></div>}

      {state === "ok" && snap && (
        <>
          <section aria-label="ภาพรวม" className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Kpi label="รถทั้งหมด" value={fmt(K.n)} sub="คัน" />
            <Kpi label={`ขาดทุน ${snap.month_th}`} value={fmt(K.n_loss)} sub={`เสีย ${short(Math.abs(K.ebit_loss))} บาท`} />
            <Kpi label="ขาดทุน 2 เดือนติด" value={fmt(K.n_two)} sub={`เดือนนี้ ${short(Math.abs(K.ebit_two))} บาท`} />
            <Kpi label="สองเดือนนี้เสียรวม" value={short(Math.abs(K.ebit_two2))} sub="กลุ่ม 2 เดือนติด" />
            <Kpi label={`ขาดทุนเรื้อรัง`} value={fmt(K.n_chronic)} sub={`ตั้งแต่ 5 จาก ${nMonths} เดือน`} />
            <Kpi label="ยังไม่มีมติ" value={fmt(noNote)} sub={`จาก ${K.n_two} คันที่ติด 2 เดือน`} warn={noNote > 0} />
          </section>

          <section aria-label="เสียไปเท่าไร ทำไมขาดทุน" className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className={`${clsPanel} p-4`}>
              <h2 className="text-[17px] font-semibold">เสียไปเท่าไร ตั้งแต่ต้นปี</h2><p className={`mb-2 text-[12px] ${clsMuted}`}>แท่ง = จำนวนคันขาดทุน · เส้น = EBIT ติดลบรวมของรถที่ขาดทุน (ล้านบาท)</p>
              <div className="h-56" role="img" aria-label={`จำนวนคันขาดทุนรายเดือน ${(snap.fleet_month).map((f) => `${f.th} ${f.n_loss}`).join(" ")}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                    <CartesianGrid vertical={false} stroke="#9ca3af" strokeOpacity={0.2} />
                    <XAxis dataKey="th" tick={{ fontSize: 12, fill: "#9ca3af" }} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="n" tick={{ fontSize: 12, fill: "#9ca3af" }} tickLine={false} axisLine={false} width={40} />
                    <YAxis yAxisId="e" orientation="right" domain={[0, (m: number) => Math.max(1, Math.ceil(m))]} allowDecimals={false} tickFormatter={(v) => `${v}M`} tick={{ fontSize: 12, fill: "#9ca3af" }} tickLine={false} axisLine={false} width={40} />
                    <Tooltip formatter={(v, n) => (n === "ebit" ? [`−${Number(v).toFixed(2)} ล้านบาท`, "EBIT รถที่ขาดทุน"] : [`${v} คัน`, "ขาดทุน"])} contentStyle={{ borderRadius: 10, fontSize: 13 }} />
                    <Bar yAxisId="n" dataKey="n_loss" name="n_loss" fill="#10b981" fillOpacity={0.75} radius={[4, 4, 0, 0]} />
                    <Line yAxisId="e" dataKey="ebit" name="ebit" stroke="#e11d48" strokeWidth={2} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className={`${clsPanel} p-4`}>
              <h2 className="text-[17px] font-semibold">ทำไมขาดทุน (กลุ่ม 2 เดือนติด)</h2><p className={`mb-2 text-[12px] ${clsMuted}`}>กดแผนกเพื่อกรองตารางด้านล่าง · ตัวเลข = EBIT {snap.month_th} (บาท) / จำนวนคัน</p>
              {byDept.length ? <BarList rows={byDept.map((g) => ({ key: g.key, value: g.ebit, sub: `${g.n} คัน` }))} color="bg-rose-500" picked={filter.dept} onPick={(k) => setF({ dept: filter.dept === k ? "" : k, scope: "two" })} /> : <EmptyBox>ไม่มีรถในกลุ่มนี้</EmptyBox>}
              {byCause.length > 0 && <>
                <h3 className="mb-1 mt-3 text-[13px] font-semibold">แยกตามสาเหตุ</h3>
                <BarList rows={byCause.slice(0, 6).map((g) => ({ key: g.key, value: g.ebit, sub: `${g.n} คัน` }))} color="bg-amber-500" />
              </>}
            </div>
          </section>

          <section aria-labelledby="tb-h" className={`${clsPanel} p-4`}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><h2 id="tb-h" className="text-[17px] font-semibold">รถรายคัน</h2><p className={`text-[12px] ${clsMuted}`}>{rows.length} คัน เรียงจากเสียมากสุด · กดแถวเพื่อดูรายละเอียดด้านล่าง</p></div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-label="ขอบเขต" className="inline-flex gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
                  {([["two", "ติด 2 เดือน"], ["loss", "ขาดทุนเดือนนี้"], ["all", "ทั้งหมด"]] as [Scope, string][]).map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={filter.scope === v} onClick={() => setF({ scope: v })}
                      className={`rounded-lg px-3 py-1 text-[13px] ${filter.scope === v ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{l}</button>
                  ))}
                </div>
                <select aria-label="แผนก" value={filter.dept} onChange={(e) => setF({ dept: e.target.value })} className={sel}><option value="">ทุกแผนก</option>{[...new Set(trucks.map((t) => deptKey(t.dept)))].sort().map((d) => <option key={d}>{d}</option>)}</select>
                <select aria-label="ฟลีท" value={filter.fleet} onChange={(e) => setF({ fleet: e.target.value })} className={sel}><option value="">ทุกฟลีท</option>{fleets.map((d) => <option key={d}>{d}</option>)}</select>
                <select aria-label="สถานะ ATMS" value={filter.atms} onChange={(e) => setF({ atms: e.target.value })} className={sel}><option value="">ทุกสถานะ</option>{ATMS_CODES.map((c) => <option key={c} value={c}>{c} {ATMS_LABEL[c]}</option>)}</select>
                <label className="relative"><span className="sr-only">ค้นหา</span><Search className="pointer-events-none absolute left-2 top-2 size-4 text-gray-400" aria-hidden />
                  <input value={filter.q} onChange={(e) => setF({ q: e.target.value })} placeholder="เบอร์ / ทะเบียน / แพล้นท์" className={`${sel} w-[200px] pl-8`} /></label>
                {JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER) && <button type="button" onClick={() => setFilter(EMPTY_FILTER)} className="text-[13px] text-emerald-700 underline underline-offset-2 dark:text-emerald-400">ล้างตัวกรอง</button>}
                <button type="button" disabled={!rows.length} title="ดาวน์โหลดรายชื่อรถตามตัวกรองตอนนี้"
                  onClick={() => {
                    const amTh = am ? monthLabel(am) : ""
                    const scopeTh = { two: "ติด 2 เดือน", loss: `ขาดทุน ${snap.month_th}`, all: "ทุกคัน" }[filter.scope]
                    const what = [scopeTh, filter.dept, filter.fleet, filter.atms && `ATMS ${filter.atms}`, filter.q.trim() && `ค้นหา ${filter.q.trim()}`].filter(Boolean).join(" ")
                    const counts = new Map([...nBy.entries()].map(([k, v]) => [k, v.length]))
                    downloadXlsx(`รถรายคัน ${what} ${snap.month_th}.xlsx`.replace(/[\\/:*?"<>|]/g, " "), [{ name: "รถรายคัน", rows: truckListRows(rows, snap, am, amTh, counts) }])
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[13px] font-medium text-emerald-800 disabled:opacity-40 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <Download className="size-4" aria-hidden /> Excel ({rows.length} คัน)
                </button>
              </div>
            </div>
            {notesErr && <div className="mt-2"><ErrorBox msg={notesErr} /></div>}
            <div className="mt-3 max-h-[440px] overflow-auto rounded-xl border border-gray-100 dark:border-white/6">
              <table className="w-full min-w-[1080px] border-collapse">
                <thead className={`sticky top-0 z-10 bg-gray-50 text-[12px] dark:bg-[#14161f] ${clsMuted}`}>
                  <tr>{[["เบอร์", "l"], ["ฟลีท", "l"], ["แพล้นท์ตอนนี้", "l"], [snap.month_th, "r"], [snap.prev_th, "r"], ["ติดกัน (เดือน)", "r"], ["ขาดทุน x/N", "r"], ["สาเหตุ", "l"], ["ค่าซ่อม 3 ปี", "r"], ["ATMS ตอนนี้", "l"], [am ? `วิ่ง ${monthLabel(am)}` : "วิ่ง", "r"], ["มติ", "l"]].map(([h, a]) => <th key={h} scope="col" className={`px-2 py-2 font-medium ${a === "r" ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
                </thead>
                <tbody>{rows.map((t) => <TruckRow key={t.k} t={t} picked={t.k === pickedK} nNotes={nBy.get(t.k)?.length ?? 0} onPick={pick} am={am} />)}</tbody>
              </table>
              {rows.length === 0 && <div className="p-4"><EmptyBox>ไม่มีรถตามตัวกรองนี้</EmptyBox></div>}
            </div>
          </section>

          <div ref={detailRef} className="scroll-mt-4">
            {picked ? <Detail snap={snap} truck={picked} list={rows} onNav={(k) => pick(k, false)} notes={nBy.get(picked.k) ?? []} onCreated={onCreated} onStatus={onStatus} onDeleted={onDeleted} />
              : <div className={`${clsPanel} p-4`}><EmptyBox>เลือกรถจากตารางเพื่อดูว่าทำไมขาดทุน และบันทึกมติ</EmptyBox></div>}
          </div>

          <Meeting snap={snap} notes={notes} onStatus={onStatus} onDeleted={onDeleted} />

          {snap.insights.length > 0 && (
            <section aria-labelledby="in-h" className={`${clsPanel} p-4`}>
              <h2 id="in-h" className="text-[17px] font-semibold">ข้อเสนอจาก Agent</h2><p className={`mb-3 text-[12px] ${clsMuted}`}>{snap.insights.length} Agent · กดเพื่อเปิดอ่าน</p>
              <div className="space-y-2">
                {snap.insights.map((i) => (
                  <details key={i.id} className="rounded-xl border border-gray-200 dark:border-white/10">
                    <summary className="cursor-pointer select-none px-3 py-2 text-[14px] font-medium">{i.agent} · {i.title} <span className={`text-[12px] font-normal ${clsMuted}`}>{i.n_items} ข้อเสนอ</span></summary>
                    <div className="space-y-2 px-3 pb-3 text-[13px]">
                      <ul className="list-disc space-y-1 pl-5">{i.insights.map((b, n) => <li key={n}>{b}</li>)}</ul>
                      {i.meeting_flow && i.meeting_flow.length > 0 && <div><h3 className="mb-1 font-semibold">ลำดับคุยในประชุม</h3><ol className="list-decimal space-y-0.5 pl-5">{i.meeting_flow.map((b, n) => <li key={n}>{b}</li>)}</ol></div>}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
