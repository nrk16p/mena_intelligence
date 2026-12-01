"use client"

import { useState } from "react"
import { Check, Copy, Flame, Loader2, X } from "lucide-react"
import { be, usageTier, type CheckLine } from "@/lib/budget-check"
import { TIER } from "./UsageMeter"

// เช็กงบจากเลข PR: type a PR number, the API reads it live from ATMS and compares it with the snapshot:
// คงเหลือ = งบ − WD − DD − PR อนุมัติ − PR รออนุมัติใบอื่น. Fleet first, then the group. Results stay until the page closes.
type Ok = {
  success: true
  kind: "PR" | "WD"
  doc: { code: string; date: string; plate: string; department: string; total: number; by: string; approved: boolean; levelsDone: number }
  readAt: string
  base: { month: string; computedAt: string; cut: string; prAt: string | null } | null
  group: string | null
  lines: CheckLine[]
  notice: { code: string; message: string } | null
  fleet: { name: string; owner: string | null; lines: CheckLine[]; reason: string | null } | null
}
type Card = { key: string; code: string; data?: Ok; error?: string }

const CARD = "rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]"
const fmt = (n: number) => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toLocaleString("en-US")

export default function CheckTab() {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [cards, setCards] = useState<Card[]>([])

  async function check() {
    const c = code.trim().toUpperCase()
    if (!c || busy) return
    setBusy(true)
    let card: Card
    try {
      const res = await fetch(`/api/budget-control/check?doc=${encodeURIComponent(c)}`, { cache: "no-store" })
      const json = await res.json().catch(() => null)
      card = json?.success ? { key: `${c}-${Date.now()}`, code: c, data: json as Ok } : { key: `${c}-${Date.now()}`, code: c, error: json?.error ?? "เช็กไม่สำเร็จ ลองกดใหม่อีกครั้ง" }
    } catch {
      card = { key: `${c}-${Date.now()}`, code: c, error: "ต่อเซิร์ฟเวอร์ไม่ได้ ลองกดใหม่อีกครั้ง" }
    }
    setCards((prev) => [card, ...prev.filter((x) => x.code !== c)])
    setBusy(false)
  }

  return (
    <div className="grid gap-4">
      <section className={`${CARD} grid gap-3 p-4 sm:p-5`}>
        <label htmlFor="doc-code" className="text-[15px] font-semibold text-gray-900 dark:text-white">พิมพ์เลข PR แล้วกดเช็กงบ</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="doc-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") check() }}
            placeholder="เช่น LBPR26110482"
            autoComplete="off"
            className="min-h-[40px] w-full max-w-xs rounded-lg border border-gray-300 bg-white px-3 font-mono text-[15px] uppercase tracking-wide outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 dark:border-white/15 dark:bg-[#0d0f18] dark:focus:ring-emerald-900/40"
          />
          <button type="button" onClick={check} disabled={busy || !code.trim()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-gray-900 px-4 text-[14px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {busy ? "กำลังอ่านจาก ATMS" : "เช็กงบ"}
          </button>
        </div>
        <p className="text-[13px] text-gray-500 dark:text-gray-400">
          คงเหลือ = งบ − ตัดจ่าย (WD) − รับของรอเบิก (DD) − PR อนุมัติ − PR รออนุมัติใบอื่น · อ่าน PR จาก ATMS ตอนกด ได้หมายเหตุไปวางต่อท้ายใน PR ก่อนส่งอนุมัติ · ตอนนี้เช็กได้เฉพาะ PR ยานยนต์ ลาดกระบัง
        </p>
      </section>

      {cards.map((c) => (
        <ResultCard key={c.key} card={c} onClose={() => setCards((prev) => prev.filter((x) => x.key !== c.key))} />
      ))}
    </div>
  )
}

