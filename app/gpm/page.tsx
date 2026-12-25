"use client"

/**
 * /gpm ภาพรวมกำไรรถโม่ (GPM): one page for ผู้บริหาร and ผู้จัดการฟลีท, four tabs: ภาพรวม · รายเดือน · รายฟลีท · รายคัน.
 * The year is loaded once (about 4,800 truck-months) and every filter is worked out in the browser, so nothing waits
 * on the server after the first load. Layout and pieces follow /mixer-utilize (docs/projects/gpm-executive/02-design.md).
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Download, RotateCcw } from "lucide-react"
import "@/app/mixer-utilize/dash.css"
import "./gpm.css"
import { DarkSeg, DashTabs, HEAD_BTN, KpiGroup, NUMS, TONE, VIEW_OPTS, ViewCtx, pill, type Kpi, type View } from "@/app/mixer-utilize/dash"
import { CARD, MUTED } from "@/app/mixer-utilize/ui"
import { FilterCombo } from "@/app/mixer-utilize/filter-combo"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select"
import { downloadXlsx } from "@/app/loss-making-truck/excel"
import {
  CLASS_LABEL, SIZE_LABEL, TH_MONTH, byMonth, daysPerTruck, ebitPct, ebitPerTruck, fleetRows, fmtBaht, fmtFull, fmtNum, fmtPct, gpmPct, periodLabel, periodOptions, periodRows, prevPeriod, revPerDay, scopeRows,
  share, statementFull, sumRows, truckRows, unpack, yanOf, ytdPeriod, type Data, type Payload, type Row, type Size,
} from "@/lib/gpm"
import { FleetTab, MonthTab, OverviewTab, TruckTiles, type Ctx, type Tab, type TruckFilter } from "./tiles"
import { TruckTable } from "./trucks"

type Api = { success: boolean; data: Payload | null; error?: string }
const TABS: { id: Tab; label: string }[] = [{ id: "overview", label: "ภาพรวม" }, { id: "month", label: "รายเดือน" }, { id: "fleet", label: "รายฟลีท" }, { id: "truck", label: "รายคัน" }]

/** trucks whose EBIT over the rows is negative, and what they lost together */
function lossOf(rows: readonly Row[]) {
  const m = new Map<number, number>()
  for (const r of rows) m.set(r.t, (m.get(r.t) ?? 0) + r.ebit)
  let n = 0, e = 0
  for (const v of m.values()) if (v < 0) { n++; e += v }
  return { n, e }
}
const ddmm = (iso: string | null) => { if (!iso) return ""; const t = new Date(iso); return Number.isNaN(t.getTime()) ? "" : `${t.getDate()}/${t.getMonth() + 1}/${String((t.getFullYear() + 543) % 100).padStart(2, "0")}` }

function Shell({ loading, children }: { loading?: boolean; children: React.ReactNode }) {
  return (
    <div className="dash gpm @container min-h-screen rounded-[14px] text-[13px]">
      {loading && <div role="status" aria-live="polite" className="h-[3px] overflow-hidden bg-(--dash-hover)"><div className="h-[3px] w-[45%] animate-pulse bg-(--dash-ink)" /><span className="sr-only">กำลังโหลดข้อมูล</span></div>}
      <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-3 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
    </div>
  )
}

export default function Page() {
  return <Suspense fallback={<Shell loading><div className={`${CARD} p-8 text-center ${MUTED}`}>กำลังโหลดข้อมูล GPM…</div></Shell>}><Loader /></Suspense>
}

