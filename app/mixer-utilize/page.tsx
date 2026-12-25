"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, RefreshCw, RotateCcw, Search, X } from "lucide-react"
import {
  RANGE_MAX_DAYS, ROUND_LABEL, ddmm, filteredTrucks, rangeDays, statusSeries, gaugeTotals, budgetGauge, noQTruck, tripTarget, tripPct, TRIPS_PER_DAY, targetBands, perTruckDay, fleetOverview, fleetsOf, isSmall, flatRows, fmtNum, isStale, monthLabel, pctTone, plantsOf, roundTabs, suggestions,
  type Filters, type FlatRow, type TruckSize, type Level, type OwnerScope, type Round, type RoundDoc, type Scorecard, type Suggest,
  OWNER_LABEL, moneyWork, STATUS_LINES, workDayTarget } from "@/lib/lkb-delivery"
import { FOCUS_LABEL, alerts, inFocus, latestStatus, offByFleet, fleetSituation, plantRows, prevPeriod, statusStats, type Focus } from "@/lib/lkb-delivery-view"
import { liveOf, type LiveStatus, type LiveStatusResult } from "@/lib/lkb-live-status"
import { downloadXlsx } from "@/app/loss-making-truck/excel"
import { FleetOverview } from "./fleet-overview"
import { FilterCombo } from "./filter-combo"
import { TruckDetailCard } from "./truck-detail"
import { KpiCards, StatusStrip, TargetCards } from "./overview"
import { FleetTargetTile, OffTile, ParetoTile, SizeTile, TrendTile } from "./tiles"
import { PlantTile, SituationTile } from "./situation"
import { DataNote, TodoTile } from "./todo"
import { errText, isLogin, readJson } from "./load-error"
import { TODO_WINDOW, dataNotes, stillOpen, type Todo, type TodoItem } from "@/lib/lkb-todo"
import "./dash.css"
import { DarkSeg, DashTabs, HEAD_BTN, TONE, VIEW_OPTS, ViewCtx, pill, type View } from "./dash"
import { CARD, MUTED, NUM, STATUS_HEX, TONE_HEX, TONE_ICON, TONE_TXT, pctTxt, type Tone } from "./ui"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/** a filter pill on the report bar with a short fixed list */
function PillSelect({ label, value, shown, on = false, set, items, disabled }: { label: string; value: string; shown?: string; on?: boolean; set: (v: string) => void; items: [string, string, boolean?][]; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={set} disabled={disabled}>
      <SelectTrigger aria-label={label} className={`${pill(on)} !h-9 border-0 shadow-none [&>svg]:opacity-100 ${on ? "" : "[&>svg]:text-white/70"}`}>
        <span className={on ? "text-[#475467]" : "text-white/65"}>{label}</span><span className="font-semibold">{shown ?? items.find(([v]) => v === value)?.[1]}</span>
      </SelectTrigger>
      <SelectContent position="popper" align="start">{items.map(([v, l, off]) => <SelectItem key={v} value={v} disabled={off} className="text-[13px]">{l}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/**
 * ผลงานจัดส่งลาดกระบัง, laid out as the design canvas of 7/12/69: header → filters → ต้องดูวันนี้ → five KPI cards →
 * daily status + spread → fleet target + reasons → per-truck-day and fleet table → the truck table.
 * Kept from before: round tabs or any date range (≤ 62 days), Excel export of the table, the row popup with tickets.
 * Left out until there is a backend (user 7/12/69): notifications, row selection, มอบหมายติดตาม, ประวัติรถ.
 */
type Api = { success: boolean; months: string[]; data: Scorecard | null; error?: string }
type DayKey = keyof RoundDoc["days"]

const OWNER_TAG: Record<string, string> = {
  บริษัท: "bg-(--dash-hover) text-(--s1)",
  ร่วม: "bg-(--dash-mid) text-(--dash-ink-2)",
}
const TIER_LABEL: Record<"bad" | "warn" | "good", string> = { bad: "ต่ำกว่า 80%", warn: "80–99.9%", good: "ถึงเป้า 100%+" }
const DAYS: { k: DayKey; h: string; cause?: string }[] = [
  { k: "work", h: "วันทำงาน" }, { k: "repair", h: "วันซ่อม", cause: "ซ่อม" }, { k: "leave", h: "วันลา", cause: "ลา" },
  { k: "idle", h: "วันว่าง OP", cause: "ว่าง OP" }, { k: "recruit", h: "วันรอสรรหา", cause: "รอสรรหา" }, { k: "no_status", h: "ไม่ลงสถานะ", cause: "ไม่ลงสถานะ" },
]
// container-query classes: a column turns on once the table area is wide enough
/** the day columns under สถานะวันทำงาน: where the days went; วันทำงาน itself sits with the targets (user 10/12/69) */
const LOST_DAYS = DAYS.filter((c) => c.k !== "work")
const SHOW = { q: "@4xl:table-cell", trips: "@3xl:table-cell", days: "@5xl:table-cell", fleet: "@lg:table-cell" }

type SortKey = "name" | "fleet" | "pct" | "q" | "trips" | "tpd" | "driver" | "latest" | DayKey
const SORTERS: Record<SortKey, (r: FlatRow) => number | string> = {
  name: (r) => r.doc.truck_no || "\uffff", fleet: (r) => r.fleet, pct: (r) => r.doc.pct.rev_cum ?? 9, q: (r) => r.doc.pct.q_cum ?? 9, trips: (r) => tripPct(r.doc) ?? 9,
  latest: (r) => { const k = latestStatus(r.doc)?.k; return k ? "WRLISN".indexOf(k) : 9 }, // วิ่งงาน first, no status last
  tpd: (r) => (moneyWork(r.doc) ? r.doc.actual.trips / moneyWork(r.doc) : 9), driver: (r) => r.doc.days.leave + r.doc.days.recruit,
  work: (r) => r.doc.days.work, repair: (r) => r.doc.days.repair, leave: (r) => r.doc.days.leave, idle: (r) => r.doc.days.idle,
  recruit: (r) => r.doc.days.recruit, no_status: (r) => r.doc.days.no_status, lost: (r) => r.doc.days.lost,
}
const FOCUS_SORT: Record<Focus, { k: SortKey; dir: 1 | -1 }> = {
  lowwork: { k: "work", dir: 1 }, lowtrips: { k: "tpd", dir: 1 }, driver: { k: "driver", dir: -1 }, leave: { k: "leave", dir: -1 }, recruit: { k: "recruit", dir: -1 }, idle: { k: "idle", dir: -1 },
}
const noQ = noQTruck // โม่เล็ก and UMO (paid per trip) have no Q
/** Excel gets % as 96.8, not 0.968 (the shared helper writes plain numbers) */
const pct100 = (p: number | null) => (p == null ? null : Math.round(p * 1000) / 10)
/** an ISO time (UTC) as Bangkok "25/12 09:30": ddmm alone prints the UTC date and hour */
const bkk = (iso: string) => { const t = Date.parse(iso); return Number.isNaN(t) ? ddmm(iso) : ddmm(new Date(t + 7 * 3600_000).toISOString()) }
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10)
const sizeOf = (d: RoundDoc) => (d.truck_type === "MIXS" ? "MS" : "ML")

/** % of target with a slim bar, then จริง and เป้า on their own labelled lines */
function PctCell({ p, target, actual, dec = 0, star }: { p: number | null; target: number; actual: number; dec?: number; star?: number }) {
  const tone: Tone = pctTone(p)
  return (
    <div className="flex min-w-[76px] flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-semibold ${TONE_TXT[tone]}`}><span className="mr-0.5 text-[10px]" aria-hidden>{TONE_ICON[tone]}</span>{pctTxt(p)}</span>
        {star ? <span className="text-[11px] text-(--dash-warn)" title={`รอคิดราคา ${star} เที่ยว`}>*</span> : null}
      </div>
      <span className="block h-1 rounded-full bg-(--dash-mid)"><span className="block h-1 rounded-full" style={{ width: `${Math.min(1, p ?? 0) * 100}%`, background: TONE_HEX[tone] }} /></span>
      {/* which number is which, spelled out (user 10/12/69: "ระบุให้ชัดว่าตรงไหนเป้า อันไหนตัวเลขจริง") */}
      <span className="text-[11px] leading-tight"><span className={MUTED}>ทำได้</span> <b className="font-semibold">{fmtNum(actual, dec)}</b></span>
      <span className={`text-[11px] leading-tight ${MUTED}`}>เป้า {target ? fmtNum(target, dec) : "—"}</span>
    </div>
  )
}

const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUS_LINES.map((s) => [s.k, s.label]))
type NowStatus = { k: string; label: string; sub: string; title: string; live: boolean }
/**
 * สถานะล่าสุด (user 7/12/69: "ดึงสถานะจาก atms ล่าสุดมา"): the truck's status right now from the ATMS fleet API, so this one
 * column runs past the filter's last day on purpose. When ATMS has no answer for the truck, the last day with a daily status.
 */
function nowStatus(d: RoundDoc, live: LiveStatus | null): NowStatus | null {
  if (live) {
    const since = live.since ? ddmm(live.since) : ""
    // a code not in the table sits in ว่าง OP with a warning, same as the day columns (code table 7/12/69)
    const odd = live.known === false
    return { k: live.k, label: `${STATUS_LABEL[live.k]}${live.code ? ` · ${live.code}` : ""}${odd ? " ⚠" : ""}`, sub: since ? `ATMS ตอนนี้ · ตั้งแต่ ${since}` : "ATMS ตอนนี้",
      title: `ATMS ตอนนี้: ${live.name} ${live.code}${since ? ` ตั้งแต่ ${since} (${fmtNum(live.days)} วัน)` : ""}${odd ? ` · รหัส ${live.code || "(ว่าง)"} ไม่อยู่ในตารางรหัส นับเป็นว่าง OP ไว้ก่อน` : ""}`, live: true }
  }
  const last = latestStatus(d)
  return last ? { k: last.k, label: last.label, sub: ddmm(last.date), title: `สถานะรายวัน ${last.label} วันที่ ${ddmm(last.date)} (ATMS ไม่มีข้อมูลรถคันนี้ตอนนี้)`, live: false } : null
}

function Row({ r, late, open, onOpen, live }: { r: FlatRow; late?: string; open?: boolean; onOpen?: () => void; live: LiveStatus | null }) {
  const d = r.doc
  const last = nowStatus(d, live)
  const td = "whitespace-nowrap border-b border-(--dash-grid) px-2 py-2.5 align-top sm:px-3"
  return (
    <tr onClick={onOpen} aria-haspopup={onOpen ? "dialog" : undefined}
      className={`group ${onOpen ? "cursor-pointer" : ""} ${open ? "bg-(--dash-hover)/70" : "hover:bg-(--dash-hover)"}`}>
      <td className={`hidden ${SHOW.fleet} ${td}`}>
        <span className="block max-w-[130px] truncate font-medium" title={d.fleet ?? "รถจอดซ่อม"}>{(d.fleet ?? "รถจอดซ่อม").replace(/^\(Mixer S\)\s*/, "")}</span>
        <span className={`text-[11px] ${MUTED}`}>{sizeOf(d)}</span>
        {late && <span className="ml-1 rounded bg-(--dash-warn-bg) px-1 text-[11px] text-(--dash-warn)" title="ตั๋วฟลีทนี้มาช้ากว่าฟลีทอื่น เป้านับถึงวันนี้">ตั๋วถึง {ddmm(late)}</span>}
        {d.no_ticket && <span className="ml-1 rounded bg-(--dash-warn-bg) px-1 text-[11px] text-(--dash-warn)" title="ฟลีทนี้ยังไม่มีตั๋วในช่วงนี้ เลยยังไม่คิดเป้า">ยังไม่มีตั๋ว</span>}
      </td>
      {/* เบอร์รถ is the name of the row; the plate is the second line, smaller, and never stands in for the number
          (user 13/12/69: "เน้นโชว์เบอร์รถ และรองมาเป็นทะเบียน"). Not in the ATMS daily report or tickets = "ไม่มีเบอร์รถ". */}
      <th scope="row" className={`${td} max-w-[46vw] text-left font-normal @lg:max-w-[240px]`}>
        <span className="flex min-w-0 items-center gap-1.5">
          {d.truck_no ? <span className="shrink-0 text-[14px] font-bold">{d.truck_no}</span>
            : <span className={`shrink-0 text-[12px] ${MUTED}`} title="ไม่พบเบอร์รถของทะเบียนนี้ในรายงานรถประจำวันและตั๋ว">ไม่มีเบอร์รถ</span>}
          {r.owner && <span className={`shrink-0 rounded px-1.5 py-px text-[11px] font-medium ${OWNER_TAG[r.owner]}`}>{r.owner}</span>}
        </span>
        <span className={`block truncate text-[12px] ${MUTED}`}>{r.plate ?? d.plate ?? ""}{d.plant ?? r.sub ? ` · ${d.plant ?? r.sub}` : ""}</span>
      </th>
      <td className={td}><PctCell p={d.pct.rev_cum} target={d.target.rev_round} actual={d.actual.rev} star={d.actual.unpriced_trips} /></td>
      <td className={`hidden ${SHOW.q} ${td}`}>{noQ(d) ? <span className={MUTED}>—</span> : <PctCell p={d.pct.q_cum} target={d.target.q_round} actual={d.actual.q} />}</td>
      <td className={`hidden ${SHOW.trips} ${td}`}><PctCell p={tripPct(d)} target={tripTarget(d)} actual={d.actual.trips} /></td>
      <td className={`hidden ${SHOW.trips} ${td}`} title={`วันเสีย ${fmtNum(d.days.lost, 1)} (วันในรอบ − วันทำงาน)`}>
        <PctCell p={workDayTarget(d) > 0 ? d.days.work / workDayTarget(d) : null} target={workDayTarget(d)} actual={d.days.work} dec={1} />
      </td>
      <td className={`hidden ${SHOW.trips} ${td} !px-2`} title={last ? last.title : "ยังไม่มีสถานะ"}>
        {last ? <>
          <span className="flex items-center gap-1.5 font-medium"><span className="size-2 shrink-0 rounded-full" style={{ background: STATUS_HEX[last.k] }} />{last.label}</span>
          <span className={`block text-[11px] ${MUTED}`} style={NUM}>{last.sub}</span>
        </> : <span className={MUTED}>—</span>}
      </td>
      {LOST_DAYS.map((c) => {
        const v = d.days[c.k]
        const main = !!c.cause && c.cause === d.main_cause // biggest reason a truck didn't run → orange
        return (
          <td key={c.k} className={`hidden ${SHOW.days} ${td} !px-2 text-right ${main ? "bg-(--dash-warn-bg) font-semibold text-(--dash-warn)" : MUTED}`}
            title={main ? "สาเหตุหลัก" : undefined} style={NUM}>
            {v ? fmtNum(v) : ""}
          </td>
        )
      })}
      <td className={`${td} text-right`}>
        {onOpen && <button type="button" onClick={(e) => { e.stopPropagation(); onOpen() }} aria-label={`ดูตั๋วและวันทำงาน ${r.label}`}
          className="h-8 rounded-lg border border-(--dash-ring) px-3 text-[13px] font-medium text-(--s1) hover:bg-(--dash-hover)">ดู</button>}
      </td>
    </tr>
  )
}

/**
 * A date box that keeps what is typed to itself: Chrome fires a full date on every keystroke (typing the year gives
 * 0002-12-01), so the page only gets it on blur, Enter or a short pause, and only a real day between min and max.
 */
function DateField({ label, value, min, max, disabled, onCommit }: { label: string; value: string; min?: string; max?: string; disabled?: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const ok = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v >= "2000-01-01"
  const inRange = (v: string) => (!min || v >= min) && (!max || v <= max)
  // on blur / Enter: a whole date outside min–max goes to the nearest end, anything else snaps back
  const commit = (v: string, clamp: boolean) => {
    clearTimeout(timer.current)
    if (!ok(v) || (!clamp && !inRange(v))) { if (clamp) setDraft(null); return }
    const c = min && v < min ? min : max && v > max ? max : v
    setDraft(null)
    if (c !== value) onCommit(c)
  }
  return (
    <input type="date" aria-label={label} value={draft ?? value} min={min} max={max} disabled={disabled}
      onChange={(e) => { const v = e.target.value; setDraft(v); clearTimeout(timer.current); timer.current = setTimeout(() => commit(v, false), 700) }}
      onBlur={(e) => { if (draft != null) commit(e.target.value, true) }}
      onKeyDown={(e) => { if (e.key === "Enter") commit(e.currentTarget.value, true) }}
      className="bg-transparent text-[13px] font-semibold outline-none" />
  )
}

const KIND_LABEL: Record<Suggest["kind"], string> = { fleet: "ฟลีท", plant: "แพล้นท์", truck: "รถ" }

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
    <div className="relative min-w-[200px] flex-1 @3xl:max-w-[320px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-(--dash-mut)" />
      <input ref={ref} role="combobox" aria-expanded={show} aria-controls="lkb-suggest" aria-autocomplete="list" aria-label="ค้นฟลีท แพล้นท์ เลขรถ ทะเบียน"
        placeholder="ค้นฟลีท · แพล้นท์ · เลขรถ · ทะเบียน" value={q}
        aria-activedescendant={show ? `lkb-opt-${at}` : undefined}
        onChange={(e) => { setQ(e.target.value); setHi(0); setClosed(false) }}
        onFocus={() => { setFocus(true); setClosed(false) }} onBlur={() => setTimeout(() => setFocus(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(Math.max(0, Math.min(at + 1, list.length - 1))) }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(Math.max(at - 1, 0)) }
          else if (e.key === "Enter" && show && list[at]) { e.preventDefault(); pick(list[at]) }
          else if (e.key === "Escape") { setQ(""); ref.current?.blur() }
        }}
        className="h-10 w-full rounded-lg border border-(--dash-ring) bg-(--dash-surface) pl-9 pr-8 text-[14px] outline-none focus:border-(--dash-ink) focus:ring-2 focus:ring-(--dash-ring)" />
      {q && <button type="button" aria-label="ล้างคำค้น" onClick={() => setQ("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-(--dash-mut) hover:text-(--dash-ink-2)"><X className="size-4" /></button>}
      <ul id="lkb-suggest" role="listbox" hidden={!show} className={`${CARD} absolute left-0 right-0 top-11 z-30 max-h-80 overflow-auto py-1 shadow-lg`}>
        {list.map((s, i) => (
          <li key={`${s.kind}|${s.value}`} id={`lkb-opt-${i}`} role="option" aria-selected={i === at}
            onMouseDown={(e) => { e.preventDefault(); pick(s) }} onMouseEnter={() => setHi(i)}
            className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] ${i === at ? "bg-(--dash-hover)" : ""}`}>
            <span className={`w-12 shrink-0 text-[11px] ${MUTED}`}>{KIND_LABEL[s.kind]}</span>
            <span className="truncate font-medium">{s.label}</span>
            <span className={`ml-auto truncate pl-2 text-[12px] ${MUTED}`}>{s.sub}</span>
          </li>
        ))}
      </ul>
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
  const [focus, setFocus] = useState<Focus | null>(null)
  // trucks with at least one day of a reason (user 7/12/69: "Filter ตามสาเหตุ เช่น วันลา วันว่าง OP วันซ่อม"); several = any of them
  const [causes, setCauses] = useState<DayKey[]>([])
  const [q, setQ] = useState("")
  const [openRow, setOpenRow] = useState<FlatRow | null>(null)
  const closeCard = useCallback(() => setOpenRow(null), [])
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "pct", dir: 1 })
  const [res, setRes] = useState<Api | null>(null)
  const [err, setErr] = useState<{ text: string; login: boolean } | null>(null)
  const [doneKey, setDoneKey] = useState("")
  const [loadedAt, setLoadedAt] = useState(0)
  const [nonce, setNonce] = useState(0)
  const [view, setView] = useState<{ view: View; stamp: number }>({ view: "chart", stamp: 0 })

  const key = `${month}|${round}|${owner}|${range?.from}|${range?.to}|${nonce}`
  useEffect(() => {
    const ac = new AbortController()
    const p = new URLSearchParams(range ? { from: range.from, to: range.to, owner } : { round, owner, ...(month ? { month } : {}) })
    fetch(`/api/lkb-delivery?${p}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => readJson<Api>(r))
      .then((j) => { setRes(j); setErr(null); setLoadedAt(Date.now()) })
      .catch((e) => { if (!ac.signal.aborted) setErr({ text: errText(e), login: isLogin(e) }) })
      .finally(() => { if (!ac.signal.aborted) setDoneKey(key) })
    return () => ac.abort()
  }, [key, month, round, owner, range])
  const loading = doneKey !== key
  // สถานะตอนนี้จาก ATMS: once on open and on รีเฟรช; the server caches it 5 minutes
  const [atms, setAtms] = useState<LiveStatusResult | null>(null)
  useEffect(() => {
    const ac = new AbortController()
    fetch("/api/lkb-delivery/live", { signal: ac.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.success) setAtms(j.data) })
      .catch(() => {})
    return () => ac.abort()
  }, [nonce])
  // "วันนี้ต้องทำอะไร": the newest status day, whatever month or round is picked
  const [todo, setTodo] = useState<{ data: Todo | null; failed: boolean }>({ data: null, failed: false })
  useEffect(() => {
    const ac = new AbortController()
    fetch("/api/lkb-delivery/todo", { signal: ac.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!ac.signal.aborted) setTodo({ data: j?.data ?? null, failed: !j?.data }) })
      .catch(() => { if (!ac.signal.aborted) setTodo({ data: null, failed: true }) })
    return () => ac.abort()
  }, [nonce])
  const liveTrucks = useMemo(() => atms?.trucks ?? {}, [atms])

  const card = res?.data ?? null
  const all = useMemo(() => card?.rows ?? [], [card])
  const tabs = useMemo(() => roundTabs(card?.meta), [card])
  const fleets = useMemo(() => fleetsOf(all), [all])
  const fl = fleets.includes(fleet) ? fleet : "" // missing from this month → all
  const plants = useMemo(() => plantsOf(all.filter((d) => !fl || (d.fleet ?? "รถจอดซ่อม") === fl)), [all, fl])
  const pl = plants.includes(plant) ? plant : ""
  const f: Filters = { level, owner: card?.owner ?? owner, fleet: fl, plant: pl, tones, q, size }
  // the table: filters, then the ▼◆● chips and a "ต้องดูวันนี้" focus on top
  const base = useMemo(() => (card ? flatRows(card.rows, { ...f, tones: [] }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, f.owner, fl, pl, q, size])
  // how many trucks the table would show for each reason, after the other table filters
  const causeCount = useMemo(() => {
    const n = {} as Record<string, number>
    for (const r of base) {
      if ((tones.length && !tones.includes(pctTone(r.doc.pct.rev_cum))) || (focus && !inFocus(r.doc, focus))) continue
      for (const c of DAYS) if (c.cause && r.doc.days[c.k] > 0) n[c.k] = (n[c.k] ?? 0) + 1
    }
    return n
  }, [base, tones, focus])
  const toggleCause = (k: DayKey) => setCauses((x) => {
    const next = x.includes(k) ? x.filter((y) => y !== k) : [...x, k]
    if (next.length === 1) setSort({ k: next[0], dir: -1 }) // most days of that reason first
    return next
  })
  const tierCount = useMemo(() => {
    const n = { bad: 0, warn: 0, good: 0 } as Record<string, number>
    for (const r of base) { const t = pctTone(r.doc.pct.rev_cum); if (t in n) n[t]++ }
    return n
  }, [base])
  const rows = useMemo(() => {
    const list = base.filter((r) => (!tones.length || tones.includes(pctTone(r.doc.pct.rev_cum))) && (!focus || inFocus(r.doc, focus)) && (!causes.length || causes.some((k) => r.doc.days[k] > 0)))
    const by = sort.k === "latest" ? (r: FlatRow) => { const k = nowStatus(r.doc, liveOf(liveTrucks, r.doc.plate))?.k; return k ? "WRLISN".indexOf(k) : 9 } : SORTERS[sort.k]
    return list.sort((a, b) => {
      const x = by(a), y = by(b)
      return (typeof x === "string" ? x.localeCompare(String(y), "th") : x - (y as number)) * sort.dir
    })
  }, [base, tones, focus, causes, sort, liveTrucks])
  const filtered = !!(fl || pl || owner !== "all" || size !== "all")
  // charts and cards: the trucks the page filters leave (search and table chips stay with the table)
  const onScreen = useMemo(() => (card ? filteredTrucks(card.rows, { ...f, q: "", tones: [] }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, f.owner, fl, pl, size])
  const series = useMemo(() => (all[0] ? statusSeries(onScreen, all[0].start) : null), [onScreen, all])
  const stats = useMemo(() => statusStats(series?.points ?? []), [series])
  const fleetGroups = useMemo(() => fleetOverview(onScreen), [onScreen])
  const offRows = useMemo(() => offByFleet(onScreen, series?.points.length ?? 0, (t) => `${(t.fleet ?? "จอดซ่อม").replace(/^\(Mixer S\)\s*/, "")}${fleetGroups.length > 1 ? (isSmall(t) ? " MS" : " ML") : ""}`), [onScreen, series, fleetGroups])
  const perDay = useMemo(() => perTruckDay(onScreen), [onScreen])
  const bands = useMemo(() => ({ rev: targetBands(onScreen, "rev"), q: targetBands(onScreen, "q"), days: targetBands(onScreen, "days") }), [onScreen])
  const warn = useMemo(() => alerts(onScreen, stats, perDay, fleetGroups), [onScreen, stats, perDay, fleetGroups])
  // overall target = the budget sheet's totals for this period (user 6/12/69); per-truck targets when a filter the sheet can't split is on
  const period = card?.range ?? (all[0] ? { from: all[0].start, to: all[0].data_until < all[0].end ? all[0].data_until : all[0].end } : null)
  const fromBudget = card && period ? budgetGauge(card.budget ?? [], onScreen, period, { ...f, q: "", tones: [] }, card.lag) : null
  const gauge = fromBudget ?? gaugeTotals(onScreen)
  // the same days of the month before, whatever round or range is on screen (user 10/12/69: "เทียบช่วงเวลาเดียวกันของเดือนที่แล้ว … ตามรอบ").
  // One more read of the same route; the page filters apply to it too, so a fleet is compared with itself.
  const before = useMemo(() => (period ? prevPeriod(period) : null), [period?.from, period?.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const [prevRes, setPrevRes] = useState<{ key: string; rows: RoundDoc[] } | null>(null)
  // months still taking tickets: last month's fleets stop at the same days as this month's, so ▲▼ compares like with like
  const like = period && period.from.slice(0, 7) === period.to.slice(0, 7) && card?.lag?.[period.to.slice(0, 7)] ? period.to.slice(0, 7) : ""
  const prevKey = before ? `${before.from}|${before.to}|${owner}|${like}` : ""
  useEffect(() => {
    if (!before) return
    const ac = new AbortController()
    fetch(`/api/lkb-delivery?${new URLSearchParams({ from: before.from, to: before.to, owner, ...(like ? { like } : {}) })}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Api | null) => { if (!ac.signal.aborted) setPrevRes({ key: prevKey, rows: j?.success && j.data ? j.data.rows : [] }) })
      .catch(() => { if (!ac.signal.aborted) setPrevRes({ key: prevKey, rows: [] }) })
    return () => ac.abort()
  }, [prevKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const prevTrucks = useMemo(() => (prevRes && prevRes.key === prevKey ? filteredTrucks(prevRes.rows, { ...f, q: "", tones: [] }).filter((d) => d.level === "truck") : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prevRes, prevKey, f.owner, fl, pl, size])
  const prevLabel = before ? `${ddmm(before.from)}–${ddmm(before.to)}` : ""
  const prevTotals = useMemo(() => {
    if (!prevTrucks.length) return null
    const g = gaugeTotals(prevTrucks)
    return { label: prevLabel, rev: g.rev.actual, q: g.q.actual, trips: prevTrucks.reduce((t, d) => t + d.actual.trips, 0), work: prevTrucks.reduce((t, d) => t + (d.days.work ?? 0), 0) }
  }, [prevTrucks, prevLabel])
  const prevStatus = useMemo(() => (prevTrucks.length && before ? { label: prevLabel, stats: statusStats(statusSeries(prevTrucks, before.from).points) } : undefined), [prevTrucks, before, prevLabel])

  const todoMine = useMemo(() => (todo.data?.items ?? []).filter((x) => (owner === "all" || x.owner === owner) && (!fl || x.fleet === fl) && (!pl || x.plant === pl) && (size === "all" || x.size === size)), [todo, owner, fl, pl, size])
  const todoOpen = useMemo(() => todoMine.filter((x) => stillOpen(x, liveOf(liveTrucks, x.plate))), [todoMine, liveTrucks])
  const notes = card && period ? dataNotes(onScreen, card.lag, period, (todo.data?.missing ?? []).filter((m) => !!card.range && m.date >= period.from && m.date <= period.to), card.range ? null : card.meta?.day_until) : []
  // a to-do is about the newest status days: open the truck's row when the period on screen reaches that day, else the
  // to-do's own window (no target figures: they belong to a period)
  const [todoCard, setTodoCard] = useState<{ item: TodoItem; from: string; to: string } | null>(null)
  const closeTodoCard = useCallback(() => setTodoCard(null), [])
  const openPlate = (plate: string) => {
    const doc = all.find((d) => d.level === "truck" && d.plate === plate)
    const asOf = todo.data?.asOf
    if (doc && period && (!asOf || (doc.status_until ?? period.to) >= asOf)) {
      setOpenRow({ id: plate, level: "truck", label: doc.truck_no || plate, plate, owner: OWNER_LABEL[doc.owner ?? ""], fleet: doc.fleet ?? "", sub: doc.plant ?? "", doc })
      return
    }
    const item = todo.data?.items.find((x) => x.plate === plate)
    if (item && asOf) setTodoCard({ item, from: addDays(asOf, -(TODO_WINDOW - 1)), to: asOf })
  }

  // rows per page: "พอดีจอ" fits one screen (user 6/12/69), or a fixed 10 / 25 / 50
  const tableBox = useRef<HTMLDivElement>(null)
  const [fitRows, setFitRows] = useState(15)
  const [pageSize, setPageSize] = useState<"fit" | "10" | "25" | "50">("fit")
  useEffect(() => {
    const el = tableBox.current
    if (!el) return
    let box: HTMLElement | null = el.parentElement
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    const view = box ?? document.documentElement
    const fit = () => {
      const cs = getComputedStyle(view)
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
      const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 60
      const row = el.querySelector("tbody tr")?.getBoundingClientRect().height || 64
      setFitRows(Math.max(5, Math.floor((view.clientHeight - pad - head - 140) / row)))
    }
    const ro = new ResizeObserver(fit)
    ro.observe(view)
    return () => ro.disconnect()
  }, [card])
  const perPage = pageSize === "fit" ? fitRows : Number(pageSize)
  // rows per page is left out of the key: a window resize keeps the row the user was on instead of going back to page 1
  const pageKey = JSON.stringify([card?.month, card?.round, card?.range, f.owner, fl, pl, tones, focus, causes, q, size, sort])
  const [pg, setPg] = useState({ k: "", n: 0, per: 15 })
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const page = pg.k === pageKey ? Math.min(Math.floor((pg.n * pg.per) / perPage), pages - 1) : 0
  const go = (n: number) => setPg({ k: pageKey, n: Math.max(0, Math.min(pages - 1, n)), per: perPage })
  const shownRows = rows.slice(page * perPage, (page + 1) * perPage)
  const pageNums = Array.from(new Set([0, page - 1, page, page + 1, pages - 1].filter((n) => n >= 0 && n < pages))).sort((a, b) => a - b)

  const onPick = (s: Suggest) => {
    if (s.kind === "plant") { setPlant(s.value); setQ("") }
    else if (s.kind === "fleet") { setFleet(s.value); setQ("") }
    else setQ(s.value)
  }
  const clearAll = () => { setFleet(""); setPlant(""); setOwner("all"); setSize("all") }
  const clearTable = () => { setTones([]); setQ(""); setFocus(null); setCauses([]) }
  const pickFocus = (x: Focus) => {
    setFocus(x); setTones([]); setQ(""); setSort(FOCUS_SORT[x])
    requestAnimationFrame(() => document.getElementById("vehicles")?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }
  const head = (k: SortKey) => () => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))
  const arrow = (k: SortKey) => sort.k === k ? (sort.dir === 1 ? <ArrowUp className="inline size-3" /> : <ArrowDown className="inline size-3" />) : null
  const ariaSort = (k: SortKey) => (sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined)

  const stale = card ? isStale(card.meta?.built_at, loadedAt) : false
  const first = all[0]
  const tab = card?.range ? undefined : tabs.find((t) => t.round === (card?.round ?? round))
  const live = tab?.label.startsWith("ถึงล่าสุด")
  const shown = range ?? (first ? { from: first.start, to: first.data_until < first.end ? first.data_until : first.end } : null)
  const minDay = res?.months?.length ? `${res.months[res.months.length - 1]}-01` : undefined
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
    const head = ["Fleet", "แพล้นท์", "เลขรถ", "ทะเบียน", "บริษัท/ร่วม", "รายได้ เป้า (฿)", "รายได้ ทำได้ (฿)", "% รายได้", "ขาด/เกิน (฿)",
      "Q เป้า", "Q ทำได้", "% Q", ...DAYS.map((c) => c.h), "วันทำงาน เป้า", "% วันทำงาน", "เที่ยวงาน เป้า", "เที่ยวงาน ทำได้", "% เที่ยว", "สถานะล่าสุด", "ที่มา / ตั้งแต่"]
    const body = rows.map((r) => {
      const d = r.doc, wt = workDayTarget(d)
      return [d.fleet ?? "", d.plant ?? "", d.truck_no ?? "", d.plate ?? "", r.owner ?? "",
        d.target.rev_round || null, d.actual.rev, pct100(d.pct.rev_cum), d.target.rev_round ? d.actual.rev - d.target.rev_round : null,
        noQ(d) ? null : d.target.q_round || null, noQ(d) ? null : d.actual.q, noQ(d) ? null : pct100(d.pct.q_cum), ...DAYS.map((c) => d.days[c.k]), wt > 0 ? Math.round(wt * 10) / 10 : null, pct100(wt > 0 ? d.days.work / wt : null), tripTarget(d) || null, d.actual.trips, pct100(tripPct(d)), nowStatus(d, liveOf(liveTrucks, d.plate))?.label ?? "", nowStatus(d, liveOf(liveTrucks, d.plate))?.sub ?? ""]
    })
    const per = card.range ? `${card.range.from}_${card.range.to}` : `${card.month}_${card.round}`
    const tag = [per, f.owner, size === "all" ? "" : size, fl, pl].filter(Boolean).join("_")
    const sheet = card.range ? `${ddmm(card.range.from)}-${ddmm(card.range.to)}`.replaceAll("/", ".") : `${monthLabel(card.month)} ${tab?.label ?? ROUND_LABEL[card.round]}`
    downloadXlsx(`ผลงานจัดส่งลาดกระบัง_${tag}.xlsx`, [{ name: sheet, rows: [head, ...body] }])
  }

  const th = "whitespace-nowrap border-b border-(--dash-ring) bg-(--dash-surface) px-2 py-2.5 sm:px-3 text-left align-bottom text-[12px] font-medium text-(--dash-mut)"
  const sortBtn = (k: SortKey, label: string) => (
    <button type="button" onClick={head(k)} className="inline-flex items-center gap-0.5 hover:text-(--dash-ink)">{label}{arrow(k)}</button>
  )
  const ready = card && !err

  return (
    <ViewCtx.Provider value={view}>
    <div className="dash @container min-h-screen rounded-[14px] text-[13px]">
      {loading && <div role="status" aria-live="polite" className="h-[3px] overflow-hidden bg-(--dash-hover)"><div className="h-[3px] w-[45%] animate-pulse bg-(--dash-ink)" /><span className="sr-only">กำลังโหลดข้อมูล</span></div>}
      <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-3 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        {/* pill tabs → one report block (dark bar with filters and tools, KPI strip under it) → numbered tiles:
            HR's one-page dashboard of 10/12/69 (user 13/12/69: "rebuild it") */}
        <div className="flex flex-wrap items-center gap-3">
          <DashTabs tabs={[{ id: "util", label: "Truck Utilization" }]} value="util" onChange={() => {}} />
          {first && !first.complete && !live && <span className="rounded bg-(--dash-warn-bg) px-1.5 py-0.5 text-[12px] text-(--dash-warn)" title="เป้านับถึงวันที่มีข้อมูลเท่านั้น">ข้อมูลถึง {ddmm(first.data_until)}</span>}
          {card?.meta?.dev_fixture && <span className="rounded bg-(--dash-warn-bg) px-1.5 py-0.5 text-[12px] text-(--dash-warn)">ข้อมูลทดสอบ</span>}
        </div>

        <section aria-label="ภาพรวมการใช้รถ" className="overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-white" style={{ background: TONE.head }}>
            <h1 id="page-title" className="text-[14px] font-bold tracking-wide" title="ผลงานจัดส่งลาดกระบัง · ตั๋ว LB จาก ATMS + สถานะรถรายวัน">TRUCK UTILIZATION REPORT</h1>
            {card?.meta && (
              <span title={card.meta.stale_reason ?? "เวลาที่คำนวณล่าสุด · ตั๋ววันล่าสุดที่เข้าระบบ · สถานะรถวันล่าสุด (รายได้และเป้านับถึงวันที่มีตั๋ว)"} className={`text-[11.5px] ${stale ? "font-semibold text-[#fcd34d]" : "text-white/70"}`} style={NUM}>
                ณ {ddmm(card.meta.built_at)} · ตั๋วถึง {ddmm(card.meta.ticket_until)}{card.meta.day_until && card.meta.day_until > card.meta.ticket_until ? ` · สถานะถึง ${ddmm(card.meta.day_until)}` : ""}{stale ? " · ข้อมูลเก่า" : ""}
              </span>
            )}
            <span className="flex flex-wrap items-center gap-1.5">
              <Select value={month ?? card?.month ?? ""} onValueChange={(v) => { setMonth(v); setRound("r4"); setRange(null) }}>
                <SelectTrigger aria-label="เดือน" className={`${pill(false)} !h-9 border-0 shadow-none [&>svg]:text-white/70 [&>svg]:opacity-100`}>
                  <span className="text-white/65">เดือน</span><span className="font-semibold"><SelectValue placeholder="เดือน">{(month ?? card?.month) ? monthLabel((month ?? card?.month)!) : null}</SelectValue></span>
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  {(res?.months ?? []).map((m) => <SelectItem key={m} value={m} className="text-[13px]">{monthLabel(m)}</SelectItem>)}
                </SelectContent>
              </Select>
              <PillSelect label="รอบ" value={range ? "" : round} shown={range ? "เลือกวันเอง" : tab?.label ?? ROUND_LABEL[round]} set={(v) => { setRange(null); setRound(v as Round) }} disabled={loading} items={tabs.map((t) => [t.round, t.label, t.disabled])} />
              <FilterCombo dark label="ฟลีท" value={fl} set={(v) => { setFleet(v); setPlant("") }} all="ทุกฟลีท" items={fleets} />
              <FilterCombo dark label="แพล้นท์" value={pl} set={setPlant} all="ทุกแพล้นท์" items={plants} />
              <PillSelect label="ประเภทรถ" value={owner} on={owner !== "all"} set={(v) => setOwner(v as OwnerScope)} items={[["all", "ทุกประเภท"], ["company", "บริษัท"], ["partner", "ร่วม"]]} />
              <PillSelect label="ขนาดโม่" value={size} on={size !== "all"} set={(v) => setSize(v as TruckSize)} items={[["all", "ML+MS"], ["ML", "ML"], ["MS", "MS"]]} />
              <span role="group" aria-label="ช่วงวันที่" className={`${pill(!!range)} gap-1`} style={{ colorScheme: range ? "light" : "dark" }}>
                <span className={range ? "text-(--dash-mut)" : "text-white/65"}>ช่วง</span>
                {/* not disabled while loading: a newer date replaces the request (the fetch aborts the old one) */}
                <DateField label="ตั้งแต่วันที่" value={shown?.from ?? ""} min={minDay} max={maxDay} disabled={!shown} onCommit={pickFrom} />
                <span className="opacity-60">–</span>
                <DateField label="ถึงวันที่" value={shown?.to ?? ""} min={minDay} max={maxDay} disabled={!shown} onCommit={pickTo} />
                {range && <button type="button" aria-label="กลับไปดูตามรอบ" onClick={() => setRange(null)} className="cursor-pointer text-(--dash-mut) hover:text-(--dash-ink-2)"><X className="size-4" /></button>}
              </span>
              {filtered && (
                <button type="button" onClick={clearAll} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-white/85 hover:bg-white/10 hover:text-white">
                  <RotateCcw className="size-3.5" />ล้าง
                </button>
              )}
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              {prevTotals && <span className="mr-1 text-[11.5px] text-white/70" style={NUM}>▲▼ และ “เดือนก่อน” = {prevTotals.label}</span>}
              <button type="button" onClick={() => setNonce((n) => n + 1)} disabled={loading} className={HEAD_BTN}><RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />รีเฟรช</button>
              <button type="button" onClick={exportXlsx} disabled={!card || loading || !!err} title="ดาวน์โหลดตารางรายคันตามตัวกรอง (Excel)" className={HEAD_BTN}><Download className="size-3.5" />Excel</button>
              <span className="ml-1 text-[11.5px] text-white/70">ทั้งหน้า</span>
              <DarkSeg label="มุมมองทั้งหน้า" value={view.view} options={VIEW_OPTS} onChange={(v) => setView((x) => ({ view: v, stamp: x.stamp + 1 }))} />
            </span>
          </div>
          {ready && series && (
            <div className="grid gap-px bg-(--dash-grid) @[1400px]:grid-cols-[5fr_5fr_6fr]">
              <TargetCards rev={gauge.rev} q={gauge.q} groups={fleetGroups} perDay={perDay} budget={!!fromBudget} onFocus={pickFocus} prev={prevTotals} />
              <StatusStrip stats={stats} a={warn} prev={prevStatus} onFocus={pickFocus} />
            </div>
          )}
        </section>

        {err && <div role="alert" className="rounded-[14px] border border-(--dash-down) bg-(--dash-down-bg) p-4 text-[14px] text-(--dash-down)">
          โหลดไม่ได้ · {err.text}{" "}
          {err.login ? <a href={`/login?callbackUrl=${encodeURIComponent("/mixer-utilize")}`} className="ml-2 font-semibold underline">เข้าระบบใหม่</a>
            : <button type="button" onClick={() => setNonce((n) => n + 1)} className="ml-2 font-semibold underline">ลองใหม่</button>}</div>}
        {!err && loading && !card && <KpiCards rev={{ target: 0, actual: 0, trucks: 0 }} q={{ target: 0, actual: 0, trucks: 0 }} stats={[]} points={[]} pass={{ pass: 0, of: 0 }} loading />}
        {!err && !loading && !card && <div className={`${CARD} p-8 text-center ${MUTED}`}>ยังไม่มีข้อมูลเดือนนี้</div>}

        {ready && series && (
          <>
            {/* HR's MANPOWER REPORT grid (user 14/12/69): target 1:2:1 · what is short 2:1:1 · then the full-width tables */}
            <DataNote lines={notes} />
            <div className="grid grid-flow-row-dense gap-3 @[760px]:grid-cols-2 @[1240px]:grid-cols-4">
              <FleetTargetTile groups={fleetGroups} />
              <TrendTile points={series.points} avg={series.avg} />
              <SizeTile groups={fleetGroups} bands={bands} />
              <ParetoTile groups={fleetGroups} onPick={(r) => { setFleet(r.fleet); setPlant(r.plant ?? "") }} />
              <TodoTile todo={todo.data} failed={todo.failed} items={todoOpen} moved={todoMine.length - todoOpen.length} onOpen={openPlate} />
              <OffTile rows={offRows} />
              <SituationTile items={fleetSituation(fleetGroups)} period={range && shown ? `${ddmm(shown.from)}–${ddmm(shown.to)}` : tab?.label ?? "ช่วงที่เลือก"} />
              <PlantTile rows={plantRows(fleetGroups)} />
              <FleetOverview groups={fleetGroups} />
            </div>
          </>
        )}

        {ready && !all.length && !loading && (
          <div role="status" className={`${CARD} flex flex-col items-center gap-2 p-8 text-center`}>
            <p className="text-[14px] font-medium text-(--dash-ink-2)">{card.range ? "ช่วงนี้ยังไม่มีข้อมูลรายคัน" : "เดือนนี้ยังไม่มีข้อมูลรายคัน"}</p>
            <p className={`text-[12.5px] ${MUTED}`}>ตัวเลขอาจกำลังคำนวณใหม่ รอสักครู่แล้วกดรีเฟรช</p>
            <button type="button" onClick={() => setNonce((n) => n + 1)} className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-(--dash-ring) px-3 text-[13px] font-semibold text-(--s1) hover:bg-(--dash-hover)"><RefreshCw className="size-3.5" />รีเฟรช</button>
          </div>
        )}
        {ready && all.length > 0 && (
          <section id="vehicles" aria-labelledby="t-vehicles" className={`${CARD} flex scroll-mt-4 flex-col overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-white" style={{ background: TONE.head }}>
              <h2 id="t-vehicles" className="text-[12.5px] font-bold"><span className="opacity-80">4.4</span> รายคัน</h2>
              <span className="text-[11.5px] text-white/70" style={NUM}>{fmtNum(rows.length)} คัน</span>
              <span className="flex-1" />
              <button type="button" onClick={exportXlsx} disabled={loading || !rows.length} className={`${HEAD_BTN} !h-7`} title="ดาวน์โหลดตารางตามตัวกรอง"><Download className="size-3.5" />Excel</button>
            </div>
            <div className="flex flex-col gap-2.5 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <SearchBox rows={all} q={q} setQ={setQ} onPick={onPick} />
              </div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ระดับรายได้เทียบเป้า">
                <button type="button" aria-pressed={!tones.length} onClick={() => setTones([])}
                  className={`h-8 rounded-full border px-3 text-[13px] ${!tones.length ? "border-(--dash-ink) bg-(--dash-ink) text-(--dash-page)" : "border-(--dash-ring) hover:bg-(--dash-hover)"}`}>
                  ทั้งหมด <span className="opacity-70" style={NUM}>{fmtNum(base.length)}</span></button>
                {(["bad", "warn", "good"] as const).map((t) => {
                  const on = tones.includes(t)
                  return (
                    <button key={t} type="button" aria-pressed={on} onClick={() => setTones((x) => (on ? x.filter((y) => y !== t) : [...x, t]))}
                      className={`h-8 rounded-full border px-3 text-[13px] ${on ? "border-(--dash-ink) bg-(--dash-ink) text-(--dash-page)" : "border-(--dash-ring) hover:bg-(--dash-hover)"}`}>
                      <span className={on ? "" : TONE_TXT[t]}>{TONE_ICON[t]}</span> {TIER_LABEL[t]} <span className="opacity-70" style={NUM}>{fmtNum(tierCount[t] ?? 0)}</span>
                    </button>
                  )
                })}
                {focus && (
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-(--dash-hover) pl-3 pr-1.5 text-[13px] font-medium text-(--s1)">
                    {FOCUS_LABEL[focus]}
                    <button type="button" aria-label="เลิกกรองเรื่องนี้" onClick={() => setFocus(null)} className="rounded-full p-0.5 hover:bg-(--dash-hover)"><X className="size-3.5" /></button>
                  </span>
                )}
                {(tones.length > 0 || focus || q || causes.length > 0) && <button type="button" onClick={clearTable} className="h-8 px-2 text-[13px] font-semibold text-(--s1) hover:underline">ล้างทั้งหมด</button>}
              </div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="สาเหตุที่รถไม่ได้วิ่ง">
                <span className={`text-[12px] font-medium ${MUTED}`}>สาเหตุ</span>
                {DAYS.filter((c) => c.cause).map((c) => {
                  const on = causes.includes(c.k)
                  const code = { repair: "R", leave: "L", idle: "I", recruit: "S", no_status: "N" }[c.k as string] ?? "N"
                  return (
                    <button key={c.k} type="button" aria-pressed={on} onClick={() => toggleCause(c.k)} title={`รถที่มี${c.h}อย่างน้อย 1 วัน`}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${on ? "border-(--dash-ink) bg-(--dash-ink) text-(--dash-page)" : "border-(--dash-ring) hover:bg-(--dash-hover)"}`}>
                      <span className="size-2 rounded-sm" style={{ background: STATUS_HEX[code] }} />{c.h} <span className="opacity-70" style={NUM}>{fmtNum(causeCount[c.k] ?? 0)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div ref={tableBox} className={`overflow-x-auto border-t border-(--dash-ring) ${loading ? "opacity-60" : ""}`}>
              <table className="w-full border-collapse text-[13px]" style={NUM}>
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th rowSpan={2} scope="col" aria-sort={ariaSort("fleet")} className={`hidden ${SHOW.fleet} ${th}`}>{sortBtn("fleet", "ฟลีท")}</th>
                    <th rowSpan={2} scope="col" aria-sort={ariaSort("name")} className={th}>{sortBtn("name", "เบอร์รถ")}<span className="block text-[11px] font-normal">ทะเบียน · แพล้นท์</span></th>
                    <th scope="colgroup" className={`${th} border-t-2 !border-t-blue-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--s1)`}>เทียบเป้า</th>
                    <th aria-hidden className={`hidden ${SHOW.q} ${th} border-t-2 !border-t-blue-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--s1)`} />
                    <th aria-hidden className={`hidden ${SHOW.trips} ${th} border-t-2 !border-t-blue-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--s1)`} />
                    <th aria-hidden className={`hidden ${SHOW.trips} ${th} border-t-2 !border-t-blue-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--s1)`} />
                    <th scope="colgroup" className={`hidden ${SHOW.trips} ${th} border-t-2 !border-t-teal-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--dash-ink-2) !px-2`}>สถานะวันทำงาน</th>
                    <th colSpan={LOST_DAYS.length} scope="colgroup" className={`hidden ${SHOW.days} ${th} border-t-2 !border-t-teal-600 !pb-0 !pt-1.5 text-[11px] font-semibold !text-(--dash-ink-2)`}>คัน·วัน ในช่วง</th>
                    <th rowSpan={2} scope="col" className={th}><span className="sr-only">ดูรายละเอียด</span></th>
                  </tr>
                  <tr>
                    <th scope="col" aria-sort={ariaSort("pct")} className={th} title="รายได้สะสมในช่วง · % = ทำได้ ÷ เป้า">{sortBtn("pct", "รายได้ % เป้า")}</th>
                    <th scope="col" aria-sort={ariaSort("q")} className={`hidden ${SHOW.q} ${th}`} title="คิว โม่ใหญ่ (โม่เล็กกับ UMO ไม่นับ Q)">{sortBtn("q", "Q % เป้า")}</th>
                    <th scope="col" aria-sort={ariaSort("trips")} className={`hidden ${SHOW.trips} ${th}`} title={`เป้า ${TRIPS_PER_DAY} เที่ยวต่อวัน × วันในช่วง (วันซ่อมก็นับ) · นับตั๋วปกติที่เป็นงานวิ่ง`}>{sortBtn("trips", "เที่ยว % เป้า")}</th>
                    <th scope="col" aria-sort={ariaSort("work")} className={`hidden ${SHOW.trips} ${th}`} title="วันทำงานในช่วง เทียบเป้าวันทำงาน · % = ทำได้ ÷ เป้า">{sortBtn("work", "วันทำงาน % เป้า")}</th>
                    <th scope="col" aria-sort={ariaSort("latest")} className={`hidden ${SHOW.trips} ${th} !px-2`} title={atms?.at ? `สถานะตอนนี้จาก ATMS ณ ${bkk(atms.at)}` : "สถานะของวันล่าสุดที่มีสถานะ"}>{sortBtn("latest", "สถานะล่าสุด")}</th>
                    {LOST_DAYS.map((c) => (
                      <th key={c.k} scope="col" aria-sort={ariaSort(c.k)} className={`hidden ${SHOW.days} ${th} w-[58px] !whitespace-normal !px-2 !pt-1 text-right text-[11px] leading-tight`}>{sortBtn(c.k, c.h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((r) => {
                    const lt = card.meta?.fleet_ticket_until?.[r.fleet]
                    const can = !!r.plate && !!period
                    return <Row key={r.id} r={r} late={lt && card.meta && lt < card.meta.ticket_until ? lt : undefined} open={can && openRow?.id === r.id} onOpen={can ? () => setOpenRow(r) : undefined} live={liveOf(liveTrucks, r.plate ?? r.doc.plate)} />
                  })}
                  {!rows.length && (
                    <tr><td colSpan={13} className={`p-10 text-center ${MUTED}`}>
                      <div className="text-[14px] font-medium text-(--dash-ink-2)">ไม่พบรถที่ตรงกับเงื่อนไข</div>
                      <button type="button" onClick={() => { clearTable(); clearAll() }} className="mt-2 text-[13px] font-semibold text-(--s1) hover:underline">ล้างตัวกรองทั้งหมด</button>
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {rows.length > 0 && (
              <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-(--dash-ring) px-4 py-3 text-[13px] sm:px-5 ${MUTED}`} style={NUM}>
                <label className="inline-flex items-center gap-2">แถวต่อหน้า
                  <select value={pageSize} onChange={(e) => setPageSize(e.target.value as typeof pageSize)} className="h-8 rounded-lg border border-(--dash-ring) bg-(--dash-surface) px-2 text-(--dash-ink)">
                    <option value="fit">พอดีจอ ({fitRows})</option><option value="10">10</option><option value="25">25</option><option value="50">50</option>
                  </select>
                </label>
                <span>{fmtNum(page * perPage + 1)}–{fmtNum(page * perPage + shownRows.length)} จาก {fmtNum(rows.length)} คัน</span>
                <nav aria-label="หน้า" className="flex items-center gap-1">
                  <button type="button" aria-label="หน้าก่อน" disabled={page === 0} onClick={() => go(page - 1)} className="inline-flex size-8 items-center justify-center rounded-lg border border-(--dash-ring) bg-(--dash-surface) disabled:opacity-40"><ChevronLeft className="size-4" /></button>
                  {pageNums.map((n, i) => (
                    <span key={n} className="contents">
                      {i > 0 && n - pageNums[i - 1] > 1 && <span className="px-1">…</span>}
                      <button type="button" aria-current={n === page ? "page" : undefined} onClick={() => go(n)}
                        className={`h-8 min-w-8 rounded-lg px-2 ${n === page ? "bg-(--dash-ink) font-semibold text-(--dash-page)" : "border border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink-2) hover:bg-(--dash-hover)"}`}>{n + 1}</button>
                    </span>
                  ))}
                  <button type="button" aria-label="หน้าถัดไป" disabled={page >= pages - 1} onClick={() => go(page + 1)} className="inline-flex size-8 items-center justify-center rounded-lg border border-(--dash-ring) bg-(--dash-surface) disabled:opacity-40"><ChevronRight className="size-4" /></button>
                </nav>
              </div>
            )}
            <p className={`border-t border-(--dash-ring) px-4 py-3 text-[12px] sm:px-5 ${MUTED}`}>
              ● 100% ขึ้นไป · ◆ 80–99.9% · ▼ ต่ำกว่า 80% · ช่องสีส้ม = สาเหตุหลักที่รถไม่ได้วิ่ง · * มีเที่ยวรอคิดราคา · กดแถวหรือ “ดู” เพื่อดูตั๋วและวันทำงาน
            </p>
          </section>
        )}
        {openRow && period && (
          <TruckDetailCard doc={openRow.doc} plate={openRow.plate!} label={openRow.label} owner={openRow.owner} from={period.from} to={openRow.doc.status_until && openRow.doc.status_until > period.to ? openRow.doc.status_until : period.to} onClose={closeCard} />
        )}
        {todoCard && (
          <TruckDetailCard plate={todoCard.item.plate} label={todoCard.item.truck_no || todoCard.item.plate} owner={OWNER_LABEL[todoCard.item.owner]}
            fleet={todoCard.item.fleet} plant={todoCard.item.plant} from={todoCard.from} to={todoCard.to} onClose={closeTodoCard} />
        )}
      </div>
    </div>
    </ViewCtx.Provider>
  )
}
