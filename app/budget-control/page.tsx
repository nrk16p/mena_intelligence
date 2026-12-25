"use client"

import Link from "next/link"
import { useSession } from "next-auth/react"
import { isBiUser } from "@/lib/bi"
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react"
import AgeSplitTab from "./AgeSplitTab"
import CheckTab from "./CheckTab"
import FleetBudgetTab from "./FleetBudgetTab"
import TirePmTab, { YtdTitle } from "./TirePmTab"
import type { Ytd } from "@/lib/budget-ytd"
import fleetBudget from "./fleet-budget-2569.json"
import { ClosedMonth, FragmentRows, NoFleetBudgetYear, PivotHead, PivotLine, sumCell, type Cell } from "./PivotLine"
import { TIER, TierLegend } from "./UsageMeter"
import VsPivot from "./VsPivot"
import type { WdLine } from "./VsDocs"
import PrListTab, { type ApprovedPr } from "./PrListTab"
import { CATEGORIES, LAG_MAX_H, closeOut, fleetPivot, isClosedMonth, isSnapshotStale, lagH, laggingSources, loadErrorText, usageTier, type FleetBudgetFile, type FleetCellIn } from "@/lib/budget-check"
import type { Branch } from "@/lib/budget-access"

const BRANCH_LABEL: Record<Branch, string> = { ศลบ: "ลาดกระบัง · ศลบ", สสบ: "สระบุรี · สสบ" }

// ── Snapshot shape (written by mena-backend-services job `budget-control`) ──
type Category = "ซ่อม" | "PM" | "ยาง"
type Row = { group: string; category: Category; budget: number; wd: number; wd_yesterday: number; dd_open: number; pr_open: number; pr_approved: number; pr_pending: number; pr_carry?: number; out?: number }
type Pending = { code: string; date: string; plate: string; group: string; category: Category; total: number; levels_done: number; requester: string; note: string }
type OpenLine = { group: string; category: Category; plate: string; dd: string; pr: string; received: string; item: string; qty: number; open_qty: number; open_amount: number }
type PlateRow = { plate: string; group: string; wd: number; dd_open: number; pr_open: number; pr_pending: number; fleet?: string | null }
type Snapshot = {
  branch: string; month: string; cut: string; computed_at: string; pace: number
  sources: { wd_at: string | null; pr_at: string | null; po_at: string | null; dd_at: string | null; dd_scraped_at?: string | null; budget_at: string | null; plates_from: string | null; daily_to?: string | null; budget_lines: number }
  // the API sends pending_prs / dd_open_lines / by_plate / by_fleet / owner_switched to the BI team only
  rows: Row[]; pending_prs?: Pending[]; approved_prs?: ApprovedPr[]; dd_open_lines?: OpenLine[]; by_plate?: PlateRow[]; by_fleet?: FleetCellIn[]; wd_lines?: WdLine[]; truck_nos?: Record<string, string>
  owner_switched?: Switched[]
}
type Switched = { plate: string; changes: { from: string; group: string }[] }

const CATS: Category[] = ["ซ่อม", "PM", "ยาง"]
const CAT_LABEL: Record<Category, string> = { ซ่อม: "ซ่อม/อะไหล่", PM: "PM", ยาง: "ยาง" }
const TRAILERS = ["TR-SCCC", "TR-SC", "TR-FEED", "BOX-9.5", "BOX-7.5"]
const TRAILER_NAME: Record<string, string> = { "TR-SCCC": "Trailer SCCC ปูนผง", "TR-SC": "Trailer Side curtain", "TR-FEED": "Trailer อาหารสัตว์", "BOX-9.5": "ตู้เย็น 9.5 ม.", "BOX-7.5": "ตู้เย็น 7.5 ม." }
const GROUP_LABEL: Record<string, string> = {
  "ML|บริษัท": "ML บริษัท", "MS|บริษัท": "MS บริษัท", "ML|ร่วม": "ML ร่วม", "MS|ร่วม": "MS ร่วม",
  ...Object.fromEntries(TRAILERS.flatMap((t) => [[`${t}|บริษัท`, `${TRAILER_NAME[t]} บริษัท`], [`${t}|ร่วม`, `${TRAILER_NAME[t]} ร่วม`]])),
}
/** budget groups of each branch, in display order */
const BRANCH_GROUPS: Record<string, string[]> = { ศลบ: ["ML", "MS"], สสบ: TRAILERS }
const GROUP_ORDER = [...["ML", "MS", ...TRAILERS].map((g) => `${g}|บริษัท`), ...["ML", "MS", ...TRAILERS].map((g) => `${g}|ร่วม`)]
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

