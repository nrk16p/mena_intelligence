"use client"

import Link from "next/link"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Download, Search } from "lucide-react"
import { EMPTY_FILTER, atmsCode, atmsMonth, truckListRows, decidedKeys, deptKey, fmt, filterTrucks, groupBy, isChronic, kpis, type Filter, type Note, type Scope, type Snapshot, type Truck } from "@/lib/loss-truck"
import { ATMS_CODES, ATMS_LABEL, PLANT_ERR, clsMuted, clsPanel, monthLabel, notesByTruck } from "./helpers"
import { Detail } from "./Detail"
import { downloadXlsx } from "./excel"
import { Meeting } from "./Meeting"
import { DeptBox, Headline, Kpis, TrendCharts } from "./Overview"
import { Ops } from "./Ops"
import { AtmsChip, Chip, Ebit, EmptyBox, ErrorBox, FilterChip, Skeleton, Tag } from "./ui"

type Api = { data: Snapshot | null; months: string[]; me: string; isAdmin: boolean }
const sel = "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[13px] dark:border-white/10 dark:bg-[#14161f]"
/** "2026-12-01T20:54+07:00" → "1/12 20:54", "2026-11-28" → "28/11" */
const ddmmhm = (s?: string) => { const m = s?.match(/^\d{4}-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/); return m ? `${Number(m[2])}/${Number(m[1])}${m[3] ? ` ${m[3]}` : ""}` : "—" }

const TruckRow = memo(function TruckRow({ t, picked, nNotes, done, notesReady, onPick, am }: { t: Truck; picked: boolean; nNotes: number; done: boolean; notesReady: boolean; onPick: (k: string, scroll: boolean) => void; am: string | null }) {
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
      <td className="whitespace-nowrap px-2 text-right tabular-nums" title={`ขาดทุนติดกัน ${t.streak} เดือน · ขาดทุน ${t.loss_n} จาก ${t.n_m} เดือนที่มีข้อมูล`}>{t.streak} <span className={clsMuted}>· {t.loss_n}/{t.n_m}</span></td>
      <td className="max-w-[140px] truncate px-2" title={t.cause ?? ""}>{t.cause ?? "—"}</td>
      <td className="hidden px-2 text-right tabular-nums 2xl:table-cell">{fmt(t.rep.total)}</td>
      <td className="px-2"><AtmsChip code={c} title={t.atms.status ?? ""} /></td>
      <td className={`px-2 text-right tabular-nums ${a && a.share < 0.65 ? "font-semibold text-rose-600 dark:text-rose-400" : ""}`} title={a ? `วิ่ง ${a.work} จาก ${a.total} วันที่มีสถานะ` : "ATMS ไม่มีข้อมูลคันนี้"}>{a ? `${a.work}/${a.total}` : "—"}</td>
      <td className="whitespace-nowrap px-2">{!notesReady ? <span className="text-gray-400" title="ยังโหลดมติไม่ได้">…</span> : done ? <Chip tone="emerald">มติ {nNotes}</Chip> : nNotes > 0 ? <Chip tone="amber" title="มีมติแต่ยังไม่มีวันเสร็จ">มติไม่ครบ</Chip> : t.streak >= 2 ? <Chip tone="amber">ยังไม่มีมติ</Chip> : <span className="text-gray-400">—</span>}</td>
    </tr>
  )
})

