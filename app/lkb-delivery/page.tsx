"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronRight, Download, Search, X } from "lucide-react"
import { HEADS, ROUND_LABEL, ddmm, fmtDelta, fmtMoney, fmtNum, isStale, matrixRows, monthLabel, pctTone, roundTabs, suggestions, tableRows, type MRow, type OwnerScope, type Round, type RoundDoc, type Scorecard, type Suggest } from "@/lib/lkb-delivery"
import { downloadXlsx } from "@/app/loss-making-truck/excel"

/**
 * ผลงานจัดส่งลาดกระบัง — one table (user 6/12/69: "แค่เป็น table พอ"), shaped like a Power BI matrix: totals on top,
 * one stepped column Fleet ▸ แพล้นท์ ▸ คัน that folds, % เป้า with a status icon, signed Δ and a sparkline per row.
 * Fits a laptop or tablet without sideways scrolling (user 6/12/69): columns drop by the table's own width (container
 * queries), and the lost-day breakdown sits behind "รายละเอียด". The Excel button still writes the flat list.
 */
type Api = { success: boolean; months: string[]; data: Scorecard | null; error?: string }
type Tone = ReturnType<typeof pctTone>

const ROW_BG: Record<MRow["kind"], string> = {
  team: "bg-blue-50 font-semibold dark:bg-[#132036]",
  fleet: "bg-gray-50 font-semibold dark:bg-[#1a1c25]",
  plant: "bg-white font-medium dark:bg-[#0d0f18]",
  truck: "bg-white dark:bg-[#0d0f18]",
}
const TONE_TXT: Record<Tone, string> = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-red-600 dark:text-red-400", none: "text-gray-400" }
const TONE_HEX: Record<Tone, string> = { good: "#18794e", warn: "#ad5700", bad: "#dc2626", none: "#9ca3af" }
const ICON: Record<Tone, string> = { good: "●", warn: "◆", bad: "▼", none: "" }
const ICON_TITLE: Record<Tone, string> = { good: "ถึงเป้า (95% ขึ้นไป)", warn: "เฝ้าดู (80–95%)", bad: "ต่ำกว่าเป้า (ต่ำกว่า 80%)", none: "ไม่มีเป้า" }
const OWNER_TAG: Record<string, string> = {
  บริษัท: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  ร่วม: "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300",
}
const BOX = "rounded-lg border border-gray-200 bg-white dark:border-white/10 dark:bg-[#14161f]"
const SEG_ON = "bg-blue-600 text-white"
const SEG_OFF = "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"

/** Columns. `show` = container-query class that turns the column on once the table is wide enough; `detail` = only with รายละเอียด. */
type Col = { h: string; title?: string; show?: string; detail?: boolean; left?: boolean }
const COLS: Col[] = [
  { h: "% เป้า", title: "ยอดจริง ÷ เป้า (รายได้สะสมในรอบ)" },
  { h: "ขาด/เกิน ฿", title: "ยอดจริง − เป้า" },
  { h: "Trend", title: "รายได้สะสมรายวัน เทียบเป้าสะสม (เส้นประ)", show: "@xl:table-cell", left: true },
  { h: "ยอดจริง / เป้า ฿", show: "@3xl:table-cell" },
  { h: "Q", title: "คิวที่ส่ง (โม่ใหญ่)", show: "@4xl:table-cell" },
  { h: "วันทำงาน", show: "@4xl:table-cell" },
  { h: "วันเสีย", title: "วันในรอบ − วันทำงาน", show: "@lg:table-cell" },
  { h: "สาเหตุหลัก", show: "@xl:table-cell", left: true },
  { h: "เที่ยว", detail: true },
  { h: "Q เป้า", detail: true },
  { h: "ซ่อม", detail: true },
  { h: "ลา", detail: true },
  { h: "ว่าง OP", detail: true },
  { h: "รอสรรหา", detail: true },
  { h: "ไม่ลงสถานะ", detail: true },
]
const colCls = (c: Col) => (c.detail ? "" : c.show ? `hidden ${c.show}` : "")
const num = (v: number, d = 0) => (v ? fmtNum(v, v % 1 && d ? d : 0) : "")
const CAUSES: [keyof RoundDoc["days"], string][] = [["repair", "ซ่อม"], ["leave", "ลา"], ["idle", "ว่าง OP"], ["recruit", "รอสรรหา"], ["no_status", "ไม่ลงสถานะ"]]

