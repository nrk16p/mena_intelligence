"use client"

import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react"
import {
  RANGE_MAX_DAYS, ROUND_LABEL, ddmm, filteredTrucks, rangeDays, statusSeries, statusStrip, gaugeTotals, budgetGauge, noQTruck, tripTarget, tripPct, TRIPS_PER_DAY, targetBands, perTruckDay, fleetOverview, fleetsOf, flatRows, fmtDelta, fmtMoney, fmtNum, isStale, monthLabel, pctTone, plantsOf, roundTabs, suggestions,
  type Filters, type FlatRow, type TruckSize, type Level, type OwnerScope, type Round, type RoundDoc, type Scorecard, type Suggest,
} from "@/lib/lkb-delivery"
import { downloadXlsx } from "@/app/loss-making-truck/excel"
import { StatusChart } from "./status-chart"
import { TargetBoard } from "./target-chart"
import { PerDayCard } from "./per-day-card"
import { FleetOverview } from "./fleet-overview"
import { StatusStrip } from "./status-strip"
import { FilterCombo } from "./filter-combo"
import { GaugeCard } from "./gauge-card"
import { TruckDetailPanel } from "./truck-detail"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/**
 * ผลงานจัดส่งลาดกระบัง — one flat table driven by filters (user 6/12/69: "ไม่ต้องหุบ เน้นกรอง filter แทน").
 * One row per truck with Fleet as its own column; no level switch ("ดูราย" removed, user 6/12/69). Narrow it with Fleet,
 * แพล้นท์, บริษัท/ร่วม, สถานะ and search (total cards taken off for now, user 6/12/69). Period = a round tab or any
 * date range (ตั้งแต่–ถึง, ≤ 62 days); it opens on this month up to the last day with data (user 6/12/69). Revenue and Q read
 * "เป้า / จริง (%)"; days sit under "สถานะวันทำงาน". Fits a laptop or tablet without sideways scrolling (container queries).
 */
type Api = { success: boolean; months: string[]; data: Scorecard | null; error?: string }
type Tone = ReturnType<typeof pctTone>
type DayKey = keyof RoundDoc["days"]

const TONE_TXT: Record<Tone, string> = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-red-600 dark:text-red-400", none: "text-gray-500" }
const ICON: Record<Tone, string> = { good: "●", warn: "◆", bad: "▼", none: "" }
const TONE_LABEL: Record<Tone, string> = { good: "ถึงเป้า 95%+", warn: "80–95%", bad: "ต่ำกว่า 80%", none: "ไม่มีเป้า" }
const OWNER_TAG: Record<string, string> = {
  บริษัท: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  ร่วม: "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300",
}
const BOX = "rounded-lg border border-gray-200 bg-white dark:border-white/10 dark:bg-[#14161f]"
const SEG_ON = "bg-blue-600 text-white"
const SEG_OFF = "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
const DAYS: { k: DayKey; h: string; cause?: string }[] = [
  { k: "work", h: "วันทำงาน" }, { k: "repair", h: "วันซ่อม", cause: "ซ่อม" }, { k: "leave", h: "วันลา", cause: "ลา" },
  { k: "idle", h: "วันว่าง OP", cause: "ว่าง OP" }, { k: "recruit", h: "วันรอสรรหา", cause: "รอสรรหา" }, { k: "no_status", h: "ไม่ลงสถานะ", cause: "ไม่ลงสถานะ" },
]
// container-query classes: a column turns on once the table area is wide enough
const SHOW = { money: "@2xl:inline", delta: "@5xl:table-cell", q: "@4xl:table-cell", days: "@xl:table-cell" }