const fmt = (n: number) => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toLocaleString("en-US")
const short = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? "−" : ""
  return a >= 1e6 ? `${s}${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${s}${Math.round(a / 1e3)}k` : `${s}${Math.round(a)}`
}
/** Plates outside the GPM mixer list (group "อื่น") are not shown anywhere on this page. */
const dropOutside = (s: Snapshot | null): Snapshot | null => {
  if (!s) return s
  const keep = <T extends { group: string }>(a: T[] | undefined) => a?.filter((x) => x.group !== "อื่น")
  return { ...s, rows: keep(s.rows) ?? [], pending_prs: keep(s.pending_prs), approved_prs: keep(s.approved_prs), dd_open_lines: keep(s.dd_open_lines), by_plate: keep(s.by_plate), wd_lines: keep(s.wd_lines),
    owner_switched: s.owner_switched?.map((w) => ({ ...w, changes: w.changes.filter((c) => c.group !== "อื่น") })).filter((w) => w.changes.length > 1) }
}
/** Closed month: open money moves to `out` (ยกไป), so every table works out คงเหลือ = งบ − WD (user 2/12/69). */
const closeMonth = (s: Snapshot | null): Snapshot | null =>
  s && isClosedMonth(s.month)
    ? { ...s, rows: s.rows.map(closeOut), by_fleet: s.by_fleet?.map(closeOut), by_plate: s.by_plate?.map(closeOut), pending_prs: [] }
    : s
const nextMonth = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 7)
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const monthLabel = (m: string) => `${TH_MONTH[Number(m.slice(5, 7)) - 1]} ${String(Number(m.slice(0, 4)) + 543).slice(2)}`