/** cumulative actual (solid) against cumulative target (dashed) — falling behind shows as a widening gap */
function Spark({ s, tone, w = 76, h = 18 }: { s?: RoundDoc["spark"]; tone: Tone; w?: number; h?: number }) {
  if (!s || s.rev.length < 2) return null
  const cum = (a: number[]) => a.reduce<number[]>((o, v) => [...o, (o.at(-1) ?? 0) + v], [])
  const a = cum(s.rev), t = cum(s.tgt)
  const max = Math.max(...a, ...t, 1), n = a.length - 1
  const path = (v: number[]) => v.map((y, i) => `${i ? "L" : "M"}${((i / n) * w).toFixed(1)},${(h - 1 - (y / max) * (h - 2)).toFixed(1)}`).join("")
  return (
    <svg width={w} height={h} className="inline-block align-middle" role="img" aria-label="รายได้สะสมเทียบเป้าสะสม">
      {t.at(-1)! > 0 && <path d={path(t)} fill="none" stroke="#9ca3af" strokeWidth={1} strokeDasharray="2 2" />}
      <path d={path(a)} fill="none" stroke={TONE_HEX[tone]} strokeWidth={1.5} />
    </svg>
  )
}

function Row({ r, onToggle, detail, late, divide }: { r: MRow; onToggle: (id: string) => void; detail: boolean; late?: string; divide?: boolean }) {
  const d = r.doc
  const noQ = d.truck_type === "MIXS" || !!d.fleet?.startsWith("(Mixer S)") || d.fleet === "UMO" // UMO is paid per trip, no Q
  const tone = pctTone(d.pct.rev_cum)
  const hasT = d.target.rev_round > 0
  const delta = d.actual.rev - d.target.rev_round
  const exact = r.kind === "truck" || r.kind === "plant"
  const td = "whitespace-nowrap px-2 py-1.5 text-right"
  const causeTip = CAUSES.filter(([k]) => d.days[k]).map(([k, l]) => `${l} ${fmtNum(d.days[k])}`).join(" · ")
  const money = exact ? fmtNum : fmtMoney
  const name = (
    <span className="flex min-w-0 items-center gap-1">
      {r.kids ? (r.open ? <ChevronDown className="size-3.5 shrink-0 text-gray-500" /> : <ChevronRight className="size-3.5 shrink-0 text-gray-500" />) : <span className="inline-block w-3.5 shrink-0" />}
      <span className="truncate">{r.label}</span>
      {r.kind === "truck" && r.plate !== r.label && <span className="hidden shrink-0 text-[12px] font-normal text-gray-500 @lg:inline">{r.plate}</span>}
      {r.owner && <span className={`shrink-0 rounded border px-1 py-px text-[11px] font-normal ${OWNER_TAG[r.owner]}`}>{r.owner}</span>}
      {r.kind !== "truck" && r.kind !== "team" && <span className="shrink-0 text-[12px] font-normal text-gray-500">{d.trucks} คัน</span>}
      {late && <span className="shrink-0 rounded bg-amber-50 px-1 py-px text-[11px] font-normal text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title="ตั๋ว Fleet นี้ยังมาไม่ครบ % อาจต่ำกว่าจริง">ตั๋วถึง {ddmm(late)}</span>}
    </span>
  )
  return (
    <tr className={`border-b border-gray-100 dark:border-white/6 ${divide ? "border-t-2 border-t-gray-300 dark:border-t-white/20" : ""} ${ROW_BG[r.kind]} hover:bg-blue-50/40 dark:hover:bg-white/5`}>
      <th scope="row" className="sticky left-0 z-[1] max-w-[46vw] bg-inherit px-2 py-1.5 text-left font-[inherit] @lg:max-w-[300px]" style={{ paddingLeft: 6 + r.depth * 16 }}>
        {r.kids
          ? <button type="button" aria-expanded={r.open} onClick={() => onToggle(r.id)} className="flex w-full min-w-0 rounded text-left focus-visible:outline-2 focus-visible:outline-blue-500">{name}</button>
          : name}
      </th>
      <td className={`${td} font-medium ${TONE_TXT[tone]}`} title={ICON_TITLE[tone]}>
        {d.pct.rev_cum == null ? "—" : <><span className="mr-1 text-[10px]" aria-hidden>{ICON[tone]}</span>{(d.pct.rev_cum * 100).toFixed(1)}%</>}
      </td>
      <td className={`${td} ${hasT ? TONE_TXT[tone] : "text-gray-500"}`}>{hasT ? fmtDelta(delta, !exact) : "—"}</td>
      <td className={`${colCls(COLS[2])} px-2 py-1`}><Spark s={d.spark} tone={tone} /></td>
      <td className={`${colCls(COLS[3])} ${td}`} title={d.actual.unpriced_trips ? `รอคิดราคา ${d.actual.unpriced_trips} เที่ยว` : undefined}>
        {money(d.actual.rev)}{d.actual.unpriced_trips > 0 ? <span className="text-[11px] text-amber-700 dark:text-amber-400" aria-label={`รอคิดราคา ${d.actual.unpriced_trips} เที่ยว`}>*</span> : null}
        <span className="text-gray-500"> / {hasT ? money(d.target.rev_round) : "—"}</span>
      </td>
      <td className={`${colCls(COLS[4])} ${td}`}>{noQ ? "" : num(Math.round(d.actual.q))}</td>
      <td className={`${colCls(COLS[5])} ${td}`}>{fmtNum(d.days.work, d.days.work % 1 ? 1 : 0)}</td>
      <td className={`${colCls(COLS[6])} ${td} font-medium`}>{num(d.days.lost, 1)}</td>
      <td className={`${colCls(COLS[7])} whitespace-nowrap px-2 py-1.5`} title={causeTip || undefined}>
        {d.main_cause && <span className="rounded border border-orange-200 bg-orange-50 px-1.5 py-px text-[11px] text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">{d.main_cause}</span>}
      </td>
      {detail && <>
        <td className={td}>{fmtNum(d.actual.trips)}</td>
        <td className={`${td} text-gray-500`}>{noQ || !d.target.q_round ? "" : fmtNum(d.target.q_round)}</td>
        {CAUSES.map(([k]) => <td key={k} className={`${td} text-gray-500`}>{num(d.days[k])}</td>)}
      </>}
    </tr>
  )
}

/** รวมโม่ใหญ่ / รวมโม่เล็ก as cards above the table (user 6/12/69: "ทำออกมาเป็น card") */
function TotalCard({ r }: { r: MRow }) {
  const d = r.doc
  const tone = pctTone(d.pct.rev_cum)
  const hasT = d.target.rev_round > 0
  const delta = d.actual.rev - d.target.rev_round
  const causeTip = CAUSES.filter(([k]) => d.days[k]).map(([k, l]) => `${l} ${fmtNum(d.days[k])}`).join(" · ")
  return (
    <div className={`${BOX} rounded-2xl px-4 py-3`}>
      <div className="flex items-center gap-2 text-[13px] text-gray-500">
        <span className="font-medium text-gray-700 dark:text-gray-300">{r.label}</span>
        <span>{fmtNum(d.trucks)} คัน</span>
        <span className="flex-1" />
        <Spark s={d.spark} tone={tone} w={110} h={26} />
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1" style={{ fontVariantNumeric: "tabular-nums" }}>
        <span className={`text-[28px] font-semibold leading-none ${TONE_TXT[tone]}`} title={ICON_TITLE[tone]}>
          {d.pct.rev_cum == null ? "—" : <><span className="mr-1 align-middle text-[14px]" aria-hidden>{ICON[tone]}</span>{(d.pct.rev_cum * 100).toFixed(1)}%</>}
        </span>
        {hasT && <span className={`text-[15px] font-medium ${TONE_TXT[tone]}`}>{fmtDelta(delta)}</span>}
        <span className="text-[13px] text-gray-500">ยอดจริง <b className="font-medium text-gray-800 dark:text-gray-200">{fmtMoney(d.actual.rev)}</b> / เป้า {hasT ? fmtMoney(d.target.rev_round) : "—"}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-gray-500" title={causeTip || undefined}>
        {d.truck_type !== "MIXS" && <span>Q {fmtNum(d.actual.q, 0)}</span>}
        {d.actual.unpriced_trips > 0 && <span className="text-amber-700 dark:text-amber-400">รอคิดราคา {fmtNum(d.actual.unpriced_trips)} เที่ยว</span>}
        <span>วันทำงาน {fmtNum(d.days.work, d.days.work % 1 ? 1 : 0)}</span>
        <span>วันเสีย <b className="font-medium text-gray-700 dark:text-gray-300">{fmtNum(d.days.lost, d.days.lost % 1 ? 1 : 0)}</b></span>
        {d.main_cause && <span className="rounded border border-orange-200 bg-orange-50 px-1.5 py-px text-[11px] text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">{d.main_cause}</span>}
      </div>
    </div>
  )
}

const KIND_LABEL: Record<Suggest["kind"], string> = { fleet: "Fleet", plant: "แพล้นท์", truck: "รถ" }

/** One search box: type a fleet, a plant, เลขรถ or ทะเบียน and pick from the list. Picks show as chips. */
function SearchBox({ rows, q, setQ, onPick }: { rows: RoundDoc[]; q: string; setQ: (v: string) => void; onPick: (s: Suggest) => void }) {
  const [focus, setFocus] = useState(false)
  const [hi, setHi] = useState(0)
  const [closed, setClosed] = useState(false)
  const list = useMemo(() => suggestions(rows, q), [rows, q])
  const show = focus && !closed && list.length > 0
  const at = Math.min(Math.max(hi, 0), list.length - 1) // the list can shrink under the cursor (owner change)
  const pick = (s: Suggest) => { onPick(s); setHi(0); setClosed(true) }
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="relative min-w-[220px] flex-1 @3xl:max-w-[360px]">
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
      {(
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
      )}
    </div>
  )
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 pl-2.5 pr-1.5 text-[13px] text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
      {label}
      <button type="button" aria-label={`เอา ${label} ออก`} onClick={onClear} className="rounded p-0.5 hover:bg-blue-100 dark:hover:bg-white/10"><X className="size-3.5" /></button>
    </span>
  )
}