function Loader() {
  const [data, setData] = useState<Data | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading")
  const [err, setErr] = useState("")
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    const ac = new AbortController()
    fetch("/api/gpm", { signal: ac.signal })
      .then((r) => { if (r.status === 403) throw new Error("บัญชีนี้ยังไม่มีสิทธิ์ดูหน้านี้ ให้แอดมินติ๊กกลุ่ม “กำไรรถโม่ (GPM)” ให้ก่อน"); return r.json() })
      .then((j: Api) => {
        if (!j.success) throw new Error(j.error ?? "โหลดไม่ได้")
        if (!j.data || !j.data.rows.length) { setState("empty"); return }
        setData(unpack(j.data)); setState("ready")
      })
      .catch((e: Error) => { if (!ac.signal.aborted) { setErr(e.message); setState("error") } })
    return () => ac.abort()
  }, [nonce])
  if (state === "ready" && data) return <Board d={data} />
  return (
    <Shell loading={state === "loading"}>
      {state === "loading" && <div className={`${CARD} p-8 text-center ${MUTED}`}>กำลังโหลดข้อมูล GPM…</div>}
      {state === "empty" && <div className={`${CARD} p-8 text-center ${MUTED}`}>ยังไม่มีข้อมูล GPM ในระบบ · ข้อมูลจะขึ้นหลังไฟล์ GPM ของเดือนถูกโหลดเข้า</div>}
      {state === "error" && (
        <div role="alert" className="rounded-[14px] border border-(--dash-down) bg-(--dash-down-bg) p-4 text-[14px] text-(--dash-down)">
          โหลดไม่ได้ · {err} <button type="button" onClick={() => { setState("loading"); setNonce((n) => n + 1) }} className="ml-2 cursor-pointer font-semibold underline">ลองใหม่</button>
        </div>
      )}
    </Shell>
  )
}

/** a filter pill on the report bar with a short fixed list (same as /mixer-utilize) */
function PillSelect({ label, value, on = false, set, items }: { label: string; value: string; on?: boolean; set: (v: string) => void; items: [string, string][] }) {
  return (
    <Select value={value} onValueChange={set}>
      <SelectTrigger aria-label={label} className={`${pill(on)} !h-9 border-0 shadow-none [&>svg]:opacity-100 ${on ? "" : "[&>svg]:text-white/70"}`}>
        <span className={on ? "text-[#475467]" : "text-white/65"}>{label}</span><span className="font-semibold">{items.find(([v]) => v === value)?.[1]}</span>
      </SelectTrigger>
      <SelectContent position="popper" align="start">{items.map(([v, l]) => <SelectItem key={v} value={v} className="text-[13px]">{l}</SelectItem>)}</SelectContent>
    </Select>
  )
}