function bkk(v: string | null | undefined): Date | null {
  if (!v) return null
  const d = new Date(/[zZ+]/.test(v.slice(10)) ? v : v.replace(" ", "T") + "Z")
  return Number.isNaN(d.getTime()) ? null : d
}
const hhmm = (d: Date | null) => (d ? d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }) : "—")
const dayTime = (d: Date | null) => (d ? d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—")
const ageH = (d: Date | null) => (d ? (Date.now() - d.getTime()) / 3600_000 : Infinity)

type PivotRow = Pick<Row, "group" | "budget" | "wd" | "dd_open" | "pr_open" | "pr_pending" | "pr_carry" | "out"> & { category: string }
const sumCells = (rows: PivotRow[]): Cell => rows.reduce((a, r) => ({ budget: a.budget + r.budget, wd: a.wd + r.wd, dd: a.dd + r.dd_open, pr: a.pr + r.pr_open + (r.pr_carry ?? 0), pend: a.pend + r.pr_pending, carry: (a.carry ?? 0) + (r.pr_carry ?? 0), out: (a.out ?? 0) + (r.out ?? 0) }), { budget: 0, wd: 0, dd: 0, pr: 0, pend: 0, carry: 0, out: 0 })

// ── Page ───────────────────────────────────────────────────────
export default function BudgetControlPage() {
  // open on this month (Bangkok); a later month may already have a snapshot (budget only) but is not the default
  // null = let the API pick the user's first allowed branch (a สสบ-only user never asks for ศลบ)
  const [branch, setBranch] = useState<Branch | null>(null)
  const [branches, setBranches] = useState<Branch[]>([])
  const [scope, setScope] = useState<"all" | "vs">("all")
  const [canCheck, setCanCheck] = useState(false)
  const [month, setMonth] = useState<string>(() => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7))
  const [months, setMonths] = useState<string[]>([])
  const [data, setData] = useState<Snapshot | null>(null)
  const [state, setState] = useState<"loading" | "ok" | "error">("loading")
  const [error, setError] = useState("")
  const [tab, setTab] = useState<"overview" | "tirepm" | "prs" | "check" | "age" | "fleet">("overview")
  const [view, setView] = useState<"group" | "fleet" | "vs">("group")
  const { data: session } = useSession()
  const bi = isBiUser(session?.user?.email) // BI preview: new views only for the BI team until opened to everyone
  const [srcOpen, setSrcOpen] = useState(false)
  const [reload, setReload] = useState(0)
  const [ytd, setYtd] = useState<Ytd | null>(null)
  // VS team lands on ตาม VS once; after that their own pick stays while they step through months
  const landed = useRef(false)
  const srcRef = useRef<HTMLDivElement>(null)
  // source popover: Escape or a click outside closes it
  useEffect(() => {
    if (!srcOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSrcOpen(false) }
    const onDown = (e: PointerEvent) => { if (srcRef.current && !srcRef.current.contains(e.target as Node)) setSrcOpen(false) }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onDown)
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown) }
  }, [srcOpen])

  useEffect(() => {
    let alive = true
    const q = new URLSearchParams()
    if (branch) q.set("branch", branch)
    if (month) q.set("month", month)
    fetch(`/api/budget-control?${q}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.success) throw new Error(loadErrorText(r.status, j))
        return j
      })
      .then((j) => {
        if (!alive) return
        setMonths(j.months ?? [])
        setBranches(j.branches ?? [])
        setScope(j.scope === "vs" ? "vs" : "all")
        if (!landed.current) {
          // the morning LINE post links to ?view=vs (user 3/12/69): open straight on ตาม VS
          const v = new URLSearchParams(window.location.search).get("view")
          if (v === "vs" || v === "fleet" || v === "group") setView(v)
          else if (j.scope === "vs" && j.branch === "ศลบ") setView("vs") // VS team lands on their own view
          landed.current = true
        }
        setCanCheck(j.canCheck === true)
        // no snapshot for this month yet (e.g. the 1st before 07:25): show the newest one instead
        if (!j.data && j.months?.length && !j.months.includes(month)) { setMonth(j.months[0]); return }
        setData(closeMonth(dropOutside(j.data)))
        setYtd(j.ytd ? { ...j.ytd, rows: j.ytd.rows.filter((r: { group: string }) => r.group !== "อื่น") } : null)
        setState("ok")
      })
      .catch((e: Error) => { if (alive) { setError(e.message); setState("error") } })
    return () => { alive = false }
  }, [branch, month, reload])

  const computed = bkk(data?.computed_at ?? null)
  const activeBranch = branch ?? (data?.branch as Branch | undefined) ?? null
  const shown = view === "vs" && data?.branch !== "ศลบ" ? "group" : view // ทีม VS ดูแลแค่ ML / MS ลาดกระบัง
  // stale = a scheduled run is missing (not just "old"): the job is idle 20:25–07:25, so night hours don't count
  const stale = data && isSnapshotStale(computed, data.pace)
  const lagging = data ? laggingSources(data) : []
  const closedNext = data && isClosedMonth(data.month) ? monthLabel(nextMonth(data.month)) : null
  const today = computed && dayTime(computed).split(" ")[0] === dayTime(new Date()).split(" ")[0] && ageH(computed) < 24

  return (
    <div className="mx-auto max-w-[1376px] space-y-4 pb-16 tabular-nums">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav aria-label="ตำแหน่ง" className="text-[13px] text-gray-500 dark:text-gray-400">
            <Link href="/" className="hover:text-gray-800 dark:hover:text-gray-200">หน้าแรก</Link> / {scope === "vs" ? "ยานยนต์ / ซ่อมบำรุง · VS" : "ผู้บริหาร"}
          </nav>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">ควบคุมงบประมาณ</h1>
        </div>
      </header>

      <section aria-label="ตัวกรอง" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-white/8 dark:bg-[#0d0f18]">
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-gray-500 dark:text-gray-400">สาขา</span>
          {branches.length > 1 ? (
            <div role="radiogroup" aria-label="สาขา" className="inline-flex gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
              {branches.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={activeBranch === k}
                  onClick={() => { if (activeBranch !== k) { setState("loading"); setData(null); setBranch(k) } }}
                  className={`rounded-lg px-3.5 py-1.5 text-[13px] ${activeBranch === k ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{BRANCH_LABEL[k]}</button>
              ))}
            </div>
          ) : activeBranch ? (
            <span className="text-[13px] font-semibold text-gray-800 dark:text-gray-200">{BRANCH_LABEL[activeBranch]}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span id="bc-month-label" className="text-[12px] text-gray-500 dark:text-gray-400">เดือน</span>
          <MonthStepper value={state === "ok" ? (data?.month ?? month) : month} months={months.length ? months : data ? [data.month] : []} onChange={(m) => { setState("loading"); setMonth(m) }} />
        </div>
        <div className="flex-1" />
        {data && (
          <div ref={srcRef} className="relative">
            <button type="button" onClick={() => setSrcOpen((o) => !o)} aria-expanded={srcOpen} aria-haspopup="dialog" aria-controls="bc-sources"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-[13px] text-gray-700 dark:border-white/10 dark:bg-[#0d0f18] dark:text-gray-300">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stale || lagging.length ? "bg-amber-500" : "bg-emerald-500"}`} />
              {stale ? `ข้อมูลค้าง ${Math.floor(ageH(computed))} ชม.` : closedNext ? `ปิดเดือน · คำนวณ ${dayTime(computed)}` : `อัปเดต ${today ? hhmm(computed) : dayTime(computed)}`}
              {data.pace < 1 && !stale && <span className="text-gray-500">· ทุก 1 ชม.</span>}
              <ChevronRight size={13} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${srcOpen ? "rotate-90" : ""}`} />
            </button>
            {srcOpen && <SourcePanel data={data} computed={computed} />}
          </div>
        )}
      </section>

      {state === "loading" && <Skeleton />}
      {state === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-[14px] text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          โหลดข้อมูลไม่ได้: {error}
          <button type="button" onClick={() => { setState("loading"); setReload((n) => n + 1) }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-[13px] dark:border-red-800"><RefreshCw size={13} aria-hidden="true" /> ลองอีกครั้ง</button>
          {canCheck && tab !== "check" && <CheckLink onClick={() => setTab("check")} />}
        </div>
      )}
      {state === "ok" && !data && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-gray-300 p-6 text-[14px] text-gray-600 dark:border-white/15 dark:text-gray-400">
          ยังไม่มีข้อมูลเดือนนี้ รอรอบคำนวณแรก (ทุกชั่วโมง 07:25–20:25)
          {canCheck && tab !== "check" && <CheckLink onClick={() => setTab("check")} />}
        </div>
      )}
      {state === "ok" && data && (
        <ClosedMonth.Provider value={closedNext}>
          {stale && (
            <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
              ตัวเลขนี้คำนวณเมื่อ {dayTime(computed)} รอบล่าสุดยังไม่สำเร็จ อย่าใช้ตัดสินอนุมัติ PR จนกว่าจะอัปเดต
            </p>
          )}
          {!stale && lagging.length > 0 && (
            <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
              {lagging.map((x) => `${x.name} ${x.hours >= 24 ? `${Math.floor(x.hours / 24)} วัน` : `${Math.floor(x.hours)} ชม.`}`).join(" · ")} ไม่ได้อัปเดตตอนคำนวณรอบนี้ ตัวเลขช่องนั้นอาจยังไม่รวมรายการล่าสุด
            </p>
          )}
          {closedNext && (
            <p role="note" className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 dark:border-white/10 dark:bg-white/3 dark:text-gray-300">
              เดือนนี้ปิดแล้ว คงเหลือนับแค่ตัดจ่าย (WD) ของที่ค้างตอนสิ้นเดือนไปหักใน {closedNext}
            </p>
          )}
          <Summary data={data} next={closedNext} />
          <nav aria-label="มุมมอง" className="overflow-x-auto border-b border-gray-200 dark:border-white/10">
            <div role="tablist" className="flex min-w-max items-end gap-6 px-1">
              {([
                ["ภาพรวม", [["overview", "งบคงเหลือ", null], ["tirepm", "ยาง / PM", null], ["prs", "รายการ PR", null]]],
                ["ขาซื้อ · PR", [["check", "เช็กงบจากเลข PR", "check"]]],
                ["ตั้งงบ", [["age", "ปันตามอายุรถ", null], ["fleet", "งบรายฟลีท", "bi"]]],
              ] as const).map(([cap, all], gi) => [cap, all.filter((it) => (it[2] === "bi" ? bi : it[2] === "check" ? canCheck : true)), gi] as const).filter(([, items]) => items.length).map(([cap, items, gi]) => (
                <div key={cap} className={`flex flex-col ${gi ? "border-l border-gray-200 pl-6 dark:border-white/10" : ""}`}>
                  <span className="mb-0.5 text-[11px] font-semibold tracking-wide text-gray-400 dark:text-gray-500">{cap}</span>
                  <div className="flex gap-1">
                    {items.map(([k, label, badge]) => (
                      <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                        className={`-mb-px inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[14px] ${tab === k ? "border-emerald-700 font-semibold text-emerald-800 dark:border-emerald-400 dark:text-emerald-300" : "border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"}`}>
                        {label}
                        {badge === "bi" && <span className="rounded bg-violet-100 px-1 text-[10px] font-bold text-violet-800 dark:bg-violet-900/40 dark:text-violet-300">BI</span>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </nav>
          {tab === "overview" && (bi || data.branch === "ศลบ") && (
            <div className="flex flex-wrap items-center gap-3">
              <div role="radiogroup" aria-label="แบ่งตาม" className="inline-flex gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
                {([["group", "ตามกลุ่ม"], ["fleet", "ตามฟลีท"], ["vs", "ตาม VS"]] as const).filter(([k]) => (k !== "vs" || data.branch === "ศลบ") && (k !== "fleet" || bi)).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={shown === k} onClick={() => setView(k)}
                    className={`min-h-[34px] rounded-lg px-3.5 text-[13px] ${shown === k ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{label}</button>
                ))}
              </div>
              <span className="text-[13px] text-gray-500 dark:text-gray-400">{shown === "group" ? (data.branch === "สสบ" ? "เทรลเลอร์ ตู้เย็น บริษัท และรถร่วม" : "ML / MS บริษัท และรถร่วม") : shown === "fleet" ? "รถบริษัทแยกตามฟลีทใน ATMS เช่น Asia ML, Scco ML" : "ฟลีทรถบริษัท จัดตามคนดูแลในทีม VS"}</span>
            </div>
          )}
          {tab === "overview" && (shown === "group" || (!bi && shown !== "vs")) && <Pivot rows={data.rows} />}
          {tab === "overview" && (shown === "group" || (!bi && shown !== "vs")) && ytd && ytd.months.length > 0 && (
            <section aria-label="สะสมทั้งปี" className="grid gap-2">
              <YtdTitle ytd={ytd} label={monthLabel} />
              <Pivot rows={ytd.rows} />
            </section>
          )}
          {tab === "overview" && bi && shown === "fleet" && <FleetPivot cells={data.by_fleet} month={data.month} groupIds={BRANCH_GROUPS[data.branch] ?? ["ML", "MS"]} />}
          {tab === "overview" && shown === "vs" && (
            <VsPivot cells={data.by_fleet} month={data.month} closed={closedNext !== null}
              lines={{ wd: data.wd_lines, dd: data.dd_open_lines, approved: data.approved_prs, pending: data.pending_prs }} truckNos={data.truck_nos} />
          )}
          {tab === "overview" && <TierLegend />}
          {tab === "tirepm" && <TirePmTab rows={data.rows} groupIds={BRANCH_GROUPS[data.branch] ?? ["ML", "MS"]} groupName={(g) => TRAILER_NAME[g] ?? g}
            pending={data.pending_prs} approved={data.approved_prs} next={closedNext} ytd={ytd} monthLabel={monthLabel} />}
          {tab === "tirepm" && <TierLegend />}
          {tab === "prs" && <PrListTab pending={data.pending_prs} approved={data.approved_prs} groupLabel={(g) => GROUP_LABEL[g] ?? g} next={closedNext} />}
          {tab === "age" && <AgeSplitTab branch={data.branch} />}
          {tab === "fleet" && <FleetBudgetTab />}
        </ClosedMonth.Provider>
      )}
      {/* kept mounted: checked PRs stay while the month or branch changes, and it works when the snapshot doesn't load */}
      {canCheck && <div hidden={tab !== "check" || state === "loading"}><CheckTab /></div>}
    </div>
  )
}

function CheckLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[13px] text-gray-700 hover:bg-gray-50 dark:border-white/15 dark:bg-[#0d0f18] dark:text-gray-300 dark:hover:bg-white/5">
      ยังเช็กงบจากเลข PR ได้ <ChevronRight size={13} aria-hidden="true" />
    </button>
  )
}

// ── Pieces ─────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="h-40 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />
      <div className="h-80 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />
    </div>
  )
}

function SourcePanel({ data, computed }: { data: Snapshot; computed: Date | null }) {
  const s = data.sources
  const late = (at: string | null | undefined) => data.pace < 1 && (lagH(at, data.computed_at) ?? 0) > LAG_MAX_H
  const items: [string, string, string, boolean][] = [
    ["PR อนุมัติ / รออนุมัติ", dayTime(bkk(s.pr_at)), "ATMS ทุก 1 ชม. 07:15–20:15", late(s.pr_at)],
    ["PO", dayTime(bkk(s.po_at)), "ATMS ทุก 1 ชม.", late(s.po_at)],
    s.dd_scraped_at
      ? ["รับของ (DD)", dayTime(bkk(s.dd_scraped_at)), `ATMS ทุก 1 ชม. · ใบล่าสุดรับ ${dayTime(bkk(s.dd_at))}`, late(s.dd_scraped_at)]
      : ["รับของ (DD) ล่าสุด", dayTime(bkk(s.dd_at)), "ใบรับของใบล่าสุดที่ดึงมาได้", false],
    ["ตัดจ่ายแล้ว (WD)", dayTime(bkk(s.wd_at)), "ATMS stock movement ทุก 1 ชม.", late(s.wd_at)],
    [`งบ ${Number(data.month.slice(0, 4)) + 543}`, dayTime(bkk(s.budget_at)), s.budget_lines ? `${s.budget_lines} บรรทัด` : "ยังไม่มีงบเดือนนี้", !s.budget_lines],
    s.daily_to
      ? ["รถบริษัท / รถร่วม", `รถรายวันถึง ${ddmm(s.daily_to)}`, `คนขับ พจร. = รถร่วม ตามวันของแต่ละรายการ · ไม่อยู่ในรายงานใช้ GPM ${s.plates_from ? monthLabel(s.plates_from) : ""}`, false]
      : ["ทะเบียน ML / MS / ร่วม", s.plates_from ? `GPM ${monthLabel(s.plates_from)}` : "—", "เดือนล่าสุดที่มีไฟล์", false],
  ]
  return (
    <div id="bc-sources" role="dialog" aria-label="แหล่งข้อมูล"
      className="absolute left-0 top-12 z-20 sm:left-auto sm:right-0 w-[min(360px,calc(100vw-32px))] rounded-xl bg-gray-900 p-4 text-[13px] text-gray-100 shadow-xl">
      <div className="mb-2 flex justify-between gap-3">
        <span className="font-semibold">คำนวณล่าสุด {dayTime(computed)}</span>
        <span className="text-gray-400">ตัดถึง {data.cut.slice(8)}/{data.cut.slice(5, 7)}</span>
      </div>
      {items.map(([name, at, every, old]) => (
        <div key={name} className="flex justify-between gap-3 border-t border-white/10 py-2">
          <span className="flex items-center gap-2"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${old ? "bg-amber-400" : "bg-emerald-400"}`} />{name}</span>
          <span className="text-right"><span className="font-semibold">{at}</span><br /><span className="text-[12px] text-gray-400">{every}</span></span>
        </div>
      ))}
    </div>
  )
}

function Summary({ data, next }: { data: Snapshot; next: string | null }) {
  // รถร่วมไม่มีงบของตัวเอง ยอดที่ใช้หักจากงบรถบริษัทด้วย (user 10/12/69)
  const c = sumCells(data.rows)
  const p = sumCells(data.rows.filter((r) => r.group.endsWith("ร่วม")))
  const partner = p.wd + p.dd + p.pr
  const used = c.wd + c.dd + c.pr
  const rem = c.budget - used
  const noBudget = c.budget === 0 // e.g. next year's KPI sheet not loaded yet: no % to show
  const pct = c.budget ? used / c.budget : 0
  const scale = Math.max(c.budget, used) || 1
  const w = (v: number) => `${(v / scale) * 100}%`
  const budgetAt = (c.budget / scale) * 100
  return (
    <section aria-label="สรุปรถบริษัทและรถร่วม" className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 dark:border-white/8 dark:bg-[#0d0f18]">
      <div className="flex flex-wrap items-end gap-x-12 gap-y-4">
        <div title={next ? "งบ − ตัดจ่ายแล้ว (WD)" : "งบ − ตัดจ่ายแล้ว − รับของแล้วรอเบิก − PR อนุมัติ (ยังไม่รับของ)"}>
          <p className="text-[13px] text-gray-500 dark:text-gray-400">คงเหลือ · รถบริษัท + รถร่วม {data.branch === "สสบ" ? "เทรลเลอร์ + ตู้เย็น" : "ML+MS"}</p>
          <p className={`text-[40px] font-bold leading-tight ${noBudget ? "text-gray-400 dark:text-gray-500" : rem < 0 ? "text-red-700 dark:text-red-400" : "text-gray-900 dark:text-white"}`}>{noBudget ? "—" : fmt(rem)}</p>
          <p className="text-[13px] text-gray-600 dark:text-gray-300">
            {noBudget ? <strong className="text-amber-700 dark:text-amber-400">ยังไม่มีงบเดือนนี้</strong> : <>ใช้ <strong className={TIER[usageTier(pct * 100)].ink}>{Math.round(pct * 100)}%</strong></>}
            {!noBudget && data.pace < 1 && <> · ควรอยู่ {Math.round(data.pace * 100)}%</>}
          </p>
        </div>
        <dl className="flex flex-wrap gap-8">
          {(next ? [
            ["งบ", short(c.budget), fmt(c.budget), ""],
            ["ตัดจ่ายแล้ว", short(c.wd), fmt(c.wd), ""],
            ["ในนี้รถร่วม", short(partner), `รถร่วมตัดจ่าย ${fmt(p.wd)} · หักจากงบรถบริษัท`, "text-gray-500 dark:text-gray-400"],
            [`ยกไป ${next}`, short(c.out ?? 0), `ค้างตอนสิ้นเดือน ${fmt(c.out ?? 0)} · ไม่หักเดือนนี้`, "text-gray-500 dark:text-gray-400"],
          ] : [
            ["งบ", noBudget ? "—" : short(c.budget), noBudget ? "ยังไม่มีงบเดือนนี้" : fmt(c.budget), ""],
            ["ใช้ไป", short(used), `ตัดจ่าย ${fmt(c.wd)} + รับของรอเบิก ${fmt(c.dd)} + PR อนุมัติ ${fmt(c.pr)}`, ""],
            ["ในนี้รถร่วม", short(partner), `รถร่วม: ตัดจ่าย ${fmt(p.wd)} + รับของรอเบิก ${fmt(p.dd)} + PR อนุมัติ ${fmt(p.pr)} · หักจากงบรถบริษัท`, "text-gray-500 dark:text-gray-400"],
            ["PR รออนุมัติ", short(c.pend), fmt(c.pend), "text-amber-700 dark:text-amber-400"],
            ["ถ้าผ่าน", noBudget ? "—" : short(rem - c.pend), noBudget ? "ยังไม่มีงบให้เทียบ" : fmt(rem - c.pend), !noBudget && rem - c.pend < 0 ? "text-red-700 dark:text-red-400" : ""],
          ]).map(([k, v, tip, cls]) => (
            <div key={k} title={tip}>
              <dt className="text-[13px] text-gray-500 dark:text-gray-400">{k}</dt>
              <dd className={`text-xl font-semibold text-gray-900 dark:text-white ${cls}`}>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="space-y-1.5">
        <div role="img" aria-label={noBudget ? "ยังไม่มีงบเดือนนี้" : `ใช้ไป ${Math.round(pct * 100)}% ของงบ`} className="relative flex h-4 overflow-hidden rounded-md bg-gray-100 dark:bg-white/8">
          <div style={{ width: w(c.wd) }} className="bg-emerald-800" />
          <div style={{ width: w(c.dd) }} className="border-l-2 border-white bg-emerald-500 dark:border-[#0d0f18]" />
          <div style={{ width: w(c.pr), background: "repeating-linear-gradient(135deg,#2F8F6B 0 3px,#D6EEE4 3px 6px)" }} className="border-l-2 border-white dark:border-[#0d0f18]" />
          {used > c.budget && !noBudget && <div style={{ left: `${budgetAt}%`, background: "repeating-linear-gradient(45deg,rgba(180,35,24,.85) 0 3px,rgba(255,255,255,.5) 3px 6px)" }} className="absolute inset-y-0 right-0" />}
          <div style={{ left: `calc(${budgetAt}% - 1px)` }} className="absolute inset-y-0 w-[3px] bg-gray-900 dark:bg-white" />
          {data.pace < 1 && <div style={{ left: `${budgetAt * data.pace}%` }} className="absolute inset-y-0 border-l-2 border-dashed border-white" />}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-gray-600 dark:text-gray-400">
          <Legend swatch="bg-emerald-800">ตัดจ่ายแล้ว</Legend>
          {!next && <Legend swatch="bg-emerald-500">รับของแล้วรอเบิก</Legend>}
          {!next && <Legend style={{ background: "repeating-linear-gradient(135deg,#2F8F6B 0 2px,#D6EEE4 2px 4px)" }}>PR อนุมัติ</Legend>}
          <Legend swatch="bg-gray-900 dark:bg-white" thin>งบ</Legend>
          {data.pace < 1 && <span className="inline-flex items-center gap-1.5"><span className="h-3 border-l-2 border-dashed border-gray-500" />วันนี้</span>}
          {used > c.budget && !noBudget && <Legend style={{ background: "repeating-linear-gradient(45deg,#B42318 0 2px,#fff 2px 4px)" }}><span className="text-red-700 dark:text-red-400">เกินงบ</span></Legend>}
        </div>
      </div>
    </section>
  )
}

function Legend({ swatch = "", style, thin, children }: { swatch?: string; style?: React.CSSProperties; thin?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span style={style} className={`${thin ? "h-3 w-[3px]" : "h-2.5 w-2.5 rounded-sm"} ${swatch}`} />
      {children}
    </span>
  )
}

function Pivot({ rows }: { rows: PivotRow[] }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({ "ML|ร่วม": true, "MS|ร่วม": true })
  const groups = GROUP_ORDER.filter((g) => rows.some((r) => r.group === g))
  const company = groups.filter((g) => g.endsWith("บริษัท"))
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
      <table className="w-full min-w-[960px] border-collapse text-[14px]">
        <PivotHead first="กลุ่ม / ประเภท" remainTip="งบ − ตัดจ่ายแล้ว − รับของแล้วรอเบิก − PR อนุมัติ (รวม PR 3 เดือนก่อนที่ยังไม่รับของ) · เงินแต่ละก้อนอยู่ได้ช่องเดียว (PR → PO → DD → WD) · ไม่นับ PR เข้าสต๊อก และน้ำมันเชื้อเพลิง" />
        <tbody>
          {groups.map((g) => {
            const gr = rows.filter((r) => r.group === g)
            const open = !closed[g]
            return (
              <FragmentRows key={g}>
                <PivotLine label={GROUP_LABEL[g] ?? g} c={sumCells(gr)} kind="group" open={open} onToggle={() => setClosed({ ...closed, [g]: open })} />
                {open && CATS.map((cat) => {
                  const r = gr.filter((x) => x.category === cat)
                  return r.length ? <PivotLine key={cat} label={CAT_LABEL[cat]} c={sumCells(r)} kind="child" /> : null
                })}
                {g === company[company.length - 1] && <PivotLine label="รวมรถบริษัท" c={sumCells(rows.filter((r) => r.group.endsWith("บริษัท")))} kind="total" />}
              </FragmentRows>
            )
          })}
          {groups.some((g) => g.endsWith("ร่วม")) && <PivotLine label="รวมบริษัท + ร่วม (หักงบรถบริษัท)" c={sumCells(rows)} kind="total" />}
        </tbody>
      </table>
    </div>
  )
}
function FleetPivot({ cells, month, groupIds }: { cells: FleetCellIn[] | undefined; month: string; groupIds: string[] }) {
  const rows = useMemo(() => fleetPivot(cells ?? [], fleetBudget as FleetBudgetFile, month, false, groupIds), [cells, month, groupIds])
  const [open, setOpen] = useState<Record<string, boolean>>({})
  if (!cells) {
    return <p className="rounded-xl border border-gray-200 bg-white p-4 text-[14px] text-gray-700 dark:border-white/8 dark:bg-[#0d0f18] dark:text-gray-300">ยอดรายฟลีทยังไม่พร้อม รอรอบคำนวณถัดไป (ทุกชั่วโมง 07:25–20:25)</p>
  }
  const cellOf = (r: (typeof rows)[number]): Cell => sumCell(CATEGORIES.map((c) => r.cats[c]))
  const groups = [...new Set(rows.map((r) => r.groupId))]
  return (
    <div className="grid gap-2">
      <NoFleetBudgetYear month={month} fileYear={(fleetBudget as FleetBudgetFile).year} />
      <p className="text-[12px] text-gray-500 dark:text-gray-400">งบจากแท็บงบรายฟลีท (ซ่อมปันตามอายุรถ PM กับยางปันตามจำนวนคัน) · วิธีคิดเหมือนตามกลุ่ม</p>
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
        <table className="w-full min-w-[960px] border-collapse text-[14px]">
          <PivotHead first="ฟลีท / ประเภท" />
          <tbody>
            {groups.map((g) => {
              const gr = rows.filter((r) => r.groupId === g)
              return (
                <FragmentRows key={g}>
                  {gr.map((r) => {
                    const k = `${g}|${r.fleet}`
                    return (
                      <FragmentRows key={k}>
                        <PivotLine label={r.fleet} c={cellOf(r)} kind="group" open={!!open[k]} onToggle={() => setOpen({ ...open, [k]: !open[k] })} />
                        {open[k] && CATEGORIES.map((c) => <PivotLine key={c} label={CAT_LABEL[c]} c={r.cats[c]} kind="child" />)}
                      </FragmentRows>
                    )
                  })}
                  <PivotLine label={`รวม ${g} บริษัท`} c={sumCell(gr.map(cellOf))} kind="total" />
                </FragmentRows>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
/** สองขา: buy (PR approved this month) and use (WD) each against the same monthly budget, never added together;
 *  stock = received (DD) but not yet issued to a truck. Per fleet, totals per group. */
function MonthStepper({ value, months, onChange }: { value: string; months: string[]; onChange: (m: string) => void }) {
  const list = [...new Set(months)].sort() // oldest → newest
  const i = list.indexOf(value)
  const prev = i > 0 ? list[i - 1] : null
  const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null
  const btn = "grid h-[38px] w-[36px] place-items-center text-gray-500 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-300 dark:hover:bg-white/5 dark:disabled:text-gray-600"
  return (
    <div className="inline-flex items-center overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-[#0d0f18]">
      <button type="button" className={btn} disabled={!prev} onClick={() => prev && onChange(prev)} aria-label={prev ? `เดือนก่อนหน้า ${monthLabel(prev)}` : "ไม่มีเดือนก่อนหน้า"}><ChevronLeft size={16} aria-hidden="true" /></button>
      <select aria-labelledby="bc-month-label" value={value} onChange={(e) => onChange(e.target.value)}
        className="h-[38px] appearance-none border-x border-gray-200 bg-transparent px-3.5 text-center text-[14px] font-semibold text-gray-900 dark:border-white/10 dark:text-white">
        {[...list].reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
      </select>
      <button type="button" className={btn} disabled={!next} onClick={() => next && onChange(next)} aria-label={next ? `เดือนถัดไป ${monthLabel(next)}` : "ไม่มีเดือนถัดไป"}><ChevronRight size={16} aria-hidden="true" /></button>
    </div>
  )
}