function ResultCard({ card, onClose }: { card: Card; onClose: () => void }) {
  const d = card.data
  // only the repair/parts budget is shown: PM and tyre were noise for the approver (asked 27/11/69)
  const line = d?.lines.find((l) => l.category === "ซ่อม") ?? null
  const fleetLine = d?.fleet?.lines.find((l) => l.category === "ซ่อม") ?? null
  const over = [line, fleetLine].some((l) => l && l.after < 0)
  const month = d?.base?.month ?? d?.doc.date.slice(0, 7) ?? ""
  return (
    <article className={`rounded-xl border bg-white p-4 sm:p-5 dark:bg-[#0d0f18] ${over ? "border-pink-300 dark:border-pink-900/60" : "border-gray-200 dark:border-white/8"}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-gray-900 dark:text-white">
            <span className="text-amber-700 dark:text-amber-400">PR · งบซ่อม/อะไหล่</span>
            <span className="ml-3 font-mono">{card.code}</span>
          </p>
          {d && !d.doc.by && d.notice?.code === "other_dept" && (
            <p className="mt-0.5 text-[13px] text-gray-600 dark:text-gray-400">ออก {be(d.doc.date)} · แผนก {d.doc.department || "ไม่ระบุ"}</p>
          )}
          {d && !(!d.doc.by && d.notice?.code === "other_dept") && (
            <p className="mt-0.5 text-[13px] text-gray-600 dark:text-gray-400">
              ออก {be(d.doc.date)} · {d.doc.plate || "ไม่มีทะเบียน"}{d.fleet && d.fleet.name !== "—" ? ` · ${d.fleet.name}` : ""} · {d.group?.replace("|", " ") ?? "—"} · ยอด {fmt(d.doc.total)} ·{" "}
              {d.doc.approved ? "อนุมัติครบแล้ว" : d.doc.levelsDone ? `รออนุมัติ ผ่านแล้ว ${d.doc.levelsDone} ขั้น` : "รออนุมัติ ยังไม่มีใครกด"} · เปิดโดย {d.doc.by}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {fleetLine && <VerdictPill who="ฟลีท" line={fleetLine} />}
          {line && <VerdictPill who="กลุ่ม" line={line} />}
          <button type="button" onClick={onClose} aria-label={`ปิดผลของ ${card.code}`}
            className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {card.error && <p className="mt-3 text-[14px] text-red-700 dark:text-red-400">{card.error}</p>}
      {d?.notice && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-[14px] text-gray-800 dark:bg-white/5 dark:text-gray-200">{d.notice.message}</p>}
      {d && !line && !d.notice && <p className="mt-3 text-[14px] text-gray-700 dark:text-gray-300">PR นี้ไม่มีรายการซ่อม/อะไหล่</p>}

      {d?.fleet && (
        <Block kicker={`งบรายฟลีท${d.fleet.owner ? ` · ดูแลโดย คุณ${d.fleet.owner}` : ""}`} title={`${d.fleet.name} · ซ่อม/อะไหล่`} month={month} line={fleetLine} reason={d.fleet.reason} />
      )}
      {line && <Block kicker="งบกลุ่ม" title={`${d?.group?.replace("|", " ") ?? ""} · ซ่อม/อะไหล่`} month={month} line={line} reason={null} />}
    </article>
  )
}

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
/** ใช้ % after this PR: (WD + DD + PR อนุมัติ + PR รอใบอื่น + PR นี้) / งบ */
const pctAfter = (l: CheckLine) => (l.budget ? ((l.budget - l.after) / l.budget) * 100 : 0)
/** any minus balance reads as over, even when the % rounds to 100 */
const tierOf = (l: CheckLine) => (l.after < 0 ? "over" as const : usageTier(pctAfter(l)))

function VerdictPill({ who, line }: { who: string; line: CheckLine }) {
  const t = TIER[tierOf(line)]
  return <span className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${t.pill}`}>{who} {t.word}</span>
}

function Block({ kicker, title, month, line, reason }: { kicker: string; title: string; month: string; line: CheckLine | null; reason: string | null }) {
  return (
    <section className="mt-5 grid gap-6 border-t border-gray-100 pt-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] dark:border-white/5">
      <div>
        <p className="text-[12px] text-gray-500 dark:text-gray-400">{kicker}</p>
        <h3 className="mb-2 text-[17px] font-bold text-gray-900 dark:text-white">{title}</h3>
        {reason && <p className="text-[13px] text-gray-700 dark:text-gray-300">{reason}</p>}
        {line && <Ladder line={line} month={month} />}
      </div>
      {line && <Meter line={line} />}
    </section>
  )
}

function Ladder({ line: l, month }: { line: CheckLine; month: string }) {
  const t = TIER[tierOf(l)]
  const row = (label: string, v: string, cls = "text-gray-600 dark:text-gray-400") => (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-[14px] ${cls}`}><span>{label}</span><span>{v}</span></div>
  )
  return (
    <div className="tabular-nums">
      {row(`งบเดือน ${TH_MONTH[Number(month.slice(5, 7)) - 1] ?? ""}`, fmt(l.budget), "font-semibold text-gray-900 dark:text-white")}
      {row("− ตัดจ่ายแล้ว (WD)", fmt(-l.wd))}
      {row("− รับของแล้วรอเบิก (DD)", fmt(-l.dd))}
      {row("− PR อนุมัติ ยังไม่รับของ", fmt(-l.pr))}
      {row("− PR รออนุมัติใบอื่น", l.othersPending ? fmt(-l.othersPending) : "—", "text-amber-700 dark:text-amber-400")}
      <div className="mt-1 border-t border-gray-200 pt-1 dark:border-white/10">
        {row("= คงเหลือก่อน PR นี้", fmt(l.before), `font-bold ${l.before < 0 ? "text-red-700 dark:text-red-400" : "text-gray-900 dark:text-white"}`)}
      </div>
      {row("− PR นี้", fmt(-l.amount), `font-semibold ${t.ink}`)}
      <div className="mt-1 border-t-2 border-gray-300 pt-1 dark:border-white/15">
        {row("= หลังอนุมัติเหลือ", fmt(l.after), `text-[16px] font-bold ${t.ink}`)}
      </div>
    </div>
  )
}

function Meter({ line: l }: { line: CheckLine }) {
  const pct = pctAfter(l)
  const tier = tierOf(l)
  const t = TIER[tier]
  const s = Math.min(Math.max(100, pct), 200) // bar scale: 100% = budget, stretches to 200% when over
  const w = (v: number) => (v > 0 ? `${Math.max(0.8, ((v / l.budget) * 100 * 100) / s)}%` : "0%")
  const hatch = "repeating-linear-gradient(135deg,#F59E0B 0 3px,transparent 3px 6px)"
  return (
    <div className="grid content-start gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-gray-500 dark:text-gray-400">หลังอนุมัติ PR นี้ เหลือ</p>
          <p className={`text-[40px] font-bold leading-tight tabular-nums ${t.ink}`}>{fmt(l.after)}</p>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-lg border-2 px-3 py-1 text-[20px] font-bold ${t.pill}`}>
          {tier === "over" && <Flame size={18} aria-hidden="true" className="text-orange-500" />}ใช้ {Math.round(pct)}%
        </span>
      </div>
      <div className="relative h-8" role="img"
        aria-label={`ตัดจ่าย ${fmt(l.wd)} รอเบิก ${fmt(l.dd)} PR อนุมัติ ${fmt(l.pr)} PR รอใบอื่น ${fmt(l.othersPending)} PR นี้ ${fmt(l.amount)} จากงบ ${fmt(l.budget)}`}>
        <div className="flex h-full overflow-hidden rounded-md bg-gray-100 dark:bg-white/8">
          <div className="h-full bg-slate-600 dark:bg-slate-500" style={{ width: w(l.wd) }} />
          <div className="h-full bg-slate-400" style={{ width: w(l.dd) }} />
          <div className="h-full bg-slate-300 dark:bg-slate-200" style={{ width: w(l.pr) }} />
          <div className="h-full" style={{ width: w(l.othersPending), background: hatch }} />
          <div className="h-full" style={{ width: w(l.amount), background: t.bar }} />
        </div>
        <div className="absolute -inset-y-1.5 w-[3px] rounded bg-gray-900 dark:bg-white" style={{ left: `calc(${(100 / s) * 100}% - 1.5px)` }} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-gray-600 dark:text-gray-400">
        <Key cls="bg-slate-600 dark:bg-slate-500">ตัดจ่ายแล้ว WD {fmt(l.wd)}</Key>
        <Key cls="bg-slate-400">รับแล้วรอเบิก DD {fmt(l.dd)}</Key>
        <Key cls="bg-slate-300 dark:bg-slate-200">PR อนุมัติ {fmt(l.pr)}</Key>
        <Key style={{ background: hatch }}>PR รอใบอื่น {l.othersPending ? fmt(l.othersPending) : "—"}</Key>
        <Key style={{ background: t.bar }}>PR นี้ {fmt(l.amount)}</Key>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[3px] bg-gray-900 dark:bg-white" />เส้นงบ</span>
      </div>
      {l.state === "ok_pending_over" && (
        <p className="text-[13px] text-amber-800 dark:text-amber-300">PR นี้ใบเดียวยังพอ ที่เกินเพราะนับ PR ใบอื่นที่รออนุมัติอยู่ {fmt(l.othersPending)}</p>
      )}
      <Remark text={l.remark} over={l.after < 0} />
    </div>
  )
}

function Key({ cls = "", style, children }: { cls?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-3.5 rounded-sm ${cls}`} style={style} />{children}</span>
}

function Remark({ text, over }: { text: string; over: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-stretch gap-2">
      <p className={`min-w-0 flex-1 rounded-lg border px-3 py-2 font-medium text-[14px] break-words ${over ? "border-pink-300 dark:border-pink-900/60" : "border-gray-300 dark:border-white/15"}`}>{text}</p>
      <button type="button"
        onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-[13px] font-semibold text-gray-700 hover:bg-gray-50 dark:border-white/15 dark:text-gray-200 dark:hover:bg-white/5">
        {done ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        {done ? "คัดลอกแล้ว" : "คัดลอก"}
      </button>
    </div>
  )
}