function Board({ d }: { d: Data }) {
  // the address bar holds tab and filters, so a link opens the same view (history.replaceState keeps useSearchParams in step)
  const sp = useSearchParams()
  const setUrl = useCallback((patch: Record<string, string>) => {
    const q = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k) }
    const s = q.toString()
    window.history.replaceState(null, "", s ? `${window.location.pathname}?${s}` : window.location.pathname)
  }, [])
  const [view, setView] = useState<{ view: View; stamp: number }>({ view: "chart", stamp: 0 })
  const [tf, setTf] = useState<TruckFilter>({ kind: "all" })

  const months = d.meta.months, year = d.meta.year
  const opts = useMemo(() => periodOptions(months, year), [months, year])
  const newest = opts.find((o) => o.kind === "month") ?? opts[0]
  const tab: Tab = TABS.find((t) => t.id === sp.get("tab"))?.id ?? "overview"
  const opt = opts.find((o) => o.id === sp.get("p")) ?? newest
  const fq = sp.get("f") ?? "", sq = sp.get("s")
  const fleet = d.fleets.includes(fq) ? fq : ""
  const size: Size = sq === "L" || sq === "S" ? sq : "all"
  const filtered = !!fleet || size !== "all" || opt.id !== newest.id

  const setTab = useCallback((t: Tab) => setUrl({ tab: t === "overview" ? "" : t }), [setUrl])
  const setFleet = useCallback((f: string) => setUrl({ f }), [setUrl])
  const pickMonth = useCallback((m: number) => setUrl({ p: `m${m}` }), [setUrl])
  const openTrucks = useCallback((f: TruckFilter) => {
    setTf(f); setUrl({ tab: "truck" })
    setTimeout(() => document.getElementById("trucks")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80)
  }, [setUrl])

  const calc = useMemo(() => {
    const period = opt.p, prevP = prevPeriod(period, months)
    const sized = scopeRows(d, "", size), scope = fleet ? sized.filter((r) => r.fleet === fleet) : sized
    const cur = periodRows(scope, period), prev = periodRows(scope, prevP)
    const curAll = fleet ? periodRows(sized, period) : cur
    const sum = sumRows(cur)
    const ytdP = ytdPeriod(period, months), ytdRows = periodRows(sized, ytdP)
    return {
      period, prevP, scope, cur, prev, sum, psum: prevP ? sumRows(prev) : null,
      label: periodLabel(period, year), prevLabel: prevP ? periodLabel(prevP, year) : "",
      series: byMonth(scope, months), trucks: truckRows(cur, d.rows, d.trucks, months),
      fleets: fleetRows(curAll, prevP ? periodRows(sized, prevP) : null, sized, months, d.fleets),
      fsum: fleet ? sumRows(curAll) : sum, fLoss: lossOf(curAll).n, loss: lossOf(cur), ploss: prevP ? lossOf(prev) : null,
      ytdP, ytdLabel: periodLabel(ytdP, year), ytdFleets: fleetRows(ytdRows, null, sized, months, d.fleets), ysum: sumRows(ytdRows), yLoss: lossOf(ytdRows).n,
    }
  }, [d, months, year, opt, fleet, size])
  const c: Ctx = { d, months, year, ...calc, fleet, setFleet, pickMonth, openTrucks, setTab }
  const { sum: s, psum: p, loss, ploss, trucks } = calc
  const one = opt.p.from === opt.p.to

  // ── KPI strip: ผลประกอบการ · สิ่งที่ต้องแก้ · ตัวขับ ──
  const arrow = (x: number) => (x > 0 ? "▲" : "▼")
  const ch = (a: number | null | undefined, b: number | null | undefined, f: (x: number) => string, goodUp = true) => {
    if (!p || a == null || b == null) return undefined
    const x = a - b
    return Math.abs(x) < 1e-9 ? { text: "เท่าเดิม" } : { text: `${arrow(x)} ${f(Math.abs(x))}`, bad: (x > 0) !== goodUp }
  }
  const pts = (x: number) => `${(x * 100).toFixed(1)} จุด`
  const chronic = trucks.filter((t) => t.chronic), parkedTrucks = trucks.filter((t) => t.parkedN > 0).length
  const gap = s.ebit - s.bench, perM = s.n / Math.max(1, new Set(calc.cur.map((r) => r.m)).size)
  const pperM = p ? p.n / Math.max(1, new Set(calc.prev.map((r) => r.m)).size) : null
  const force: Kpi[] = [
    { label: "รายได้", value: fmtBaht(s.rev), sub: p && p.rev > 0 ? { text: `${arrow(s.rev - p.rev)} ${(Math.abs(s.rev / p.rev - 1) * 100).toFixed(1)}%`, bad: s.rev < p.rev } : undefined, title: "รายได้รวมของรถในช่วงที่เลือก" },
    { label: "GPM %", value: fmtPct(gpmPct(s)), sub: ch(gpmPct(s), p ? gpmPct(p) : null, pts), title: `GPM ${fmtBaht(s.gpm)} = รายได้ − ต้นทุนขาย 10 บรรทัด` },
    { label: "EBIT", value: fmtBaht(s.ebit), accent: true, warn: s.ebit < 0, sub: ch(s.ebit, p?.ebit, fmtBaht), title: "EBIT = GPM − SG&A" },
    { label: "EBIT %", value: fmtPct(ebitPct(s)), warn: s.ebit < 0, sub: ch(ebitPct(s), p ? ebitPct(p) : null, pts), title: "EBIT ÷ รายได้" },
    { label: "EBIT ต่อคันต่อเดือน", value: fmtFull(ebitPerTruck(s) ?? 0), warn: s.ebit < 0, sub: ch(ebitPerTruck(s), p ? ebitPerTruck(p) : null, (x) => fmtNum(Math.round(x))), title: "EBIT ÷ คัน·เดือน" },
  ]
  const gapK: Kpi[] = [
    { label: "รถขาดทุน (คัน)", value: fmtNum(loss.n), warn: loss.n > 0, sub: ploss ? ch(loss.n, ploss.n, (x) => `${fmtNum(x)} คัน`, false) : { text: `${fmtPct(s.trucks ? loss.n / s.trucks : null, 0)} ของรถ` }, title: "รถที่ EBIT รวมของช่วงติดลบ", onClick: () => openTrucks({ kind: "loss" }) },
    { label: "ขาดทุนรวม", value: fmtBaht(loss.e), warn: loss.e < 0, sub: ploss ? (Math.abs(loss.e - ploss.e) < 1 ? { text: "เท่าเดิม" } : { text: `${loss.e < ploss.e ? "เพิ่ม" : "ลด"} ${fmtBaht(Math.abs(loss.e - ploss.e))}`, bad: loss.e < ploss.e }) : loss.n ? { text: `${fmtFull(loss.e / loss.n)} ต่อคัน` } : undefined, title: "EBIT รวมของรถที่ขาดทุนในช่วง" },
    { label: "ขาดทุนซ้ำ 7 เดือน+", value: fmtNum(chronic.length), warn: chronic.length > 0, sub: chronic.length ? { text: `EBIT ${fmtBaht(chronic.reduce((a, t) => a + t.ebit, 0))}` } : undefined, title: "รถที่ขาดทุนตั้งแต่ 7 เดือนขึ้นไปในปีนี้ และยังมีข้อมูลในช่วงที่เลือก", onClick: () => openTrucks({ kind: "chronic" }) },
    { label: one ? "จอดทั้งเดือน (คัน)" : "มีเดือนที่จอดทั้งเดือน", value: fmtNum(one ? s.parked : parkedTrucks), warn: s.parked > 0, sub: s.parked ? { text: `EBIT ${fmtBaht(s.parkedEbit)}` } : undefined, title: "รถที่ไม่มีวันทำงานเลยทั้งเดือน และ EBIT ของเดือนที่จอด", onClick: () => openTrucks({ kind: "parked" }) },
    { label: "เทียบคันปกติ", value: `${gap > 0 ? "+" : ""}${fmtBaht(gap)}`, warn: gap < 0, sub: { text: `วันทำงาน ${fmtBaht(s.eff[0])}`, bad: s.eff[0] < 0 }, title: "EBIT จริง − EBIT ถ้ารถทุกคันทำได้เท่าคันปกติของฟลีทตัวเอง" },
  ]
  const move: Kpi[] = [
    { label: one ? "จำนวนรถ" : "รถเฉลี่ยต่อเดือน", value: fmtNum(Math.round(perM)), sub: ch(perM, pperM, (x) => `${fmtNum(Math.round(x))} คัน`), title: "คันที่มีข้อมูลในไฟล์ GPM" },
    { label: "วันทำงานต่อคัน", value: fmtNum(daysPerTruck(s) ?? 0, 1), sub: ch(daysPerTruck(s), p ? daysPerTruck(p) : null, (x) => `${x.toFixed(1)} วัน`), title: "วันทำงานตาม GPM ÷ คัน·เดือน" },
    { label: "รายได้ต่อวันวิ่ง", value: fmtNum(Math.round(revPerDay(s) ?? 0)), sub: ch(revPerDay(s), p ? revPerDay(p) : null, (x) => fmtNum(Math.round(x))), title: "รายได้ ÷ วันทำงาน" },
    { label: "ยานยนต์ % รายได้", value: fmtPct(share(yanOf(s), s.rev)), sub: ch(share(yanOf(s), s.rev), p ? share(yanOf(p), p.rev) : null, pts, false), title: "อะไหล่ + ยาง + PM + อุบัติเหตุ ÷ รายได้" },
    { label: "น้ำมัน % รายได้", value: fmtPct(share(s.cost[1], s.rev)), sub: ch(share(s.cost[1], s.rev), p ? share(p.cost[1], p.rev) : null, pts, false), title: "น้ำมัน ÷ รายได้" },
  ]

  const exportXlsx = () => {
    const live = calc.series.map((x, i) => ({ x, m: months[i] })).filter((y) => y.x.n)
    const lines = statementFull(sumRows(calc.scope))
    downloadXlsx(`GPM_รถโม่_${calc.label.replace(/[ .–]/g, "")}${fleet ? `_${fleet}` : ""}.xlsx`, [
      { name: "รายคัน", rows: [
        ["เบอร์รถ", "ทะเบียน", "ฟลีท", "แพล้นท์", "ขนาดโม่", "ยี่ห้อ", "อายุ (ปี)", "เดือนที่มีข้อมูล", "วันทำงาน", "รายได้", "GPM", "ค่ายานยนต์", "ค่าเสื่อม", "SG&A", "EBIT", "EBIT คันปกติ", "ต่างจากคันปกติ", "เดือนที่ขาดทุนในช่วง", "เดือนที่จอดทั้งเดือน", "ขาดทุนทั้งปี (เดือน)", "ขาดทุนชั้นไหน", "ฝ่ายที่ต้องแก้", "เรื่อง"],
        ...trucks.map((t) => [t.no, t.plate, t.fleet, t.plant, t.small ? "โม่เล็ก" : "โม่ใหญ่", t.brand, t.age, t.n, t.days, Math.round(t.rev), Math.round(t.gpm), Math.round(t.yan), Math.round(t.dep), Math.round(t.sga), Math.round(t.ebit), Math.round(t.bench), Math.round(t.ebit - t.bench), t.lossN, t.parkedN, t.yearLoss, CLASS_LABEL[t.cls], t.dept ?? "", t.sub ?? ""]),
      ] },
      { name: "รายฟลีท", rows: [
        ["ฟลีท", "คัน·เดือน", "คัน", "รายได้", "GPM", "EBIT", "EBIT %", "รถขาดทุน", "วันทำงานต่อคัน", "ค่ายานยนต์", "EBIT คันปกติ"],
        ...calc.fleets.map((f) => [f.fleet, f.sum.n, f.sum.trucks, Math.round(f.sum.rev), Math.round(f.sum.gpm), Math.round(f.sum.ebit), ebitPct(f.sum) == null ? null : Math.round(ebitPct(f.sum)! * 1000) / 10, f.lossTrucks, Math.round((daysPerTruck(f.sum) ?? 0) * 10) / 10, Math.round(yanOf(f.sum)), Math.round(f.sum.bench)]),
      ] },
      { name: "รายฟลีท สะสม", rows: [
        [`ฟลีท (สะสม ${calc.ytdLabel})`, "คัน·เดือน", "คัน", "รายได้", "GPM", "EBIT", "EBIT %", "รถขาดทุน", "วันทำงานต่อคัน", "ค่ายานยนต์", "EBIT คันปกติ"],
        ...calc.ytdFleets.map((f) => [f.fleet, f.sum.n, f.sum.trucks, Math.round(f.sum.rev), Math.round(f.sum.gpm), Math.round(f.sum.ebit), ebitPct(f.sum) == null ? null : Math.round(ebitPct(f.sum)! * 1000) / 10, f.lossTrucks, Math.round((daysPerTruck(f.sum) ?? 0) * 10) / 10, Math.round(yanOf(f.sum)), Math.round(f.sum.bench)]),
      ] },
      { name: "รายเดือน", rows: [
        ["บรรทัด", ...live.map((y) => TH_MONTH[y.m]), "รวม"],
        ...lines.map((l, i) => [l.label, ...live.map((y) => Math.round(statementFull(y.x)[i].v)), Math.round(l.v)]),
        ["จำนวนรถ", ...live.map((y) => y.x.n), ""],
        ["รถขาดทุน", ...live.map((y) => y.x.lossN), ""],
      ] },
    ])
  }

  return (
    <ViewCtx.Provider value={view}>
      <Shell>
        <div className="flex flex-wrap items-center gap-3">
          <DashTabs tabs={TABS} value={tab} onChange={setTab} />
          {d.meta.fixture && <span className="rounded bg-(--dash-warn-bg) px-1.5 py-0.5 text-[12px] text-(--dash-warn)">ข้อมูลทดสอบ</span>}
        </div>

        <section aria-label="ภาพรวมกำไรรถโม่" className="overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-white" style={{ background: TONE.head }}>
            <h1 className="text-[14px] font-bold tracking-wide" title="กำไรขาดทุนรถโม่บริษัท รายคันรายเดือน จากไฟล์ GPM ของบัญชี">GPM REPORT · รถโม่บริษัท</h1>
            <span className="text-[11.5px] text-white/70" style={NUMS} title="เดือนที่มีในไฟล์ GPM และวันที่โหลดเข้าระบบล่าสุด">
              ข้อมูล {periodLabel({ from: months[0], to: months[months.length - 1] }, year)}{d.meta.loadedAt ? ` · โหลดเข้า ${ddmm(d.meta.loadedAt)}` : ""}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <PillSelect label="ช่วง" value={opt.id} on={opt.id !== newest.id} set={(v) => setUrl({ p: v === newest.id ? "" : v })} items={opts.map((o) => [o.id, o.label])} />
              <FilterCombo dark label="ฟลีท" value={fleet} set={setFleet} all="ทุกฟลีท" items={d.fleets} />
              <PillSelect label="ขนาดโม่" value={size} on={size !== "all"} set={(v) => setUrl({ s: v === "all" ? "" : v })} items={(["all", "L", "S"] as const).map((k) => [k, SIZE_LABEL[k]])} />
              {filtered && (
                <button type="button" onClick={() => setUrl({ p: "", f: "", s: "" })} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-white/85 hover:bg-white/10 hover:text-white">
                  <RotateCcw className="size-3.5" />ล้าง
                </button>
              )}
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              {calc.prevP && <span className="mr-1 text-[11.5px] text-white/70" style={NUMS}>▲▼ เทียบ {calc.prevLabel}</span>}
              <button type="button" onClick={exportXlsx} title="ดาวน์โหลดรายคัน รายฟลีท (ช่วงที่เลือกและสะสมทั้งปี) รายเดือน ตามตัวกรอง (Excel)" className={HEAD_BTN}><Download className="size-3.5" />Excel</button>
              <span className="ml-1 text-[11.5px] text-white/70">ทั้งหน้า</span>
              <DarkSeg label="มุมมองทั้งหน้า" value={view.view} options={VIEW_OPTS} onChange={(v) => setView((x) => ({ view: v, stamp: x.stamp + 1 }))} />
            </span>
          </div>
          <div className="grid gap-px bg-(--dash-grid) @[1400px]:grid-cols-3">
            <KpiGroup tone="force" items={force} />
            <KpiGroup tone="gap" items={gapK} />
            <KpiGroup tone="move" items={move} />
          </div>
        </section>

        {!s.n ? <div className={`${CARD} p-8 text-center ${MUTED}`}>ไม่มีข้อมูลตามตัวกรองนี้ · ลองเปลี่ยนช่วงหรือกดล้าง</div> : (
          <>
            <div className="grid grid-flow-row-dense gap-3 @[760px]:grid-cols-2 @[1240px]:grid-cols-4">
              {tab === "overview" && <OverviewTab c={c} />}
              {tab === "month" && <MonthTab c={c} />}
              {tab === "fleet" && <FleetTab c={c} />}
              {tab === "truck" && <TruckTiles c={c} />}
            </div>
            {tab === "truck" && <TruckTable c={c} filter={tf} setFilter={setTf} />}
          </>
        )}
        <p className={`px-1 text-[11.5px] leading-relaxed ${MUTED}`}>
          ที่มา: ไฟล์ GPM รายคันรายเดือนของบัญชี เฉพาะรถโม่บริษัท · EBIT = GPM − SG&A · SG&A ปันให้ทุกคันเท่ากันตามขนาดโม่ · คันปกติ = ค่ากลางของรถฟลีทเดียวกันที่วิ่ง 20 วันขึ้นไปในเดือนนั้น · % ต่อรายได้ไม่โชว์เมื่อรายได้ต่ำกว่า 100,000 บาท
        </p>
      </Shell>
    </ViewCtx.Provider>
  )
}