type SortKey = "name" | "fleet" | "pct" | "delta" | "q" | "trips" | DayKey
const gap = (d: RoundDoc) => (d.target.rev_round ? d.actual.rev - d.target.rev_round : Infinity)
const SORTERS: Record<SortKey, (r: FlatRow) => number | string> = {
  name: (r) => r.label, fleet: (r) => r.fleet, pct: (r) => r.doc.pct.rev_cum ?? 9, delta: (r) => gap(r.doc), q: (r) => r.doc.pct.q_cum ?? 9, trips: (r) => tripPct(r.doc) ?? 9,
  work: (r) => r.doc.days.work, repair: (r) => r.doc.days.repair, leave: (r) => r.doc.days.leave, idle: (r) => r.doc.days.idle,
  recruit: (r) => r.doc.days.recruit, no_status: (r) => r.doc.days.no_status, lost: (r) => r.doc.days.lost,
}
const noQ = noQTruck // โม่เล็ก and UMO (paid per trip) have no Q
/** Excel gets % as 96.8, not 0.968 (the shared helper writes plain numbers) */
const pct100 = (p: number | null) => (p == null ? null : Math.round(p * 1000) / 10)
const pctTxt = (p: number | null) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`)

function Row({ r, late, open, onToggle }: { r: FlatRow; late?: string; open?: boolean; onToggle?: () => void }) {
  const d = r.doc
  const tone = pctTone(d.pct.rev_cum)
  const hasT = d.target.rev_round > 0
  const exact = r.level !== "fleet"
  const money = exact ? fmtNum : fmtMoney
  const td = "whitespace-nowrap border border-gray-200 px-2 py-1.5 text-right dark:border-white/10" // full grid (user 6/12/69: "ตีเส้นในตาราง")
  const name = (
    <>
      <span className="flex min-w-0 items-center gap-1">
        {onToggle && <ChevronRight aria-hidden className={`size-3 shrink-0 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`} />}
        <span className={`font-medium shrink-0`}>{r.label}</span>
        {r.plate && r.plate !== r.label && <span className="hidden min-w-0 truncate text-[12px] text-gray-500 @6xl:inline">{r.plate}</span>}
        {r.owner && <span className={`shrink-0 rounded border px-1 py-px text-[11px] ${OWNER_TAG[r.owner]}`}>{r.owner}</span>}
      </span>
      <span className="block truncate text-[11px] text-gray-500">{r.sub}</span>
    </>
  )
  return (
    <tr onClick={onToggle} aria-expanded={onToggle ? !!open : undefined} title={onToggle ? (open ? "ซ่อนตั๋วและวันทำงาน" : "ดูตั๋วและวันทำงาน") : undefined}
      className={`group hover:bg-blue-50/40 dark:hover:bg-white/5 ${onToggle ? "cursor-pointer" : ""} ${open ? "bg-blue-50/60 dark:bg-white/5" : "bg-white dark:bg-[#0d0f18]"}`}>
      <td className="whitespace-nowrap border border-gray-200 dark:border-white/10 px-2.5 py-1.5 text-left text-gray-700 dark:text-gray-300"><span className="block max-w-[88px] truncate @3xl:max-w-[150px]" title={r.fleet}>{r.fleet}</span>
        {late && <span className="mt-0.5 inline-block rounded bg-amber-50 px-1 py-px text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title="ตั๋ว Fleet นี้ยังมาไม่ครบ % อาจต่ำกว่าจริง">ตั๋วถึง {ddmm(late)}</span>}</td>
      <th scope="row" className="min-w-[104px] max-w-[46vw] border border-gray-200 dark:border-white/10 bg-inherit px-2.5 py-1.5 text-left font-normal @lg:max-w-[280px]">
        {name}
      </th>
      <td className={td} title={d.actual.unpriced_trips ? `รอคิดราคา ${d.actual.unpriced_trips} เที่ยว` : TONE_LABEL[tone]}>
        <span className={`hidden text-gray-500 ${SHOW.money}`}>{hasT ? money(d.target.rev_round) : "—"} / </span>
        <span className={`hidden ${SHOW.money}`}>{money(d.actual.rev)}</span>
        {d.actual.unpriced_trips > 0 && <span className="text-[11px] text-amber-700 dark:text-amber-400" aria-label={`รอคิดราคา ${d.actual.unpriced_trips} เที่ยว`}>*</span>}
        <span className={`ml-1 font-medium ${TONE_TXT[tone]}`}>
          <span className={`hidden ${SHOW.money}`}>(</span><span className="text-[10px]" aria-hidden>{ICON[tone]}</span>{pctTxt(d.pct.rev_cum)}<span className={`hidden ${SHOW.money}`}>)</span>
        </span>
      </td>
      <td className={`hidden ${SHOW.delta} ${td} ${hasT ? TONE_TXT[tone] : "text-gray-500"}`}>{hasT ? fmtDelta(gap(d), !exact) : "—"}</td>
      <td className={`hidden ${SHOW.q} ${td}`}>
        {noQ(d) ? "" : <><span className="text-gray-500">{d.target.q_round ? fmtNum(d.target.q_round) : "—"} / </span>{fmtNum(d.actual.q)} <span className={TONE_TXT[pctTone(d.pct.q_cum)]}>({pctTxt(d.pct.q_cum)})</span></>}
      </td>
      <td className={`hidden ${SHOW.days} ${td}`} title={`เป้า ${TRIPS_PER_DAY} เที่ยวต่อวันทำงาน · นับตั๋วปกติที่เป็นงานวิ่ง`}>
        {tripTarget(d) || d.actual.trips ? <><span className="text-gray-500">{fmtNum(tripTarget(d))} / </span>{fmtNum(d.actual.trips)} <span className={TONE_TXT[pctTone(tripPct(d))]}>({pctTxt(tripPct(d))})</span></> : ""}
      </td>
      {DAYS.map((c, i) => {
        const v = d.days[c.k]
        const main = !!c.cause && c.cause === d.main_cause // biggest reason a truck didn't run → orange
        return (
          <td key={c.k} className={`hidden ${SHOW.days} ${td} ${i === 0 ? "font-medium" : main ? "bg-orange-50 font-semibold text-orange-800 dark:bg-orange-950/40 dark:text-orange-300" : "text-gray-600 dark:text-gray-400"}`}
            title={i === 0 ? `วันเสีย ${fmtNum(d.days.lost, 1)} (วันในรอบ − วันทำงาน)` : main ? "สาเหตุหลัก" : undefined}>
            {i === 0 ? fmtNum(v, r.level === "truck" && v % 1 ? 1 : 0) : v ? fmtNum(v) : ""}
          </td>
        )
      })}
    </tr>
  )
}

const KIND_LABEL: Record<Suggest["kind"], string> = { fleet: "Fleet", plant: "แพล้นท์", truck: "รถ" }

/** One search box with suggestions: a picked Fleet / แพล้นท์ sets that filter, a picked truck searches for it. */
function SearchBox({ rows, q, setQ, onPick }: { rows: RoundDoc[]; q: string; setQ: (v: string) => void; onPick: (s: Suggest) => void }) {
  const [focus, setFocus] = useState(false)
  const [hi, setHi] = useState(0)
  const [closed, setClosed] = useState(false)
  const list = useMemo(() => suggestions(rows, q), [rows, q])
  const show = focus && !closed && list.length > 0
  const at = Math.min(Math.max(hi, 0), list.length - 1)
  const pick = (s: Suggest) => { onPick(s); setHi(0); setClosed(true) }
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="relative min-w-[160px] flex-1 @3xl:max-w-[300px]">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-gray-400" />
      <input ref={ref} role="combobox" aria-expanded={show} aria-controls="lkb-suggest" aria-autocomplete="list" aria-label="ค้น Fleet แพล้นท์ เลขรถ ทะเบียน"
        placeholder="ค้น Fleet · แพล้นท์ · เลขรถ · ทะเบียน" value={q}
        aria-activedescendant={show ? `lkb-opt-${at}` : undefined}
        onChange={(e) => { setQ(e.target.value); setHi(0); setClosed(false) }}
        onFocus={() => { setFocus(true); setClosed(false) }} onBlur={() => setTimeout(() => setFocus(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(Math.max(0, Math.min(at + 1, list.length - 1))) }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(Math.max(at - 1, 0)) }
          else if (e.key === "Enter" && show && list[at]) { e.preventDefault(); pick(list[at]) }
          else if (e.key === "Escape") { setQ(""); ref.current?.blur() }
        }}
        className={`${BOX} h-8 w-full pl-8 pr-7 text-[13px] outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40`} />
      {q && <button type="button" aria-label="ล้างคำค้น" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X className="size-3.5" /></button>}
      <ul id="lkb-suggest" role="listbox" hidden={!show} className={`${BOX} absolute left-0 right-0 top-9 z-30 max-h-80 overflow-auto py-1 shadow-lg`}>
        {list.map((s, i) => (
          <li key={`${s.kind}|${s.value}`} id={`lkb-opt-${i}`} role="option" aria-selected={i === at}
            onMouseDown={(e) => { e.preventDefault(); pick(s) }} onMouseEnter={() => setHi(i)}
            className={`flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-[13px] ${i === at ? "bg-blue-50 dark:bg-white/10" : ""}`}>
            <span className="w-12 shrink-0 text-[11px] text-gray-500">{KIND_LABEL[s.kind]}</span>
            <span className="truncate font-medium">{s.label}</span>
            <span className="ml-auto truncate pl-2 text-[12px] text-gray-500">{s.sub}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Seg<T extends string>({ label, value, set, items, disabled }: { label: string; value: T; set: (v: T) => void; items: [T, string, boolean?][]; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={`${BOX} inline-flex h-8 max-w-full overflow-hidden p-0.5`}>
      {items.map(([v, l, off]) => {
        // phones: the "(1–7)" part drops so the four rounds fit the width instead of being cut off
        const i = l.indexOf(" (")
        return (
          <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={l} disabled={off || disabled} onClick={() => set(v)} title={off ? "ยังไม่ถึงรอบนี้" : l}
            className={`whitespace-nowrap rounded-md px-2 sm:px-2.5 ${value === v ? SEG_ON : SEG_OFF} disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent dark:disabled:text-gray-600`}>
            {i < 0 ? l : <>{l.slice(0, i)}<span className="hidden sm:inline">{l.slice(i)}</span></>}
          </button>
        )
      })}
    </div>
  )
}

export default function Page() {
  const [month, setMonth] = useState<string | null>(null)
  const [round, setRound] = useState<Round>("r4")
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  // yesterday in Bangkok: the last day a range can end on (the build never covers today)
  const [maxDay] = useState(() => new Date(Date.now() + 7 * 3600_000 - 86400_000).toISOString().slice(0, 10))
  const [owner, setOwner] = useState<OwnerScope>("all")
  const level: Level = "truck"
  const [fleet, setFleet] = useState("")
  const [plant, setPlant] = useState("")
  const [size, setSize] = useState<TruckSize>("all")
  const [tones, setTones] = useState<string[]>([])
  const [q, setQ] = useState("")
  const [openPlate, setOpenPlate] = useState<string | null>(null)
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "delta", dir: 1 })
  const [res, setRes] = useState<Api | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [doneKey, setDoneKey] = useState("")
  const [loadedAt, setLoadedAt] = useState(0)

  const key = `${month}|${round}|${owner}|${range?.from}|${range?.to}`
  useEffect(() => {
    const ac = new AbortController()
    const p = new URLSearchParams(range ? { from: range.from, to: range.to, owner } : { round, owner, ...(month ? { month } : {}) })
    fetch(`/api/lkb-delivery?${p}`, { signal: ac.signal })
      .then((r) => { if (!r.ok || !r.headers.get("content-type")?.includes("json")) throw new Error(`เซิร์ฟเวอร์ตอบ ${r.status}`); return r.json() })
      .then((j: Api) => { if (!j.success) throw new Error(j.error ?? "โหลดไม่ได้"); setRes(j); setErr(null); setLoadedAt(Date.now()) })
      .catch((e) => { if (!ac.signal.aborted) setErr(e.message) })
      .finally(() => { if (!ac.signal.aborted) setDoneKey(key) })
    return () => ac.abort()
  }, [key, month, round, owner, range])
  const loading = doneKey !== key

  const card = res?.data ?? null
  const all = useMemo(() => card?.rows ?? [], [card])
  const tabs = useMemo(() => roundTabs(card?.meta), [card])
  const fleets = useMemo(() => fleetsOf(all), [all])
  const fl = fleets.includes(fleet) ? fleet : "" // missing from this month → all
  const plants = useMemo(() => plantsOf(all.filter((d) => !fl || (d.fleet ?? "รถจอดซ่อม") === fl)), [all, fl])
  const pl = plants.includes(plant) ? plant : ""
  const f: Filters = { level, owner: card?.owner ?? owner, fleet: fl, plant: pl, tones, q, size }
  const rows = useMemo(() => {
    const list = card ? flatRows(card.rows, f) : []
    const by = SORTERS[sort.k]
    return list.sort((a, b) => {
      const x = by(a), y = by(b)
      return (typeof x === "string" ? x.localeCompare(String(y), "th") : x - (y as number)) * sort.dir
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, level, f.owner, fl, pl, tones, q, size, sort])
  const filtered = !!(fl || pl || tones.length || q.trim() || owner !== "all" || size !== "all")
  // status chart: the trucks the filters leave, counted per day from each truck's status letters
  const onScreen = useMemo(() => (card ? filteredTrucks(card.rows, f) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, f.owner, fl, pl, tones, q, size])
  const series = useMemo(() => (all[0] ? statusSeries(onScreen, all[0].start) : null), [onScreen, all])
  const fleetGroups = useMemo(() => fleetOverview(onScreen), [onScreen])
  const perDay = useMemo(() => perTruckDay(onScreen), [onScreen])
  const bandsRev = useMemo(() => targetBands(onScreen, "rev"), [onScreen])
  const bandsQ = useMemo(() => targetBands(onScreen, "q"), [onScreen])
  const bandsDays = useMemo(() => targetBands(onScreen, "days"), [onScreen])
  const strip = useMemo(() => statusStrip(onScreen), [onScreen])
  // overall target = the budget sheet's totals for this period (user 6/12/69); per-truck targets only when a filter
  // the sheet can't split is on (บริษัท/ร่วม, แพล้นท์, ▼◆●, search)
  const period = card?.range ?? (all[0] ? { from: all[0].start, to: all[0].data_until < all[0].end ? all[0].data_until : all[0].end } : null)
  const fromBudget = card && period ? budgetGauge(card.budget ?? [], onScreen, period, f) : null
  const gauge = fromBudget ?? gaugeTotals(onScreen)

  // pages sized to the screen (user 6/12/69: "pagination = ขนาดจอแบบไม่ต้องเลื่อน"): as many rows as fit below the table's top
  const tableBox = useRef<HTMLDivElement>(null)
  const [perPage, setPerPage] = useState(15)
  useEffect(() => {
    const el = tableBox.current
    if (!el) return
    // the app scrolls inside <main>, not the window: fit the table into main's visible height
    let box: HTMLElement | null = el.parentElement
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    const view = box ?? document.documentElement
    // one page = one screen: scroll down to the table once and the whole page (header row, rows, pager) is in view
    const fit = () => {
      const cs = getComputedStyle(view)
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
      const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 60
      const row = el.querySelector("tbody tr")?.getBoundingClientRect().height || 41
      const pager = 36 + 8 // pager line + gap
      setPerPage(Math.max(5, Math.floor((view.clientHeight - pad - head - pager) / row)))
    }
    const ro = new ResizeObserver(fit)
    ro.observe(view)
    return () => ro.disconnect()
  }, [card])
  const pageKey = JSON.stringify([card?.month, card?.round, card?.range, f.owner, fl, pl, tones, q, size, sort, perPage])
  const [pg, setPg] = useState({ k: "", n: 0 })
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const page = pg.k === pageKey ? Math.min(pg.n, pages - 1) : 0
  const go = (n: number) => setPg({ k: pageKey, n: Math.max(0, Math.min(pages - 1, n)) })
  const shownRows = rows.slice(page * perPage, (page + 1) * perPage)

  const onPick = (s: Suggest) => {
    if (s.kind === "plant") { setPlant(s.value); setQ("") }
    else if (s.kind === "fleet") { setFleet(s.value); setQ("") }
    else setQ(s.value)
  }
  const clearAll = () => { setFleet(""); setPlant(""); setTones([]); setQ(""); setOwner("all"); setSize("all") }
  const head = (k: SortKey) => () => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === "name" ? 1 : 1 }))
  const arrow = (k: SortKey) => sort.k === k ? (sort.dir === 1 ? <ArrowUp className="inline size-3" /> : <ArrowDown className="inline size-3" />) : null
  const ariaSort = (k: SortKey) => (sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined)

  const stale = card ? isStale(card.meta?.built_at, loadedAt) : false
  const first = all[0]
  const tab = card?.range ? undefined : tabs.find((t) => t.round === (card?.round ?? round))
  const live = tab?.label.startsWith("ถึงล่าสุด")
  const shown = range ?? (first ? { from: first.start, to: first.data_until < first.end ? first.data_until : first.end } : null)
  const minDay = res?.months?.length ? `${res.months[res.months.length - 1]}-01` : undefined
  const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10)
  const pickFrom = (v: string) => {
    if (!v || !shown) return
    let to = shown.to < v ? v : shown.to
    if (rangeDays(v, to) > RANGE_MAX_DAYS) to = addDays(v, RANGE_MAX_DAYS - 1)
    setRange({ from: v, to })
  }
  const pickTo = (v: string) => {
    if (!v || !shown) return
    let from = shown.from > v ? v : shown.from
    if (rangeDays(from, v) > RANGE_MAX_DAYS) from = addDays(v, -(RANGE_MAX_DAYS - 1))
    setRange({ from, to: v })
  }

  const exportXlsx = () => {
    if (!card) return
    const head = ["Fleet", "แพล้นท์", "เลขรถ", "ทะเบียน", "บริษัท/ร่วม", "รายได้ เป้า (฿)", "รายได้ จริง (฿)", "% รายได้", "ขาด/เกิน (฿)",
      "Q เป้า", "Q จริง", "% Q", ...DAYS.map((c) => c.h), "เที่ยวงาน เป้า", "เที่ยวงาน จริง", "% เที่ยว"]
    const body = rows.map((r) => {
      const d = r.doc
      const t = r.level === "truck"
      return [d.fleet ?? "", r.level === "fleet" ? "" : (t ? d.plant : r.label) ?? "", t ? d.truck_no ?? "" : "", t ? d.plate ?? "" : "", r.owner ?? "",
        d.target.rev_round || null, d.actual.rev, pct100(d.pct.rev_cum), d.target.rev_round ? d.actual.rev - d.target.rev_round : null,
        noQ(d) ? null : d.target.q_round || null, noQ(d) ? null : d.actual.q, noQ(d) ? null : pct100(d.pct.q_cum), ...DAYS.map((c) => d.days[c.k]), tripTarget(d) || null, d.actual.trips, pct100(tripPct(d))]
    })
    const period = card.range ? `${card.range.from}_${card.range.to}` : `${card.month}_${card.round}`
    const tag = [period, f.owner, size === "all" ? "" : size, fl, pl].filter(Boolean).join("_")
    const sheet = card.range ? `${ddmm(card.range.from)}-${ddmm(card.range.to)}`.replaceAll("/", ".") : `${monthLabel(card.month)} ${tab?.label ?? ROUND_LABEL[card.round]}`
    downloadXlsx(`ผลงานจัดส่งลาดกระบัง_${tag}.xlsx`, [{ name: sheet, rows: [head, ...body] }])
  }

  const th = "whitespace-nowrap border border-gray-200 dark:border-white/10 px-2 py-2 text-center align-middle font-medium"
  const sortBtn = (k: SortKey, label: string, cls = "") => (
    <button type="button" onClick={head(k)} className={`inline-flex items-center justify-center gap-0.5 hover:text-gray-900 dark:hover:text-white ${cls}`}>{label}{arrow(k)}</button>
  )

  return (
    <div className="@container min-h-screen p-4 text-gray-900 dark:text-gray-100">
      {/* title · what the numbers cover · freshness · export */}
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-[18px] font-semibold leading-tight">ผลงานจัดส่งลาดกระบัง</h1>
          {card && (
            <div className="mt-0.5 text-[13px] text-gray-500">
              {card.range ? `ช่วงวันที่ ${ddmm(card.range.from)}–${ddmm(card.range.to)}` : <>{monthLabel(card.month)} · {tab?.label ?? ROUND_LABEL[card.round]}{first && !live ? ` · ${ddmm(first.start)}–${ddmm(first.end)}` : ""}</>}
              {first && !first.complete && !live && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[12px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title="เป้านับถึงวันที่มีข้อมูลเท่านั้น">ข้อมูลถึง {ddmm(first.data_until)}</span>}
              {card.meta?.dev_fixture && <span className="ml-2 rounded bg-yellow-100 px-1.5 py-0.5 text-[12px] text-yellow-900 dark:bg-yellow-900/40 dark:text-yellow-200">ข้อมูลทดสอบ</span>}
            </div>
          )}
        </div>
        <span className="flex-1" />
        {card?.meta && (
          <span title={card.meta.stale_reason ?? "ตั๋ววันล่าสุดที่เข้าระบบ · เวลาที่คำนวณล่าสุด"}
            className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[12px] ${stale ? "border-gray-300 bg-gray-100 text-gray-600 dark:bg-white/5" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
            <span className={`mr-1.5 inline-block size-1.5 rounded-full ${stale ? "bg-gray-400" : "bg-emerald-500"}`} />
            ตั๋วถึง {ddmm(card.meta.ticket_until)} · อัปเดต {ddmm(card.meta.built_at)}{stale ? " · ข้อมูลเก่า" : ""}
          </span>
        )}
        <button onClick={exportXlsx} disabled={!card || loading || !!err} className={`${BOX} inline-flex h-8 items-center gap-1.5 px-3 text-[13px] hover:bg-gray-50 disabled:opacity-40 dark:hover:bg-white/5`}>
          <Download className="size-3.5" /> Excel
        </button>
      </div>

      {/* period */}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
        <Select value={month ?? card?.month ?? ""} onValueChange={(v) => { setMonth(v); setRound("r4"); setRange(null) }}>
          <SelectTrigger size="sm" aria-label="เดือน" className={`${BOX} h-8 gap-1.5 px-2.5 text-[13px] shadow-none`}><SelectValue placeholder="เดือน">{(month ?? card?.month) ? monthLabel((month ?? card?.month)!) : null}</SelectValue></SelectTrigger>
          <SelectContent position="popper" align="start">
            {(res?.months ?? []).map((m) => <SelectItem key={m} value={m} className="text-[13px]">{monthLabel(m)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Seg label="รอบ" value={range ? ("" as Round) : round} set={(v) => { setRange(null); setRound(v) }} disabled={loading} items={tabs.map((t) => [t.round, t.label, t.disabled])} />
        <div role="group" aria-label="ช่วงวันที่" className={`${BOX} inline-flex h-8 items-center gap-1 px-2 ${range ? "border-blue-300 bg-blue-50 dark:bg-blue-950/40" : ""}`}>
          <CalendarDays className="size-3.5 text-gray-400" />
          <input type="date" aria-label="ตั้งแต่วันที่" value={shown?.from ?? ""} min={minDay} max={maxDay} disabled={loading || !shown}
            onChange={(e) => pickFrom(e.target.value)} className="bg-transparent text-[13px] outline-none" />
          <span className="text-gray-400">–</span>
          <input type="date" aria-label="ถึงวันที่" value={shown?.to ?? ""} min={minDay} max={maxDay} disabled={loading || !shown}
            onChange={(e) => pickTo(e.target.value)} className="bg-transparent text-[13px] outline-none" />
          {range && <button type="button" aria-label="กลับไปดูตามรอบ" onClick={() => setRange(null)} className="text-gray-400 hover:text-gray-700"><X className="size-3.5" /></button>}
        </div>
      </div>

      {/* filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-gray-50/70 p-2 text-[13px] dark:border-white/10 dark:bg-white/[0.03]">
        <Seg label="บริษัท/ร่วม" value={owner} set={setOwner} items={[["all", "ทั้งหมด"], ["company", "บริษัท"], ["partner", "ร่วม"]]} />
        <Seg label="ขนาดรถ" value={size} set={setSize} items={[["all", "ML+MS"], ["ML", "ML"], ["MS", "MS"]]} />
        <FilterCombo label="Fleet" value={fl} set={(v) => { setFleet(v); setPlant("") }} all="ทุก Fleet" items={fleets} />
        <FilterCombo label="แพล้นท์" value={pl} set={setPlant} all="ทุกแพล้นท์" items={plants} />
        <div role="group" aria-label="สถานะ" className={`${BOX} inline-flex h-8 overflow-hidden p-0.5`}>
          {(["bad", "warn", "good"] as const).map((t) => {
            const on = tones.includes(t)
            return (
              <button key={t} type="button" aria-pressed={on} onClick={() => setTones((x) => (on ? x.filter((y) => y !== t) : [...x, t]))}
                className={`whitespace-nowrap rounded-md px-2 ${on ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : SEG_OFF}`}>
                <span className={on ? "" : TONE_TXT[t]}>{ICON[t]}</span> {TONE_LABEL[t]}
              </button>
            )
          })}
        </div>
        <SearchBox rows={all} q={q} setQ={setQ} onPick={onPick} />
        {filtered && <button type="button" onClick={clearAll} className="h-8 rounded-lg px-2 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-white/5">ล้างตัวกรอง</button>}
      </div>

      {err && <div className="rounded border border-red-200 bg-red-50 p-3 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">โหลดไม่ได้ · {err}</div>}
      {!err && loading && !card && <div className="p-6 text-[13px] text-gray-500">กำลังโหลด…</div>}
      {!err && !loading && !card && <div className="p-6 text-[13px] text-gray-500">ยังไม่มีข้อมูลเดือนนี้</div>}

      {card && !err && strip && (
        <StatusStrip cells={strip.cells} total={strip.total} />
      )}

      {card && !err && series && (
        <div className="mb-3 grid gap-3 @4xl:grid-cols-[minmax(190px,0.4fr)_minmax(0,1fr)]">
          <GaugeCard rev={gauge.rev} q={gauge.q} budget={!!fromBudget} />
          <StatusChart points={series.points} avg={series.avg} />
        </div>
      )}

      {card && !err && series && (
        <div className="mb-3 grid grid-cols-1 gap-3">
          <PerDayCard items={perDay} />
          <TargetBoard until={period ? ddmm(period.to) : undefined} blocks={[
            { k: "rev", title: "รายได้", noTargetLabel: "รถจอดซ่อม (ไม่มีฟลีท)", ...bandsRev },
            { k: "q", title: "คิว", noTargetLabel: "ไม่มีเป้าคิว (โม่เล็ก · UMO)", ...bandsQ },
            { k: "days", title: "วันทำงาน", ...bandsDays },
          ]} />
          <FleetOverview groups={fleetGroups} />
        </div>
      )}

      {card && !err && (
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-[14px] font-medium">รายคัน</h2>
          <span className="text-[12px] text-gray-500" style={{ fontVariantNumeric: "tabular-nums" }}>{fmtNum(rows.length)} แถว</span>
          <button onClick={exportXlsx} disabled={loading || !rows.length} className={`${BOX} ml-auto inline-flex h-8 items-center gap-1.5 px-3 text-[13px] hover:bg-gray-50 disabled:opacity-40 dark:hover:bg-white/5`}
            title="ดาวน์โหลดตารางตามตัวกรองที่เลือก">
            <Download className="size-3.5" /> Excel
          </button>
        </div>
      )}
      {card && !err && (
        <div ref={tableBox} className={`overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18] ${loading ? "opacity-60" : ""}`}>
          <table className="w-full border-collapse text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <thead className="sticky top-0 z-10 bg-gray-50 text-[12px] text-gray-500 dark:bg-[#14161f] dark:text-gray-400">
              <tr>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("fleet")} className={`w-[120px] ${th}`}>{sortBtn("fleet", "Fleet")}</th>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("name")} className={`${th}`}>{sortBtn("name", "คัน")}</th>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("pct")} className={`w-[190px] ${th}`} title="รายได้สะสมในรอบ · % = จริง ÷ เป้า">{sortBtn("pct", "รายได้ เป้า / จริง (%)")}</th>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("delta")} className={`hidden ${SHOW.delta} w-[110px] ${th}`} title="ยอดจริง − เป้า">{sortBtn("delta", "ขาด/เกิน ฿")}</th>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("q")} className={`hidden ${SHOW.q} w-[160px] ${th}`} title="คิว โม่ใหญ่ (โม่เล็กกับ UMO ไม่นับ Q)">{sortBtn("q", "Q เป้า / จริง (%)")}</th>
                <th rowSpan={2} scope="col" aria-sort={ariaSort("trips")} className={`hidden ${SHOW.days} w-[150px] ${th}`} title={`เป้า ${TRIPS_PER_DAY} เที่ยวต่อวันทำงาน · นับตั๋วสถานะปกติที่เป็นงานวิ่ง (ไม่นับค่าโอนย้าย ชดเชยเชื้อเพลิง บรรทัดเหมา)`}>{sortBtn("trips", "เที่ยว เป้า / จริง (%)")}</th>
                <th colSpan={DAYS.length} scope="colgroup" className={`hidden ${SHOW.days} border border-gray-200 dark:border-white/10 px-2 pt-1.5 pb-1 text-center font-medium`}>สถานะวันทำงาน</th>
              </tr>
              <tr>
                {DAYS.map((c) => (
                  <th key={c.k} scope="col" aria-sort={ariaSort(c.k)} className={`hidden ${SHOW.days} w-[54px] min-w-[54px] @6xl:w-[60px] @6xl:min-w-[60px] border border-gray-200 dark:border-white/10 px-1.5 py-1.5 text-center text-[11px] font-normal leading-tight`}>
                    {sortBtn(c.k, c.h, "text-center")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shownRows.map((r) => {
                const lt = card.meta?.fleet_ticket_until?.[r.fleet]
                const can = r.level === "truck" && !!r.plate && !!period
                const isOpen = can && openPlate === r.plate
                return (
                  <Fragment key={r.id}>
                    <Row r={r} late={lt && card.meta && lt < card.meta.ticket_until ? lt : undefined} open={isOpen}
                      onToggle={can ? () => setOpenPlate(isOpen ? null : r.plate!) : undefined} />
                    {isOpen && period && (
                      <tr><td colSpan={6 + DAYS.length} className="border border-gray-200 bg-gray-50/50 p-0 dark:border-white/10 dark:bg-white/[0.02]">
                        <TruckDetailPanel plate={r.plate!} from={period.from} to={period.to} />
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
              {!rows.length && (
                <tr><td colSpan={12} className="border border-gray-200 p-6 text-center text-gray-500 dark:border-white/10">
                  ไม่มีแถวที่ตรงกับตัวกรอง <button type="button" onClick={clearAll} className="ml-1 text-blue-600 underline">ล้างตัวกรอง</button>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {card && !err && rows.length > 0 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-[12px] text-gray-500" style={{ fontVariantNumeric: "tabular-nums" }}>
          <span>{fmtNum(page * perPage + 1)}–{fmtNum(page * perPage + shownRows.length)} จาก {fmtNum(rows.length)} คัน</span>
          <button type="button" aria-label="หน้าก่อน" disabled={page === 0} onClick={() => go(page - 1)}
            className={`${BOX} inline-flex size-7 items-center justify-center disabled:opacity-40`}><ChevronLeft className="size-3.5" /></button>
          <span>หน้า {page + 1} / {pages}</span>
          <button type="button" aria-label="หน้าถัดไป" disabled={page >= pages - 1} onClick={() => go(page + 1)}
            className={`${BOX} inline-flex size-7 items-center justify-center disabled:opacity-40`}><ChevronRight className="size-3.5" /></button>
        </div>
      )}
      {card && !err && (
        <div className="mt-2 text-[12px] text-gray-500">
          รายได้ เป้า / จริง (%) = รายได้สะสมในรอบ, % = จริง ÷ เป้า · ● 95% ขึ้นไป · ◆ 80–95% · ▼ ต่ำกว่า 80% · สถานะวันทำงาน นับเป็นคัน·วัน ช่องสีส้ม = สาเหตุหลักที่รถไม่ได้วิ่ง · กดหัวคอลัมน์เพื่อเรียง · * มีเที่ยวรอคิดราคา
        </div>
      )}
    </div>
  )
}