export default function Page() {
  const [month, setMonth] = useState<string | null>(null)
  const [round, setRound] = useState<Round>("r4")
  const [owner, setOwner] = useState<OwnerScope>("all")
  const [q, setQ] = useState("")
  const [plant, setPlant] = useState("")
  const [fleet, setFleet] = useState("")
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [expandAll, setExpandAll] = useState(false)
  const [detail, setDetail] = useState(false)
  const [res, setRes] = useState<Api | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [doneKey, setDoneKey] = useState("")
  const [loadedAt, setLoadedAt] = useState(0)

  const key = `${month}|${round}|${owner}`
  useEffect(() => {
    const ac = new AbortController()
    const p = new URLSearchParams({ round, owner, ...(month ? { month } : {}) })
    fetch(`/api/lkb-delivery?${p}`, { signal: ac.signal })
      .then((r) => { if (!r.ok || !r.headers.get("content-type")?.includes("json")) throw new Error(`เซิร์ฟเวอร์ตอบ ${r.status}`); return r.json() })
      .then((j: Api) => { if (!j.success) throw new Error(j.error ?? "โหลดไม่ได้"); setRes(j); setErr(null); setLoadedAt(Date.now()) })
      .catch((e) => { if (!ac.signal.aborted) setErr(e.message) })
      .finally(() => { if (!ac.signal.aborted) setDoneKey(key) })
    return () => ac.abort()
  }, [key, month, round, owner])
  const loading = doneKey !== key

  const card = res?.data ?? null
  const tabs = useMemo(() => roundTabs(card?.meta), [card])
  const truckRows = useMemo(() => card?.rows.filter((d) => d.level === "truck") ?? [], [card])
  const pl = !plant || truckRows.some((d) => d.plant === plant) ? plant : "" // missing from this month → all
  const fl = !fleet || truckRows.some((d) => d.fleet === fleet) ? fleet : ""
  const own = card?.owner ?? owner // the rows on screen belong to the loaded owner, not the one still loading
  const rows = useMemo(() => (card ? matrixRows(card.rows, own, q, pl, open, expandAll, fl) : []), [card, own, q, pl, open, expandAll, fl])
  const teams = rows.filter((r) => r.kind === "team")
  const body = rows.filter((r) => r.kind !== "team")
  const toggle = (id: string) => {
    // after "กางทั้งหมด" every row counts as open, so a click closes only the row clicked
    const base = expandAll ? new Set(body.filter((r) => r.kids).map((r) => r.id)) : open
    const n = new Set(base); if (n.has(id)) n.delete(id); else n.add(id)
    setExpandAll(false); setOpen(n)
  }
  const onPick = (s: Suggest) => {
    if (s.kind === "plant") { setPlant(s.value); setQ("") }
    else if (s.kind === "fleet") { setFleet(s.value); setQ(""); setOpen((o) => new Set(o).add(s.value)) }
    else setQ(s.value)
  }
  const stale = card ? isStale(card.meta?.built_at, loadedAt) : false
  const first = card?.rows[0]
  const tab = tabs.find((t) => t.round === (card?.round ?? round))
  const live = tab?.label.startsWith("ถึงล่าสุด")
  const shown = detail ? COLS.length : COLS.filter((c) => !c.detail).length

  const exportXlsx = () => {
    if (!card) return
    downloadXlsx(`ผลงานจัดส่งลาดกระบัง_${card.month}_${card.round}_${own}${fl ? `_${fl}` : ""}${pl ? `_${pl}` : ""}.xlsx`, [{
      name: `${monthLabel(card.month)} ${ROUND_LABEL[card.round]}`,
      rows: [[...HEADS], ...tableRows(card.rows, own, q, pl).filter((r) => !fl || (r.kind !== "team" && (r.cells[0] === fl || r.cells[0] === `${fl} รวม`))).map((r) => r.cells.map((v) => (v == null ? null : v)))],
    }])
  }

  return (
    <div className="@container min-h-screen p-4 text-gray-900 dark:text-gray-100">
      {/* row 1: title + what the numbers cover · freshness + export */}
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-[18px] font-semibold leading-tight">ผลงานจัดส่งลาดกระบัง</h1>
          {card && (
            <div className="mt-0.5 text-[13px] text-gray-500">
              {monthLabel(card.month)} · {tab?.label ?? ROUND_LABEL[card.round]}{first && !live ? ` · ${ddmm(first.start)}–${ddmm(first.end)}` : ""}
              {first && !first.complete && !live && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[12px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title="เป้านับถึงวันที่มีข้อมูลเท่านั้น">ข้อมูลถึง {ddmm(first.data_until)}</span>}
              {card.meta?.dev_fixture && <span className="ml-2 rounded bg-yellow-100 px-1.5 py-0.5 text-[12px] text-yellow-900">ข้อมูลทดสอบ</span>}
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

      {/* row 2: filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
        <select aria-label="เดือน" className={`${BOX} h-8 px-2`} value={month ?? card?.month ?? ""} onChange={(e) => { setMonth(e.target.value); setRound("r4") }}>
          {(res?.months ?? []).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <div role="tablist" aria-label="รอบ" className={`${BOX} inline-flex h-8 overflow-hidden p-0.5`}>
          {tabs.map((t) => (
            <button key={t.round} role="tab" aria-selected={round === t.round} disabled={t.disabled || loading} onClick={() => setRound(t.round)}
              title={t.disabled ? "ยังไม่ถึงรอบนี้" : undefined}
              className={`whitespace-nowrap rounded-md px-2.5 ${round === t.round ? SEG_ON : SEG_OFF} disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent dark:disabled:text-gray-600`}>{t.label}</button>
          ))}
        </div>
        <div role="radiogroup" aria-label="บริษัท/ร่วม" className={`${BOX} inline-flex h-8 overflow-hidden p-0.5`}>
          {([["all", "ทั้งหมด"], ["company", "บริษัท"], ["partner", "ร่วม"]] as const).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={owner === v} onClick={() => setOwner(v)} className={`whitespace-nowrap rounded-md px-2.5 ${owner === v ? SEG_ON : SEG_OFF}`}>{l}</button>
          ))}
        </div>
        <SearchBox rows={card?.rows ?? []} q={q} setQ={setQ} onPick={onPick} />
        {fl && <Chip label={`Fleet ${fl}`} onClear={() => setFleet("")} />}
        {pl && <Chip label={`แพล้นท์ ${pl}`} onClear={() => setPlant("")} />}
      </div>

      {err && <div className="rounded border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">โหลดไม่ได้ · {err}</div>}
      {!err && loading && !card && <div className="p-6 text-[13px] text-gray-500">กำลังโหลด…</div>}
      {!err && !loading && !card && <div className="p-6 text-[13px] text-gray-500">ยังไม่มีข้อมูลเดือนนี้</div>}

      {card && !err && teams.length > 0 && (
        <div className={`mb-3 grid gap-3 @xl:grid-cols-2 ${loading ? "opacity-60" : ""}`}>
          {teams.map((r) => <TotalCard key={r.id} r={r} />)}
        </div>
      )}
      {card && !err && (
        <div className="mb-1.5 flex items-center gap-1.5 text-[12px]">
          <span className="text-gray-500">แยกตาม Fleet</span>
          <span className="flex-1" />
          <button type="button" onClick={() => { setExpandAll((x) => !x); setOpen(new Set()) }} className={`${BOX} h-7 px-2.5 hover:bg-gray-50 dark:hover:bg-white/5`}>
            {expandAll ? "ยุบทั้งหมด" : "กางทั้งหมด"}
          </button>
          <button type="button" aria-pressed={detail} onClick={() => setDetail((x) => !x)} className={`${BOX} h-7 px-2.5 ${detail ? "border-blue-300 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}>
            รายละเอียด {detail ? "▴" : "▾"}
          </button>
        </div>
      )}
      {card && !err && (
        <div className={`overflow-auto rounded-2xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18] ${loading ? "opacity-60" : ""}`} style={{ maxHeight: "calc(100vh - 140px)" }}>
          <table className="w-full border-collapse text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <thead className="sticky top-0 z-10 bg-gray-50 text-[12px] text-gray-500 dark:bg-[#14161f] dark:text-gray-400">
              <tr>
                <th scope="col" className="sticky left-0 z-[2] whitespace-nowrap border-b border-gray-200 bg-gray-50 px-2 py-2 text-left font-medium dark:border-white/10 dark:bg-[#14161f]">
                  Fleet ▸ แพล้นท์ ▸ คัน
                </th>
                {COLS.filter((c) => detail || !c.detail).map((c) => (
                  <th key={c.h} scope="col" title={c.title} className={`${colCls(c)} whitespace-nowrap border-b border-gray-200 px-2 py-2 font-medium dark:border-white/10 ${c.left ? "text-left" : "text-right"}`}>{c.h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, i) => {
                const smallFleet = (x: MRow) => x.kind === "fleet" && (x.label.startsWith("(Mixer S)") || x.label === "ไม่มีเป้า")
                const prevFleet = body.slice(0, i).findLast((x) => x.kind === "fleet")
                const lt = r.kind === "fleet" ? card.meta?.fleet_ticket_until?.[r.label] : undefined
                return <Row key={r.id} r={r} onToggle={toggle} detail={detail} late={lt && card.meta && lt < card.meta.ticket_until ? lt : undefined}
                  divide={r.kind === "fleet" && !!prevFleet && r.label.startsWith("(Mixer S)") !== prevFleet.label.startsWith("(Mixer S)") && smallFleet(r)} />
              })}
              {!body.length && <tr><td colSpan={shown + 1} className="p-6 text-center text-gray-500">ไม่เจอรถ “{q}” ในเดือนนี้ <button type="button" onClick={() => setQ("")} className="ml-1 text-blue-600 underline">ล้างคำค้น</button></td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {card && !err && (
        <div className="mt-2 text-[12px] text-gray-500">
          % เป้า = ยอดจริง ÷ เป้า (รายได้สะสมในรอบ) · ● 95% ขึ้นไป · ◆ 80–95% · ▼ ต่ำกว่า 80% · Trend เส้นทึบ = ยอดสะสม เส้นประ = เป้าสะสม · วันเสีย = วันในรอบ − วันทำงาน · * มีเที่ยวรอคิดราคา
        </div>
      )}
    </div>
  )
}