export default function LossMakingTruckPage() {
  const [month, setMonth] = useState<string | null>(null)
  const [months, setMonths] = useState<string[]>([])
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [state, setState] = useState<"loading" | "ok" | "error">("loading")
  const [error, setError] = useState(""); const [reload, setReload] = useState(0)
  // notes are kept with the month they belong to, so another month's (or a failed load's) decisions never show
  const [nr, setNr] = useState<{ m: string; list: Note[]; err: string }>({ m: "", list: [], err: "" }); const [notesReload, setNotesReload] = useState(0)
  const [filter, setFilter] = useState<Filter>(EMPTY_FILTER)
  const [pickedK, setPickedK] = useState<string | null>(null)
  const [undec, setUndec] = useState(false); const [chronic, setChronic] = useState(false)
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
      .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok || !j?.success) throw new Error(j?.error || "โหลดมติไม่สำเร็จ ลองใหม่อีกครั้ง"); return j.data as Note[] })
      .then((d) => { if (alive) setNr({ m: snapMonth, list: d, err: "" }) }).catch((e: Error) => { if (alive) setNr({ m: snapMonth, list: [], err: e.message }) })
    return () => { alive = false }
  }, [snapMonth, notesReload])
  const notesState: "loading" | "error" | "ok" = !snapMonth || nr.m !== snapMonth ? "loading" : nr.err ? "error" : "ok"
  const notesErr = notesState === "error" ? nr.err : ""
  const notesList = nr.list; const notesOk = notesState === "ok"
  const notes = useMemo(() => (notesOk ? notesList : []), [notesOk, notesList])
  const retryNotes = useCallback(() => { setNr((r) => ({ ...r, m: "" })); setNotesReload((n) => n + 1) }, [])

  const trucks = useMemo(() => snap?.trucks ?? [], [snap])
  const K = useMemo(() => kpis(trucks), [trucks])
  /** latest ATMS month in the snapshot (can be after the GPM month), e.g. "2026-11" */
  const am = snap?.atms_months?.length ? snap.atms_months[snap.atms_months.length - 1].month : null
  const two = useMemo(() => trucks.filter((t) => t.streak >= 2), [trucks])
  const byDept = useMemo(() => groupBy(two, (t) => deptKey(t.dept)), [two])
  const nBy = useMemo(() => notesByTruck(notes), [notes])
  const decided = useMemo(() => decidedKeys(notes), [notes])
  const nUndecided = useMemo(() => two.filter((t) => !decided.has(t.k)).length, [two, decided])
  // the button counts what the table will show when it is pressed (it switches the scope to ขาดทุนเดือนนี้)
  const nChronic = useMemo(() => filterTrucks(trucks, { ...filter, scope: "loss" }).filter(isChronic).length, [trucks, filter])
  const rows = useMemo(() => {
    let r = filterTrucks(trucks, undec ? { ...filter, scope: "two" } : filter)
    if (undec) r = r.filter((t) => !decided.has(t.k))
    if (chronic) r = r.filter(isChronic)
    return r
  }, [trucks, filter, undec, chronic, decided])
  const fleets = useMemo(() => [...new Set(trucks.map((t) => t.fleet))].sort(), [trucks])
  const picked = useMemo(() => trucks.find((t) => t.k === pickedK) ?? null, [trucks, pickedK])

  const pick = useCallback((k: string, scroll: boolean) => {
    setPickedK(k)
    // focus the slide too, so ← → work right after clicking a row
    if (scroll) setTimeout(() => { const el = detailRef.current; el?.scrollIntoView({ behavior: "smooth", block: "start" }); el?.querySelector<HTMLElement>("[role=region]")?.focus({ preventScroll: true }) }, 50)
  }, [])
  const onCreated = useCallback((n: Note) => setNr((r) => ({ ...r, list: [...r.list, n] })), [])
  const onStatus = useCallback((id: string, s: Note["status"]) => setNr((r) => ({ ...r, list: r.list.map((n) => (n._id === id ? { ...n, status: s } : n)) })), [])
  const onDeleted = useCallback((id: string) => setNr((r) => ({ ...r, list: r.list.filter((n) => n._id !== id) })), [])
  const setF = (p: Partial<Filter>) => setFilter((f) => ({ ...f, ...p }))
  const goTo = useCallback((id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), [])
  const pickDept = (d: string) => { setF({ dept: filter.dept === d ? "" : d, scope: "two" }); setUndec(false); setChronic(false); setTimeout(() => goTo("trucks"), 50) }
  const showUndecided = () => { setUndec(true); setFilter({ ...EMPTY_FILTER, scope: "two" }); setChronic(false); setTimeout(() => goTo("trucks"), 50) }
  const dirty = JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER) || undec || chronic
  const clearAll = () => { setFilter(EMPTY_FILTER); setUndec(false); setChronic(false) }

  return (
    <div className="mx-auto max-w-[1376px] space-y-4 pb-16 tabular-nums">
      <header className="space-y-1.5">
        <nav aria-label="ตำแหน่ง" className={`text-[13px] ${clsMuted}`}><Link href="/" className="hover:text-gray-800 dark:hover:text-gray-200">หน้าแรก</Link> / ผู้บริหาร</nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">รถขาดทุน (Loss-Making Truck)</h1>
          <label className="flex items-center gap-2 text-[13px]"><span className={clsMuted}>เดือน</span>
            {/* bound to the month asked for (not the one on screen) and always refetches, so re-picking a month that failed loads again */}
            <select value={month ?? snap?.month ?? ""} onChange={(e) => { setState("loading"); setMonth(e.target.value); setReload((n) => n + 1) }} disabled={!months.length} className={sel}>
              {months.length === 0 && <option value="">—</option>}{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select></label>
        </div>
        {state === "ok" && snap && <Headline snap={snap} K={K} byDept={byDept} />}
        {state === "ok" && snap && (
          <div className={`flex flex-wrap items-center gap-x-3 text-[12px] ${clsMuted}`}>
            <span>รถบริษัท {fmt(K.n)} คัน · GPM ถึง {snap.month_th} · สถานะ ATMS {ddmmhm(snap.sources.atms_at)} · ใบเบิกซ่อมถึง {ddmmhm(snap.sources.wd_to)} · EBIT = GPM − ส่วนกลางที่ปันมา · คาดการณ์แพล้นท์คลาดได้ราว {PLANT_ERR}%</span>
            <details className="inline"><summary className="inline cursor-pointer underline underline-offset-2">คำที่ใช้</summary>
              <span className="mt-1 block max-w-[720px] rounded-lg bg-gray-100 p-2.5 text-[12px] text-gray-700 dark:bg-white/6 dark:text-gray-300">
                EBIT = กำไรของรถคันนั้นหลังหักทุกอย่างรวมส่วนกลาง ติดลบคือขาดทุน · คันปกติ = ค่ากลางของรถบริษัทฟลีทเดียวกัน เดือนเดียวกัน ที่วิ่งได้ 20 วันขึ้นไป · จริง = GPM ปิดเดือนแล้ว · ประมาณการ = คิดจากงานย้อนหลัง ยังไม่ปิดเดือน · สะสม 3 ปี = ค่าซ่อมรวมตั้งแต่ปี 67</span></details>
          </div>
        )}
      </header>

      {state === "ok" && snap && (
        <nav aria-label="ไปยังส่วนต่าง ๆ" className="sticky top-0 z-30 -mx-1 flex gap-1 rounded-xl border border-gray-200 bg-white/90 px-2 py-1.5 backdrop-blur dark:border-white/8 dark:bg-[#0d0f18]/90">
          {([["overview", "ภาพรวม"], ["trucks", "รายคัน"], ["meeting", "มติ"]] as const).map(([id, l]) => (
            <button key={id} type="button" onClick={() => goTo(id)} className="rounded-lg px-3 py-1 text-[13px] font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-emerald-500 dark:text-gray-300 dark:hover:bg-white/8">{l}</button>
          ))}
        </nav>
      )}

      {state === "error" && <ErrorBox msg={error} onRetry={() => { setState("loading"); setReload((n) => n + 1) }} />}
      {state === "loading" && (
        <div className="space-y-4"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-64" /><Skeleton className="h-96" /></div>
      )}
      {state === "ok" && !snap && <div className={`${clsPanel} p-6`}><EmptyBox>ยังไม่มีข้อมูลของเดือนนี้ ลองเลือกเดือนอื่น</EmptyBox></div>}

      {state === "ok" && snap && (
        <>
          <div id="overview" className="scroll-mt-14 space-y-4">
            <Kpis snap={snap} K={K} nUndecided={notesOk ? nUndecided : null} onMeeting={() => goTo("meeting")} />
            <section aria-label="แนวโน้มและแผนกต้นเหตุ" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <TrendCharts snap={snap} />
              <DeptBox snap={snap} two={two} decided={decided} picked={filter.dept} onPick={pickDept} />
            </section>
          </div>

          <Ops snap={snap} trucks={trucks} am={am} onPick={(k) => pick(k, true)} />

          <section id="trucks" aria-labelledby="tb-h" className={`${clsPanel} scroll-mt-14 p-4`}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2"><h2 id="tb-h" className="text-[17px] font-semibold">รถรายคัน</h2>
                  {filter.dept && <FilterChip label={`กรอง: ${filter.dept}`} onClear={() => setF({ dept: "" })} />}
                  {chronic && <FilterChip label="กรอง: ขาดทุนต่อเนื่อง" onClear={() => setChronic(false)} />}
                </div>
                <p className={`text-[12px] ${clsMuted}`}>{rows.length} คัน เรียงจากเสียมากสุด · กดแถวเพื่อดูรายละเอียดด้านล่าง</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-label="ขอบเขต" className="inline-flex gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
                  {([["two", "ติด 2 เดือน"], ["loss", "ขาดทุนเดือนนี้"], ["all", "ทั้งหมด"], ["undec", `ยังไม่มีมติ ${notesOk ? nUndecided : "…"}`]] as [Scope | "undec", string][]).map(([v, l]) => {
                    const on = v === "undec" ? undec : !undec && filter.scope === v
                    return (
                      <button key={v} type="button" role="radio" aria-checked={on} onClick={() => { if (v === "two" || v === "undec") setChronic(false); if (v === "undec") { setUndec(true); setF({ scope: "two" }) } else { setUndec(false); setF({ scope: v }) } }}
                        className={`rounded-lg px-3 py-1 text-[13px] ${on ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{l}</button>
                    )
                  })}
                </div>
                <button type="button" aria-pressed={chronic} onClick={() => { if (!chronic && (undec || filter.scope === "two")) { setUndec(false); setF({ scope: "loss" }) } setChronic(!chronic) }} title="ขาดทุนเดือนนี้ และขาดทุนรวม 5 เดือนขึ้นไปจากทุกเดือนที่มีข้อมูล ไม่จำเป็นต้องติดกัน"
                  className={`rounded-lg border px-2.5 py-1.5 text-[13px] ${chronic ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-emerald-300" : "border-gray-200 text-gray-600 dark:border-white/10 dark:text-gray-300"}`}>ขาดทุนต่อเนื่อง {nChronic}</button>
                <select aria-label="แผนก" value={filter.dept} onChange={(e) => setF({ dept: e.target.value })} className={sel}><option value="">ทุกแผนก</option>{[...new Set(trucks.map((t) => deptKey(t.dept)))].sort().map((d) => <option key={d}>{d}</option>)}</select>
                <select aria-label="ฟลีท" value={filter.fleet} onChange={(e) => setF({ fleet: e.target.value })} className={sel}><option value="">ทุกฟลีท</option>{fleets.map((d) => <option key={d}>{d}</option>)}</select>
                <select aria-label="สถานะ ATMS" value={filter.atms} onChange={(e) => setF({ atms: e.target.value })} className={sel}><option value="">ทุกสถานะ</option>{ATMS_CODES.map((c) => <option key={c} value={c}>{c} {ATMS_LABEL[c]}</option>)}</select>
                <label className="relative"><span className="sr-only">ค้นหา</span><Search className="pointer-events-none absolute left-2 top-2 size-4 text-gray-400" aria-hidden />
                  <input value={filter.q} onChange={(e) => setF({ q: e.target.value })} placeholder="เบอร์ / ทะเบียน / แพล้นท์" className={`${sel} w-[200px] pl-8`} /></label>
                {dirty && <button type="button" onClick={clearAll} className="text-[13px] text-emerald-700 underline underline-offset-2 dark:text-emerald-400">ล้างตัวกรอง</button>}
                <button type="button" disabled={!rows.length} title="ดาวน์โหลดรายชื่อรถตามตัวกรองตอนนี้"
                  onClick={() => {
                    const amTh = am ? monthLabel(am) : ""
                    const scopeTh = undec ? "ยังไม่มีมติ" : { two: "ติด 2 เดือน", loss: `ขาดทุน ${snap.month_th}`, all: "ทุกคัน" }[filter.scope]
                    const what = [scopeTh, chronic && "ขาดทุนต่อเนื่อง", filter.dept, filter.fleet, filter.atms && `ATMS ${filter.atms}`, filter.q.trim() && `ค้นหา ${filter.q.trim()}`].filter(Boolean).join(" ")
                    const counts = new Map([...nBy.entries()].map(([k, v]) => [k, v.length]))
                    downloadXlsx(`รถรายคัน ${what} ${snap.month_th}.xlsx`.replace(/[\\/:*?"<>|]/g, " "), [{ name: "รถรายคัน", rows: truckListRows(rows, snap, am, amTh, counts) }])
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[13px] font-medium text-emerald-800 disabled:opacity-40 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <Download className="size-4" aria-hidden /> Excel รายชื่อรถ ({rows.length} คัน)
                </button>
              </div>
            </div>
            {notesErr && <div className="mt-2"><ErrorBox msg={`โหลดมติไม่ได้ ช่องมติยังว่างไว้ก่อน · ${notesErr}`} onRetry={retryNotes} /></div>}
            <div className="mt-3 max-h-[440px] overflow-auto rounded-xl border border-gray-100 dark:border-white/6">
              <table className="w-full min-w-[900px] border-collapse">
                <thead className={`sticky top-0 z-10 bg-gray-50 text-[12px] dark:bg-[#14161f] ${clsMuted}`}>
                  <tr>{([["เบอร์", "l"], ["ฟลีท", "l"], ["แพล้นท์ตอนนี้", "l"], [<>EBIT {snap.month_th}<Tag kind="actual" /></>, "r"], [<>{snap.prev_th}<Tag kind="actual" /></>, "r"], [<span key="streak" title="ขาดทุนติดกัน (เดือน) · ขาดทุน x จาก N เดือน">ติดกัน · x/N</span>, "r"], ["สาเหตุ", "l"], [<>ค่าซ่อม<Tag kind="cum" /></>, "r2xl"], ["ATMS ตอนนี้", "l"], [am ? `วิ่ง ${monthLabel(am)}` : "วิ่ง", "r"], ["มติ", "l"]] as [React.ReactNode, string][]).map(([h, a], i) => <th key={i} scope="col" className={`px-2 py-2 font-medium ${a === "l" ? "text-left" : "text-right"} ${a === "r2xl" ? "hidden 2xl:table-cell" : ""}`}>{h}</th>)}</tr>
                </thead>
                <tbody>{rows.map((t) => <TruckRow key={t.k} t={t} picked={t.k === pickedK} nNotes={nBy.get(t.k)?.length ?? 0} done={decided.has(t.k)} notesReady={notesOk} onPick={pick} am={am} />)}</tbody>
              </table>
              {rows.length === 0 && <div className="p-4"><EmptyBox>ไม่มีรถตามตัวกรองนี้</EmptyBox></div>}
            </div>
          </section>

          <div ref={detailRef} className="scroll-mt-14">
            {picked ? <Detail snap={snap} truck={picked} list={rows} onNav={(k) => pick(k, false)} notes={nBy.get(picked.k) ?? []} notesState={notesState} onCreated={onCreated} onStatus={onStatus} onDeleted={onDeleted} />
              : <div className={`${clsPanel} p-4`}><EmptyBox>เลือกรถจากตารางเพื่อดูว่าทำไมขาดทุน และบันทึกมติ</EmptyBox></div>}
          </div>

          <Meeting snap={snap} notes={notes} notesState={notesState} notesErr={notesErr} onRetryNotes={retryNotes} onStatus={onStatus} onDeleted={onDeleted} onShowUndecided={showUndecided} />
        </>
      )}
    </div>
  )
}
