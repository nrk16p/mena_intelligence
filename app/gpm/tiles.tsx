"use client"

/**
 * The tiles of /gpm, four tabs: ภาพรวม · รายเดือน · รายฟลีท · รายคัน (the truck table is in trucks.tsx).
 * Same pieces as /mixer-utilize (numbered tile, chart | table, expand, one opening sentence that reads its own numbers).
 */
import { useContext, useState } from "react"
import { ArrowRight } from "lucide-react"
import { BigCtx, DashCard, Hot, Insight, NUMS } from "@/app/mixer-utilize/dash"
import { Seg } from "@/app/mixer-utilize/ui"
import {
  CLASS_LABEL, I_DEP, OFFS, TH_MONTH, ageBands, benchDrivers, changeDrivers, dayBuckets, daysPerTruck, deciles, div, ebitPct, fleetYtd, fmtBaht, fmtFull, fmtNum, fmtPct, fmtShort, gpmPct,
  inPeriod, lossByDept, lossClasses, monthLabel, plantRows, revPerDay, share, statement, statementFull, sumRows, yanOf,
  type Data, type FleetRow, type FleetYtd, type Period, type Row, type Sum, type TruckRow,
} from "@/lib/gpm"
import { Cols, DivBars, EMPTY, LOSS, PROFIT, Strip, Waterfall, signColor, tint, type Col, type Step } from "./parts"

export type TruckFilter = { kind: "all" | "loss" | "chronic" | "parked" | "profit"; dept?: string }
export type Tab = "overview" | "month" | "fleet" | "truck"
export type Ctx = {
  d: Data; months: number[]; year: number
  period: Period; label: string; prevP: Period | null; prevLabel: string
  scope: Row[]; cur: Row[]; prev: Row[]
  sum: Sum; psum: Sum | null; series: Sum[]
  trucks: TruckRow[]
  /** every fleet of the size picked, whatever the fleet filter, with their total: the fleet lists keep showing all of them */
  fleets: FleetRow[]; fsum: Sum; fLoss: number
  /** year to date as of the period: first month with data → the period's last month, same fleets and size, never the fleet filter */
  ytdP: Period; ytdLabel: string; ytdFleets: FleetRow[]; ysum: Sum; yLoss: number
  fleet: string; setFleet: (f: string) => void; pickMonth: (m: number) => void
  openTrucks: (f: TruckFilter) => void; setTab: (t: Tab) => void
}

const Good = ({ children }: { children: React.ReactNode }) => <b className="text-(--gp-profit)">{children}</b>
const signed = (v: number) => `${v > 0 ? "+" : ""}${fmtBaht(v)}`
const pctOfRev = (v: number, s: Sum) => fmtPct(share(v, s.rev))

// ════════ ภาพรวม ════════
type Item = { tone: "bad" | "warn" | "good"; head: string; text: string; owner?: string; act?: { label: string; run: () => void } }

/** what the numbers of the period add up to, each with who has to move and where to look next */
export function conclude(c: Ctx): Item[] {
  const { sum: s, psum: p } = c
  const out: Item[] = []
  if (!s.n) return out
  if (p && p.n) {
    const ch = changeDrivers(p, s), parts = [...ch.rev, ...ch.cost].sort((a, b) => b.v - a.v)
    const up = parts.filter((x) => x.v > 0).slice(0, 2), down = parts.filter((x) => x.v < 0).slice(-2).reverse()
    const d = s.ebit - p.ebit
    out.push({
      tone: d < 0 ? "warn" : "good", head: `EBIT ${fmtBaht(s.ebit)} (${fmtPct(ebitPct(s))}) ${d < 0 ? "ลดลง" : "เพิ่มขึ้น"} ${fmtBaht(Math.abs(d))} จาก ${c.prevLabel}`,
      text: [up.length ? `ตัวดัน ${up.map((x) => `${x.label} ${signed(x.v)}`).join(" · ")}` : "", down.length ? `ตัวฉุด ${down.map((x) => `${x.label} ${signed(x.v)}`).join(" · ")}` : ""].filter(Boolean).join(" — "),
      act: { label: "ดูว่าเปลี่ยนเพราะอะไร", run: () => c.setTab("month") },
    })
  } else {
    const ms = c.series.map((x, i) => ({ m: c.months[i], x })).filter((y) => inPeriod(y.m, c.period) && y.x.n)
    const best = ms.reduce((a, b) => (b.x.ebit > a.x.ebit ? b : a)), worst = ms.reduce((a, b) => (b.x.ebit < a.x.ebit ? b : a))
    out.push({ tone: s.ebit < 0 ? "bad" : "good", head: `EBIT ${fmtBaht(s.ebit)} (${fmtPct(ebitPct(s))}) จากรายได้ ${fmtBaht(s.rev)}`,
      text: ms.length > 1 ? `เดือนดีสุด ${TH_MONTH[best.m]} ${fmtBaht(best.x.ebit)} · ต่ำสุด ${TH_MONTH[worst.m]} ${fmtBaht(worst.x.ebit)} · เฉลี่ย ${fmtBaht(s.ebit / ms.length)} ต่อเดือน` : `GPM ${fmtBaht(s.gpm)} (${fmtPct(gpmPct(s))})`,
      act: { label: "ดูรายเดือน", run: () => c.setTab("month") } })
  }
  const effDays = s.eff[0], effYan = s.eff[5]
  if (effDays < -100_000) {
    const off = OFFS.map((o, i) => ({ ...o, n: s.off[i] })).filter((o) => o.owner).sort((a, b) => b.n - a.n)[0]
    out.push({ tone: "bad", head: `รถวิ่งไม่เต็มเดือน กำไรหาย ${fmtBaht(-effDays)}`, owner: off?.owner,
      text: `เทียบกับคันปกติของฟลีทเดียวกัน · จอดทั้งเดือน ${fmtNum(s.parked)} คัน·เดือน (EBIT ${fmtBaht(s.parkedEbit)})${off ? ` · วันจอดมากสุดคือ${off.label} ${fmtNum(off.n)} คัน·วัน` : ""}`,
      act: { label: "ดูรถที่จอดทั้งเดือน", run: () => c.openTrucks({ kind: "parked" }) } })
  }
  if (effYan < -100_000) {
    const yan = lossByDept(c.cur).find((x) => x.dept === "ยานยนต์")
    out.push({ tone: "bad", head: `ค่าซ่อมสูงกว่าคันปกติ ${fmtBaht(-effYan)}`, owner: "ยานยนต์",
      text: `ค่ายานยนต์ ${pctOfRev(yanOf(s), s)} ของรายได้${p ? ` (${c.prevLabel} ${pctOfRev(yanOf(p), p)})` : ""}${yan ? ` · รถขาดทุนที่ยานยนต์ต้องแก้ ${fmtNum(yan.n)} คัน·เดือน รวม ${fmtBaht(yan.ebit)}` : ""}`,
      act: { label: "ดูรถที่ยานยนต์ต้องแก้", run: () => c.openTrucks({ kind: "loss", dept: "ยานยนต์" }) } })
  }
  if (!c.fleet) {
    const real = c.fleets.filter((f) => !f.tiny)
    const neg = real.filter((f) => f.sum.ebit < 0).sort((a, b) => a.sum.ebit - b.sum.ebit).slice(0, 3)
    const slide = real.map((f) => ({ f, k: slideOf(f, c) })).filter((x) => x.k >= 3 && !neg.includes(x.f)).slice(0, 2)
    if (neg.length || slide.length) {
      out.push({ tone: "bad", head: neg.length ? `ฟลีทขาดทุน ${fmtNum(real.filter((f) => f.sum.ebit < 0).length)} ฟลีท` : "ฟลีทที่กำไรไหลลง", owner: "ผู้จัดการฟลีท",
        text: [...neg.map((f) => `${f.fleet} ${fmtBaht(f.sum.ebit)} (${fmtPct(ebitPct(f.sum))})`), ...slide.map((x) => `${x.f.fleet} EBIT % ลดลง ${x.k} เดือนติด เหลือ ${fmtPct(ebitPct(x.f.sum))}`)].join(" · "),
        act: { label: "ดูรายฟลีท", run: () => c.setTab("fleet") } })
    }
  } else {
    const neg = plantRows(c.cur).filter((x) => x.sum.ebit < 0).slice(0, 3)
    if (neg.length) out.push({ tone: "bad", head: `แพล้นท์ที่ขาดทุนของ ${c.fleet}`, owner: "ผู้จัดการฟลีท", text: neg.map((x) => `${x.plant} ${fmtBaht(x.sum.ebit)} (${fmtNum(x.sum.trucks)} คัน)`).join(" · "), act: { label: "ดูรายแพล้นท์", run: () => c.setTab("fleet") } })
  }
  const chronic = c.trucks.filter((t) => t.chronic)
  if (chronic.length) out.push({ tone: "warn", head: `รถขาดทุนซ้ำ 7 เดือนขึ้นไป ${fmtNum(chronic.length)} คัน`, owner: "ผู้จัดการฟลีท",
    text: `${c.label} EBIT รวม ${fmtBaht(chronic.reduce((a, t) => a + t.ebit, 0))} · ต้องตัดสินใจเป็นรายคัน ซ่อมใหญ่ ย้ายฟลีท หรือขาย`,
    act: { label: "ดูรายชื่อรถ", run: () => c.openTrucks({ kind: "chronic" }) } })
  const hr = lossByDept(c.cur).find((x) => x.dept.startsWith("HR"))
  if (hr && hr.ebit < -50_000) out.push({ tone: "warn", head: `รถรอคนขับ ขาดทุน ${fmtBaht(-hr.ebit)}`, owner: "HR",
    text: `${fmtNum(hr.n)} คัน·เดือน · วันรอคนขับรวม ${fmtNum(s.off[3])} คัน·วัน`, act: { label: "ดูรถที่รอคนขับ", run: () => c.openTrucks({ kind: "loss", dept: hr.dept }) } })
  return out.slice(0, 6)
}
/** months in a row, ending at the period's last month, in which the fleet's EBIT % fell */
function slideOf(f: FleetRow, c: Ctx): number {
  const ps = f.series.map((s, i) => ({ m: c.months[i], p: s ? ebitPct(s) : null })).filter((x) => x.m <= c.period.to)
  let k = 0
  for (let i = ps.length - 1; i > 0; i--) { const a = ps[i].p, b = ps[i - 1].p; if (a != null && b != null && a < b) k++; else break }
  return k
}

const DOT: Record<Item["tone"], string> = { bad: LOSS, warn: "var(--s2)", good: PROFIT }
function SummaryTile({ c }: { c: Ctx }) {
  const items = conclude(c)
  return (
    <DashCard no="1.1" tone="gap" wide title={`สรุป ${c.label} และสิ่งที่ต้องทำต่อ`}
      table={{ columns: [{ label: "เรื่อง" }, { label: "รายละเอียด" }, { label: "เจ้าของเรื่อง" }], rows: items.map((x) => [x.head, x.text, x.owner ?? "—"]) }}>
      {items.length ? (
        <ol className="flex flex-1 flex-col justify-evenly gap-2" style={NUMS}>
          {items.map((x, i) => (
            <li key={i} className="flex items-start gap-2.5 rounded-lg border border-(--dash-ring) px-2.5 py-2">
              <span aria-hidden className="mt-[5px] size-2.5 flex-none rounded-full" style={{ background: DOT[x.tone] }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold leading-snug text-(--dash-ink)">{x.head}{x.owner ? <span className="ml-2 rounded bg-(--dash-mid) px-1.5 py-px text-[11px] font-semibold text-(--dash-ink-2)">{x.owner}</span> : null}</span>
                <span className="block text-[12px] leading-relaxed text-(--dash-ink-2)">{x.text}</span>
              </span>
              {x.act ? <button type="button" onClick={x.act.run} className="mt-0.5 inline-flex flex-none cursor-pointer items-center gap-1 whitespace-nowrap text-[12px] font-semibold text-(--s1) hover:underline">{x.act.label}<ArrowRight size={13} aria-hidden /></button> : null}
            </li>
          ))}
        </ol>
      ) : EMPTY}
    </DashCard>
  )
}

type MM = "ebit" | "rev" | "gpm"
function MonthTile({ c }: { c: Ctx }) {
  const [m, setM] = useState<MM>("ebit")
  const val = (s: Sum) => (m === "ebit" ? s.ebit : m === "rev" ? s.rev : s.gpm)
  const under = (s: Sum) => (m === "ebit" ? fmtPct(ebitPct(s)) : m === "gpm" ? fmtPct(gpmPct(s)) : `${fmtNum(s.n)} คัน`)
  const live = c.series.map((s, i) => ({ s, m: c.months[i] })).filter((x) => x.s.n)
  if (!live.length) return <DashCard no="1.2" tone="force" wide title="EBIT รายเดือน">{EMPTY}</DashCard>
  const hi = live.reduce((a, b) => (b.s.ebit > a.s.ebit ? b : a)), lo = live.reduce((a, b) => (b.s.ebit < a.s.ebit ? b : a))
  const name = m === "ebit" ? "EBIT" : m === "rev" ? "รายได้" : "GPM"
  return (
    <DashCard no="1.2" tone="force" wide title={`${name} รายเดือน`}
      action={<Seg dark label="ตัววัด" size="sm" value={m} set={setM} items={[["ebit", "EBIT"], ["gpm", "GPM"], ["rev", "รายได้"]]} />}
      sub={`ตัวเลขใต้เดือน = ${m === "ebit" ? "EBIT % ของรายได้" : m === "gpm" ? "GPM % ของรายได้" : "จำนวนรถ"} · แท่งเข้ม = ช่วงที่เลือก · กดแท่งเพื่อดูเดือนนั้น`}
      table={{ columns: [{ label: "เดือน" }, { label: "คัน", num: true }, { label: "รายได้", num: true }, { label: "GPM", num: true }, { label: "GPM %", num: true }, { label: "EBIT", num: true }, { label: "EBIT %", num: true }, { label: "รถขาดทุน", num: true }],
        rows: live.map(({ s, m: mm }) => [monthLabel(mm, c.year), s.n, fmtFull(s.rev), fmtFull(s.gpm), fmtPct(gpmPct(s)), fmtFull(s.ebit), fmtPct(ebitPct(s)), s.lossN]) }}>
      <Insight>EBIT สูงสุด <Good>{TH_MONTH[hi.m]} {fmtBaht(hi.s.ebit)}</Good> ({fmtPct(ebitPct(hi.s))}) · ต่ำสุด <Hot>{TH_MONTH[lo.m]} {fmtBaht(lo.s.ebit)}</Hot> ({fmtPct(ebitPct(lo.s))}) · เฉลี่ย {fmtBaht(live.reduce((a, x) => a + x.s.ebit, 0) / live.length)} ต่อเดือน</Insight>
      <Cols height={250} cols={c.series.map((s, i) => ({ k: String(c.months[i]), name: TH_MONTH[c.months[i]], v: s.n ? val(s) : null, text: s.n ? fmtBaht(val(s)) : "—", under: s.n ? under(s) : "", dim: !inPeriod(c.months[i], c.period),
        title: `${monthLabel(c.months[i], c.year)} · รายได้ ${fmtFull(s.rev)} · GPM ${fmtFull(s.gpm)} · EBIT ${fmtFull(s.ebit)}`, onClick: () => c.pickMonth(c.months[i]) }))} />
    </DashCard>
  )
}

type FM = "cur" | "ytd"
function FleetBarsTile({ c }: { c: Ctx }) {
  const [m, setM] = useState<FM>("cur")
  // nothing to switch to when the period already starts at the first month
  const canYtd = c.ytdP.from < c.period.from, ytd = canYtd && m === "ytd"
  const list = ytd ? c.ytdFleets : c.fleets, total = ytd ? c.ysum : c.fsum, loss = ytd ? c.yLoss : c.fLoss, label = ytd ? `สะสม ${c.ytdLabel}` : c.label
  const rows = [...list].sort((a, b) => Number(a.tiny) - Number(b.tiny) || b.sum.ebit - a.sum.ebit)
  const real = rows.filter((f) => !f.tiny), neg = real.filter((f) => f.sum.ebit < 0)
  const top = real[0], bottom = real[real.length - 1], word = ytd ? "สะสม" : ""
  const pick = (dark: boolean) => <Seg dark={dark} label="ช่วงของการ์ดนี้" size="sm" value={ytd ? "ytd" : "cur"} set={setM} items={[["cur", c.label], ["ytd", "สะสมทั้งปี (YTD)"]]} />
  return (
    <DashCard no="1.3" tone="force" wide title={`EBIT รายฟลีท · ${label}`} sub="เรียงจากกำไรมากไปน้อย · สีเทา = ฟลีทที่มีรถไม่ถึง 5 คัน ไม่นำมาจัดอันดับ · กดชื่อเพื่อกรองทั้งหน้า"
      action={canYtd ? <span className="hidden @[520px]:inline-flex">{pick(true)}</span> : undefined}
      table={{ columns: [{ label: "ฟลีท" }, { label: "คัน·เดือน", num: true }, { label: "รายได้", num: true }, { label: "EBIT", num: true }, { label: "EBIT %", num: true }, { label: "รถขาดทุน", num: true }],
        rows: rows.map((f) => [f.fleet, f.sum.n, fmtFull(f.sum.rev), fmtFull(f.sum.ebit), fmtPct(ebitPct(f.sum)), f.lossTrucks]), total: ["รวม", total.n, fmtFull(total.rev), fmtFull(total.ebit), fmtPct(ebitPct(total)), loss] }}>
      {canYtd && <div className="@[520px]:hidden">{pick(false)}</div>}
      {top && <Insight>กำไร{word}สูงสุด <Good>{top.fleet} {fmtBaht(top.sum.ebit)}</Good>{neg.length ? <> · ขาดทุน{word} {fmtNum(neg.length)} ฟลีท รวม <Hot>{fmtBaht(neg.reduce((a, f) => a + f.sum.ebit, 0))}</Hot> หนักสุด <Hot>{bottom.fleet}</Hot> ({fmtPct(ebitPct(bottom.sum))})</> : <> · ไม่มีฟลีทขาดทุน{word}</>}</Insight>}
      <DivBars rows={rows.map((f) => ({ k: f.fleet, name: f.fleet, v: f.sum.ebit, text: `${fmtBaht(f.sum.ebit)} · ${fmtPct(ebitPct(f.sum))}`, muted: f.tiny, on: c.fleet === f.fleet,
        title: `${f.fleet} · ${label} · ${fmtNum(f.perMonth, 1)} คันต่อเดือน · รายได้ ${fmtFull(f.sum.rev)} · EBIT ${fmtFull(f.sum.ebit)}`, onClick: () => c.setFleet(c.fleet === f.fleet ? "" : f.fleet) }))} />
    </DashCard>
  )
}

function BenchTile({ c, no }: { c: Ctx; no: string }) {
  const b = benchDrivers(c.sum), gap = b.to - b.from
  const worst = [...b.items].sort((x, y) => x.v - y.v).slice(0, 2)
  const steps: Step[] = [{ k: "from", label: "ถ้าเท่าคันปกติ", v: b.from, kind: "total" }, ...b.items.map((x): Step => ({ k: x.k, label: x.label, v: x.v, kind: "delta", note: x.note })), { k: "to", label: "EBIT จริง", v: b.to, kind: "total" }]
  return (
    <DashCard no={no} tone="gap" wide title="กำไรหายไปไหน เทียบคันปกติ" sub="คันปกติ = ค่ากลางของรถฟลีทเดียวกันที่วิ่ง 20 วันขึ้นไปในเดือนนั้น · แต่ละขั้นคือกำไรที่ได้เพิ่มหรือหายไปจากเรื่องนั้น บวกกันได้ EBIT จริงพอดี"
      table={{ columns: [{ label: "เรื่อง" }, { label: "ผลต่อ EBIT (บาท)", num: true }], rows: steps.map((s) => [s.label, fmtFull(s.v)]) }}>
      {c.sum.n ? <>
        <Insight>ถ้ารถทุกคันทำได้เท่าคันปกติ EBIT จะเป็น <b>{fmtBaht(b.from)}</b> · จริงได้ {fmtBaht(b.to)} {gap < 0 ? <>หายไป <Hot>{fmtBaht(-gap)}</Hot></> : <>สูงกว่า <Good>{fmtBaht(gap)}</Good></>} · หลัก ๆ จาก <Hot>{worst.map((x) => `${x.label} ${fmtBaht(x.v)}`).join(" และ ")}</Hot></Insight>
        <Waterfall steps={steps} />
      </> : EMPTY}
    </DashCard>
  )
}

function StatementTile({ c }: { c: Ctx }) {
  const s = c.sum, lines = statement(s)
  const big = lines.filter((l) => l.kind === "cost").sort((a, b) => b.v - a.v)[0]
  const steps: Step[] = lines.map((l) => ({ k: l.k, label: l.label, v: l.v, kind: l.kind === "cost" ? "cost" : "total", right: l.k === "rev" ? undefined : pctOfRev(l.v, s), note: l.note }))
  return (
    <DashCard no="1.5" tone="force" wide title={`จากรายได้ถึง EBIT · ${c.label}`} sub="แท่งเทา = ต้นทุนที่หักออกทีละก้อน · % = สัดส่วนต่อรายได้ · ยานยนต์ = อะไหล่ ยาง PM อุบัติเหตุ"
      table={{ columns: [{ label: "บรรทัด" }, { label: "บาท", num: true }, { label: "% รายได้", num: true }], rows: statementFull(s).map((l) => [l.label, fmtFull(l.v), pctOfRev(l.v, s)]) }}>
      {s.n ? <>
        <Insight>รายได้ทุก 100 บาท เหลือ GPM <b>{fmtNum((gpmPct(s) ?? 0) * 100, 1)}</b> บาท และ EBIT <b>{fmtNum((ebitPct(s) ?? 0) * 100, 1)}</b> บาท · ต้นทุนก้อนใหญ่สุด <Hot>{big.label} {pctOfRev(big.v, s)}</Hot></Insight>
        <Waterfall steps={steps} />
      </> : EMPTY}
    </DashCard>
  )
}

function DeptTile({ c, no }: { c: Ctx; no: string }) {
  const rows = lossByDept(c.cur), top = rows[0]
  return (
    <DashCard no={no} tone="gap" wide title="รถขาดทุน ใครต้องแก้" sub="นับเป็นคัน·เดือนที่ EBIT ติดลบ จัดตามฝ่ายที่ต้องแก้สาเหตุหลักของเดือนนั้น · กดเพื่อดูรายชื่อรถ"
      table={{ columns: [{ label: "ฝ่าย / เรื่อง" }, { label: "คัน·เดือน", num: true }, { label: "คัน", num: true }, { label: "EBIT", num: true }],
        rows: rows.flatMap((r) => [[r.dept, r.n, r.trucks, fmtFull(r.ebit)], ...r.subs.map((x) => [`   ${x.sub}`, x.n, "", fmtFull(x.ebit)])]), total: ["รวม", c.sum.lossN, "", fmtFull(c.sum.lossEbit)] }}>
      {top ? <>
        <Insight>ขาดทุน {fmtNum(c.sum.lossN)} คัน·เดือน รวม <Hot>{fmtBaht(c.sum.lossEbit)}</Hot> · <Hot>{top.dept}</Hot> ต้องแก้ {fmtPct(c.sum.lossEbit ? top.ebit / c.sum.lossEbit : null, 0)} ของยอด เรื่องใหญ่สุดคือ {top.subs[0]?.sub} {fmtBaht(top.subs[0]?.ebit ?? 0)}</Insight>
        <DivBars nameW={150} rows={rows.map((r) => ({ k: r.dept, name: r.dept, v: r.ebit, text: `${fmtBaht(r.ebit)} · ${fmtNum(r.n)} คัน·เดือน`, title: r.subs.map((x) => `${x.sub} ${fmtBaht(x.ebit)}`).join(" · "), onClick: () => c.openTrucks({ kind: "loss", dept: r.dept }) }))} />
      </> : <p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ช่วงนี้ไม่มีรถขาดทุน</p>}
    </DashCard>
  )
}

export function OverviewTab({ c }: { c: Ctx }) {
  return <><SummaryTile c={c} /><MonthTile c={c} /><FleetBarsTile c={c} /><BenchTile c={c} no="1.4" /><StatementTile c={c} /><DeptTile c={c} no="1.6" /></>
}

// ════════ รายเดือน ════════
function ChangeTile({ c }: { c: Ctx }) {
  // the period against the one before it; with no period before (the year, or ม.ค.), the two latest months with data
  const live = c.series.map((s, i) => ({ s, m: c.months[i] })).filter((x) => x.s.n)
  const pair = c.psum && c.psum.n ? { a: c.psum, b: c.sum, la: c.prevLabel, lb: c.label } : live.length > 1 ? { a: live[live.length - 2].s, b: live[live.length - 1].s, la: TH_MONTH[live[live.length - 2].m], lb: TH_MONTH[live[live.length - 1].m] } : null
  if (!pair) return <DashCard no="2.1" tone="gap" wide title="EBIT เปลี่ยนเพราะอะไร">{EMPTY}</DashCard>
  const ch = changeDrivers(pair.a, pair.b), all = [...ch.rev, ...ch.cost]
  const up = [...all].sort((x, y) => y.v - x.v)[0], down = [...all].sort((x, y) => x.v - y.v)[0], d = ch.to - ch.from
  const steps: Step[] = [{ k: "from", label: `EBIT ${pair.la}`, v: ch.from, kind: "total" }, ...all.map((x): Step => ({ k: x.k, label: x.label, v: x.v, kind: "delta", note: x.note })), { k: "to", label: `EBIT ${pair.lb}`, v: ch.to, kind: "total" }]
  return (
    <DashCard no="2.1" tone="gap" wide title={`EBIT เปลี่ยนเพราะอะไร · ${pair.la} → ${pair.lb}`} sub="สามขั้นแรกคือรายได้ที่เปลี่ยน แยกเป็น จำนวนรถ วันทำงานต่อคัน และรายได้ต่อวันวิ่ง · ที่เหลือคือต้นทุนแต่ละก้อน (ต้นทุนเพิ่ม = ติดลบ)"
      table={{ columns: [{ label: "เรื่อง" }, { label: "ผลต่อ EBIT (บาท)", num: true }], rows: steps.map((s) => [s.label, fmtFull(s.v)]) }}>
      <Insight>EBIT {d < 0 ? <>ลดลง <Hot>{fmtBaht(-d)}</Hot></> : <>เพิ่มขึ้น <Good>{fmtBaht(d)}</Good></>} · ตัวดันใหญ่สุด <Good>{up.label} {signed(up.v)}</Good> · ตัวฉุดใหญ่สุด <Hot>{down.label} {signed(down.v)}</Hot></Insight>
      <Waterfall steps={steps} />
    </DashCard>
  )
}

const TRENDS = [
  { k: "rev", label: "รายได้", v: (s: Sum) => s.rev, f: (v: number) => fmtBaht(v), color: PROFIT },
  { k: "ebitp", label: "EBIT %", v: (s: Sum) => (ebitPct(s) ?? 0) * 100, f: (v: number) => `${v.toFixed(1)}%` },
  { k: "gpmp", label: "GPM %", v: (s: Sum) => (gpmPct(s) ?? 0) * 100, f: (v: number) => `${v.toFixed(1)}%` },
  { k: "loss", label: "รถขาดทุน", v: (s: Sum) => s.lossN, f: (v: number) => fmtNum(v), color: LOSS },
  { k: "days", label: "วันทำงาน/คัน", v: (s: Sum) => daysPerTruck(s) ?? 0, f: (v: number) => v.toFixed(1), color: "var(--s1)" },
  { k: "rpd", label: "รายได้/วันวิ่ง", v: (s: Sum) => revPerDay(s) ?? 0, f: (v: number) => fmtNum(Math.round(v)), color: "var(--s1)" },
  { k: "yan", label: "ยานยนต์ %", v: (s: Sum) => (share(yanOf(s), s.rev) ?? 0) * 100, f: (v: number) => `${v.toFixed(1)}%`, color: "var(--s2)" },
  { k: "parked", label: "จอดทั้งเดือน", v: (s: Sum) => s.parked, f: (v: number) => fmtNum(v), color: "var(--s2)" },
] as const
type TK = (typeof TRENDS)[number]["k"]
function TrendTile({ c }: { c: Ctx }) {
  const [k, setK] = useState<TK>("ebitp")
  const t = TRENDS.find((x) => x.k === k)!
  const live = c.series.map((s, i) => ({ s, m: c.months[i] })).filter((x) => x.s.n)
  const first = live[0], last = live[live.length - 1]
  return (
    <DashCard no="2.2" tone="move" wide title={`แนวโน้มรายเดือน · ${t.label}`}
      sub={k === "loss" || k === "parked" ? "นับเป็นคันของเดือนนั้น" : k === "days" ? "วันทำงานตาม GPM ÷ จำนวนรถของเดือนนั้น" : undefined}
      table={{ columns: [{ label: "เดือน" }, ...TRENDS.map((x) => ({ label: x.label, num: true }))], rows: live.map(({ s, m }) => [monthLabel(m, c.year), ...TRENDS.map((x) => x.f(x.v(s)))]) }}>
      {first && last ? <>
        <Insight>{t.label} {TH_MONTH[first.m]} <b>{t.f(t.v(first.s))}</b> → {TH_MONTH[last.m]} <b>{t.f(t.v(last.s))}</b> · สูงสุด {(() => { const h = live.reduce((a, b) => (t.v(b.s) > t.v(a.s) ? b : a)); return `${TH_MONTH[h.m]} ${t.f(t.v(h.s))}` })()} · ต่ำสุด {(() => { const l = live.reduce((a, b) => (t.v(b.s) < t.v(a.s) ? b : a)); return `${TH_MONTH[l.m]} ${t.f(t.v(l.s))}` })()}</Insight>
        <div className="flex flex-wrap gap-1.5"><Seg label="ตัววัด" size="sm" value={k} set={setK} items={TRENDS.map((x) => [x.k, x.label] as [TK, string])} /></div>
        <Cols color={"color" in t ? t.color : undefined} cols={c.series.map((s, i) => ({ k: String(c.months[i]), name: TH_MONTH[c.months[i]], v: s.n ? t.v(s) : null, text: s.n ? t.f(t.v(s)) : "—", dim: !inPeriod(c.months[i], c.period), onClick: () => c.pickMonth(c.months[i]) }))} />
      </> : EMPTY}
    </DashCard>
  )
}

type PM = "baht" | "pct" | "truck"
function StatementTable({ c }: { c: Ctx }) {
  const [mode, setMode] = useState<PM>("pct")
  const cols = c.series.map((s, i) => ({ s, m: c.months[i] })).filter((x) => x.s.n)
  const total = sumRows(c.scope)
  const lines = statementFull(total)
  const cell = (s: Sum, i: number) => { const v = statementFull(s)[i].v; return mode === "baht" ? v : mode === "pct" ? share(v, s.rev) : div(v, s.n) }
  const show = (v: number | null) => (v == null ? "—" : mode === "baht" ? fmtBaht(v) : mode === "pct" ? fmtPct(v) : fmtFull(v))
  const td = "border-b border-(--dash-grid) px-1.5 py-1.5 text-right whitespace-nowrap"
  return (
    <DashCard no="2.3" tone="force" full title="งบกำไรขาดทุนรายเดือน"
      action={<Seg dark label="หน่วย" size="sm" value={mode} set={setMode} items={[["pct", "% รายได้"], ["baht", "บาท"], ["truck", "บาทต่อคัน"]]} />}
      sub="แถวต้นทุน: ช่องสีส้ม = เดือนที่สัดส่วนต่อรายได้สูงกว่าค่าทั้งปีของบรรทัดนั้น ยิ่งเข้มยิ่งห่าง · GPM และ EBIT: เขียว = กำไร แดง = ขาดทุน">
      {cols.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]" style={NUMS}>
            <thead><tr>
              <th className="sticky left-0 z-10 border-b border-(--dash-ring) bg-(--dash-surface) px-2 py-1.5 text-left text-[11.5px] font-semibold text-(--dash-mut)">บรรทัด</th>
              {cols.map((x) => <th key={x.m} className={`${td} border-(--dash-ring) text-[11.5px] font-semibold ${inPeriod(x.m, c.period) ? "text-(--dash-ink)" : "text-(--dash-mut)"}`}>{TH_MONTH[x.m]}</th>)}
              <th className={`${td} border-(--dash-ring) bg-(--mp-total) text-[11.5px] font-bold text-(--dash-ink)`}>รวม</th>
            </tr></thead>
            <tbody>
              {lines.map((l, i) => {
                const base = share(l.v, total.rev), sub = l.kind === "sub"
                return (
                  <tr key={l.k} className={sub ? "font-bold" : ""}>
                    <th scope="row" title={l.note} className={`sticky left-0 z-10 border-b border-(--dash-grid) bg-(--dash-surface) px-2 py-1.5 text-left ${sub || l.kind === "rev" ? "font-bold text-(--dash-ink)" : "font-normal text-(--dash-ink-2)"}`}>{l.label}</th>
                    {cols.map((x) => {
                      const v = cell(x.s, i), p = share(statementFull(x.s)[i].v, x.s.rev)
                      const style = sub ? tint(p, 0.25) : l.kind === "cost" && p != null && base != null && p > base ? tint(p - base, Math.max(0.02, base * 0.5), "var(--s2)") : undefined
                      return <td key={x.m} className={td} style={style} title={`${l.label} ${TH_MONTH[x.m]} · ${fmtFull(statementFull(x.s)[i].v)} บาท · ${fmtPct(p)} ของรายได้`}>{show(v)}</td>
                    })}
                    <td className={`${td} bg-(--mp-total) font-bold text-(--dash-ink)`}>{show(cell(total, i))}</td>
                  </tr>
                )
              })}
              <tr className="text-(--dash-mut)"><th scope="row" className="sticky left-0 z-10 bg-(--dash-surface) px-2 py-1.5 text-left font-normal">จำนวนรถ</th>{cols.map((x) => <td key={x.m} className={td}>{fmtNum(x.s.n)}</td>)}<td className={`${td} bg-(--mp-total)`}>{fmtNum(total.trucks)}</td></tr>
            </tbody>
          </table>
        </div>
      ) : EMPTY}
    </DashCard>
  )
}

export function MonthTab({ c }: { c: Ctx }) {
  return <><ChangeTile c={c} /><TrendTile c={c} /><StatementTable c={c} /></>
}

// ════════ รายฟลีท ════════
function FleetTable({ c }: { c: Ctx }) {
  const rows = [...c.fleets].sort((a, b) => Number(a.tiny) - Number(b.tiny) || b.sum.ebit - a.sum.ebit)
  const thB = "border-b border-(--dash-ring) px-2 py-1.5 align-bottom text-[11.5px] font-semibold text-(--dash-mut) whitespace-nowrap", th = `${thB} text-right`
  const td = "border-b border-(--dash-grid) px-2 py-1.5 text-right whitespace-nowrap"
  // year to date beside the period, unless the period already starts at the first month
  const showY = c.ytdP.from < c.period.from, yBy = new Map(c.ytdFleets.map((f) => [f.fleet, f.sum]))
  // which columns drop out as the tile narrows; the two year-to-date columns take room, so the rest give way one step sooner
  const H = showY
    ? { per: "hidden @lg:table-cell", rev: "hidden @md:table-cell", loss: "hidden @md:table-cell", strip: "hidden @3xl:table-cell", mid: "hidden @4xl:table-cell", wide: "hidden @6xl:table-cell", last: "hidden @6xl:table-cell", ypct: "hidden @2xl:table-cell" }
    : { per: "hidden @md:table-cell", rev: "", loss: "hidden @md:table-cell", strip: "hidden @2xl:table-cell", mid: "hidden @3xl:table-cell", wide: "hidden @4xl:table-cell", last: "hidden @5xl:table-cell", ypct: "" }
  const line = (name: React.ReactNode, s: Sum, f: FleetRow | null, lossTrucks: number, key: string, y: Sum | null) => {
    const d = f?.prev && f.prev.n ? s.ebit - f.prev.ebit : null
    return (
      <tr key={key} onClick={f ? () => c.setFleet(c.fleet === f.fleet ? "" : f.fleet) : undefined} className={f ? `cursor-pointer hover:bg-(--dash-hover) ${c.fleet === f.fleet ? "bg-(--dash-hover)" : ""} ${f.tiny ? "text-(--dash-mut)" : ""}` : "bg-(--mp-total) font-bold"}>
        <th scope="row" className="border-b border-(--dash-grid) px-2 py-1.5 text-left font-semibold">{name}{f?.tiny ? <span className="ml-1.5 inline-block whitespace-nowrap text-[11px] font-normal text-(--dash-mut)" title="รถไม่ถึง 5 คันต่อเดือน ตัวเลขแกว่งแรง ไม่นำมาจัดอันดับ">ฐานเล็ก</span> : null}</th>
        <td className={`${td} ${H.per}`}>{fmtNum(f ? f.perMonth : s.n / Math.max(1, c.period.to - c.period.from + 1), 0)}</td>
        <td className={`${td} ${H.rev}`}>{fmtBaht(s.rev)}</td>
        <td className={`${td} ${H.mid}`}>{fmtPct(gpmPct(s))}</td>
        <td className={`${td} font-bold`} style={f && !f.tiny ? { color: signColor(s.ebit) } : undefined}>{fmtBaht(s.ebit)}</td>
        <td className={td} style={f && !f.tiny ? tint(ebitPct(s), 0.25) : undefined}>{fmtPct(ebitPct(s))}</td>
        {showY && <>
          <td className={`${td} border-l font-bold`} style={f && !f.tiny && y ? { color: signColor(y.ebit) } : undefined}>{y ? fmtBaht(y.ebit) : "—"}</td>
          <td className={`${td} ${H.ypct}`} style={f && !f.tiny && y ? tint(ebitPct(y), 0.25) : undefined}>{y ? fmtPct(ebitPct(y)) : "—"}</td>
        </>}
        <td className={`${td} ${H.wide}`}>{fmtFull(div(s.ebit, s.n) ?? 0)}</td>
        <td className={`${td} ${H.loss}`}>{fmtNum(lossTrucks)}<span className="text-(--dash-mut)"> / {fmtNum(s.trucks)}</span></td>
        <td className={`${td} ${H.mid}`}>{fmtNum(daysPerTruck(s) ?? 0, 1)}</td>
        <td className={`${td} ${H.last}`}>{fmtNum(Math.round(revPerDay(s) ?? 0))}</td>
        <td className={`${td} ${H.wide}`}>{pctOfRev(yanOf(s), s)}</td>
        <td className={`${td} ${H.strip}`}>{f ? <Strip values={f.series.map((x) => (x ? x.ebit : null))} months={c.months} /> : null}</td>
        <td className={`${td} ${H.mid}`} style={d == null ? undefined : { color: signColor(d) }}>{d == null ? "—" : signed(d)}</td>
      </tr>
    )
  }
  // a fleet that ran earlier in the year but has no truck in this period: only its year-to-date numbers, so the column adds up to its total
  const gone = showY ? c.ytdFleets.filter((f) => !rows.some((r) => r.fleet === f.fleet)).sort((a, b) => b.sum.ebit - a.sum.ebit) : []
  const idle = (f: FleetRow) => (
    <tr key={`ytd-${f.fleet}`} className="text-(--dash-mut)">
      <th scope="row" className="border-b border-(--dash-grid) px-2 py-1.5 text-left font-semibold">{f.fleet}<span className="ml-1.5 inline-block whitespace-nowrap text-[11px] font-normal" title={`ไม่มีรถวิ่งใน ${c.label} แสดงเฉพาะตัวเลขสะสม ${c.ytdLabel}`}>ไม่มีรถ</span></th>
      <td className={`${td} ${H.per}`}>—</td><td className={`${td} ${H.rev}`}>—</td><td className={`${td} ${H.mid}`}>—</td><td className={td}>—</td><td className={td}>—</td>
      <td className={`${td} border-l font-bold`}>{fmtBaht(f.sum.ebit)}</td>
      <td className={`${td} ${H.ypct}`}>{fmtPct(ebitPct(f.sum))}</td>
      <td className={`${td} ${H.wide}`}>—</td><td className={`${td} ${H.loss}`}>—</td><td className={`${td} ${H.mid}`}>—</td><td className={`${td} ${H.last}`}>—</td><td className={`${td} ${H.wide}`}>—</td>
      <td className={`${td} ${H.strip}`}><Strip values={f.series.map((x) => (x ? x.ebit : null))} months={c.months} /></td>
      <td className={`${td} ${H.mid}`}>—</td>
    </tr>
  )
  return (
    <DashCard no="3.1" tone="force" full title={`สรุปรายฟลีท · ${c.label}`} sub={`${showY ? `สะสม (YTD) = ${c.ytdLabel} · ` : ""}รถขาดทุน = คันที่ EBIT รวมของช่วงติดลบ ÷ คันทั้งหมด · 10 เดือน = EBIT แต่ละเดือนของปี แท่งขึ้นคือกำไร แท่งลงคือขาดทุน${c.prevP ? ` · เทียบ = EBIT ต่างจาก ${c.prevLabel}` : ""} · กดแถวเพื่อกรองทั้งหน้า`}>
      {rows.length ? (
        <div className="@container overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]" style={NUMS}>
            <thead><tr>
              <th className={`${thB} text-left`}>ฟลีท</th><th className={`${th} ${H.per}`}>คัน/เดือน</th><th className={`${th} ${H.rev}`}>รายได้</th><th className={`${th} ${H.mid}`}>GPM %</th><th className={th}>EBIT</th><th className={th}>EBIT %</th>
              {showY && <><th className={`${th} border-l`}>EBIT สะสม<span className="block text-[10.5px] font-normal">{TH_MONTH[c.ytdP.from]}–{TH_MONTH[c.ytdP.to]}</span></th><th className={`${th} ${H.ypct}`}>EBIT %<span className="block text-[10.5px] font-normal">สะสม</span></th></>}
              <th className={`${th} ${H.wide}`}>EBIT/คัน/เดือน</th><th className={`${th} ${H.loss}`}>รถขาดทุน</th><th className={`${th} ${H.mid}`}>วัน/คัน</th><th className={`${th} ${H.last}`}>รายได้/วัน</th>
              <th className={`${th} ${H.wide}`}>ยานยนต์ %</th><th className={`${th} ${H.strip}`}>{c.months.length} เดือน</th><th className={`${th} ${H.mid}`}>เทียบ</th>
            </tr></thead>
            <tbody>
              {rows.map((f) => line(f.fleet, f.sum, f, f.lossTrucks, f.fleet, yBy.get(f.fleet) ?? null))}
              {gone.map(idle)}
              {line("รวม", c.fsum, null, c.fLoss, "__total", c.ysum)}
            </tbody>
          </table>
        </div>
      ) : EMPTY}
    </DashCard>
  )
}

type YM = "ebit" | "ebitp" | "rev"
type YV = "month" | "cum"
const YM_NAME: Record<YM, string> = { ebit: "EBIT", ebitp: "EBIT %", rev: "รายได้" }
const YM_SUM: Record<YM, string> = { ebit: "EBIT สะสม", ebitp: "EBIT % สะสม", rev: "รายได้สะสม" }
/** the bars of one fleet: each month's own number, or the running total from the first month up to that month */
function ytdBars(f: FleetRow, y: FleetYtd, m: YM, v: YV): Col[] {
  const first = y.months[0]?.m
  return y.months.map((x) => {
    const cum = v === "cum", show = cum ? x.seen : x.has
    const E = cum ? x.cumEbit : x.ebit, R = cum ? x.cumRev : x.rev
    const pct = show ? share(E, R) : null, val = !show ? null : m === "ebit" ? E : m === "rev" ? R : pct == null ? null : pct * 100
    return { k: String(x.m), name: TH_MONTH[x.m], v: val, text: !show ? "" : m === "ebitp" ? fmtPct(pct) : fmtShort(val ?? 0), short: !show ? "" : m === "ebitp" ? fmtPct(pct, 0) : fmtShort(val ?? 0, 1), dim: !x.inP,
      title: show ? `${f.fleet} · ${cum ? `สะสม ${TH_MONTH[first]}–${TH_MONTH[x.m]}` : `${TH_MONTH[x.m]} · ${fmtNum(x.n)} คัน`} · รายได้ ${fmtFull(R)} · EBIT ${fmtFull(E)} (${fmtPct(pct)})` : `${f.fleet} · ${TH_MONTH[x.m]} · ไม่มีรถ` }
  })
}
/**
 * How a fleet's bars fit its card, by the card's own width (container queries, so it holds at any screen, column count or month count):
 * wide = one row with the full number · tighter = one row, number to one decimal · narrow = two rows of months, full number.
 * A full number ("−0.80M") takes about 43 px a month and the short one 36 px (54 and 45 in the expanded view, which prints larger),
 * so 11–12 months need more room than 10. The widths below are of the card's content box, which is what a container query measures.
 */
const YTD_FIT = {
  n10: { one: "hidden @[356px]:block", two: "@[356px]:hidden", swap: ["@[426px]:hidden", "hidden @[426px]:inline"] },
  n12: { one: "hidden @[428px]:block", two: "@[428px]:hidden", swap: ["@[512px]:hidden", "hidden @[512px]:inline"] },
  b10: { one: "hidden @[446px]:block", two: "@[446px]:hidden", swap: ["@[536px]:hidden", "hidden @[536px]:inline"] },
  b12: { one: "hidden @[536px]:block", two: "@[536px]:hidden", swap: ["@[644px]:hidden", "hidden @[644px]:inline"] },
} satisfies Record<string, { one: string; two: string; swap: [string, string] }>
/** one fleet of 3.2: the year-to-date total on top, a bar a month under it */
function YtdCard({ f, c, m, v }: { f: FleetRow; c: Ctx; m: YM; v: YV }) {
  const big = useContext(BigCtx)
  const y = fleetYtd(f, c.months, c.ytdP), on = c.fleet === f.fleet, neg = f.sum.ebit < 0
  const head = m === "rev" ? fmtBaht(f.sum.rev) : m === "ebitp" ? fmtPct(ebitPct(f.sum)) : fmtBaht(f.sum.ebit)
  const side = m === "rev" ? `EBIT ${fmtPct(ebitPct(f.sum))}` : m === "ebitp" ? fmtBaht(f.sum.ebit) : fmtPct(ebitPct(f.sum))
  const bars = ytdBars(f, y, m, v), vals = bars.map((x) => x.v ?? 0), dom: [number, number] = [Math.min(0, ...vals), Math.max(0, ...vals)]
  const fit = YTD_FIT[`${big ? "b" : "n"}${c.months.length > 10 ? 12 : 10}`], half = Math.ceil(bars.length / 2)
  return (
    <div className={`@container flex min-w-0 flex-col gap-1 rounded-lg border px-2.5 pt-2 pb-1.5 ${on ? "border-(--dash-ink-2) bg-(--dash-hover)" : "border-(--dash-ring)"}`}>
      <div className="flex items-baseline gap-2" style={NUMS}>
        <button type="button" aria-pressed={on} onClick={() => c.setFleet(on ? "" : f.fleet)} title="กดเพื่อกรองทั้งหน้าเป็นฟลีทนี้" className={`min-w-0 flex-1 cursor-pointer truncate text-left font-bold text-(--dash-ink) hover:underline ${big ? "text-[15.5px]" : "text-[13px]"}`}>{f.fleet}</button>
        <span className={`hidden whitespace-nowrap text-(--dash-mut) @[400px]:inline ${big ? "text-[13px]" : "text-[11px]"}`}>{YM_SUM[m]}</span>
        <span className={`whitespace-nowrap font-bold leading-none ${big ? "text-[23px]" : "text-[17px]"}`} style={neg && m !== "rev" ? { color: LOSS } : undefined}>{head}</span>
        <span className={`whitespace-nowrap font-semibold text-(--dash-ink-2) ${big ? "text-[15px]" : "text-[12.5px]"}`}>{side}</span>
      </div>
      <p className={`leading-snug text-(--dash-mut) ${big ? "text-[13.5px]" : "text-[11.5px]"}`} style={NUMS}>
        {m === "rev" ? `EBIT ${fmtBaht(f.sum.ebit)}` : `รายได้ ${fmtBaht(f.sum.rev)}`} · {fmtNum(f.perMonth, 0)} คัน/เดือน · รถขาดทุนสะสม {fmtNum(f.lossTrucks)}/{fmtNum(f.sum.trucks)} คัน · เดือนที่ขาดทุน {y.lossMonths}/{y.ran}
      </p>
      <div className={fit.one}><Cols dense height={84} cols={bars} swap={fit.swap} /></div>
      <div className={`${fit.two} space-y-1.5`}>
        <Cols dense height={84} cols={bars.slice(0, half)} domain={dom} />
        <Cols dense height={84} cols={bars.slice(half)} domain={dom} />
      </div>
    </div>
  )
}
/** year to date, one small chart a fleet (each on its own scale, so the number on the bar is what to read) */
function FleetYtdTile({ c }: { c: Ctx }) {
  const [m, setM] = useState<YM>("ebit")
  const [v, setV] = useState<YV>("month")
  const all = [...c.ytdFleets].sort((a, b) => Number(a.tiny) - Number(b.tiny) || b.sum.ebit - a.sum.ebit)
  const real = all.filter((f) => !f.tiny), tiny = all.filter((f) => f.tiny)
  const neg = real.filter((f) => f.sum.ebit < 0), top = real[0], worst = real[real.length - 1]
  // the fleet whose latest month sits furthest under its own monthly average of the year
  const drop = real.map((f) => ({ f, st: fleetYtd(f, c.months, c.ytdP) })).filter((x) => x.st.last != null && x.st.ran >= 3).map((x) => ({ ...x, d: x.st.last! - x.st.avg })).sort((a, b) => a.d - b.d)[0]
  const later = c.ytdP.to < c.months[c.months.length - 1]
  const pick = (dark: boolean) => <>
    <Seg dark={dark} label="ตัวเลขของแท่ง" size="sm" value={m} set={setM} items={[["ebit", "EBIT"], ["ebitp", "EBIT %"], ["rev", "รายได้"]]} />
    <Seg dark={dark} label="แท่งรายเดือนหรือสะสม" size="sm" value={v} set={setV} items={[["month", "รายเดือน"], ["cum", "สะสม"]]} />
  </>
  // the total row: every fleet together, month by month
  const mTot = c.months.map((mo, i) => (inPeriod(mo, c.ytdP) ? c.ytdFleets.reduce((a, f) => ({ n: a.n + (f.series[i]?.n ?? 0), e: a.e + (f.series[i]?.ebit ?? 0) }), { n: 0, e: 0 }) : { n: 0, e: 0 })).filter((x) => x.n > 0)
  return (
    <DashCard no="3.2" tone="force" full title={`สะสมทั้งปี (YTD) แต่ละฟลีท · ${c.ytdLabel}`}
      action={<span className="hidden items-center gap-2 @[700px]:inline-flex">{pick(true)}</span>}
      sub={`ตัวเลขใหญ่ = ${YM_SUM[m]} ${c.ytdLabel} · แท่ง = ${v === "cum" ? `${YM_SUM[m]}ตั้งแต่ ${TH_MONTH[c.ytdP.from]} ถึงเดือนนั้น` : `${YM_NAME[m]} ของแต่ละเดือน`}${m === "rev" ? "" : " ขึ้นคือกำไร ลงคือขาดทุน"} · แกนของแต่ละฟลีทไม่เท่ากัน ให้อ่านตัวเลขบนแท่ง · เรียงตาม EBIT สะสม · สะสมนับถึงเดือนสุดท้ายของช่วงที่เลือก${later ? " แท่งจางคือเดือนหลังจากนั้น" : ""} · กดชื่อฟลีทเพื่อกรองทั้งหน้า`}
      table={{ columns: [{ label: "ฟลีท" }, { label: "คัน/เดือน", num: true }, { label: "รายได้", num: true }, { label: "GPM %", num: true }, { label: "EBIT", num: true }, { label: "EBIT %", num: true }, { label: "EBIT/คัน/เดือน", num: true }, { label: "รถขาดทุน", num: true }, { label: "รถทั้งหมด", num: true }, { label: "เดือนที่ขาดทุน", num: true }, { label: "วัน/คัน", num: true }, { label: "ยานยนต์ %", num: true }, { label: "ต่างจากคันปกติ", num: true }],
        rows: all.map((f) => { const st = fleetYtd(f, c.months, c.ytdP); return [f.fleet, fmtNum(f.perMonth, 0), fmtFull(f.sum.rev), fmtPct(gpmPct(f.sum)), fmtFull(f.sum.ebit), fmtPct(ebitPct(f.sum)), fmtFull(div(f.sum.ebit, f.sum.n) ?? 0), f.lossTrucks, f.sum.trucks, `${st.lossMonths}/${st.ran}`, fmtNum(daysPerTruck(f.sum) ?? 0, 1), pctOfRev(yanOf(f.sum), f.sum), fmtFull(f.sum.ebit - f.sum.bench)] }),
        total: ["รวม", fmtNum(mTot.length ? c.ysum.n / mTot.length : 0, 0), fmtFull(c.ysum.rev), fmtPct(gpmPct(c.ysum)), fmtFull(c.ysum.ebit), fmtPct(ebitPct(c.ysum)), fmtFull(div(c.ysum.ebit, c.ysum.n) ?? 0), c.yLoss, c.ysum.trucks, `${mTot.filter((x) => x.e < 0).length}/${mTot.length}`, fmtNum(daysPerTruck(c.ysum) ?? 0, 1), pctOfRev(yanOf(c.ysum), c.ysum), fmtFull(c.ysum.ebit - c.ysum.bench)] }}>
      {real.length ? <>
        <Insight>สะสม {c.ytdLabel} EBIT รวม <b>{fmtBaht(c.ysum.ebit)}</b> ({fmtPct(ebitPct(c.ysum))}) · สูงสุด <Good>{top.fleet} {fmtBaht(top.sum.ebit)}</Good>
          {neg.length ? <> · ขาดทุนสะสม {fmtNum(neg.length)} ฟลีท รวม <Hot>{fmtBaht(neg.reduce((a, f) => a + f.sum.ebit, 0))}</Hot> หนักสุด <Hot>{worst.fleet}</Hot> ({fmtPct(ebitPct(worst.sum))})</> : <> · ไม่มีฟลีทขาดทุนสะสม</>}
          {drop && drop.d < 0 ? <> · {TH_MONTH[c.ytdP.to]} ต่ำกว่าค่าเฉลี่ยของตัวเองมากสุด <Hot>{drop.f.fleet}</Hot> ({fmtBaht(drop.st.last!)} เทียบเฉลี่ย {fmtBaht(drop.st.avg)} ต่อเดือน)</> : null}</Insight>
        <div className="flex flex-wrap items-center gap-2 @[700px]:hidden">{pick(false)}</div>
        <div className="grid gap-2 @[820px]:grid-cols-2 @[1500px]:grid-cols-3">
          {real.map((f) => <YtdCard key={f.fleet} f={f} c={c} m={m} v={v} />)}
        </div>
        {tiny.length > 0 && <p className="text-[11.5px] text-(--dash-mut)" style={NUMS}>ฟลีทฐานเล็ก (รถไม่ถึง 5 คันต่อเดือน ไม่ทำภาพ ดูได้ในมุมมองตาราง): {tiny.map((f) => `${f.fleet} ${fmtBaht(f.sum.ebit)}`).join(" · ")}</p>}
      </> : EMPTY}
    </DashCard>
  )
}

type HM = "ebitp" | "ebit" | "days" | "loss"
function FleetHeat({ c }: { c: Ctx }) {
  const [m, setM] = useState<HM>("ebitp")
  const rows = [...c.fleets].sort((a, b) => Number(a.tiny) - Number(b.tiny) || b.sum.rev - a.sum.rev)
  const val = (s: Sum | null) => (!s || !s.n ? null : m === "ebitp" ? ebitPct(s) : m === "ebit" ? s.ebit : m === "days" ? daysPerTruck(s) : div(s.lossN, s.n))
  const show = (v: number | null) => (v == null ? "—" : m === "ebit" ? fmtBaht(v) : m === "days" ? fmtNum(v, 1) : fmtPct(v, m === "loss" ? 0 : 1))
  const maxEbit = Math.max(1, ...rows.filter((f) => !f.tiny).flatMap((f) => f.series.map((s) => Math.abs(s?.ebit ?? 0))))
  const style = (v: number | null, tiny: boolean) => (v == null || tiny ? undefined : m === "ebitp" ? tint(v, 0.25) : m === "ebit" ? tint(v, maxEbit) : m === "days" ? tint(v - 24, 8) : tint(-v, 0.6))
  const td = "border-b border-(--dash-grid) px-1.5 py-1.5 text-right whitespace-nowrap"
  return (
    <DashCard no="3.3" tone="move" full title="ฟลีท × เดือน"
      action={<Seg dark label="ตัววัด" size="sm" value={m} set={setM} items={[["ebitp", "EBIT %"], ["ebit", "EBIT"], ["days", "วัน/คัน"], ["loss", "% รถขาดทุน"]]} />}
      sub={m === "days" ? "วันทำงานต่อคันของเดือนนั้น · เขียว = มากกว่า 24 วัน แดง = น้อยกว่า" : m === "loss" ? "สัดส่วนรถที่ EBIT ติดลบในเดือนนั้น ยิ่งแดงยิ่งมาก" : "เขียว = กำไร แดง = ขาดทุน ยิ่งเข้มยิ่งมาก · ฟลีทฐานเล็กไม่ลงสี"}>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]" style={NUMS}>
            <thead><tr>
              <th className="sticky left-0 z-10 border-b border-(--dash-ring) bg-(--dash-surface) px-2 py-1.5 text-left text-[11.5px] font-semibold text-(--dash-mut)">ฟลีท</th>
              {c.months.map((mm) => <th key={mm} className={`${td} border-(--dash-ring) text-[11.5px] font-semibold ${inPeriod(mm, c.period) ? "text-(--dash-ink)" : "text-(--dash-mut)"}`}>{TH_MONTH[mm]}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.fleet} className={f.tiny ? "text-(--dash-mut)" : ""}>
                  <th scope="row" className="sticky left-0 z-10 border-b border-(--dash-grid) bg-(--dash-surface) px-2 py-1.5 text-left font-semibold"><button type="button" onClick={() => c.setFleet(c.fleet === f.fleet ? "" : f.fleet)} className="cursor-pointer hover:underline">{f.fleet}</button></th>
                  {f.series.map((s, i) => { const v = val(s); return <td key={i} className={td} style={style(v, f.tiny)} title={s ? `${f.fleet} ${TH_MONTH[c.months[i]]} · ${fmtNum(s.n)} คัน · EBIT ${fmtFull(s.ebit)} (${fmtPct(ebitPct(s))})` : undefined}>{show(v)}</td> })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : EMPTY}
    </DashCard>
  )
}

function FleetGapTile({ c }: { c: Ctx }) {
  const rows = c.fleets.filter((f) => !f.tiny).map((f) => ({ f, gap: f.sum.ebit - f.sum.bench })).sort((a, b) => a.gap - b.gap)
  const top = rows[0]
  return (
    <DashCard no="3.4" tone="gap" wide title="กำไรที่หายจากคันปกติ รายฟลีท" sub="เทียบกับคันปกติของฟลีทตัวเอง จึงเทียบข้ามฟลีทได้ว่าฟลีทไหนยังมีช่องให้เก็บมากสุด · วัน = หายเพราะวิ่งน้อย · ซ่อม = ค่ายานยนต์สูงกว่า"
      table={{ columns: [{ label: "ฟลีท" }, { label: "ต่างจากคันปกติ", num: true }, { label: "วันทำงาน", num: true }, { label: "ยานยนต์", num: true }, { label: "อื่น ๆ", num: true }], rows: rows.map(({ f, gap }) => [f.fleet, fmtFull(gap), fmtFull(f.sum.eff[0]), fmtFull(f.sum.eff[5]), fmtFull(gap - f.sum.eff[0] - f.sum.eff[5])]) }}>
      {top ? <>
        <Insight>หายมากสุด <Hot>{top.f.fleet} {fmtBaht(top.gap)}</Hot> · จากวันทำงาน {fmtBaht(top.f.sum.eff[0])} และค่าซ่อม {fmtBaht(top.f.sum.eff[5])}</Insight>
        <DivBars textW={210} rows={rows.map(({ f, gap }) => ({ k: f.fleet, name: f.fleet, v: gap, text: `${fmtBaht(gap)} · วัน ${fmtBaht(f.sum.eff[0])} · ซ่อม ${fmtBaht(f.sum.eff[5])}`, on: c.fleet === f.fleet, onClick: () => c.setFleet(c.fleet === f.fleet ? "" : f.fleet) }))} />
      </> : EMPTY}
    </DashCard>
  )
}

function PlantTile({ c }: { c: Ctx }) {
  const all = plantRows(c.cur), neg = all.filter((p) => p.sum.ebit < 0)
  const rows = [...all.slice(0, 9), ...(all.length > 12 ? all.slice(-3) : all.slice(9))]
  return (
    <DashCard no="3.5" tone="gap" wide title={c.fleet ? `แพล้นท์ของ ${c.fleet}` : "แพล้นท์ที่ขาดทุนมากสุด และดีสุด"} sub={all.length > rows.length ? `โชว์ 9 แพล้นท์ที่แย่สุดและ 3 ที่ดีสุด จากทั้งหมด ${fmtNum(all.length)} แพล้นท์ · ครบทุกแพล้นท์ดูที่มุมมองตาราง` : "รถนับเข้าแพล้นท์ของเดือนนั้น"}
      table={{ columns: [{ label: "แพล้นท์" }, { label: "คัน·เดือน", num: true }, { label: "รายได้", num: true }, { label: "EBIT", num: true }, { label: "EBIT %", num: true }, { label: "รถขาดทุน", num: true }, { label: "วัน/คัน", num: true }],
        rows: all.map((p) => [p.plant, p.sum.n, fmtFull(p.sum.rev), fmtFull(p.sum.ebit), fmtPct(ebitPct(p.sum)), p.lossTrucks, fmtNum(daysPerTruck(p.sum) ?? 0, 1)]) }}>
      {all.length ? <>
        <Insight>{fmtNum(all.length)} แพล้นท์ · ขาดทุน <Hot>{fmtNum(neg.length)}</Hot> แพล้นท์ รวม <Hot>{fmtBaht(neg.reduce((a, p) => a + p.sum.ebit, 0))}</Hot>{neg[0] ? <> · หนักสุด <Hot>{neg[0].plant}</Hot> {fmtBaht(neg[0].sum.ebit)}</> : null}</Insight>
        <DivBars textW={168} rows={rows.map((p) => ({ k: p.plant, name: p.plant, v: p.sum.ebit, text: `${fmtBaht(p.sum.ebit)} · ${fmtNum(p.sum.trucks)} คัน · ขาดทุน ${fmtNum(p.lossTrucks)}`, title: `${p.plant} · รายได้ ${fmtFull(p.sum.rev)} · EBIT ${fmtFull(p.sum.ebit)}` }))} />
      </> : EMPTY}
    </DashCard>
  )
}

export function FleetTab({ c }: { c: Ctx }) {
  return <><FleetTable c={c} /><FleetYtdTile c={c} /><FleetHeat c={c} /><FleetGapTile c={c} /><PlantTile c={c} /></>
}

// ════════ รายคัน (the tiles above the table) ════════
function DecileTile({ c }: { c: Ctx }) {
  const dec = deciles(c.trucks), total = c.sum.ebit
  if (!dec.length) return <DashCard no="4.1" tone="force" wide title="กำไรกระจุกอยู่ที่รถกี่คัน"><p className="py-8 text-center text-[12.5px] text-(--dash-mut)">รถน้อยกว่า 20 คัน ยังแบ่งกลุ่มไม่ได้</p></DashCard>
  const top3 = dec.slice(0, 3), topN = top3.reduce((a, x) => a + x.n, 0), topE = top3.reduce((a, x) => a + x.ebit, 0)
  const bot = dec.filter((x) => x.ebit < 0), botN = bot.reduce((a, x) => a + x.n, 0), botE = bot.reduce((a, x) => a + x.ebit, 0)
  return (
    <DashCard no="4.1" tone="force" wide title="กำไรกระจุกอยู่ที่รถกี่คัน" sub="เรียงรถจาก EBIT ดีสุดไปแย่สุด แล้วแบ่งเป็น 10 กลุ่มเท่า ๆ กัน · ตัวเลขใต้กลุ่ม = EBIT สะสมถึงกลุ่มนั้น เทียบ EBIT ทั้งหมด"
      table={{ columns: [{ label: "กลุ่ม" }, { label: "คัน", num: true }, { label: "EBIT", num: true }, { label: "สะสม", num: true }, { label: "สะสม % ของทั้งหมด", num: true }, { label: "คันดีสุดในกลุ่ม", num: true }, { label: "คันแย่สุดในกลุ่ม", num: true }],
        rows: dec.map((x) => [`กลุ่ม ${x.i + 1}`, x.n, fmtFull(x.ebit), fmtFull(x.cum), fmtPct(div(x.cum, total), 0), fmtFull(x.best), fmtFull(x.worst)]) }}>
      <Insight>รถ {fmtNum(topN)} คันบนสุดทำกำไร <Good>{fmtBaht(topE)}</Good>{total > 0 ? <> เท่ากับ <b>{fmtPct(topE / total, 0)}</b> ของ EBIT ทั้งหมด</> : null}{botN ? <> · {fmtNum(botN)} คันล่างสุดกินกำไรไป <Hot>{fmtBaht(botE)}</Hot></> : null}</Insight>
      <Cols cols={dec.map((x) => ({ k: String(x.i), name: `${x.i + 1}`, v: x.ebit, text: fmtBaht(x.ebit), under: total > 0 ? fmtPct(x.cum / total, 0) : fmtBaht(x.cum), title: `กลุ่ม ${x.i + 1} · ${fmtNum(x.n)} คัน · EBIT ${fmtFull(x.ebit)} · รายคัน ${fmtFull(x.worst)} ถึง ${fmtFull(x.best)}` }))} />
    </DashCard>
  )
}

function ClassTile({ c }: { c: Ctx }) {
  const cls = lossClasses(c.trucks).filter((x) => x.k !== "profit"), n = cls.reduce((a, x) => a + x.n, 0)
  const cash = cls.find((x) => x.k === "cash")!, sga = cls.find((x) => x.k === "sga")!
  return (
    <DashCard no="4.2" tone="gap" wide title="รถขาดทุน ขาดทุนตั้งแต่ชั้นไหน" sub="SG&A ปันให้ทุกคันเท่ากันตามขนาดโม่ รถจอดก็ได้เต็ม · ตารางนี้แยกให้เห็นว่ารถขาดทุนเพราะตัวรถเอง หรือเพราะค่าที่ปันให้"
      table={{ columns: [{ label: "ชั้น" }, { label: "คัน", num: true }, { label: "EBIT", num: true }], rows: lossClasses(c.trucks).map((x) => [CLASS_LABEL[x.k], x.n, fmtFull(x.ebit)]) }}>
      {n ? <>
        <Insight>รถขาดทุน {fmtNum(n)} คัน · <Hot>{fmtNum(cash.n)} คัน</Hot> ขาดทุนตั้งแต่ค่าใช้จ่ายวิ่งงาน ยังไม่รวมค่าเสื่อม รวม <Hot>{fmtBaht(cash.ebit)}</Hot> · ขาดทุนเพราะ SG&A ที่ปันให้อย่างเดียว {fmtNum(sga.n)} คัน {fmtBaht(sga.ebit)}</Insight>
        <DivBars nameW={176} rows={cls.map((x) => ({ k: x.k, name: CLASS_LABEL[x.k], v: x.ebit, text: `${fmtBaht(x.ebit)} · ${fmtNum(x.n)} คัน` }))} />
      </> : <p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ช่วงนี้ไม่มีรถขาดทุน</p>}
    </DashCard>
  )
}

function DaysTile({ c }: { c: Ctx }) {
  const b = dayBuckets(c.cur), low = b.slice(2).reduce((a, x) => ({ n: a.n + x.sum.n, e: a.e + x.sum.ebit }), { n: 0, e: 0 })
  return (
    <DashCard no="4.3" tone="move" wide title="วันทำงานกับกำไร" sub="นับเป็นคัน·เดือน ตามวันทำงานของเดือนนั้น · % = สัดส่วนที่ขาดทุนในกลุ่ม"
      table={{ columns: [{ label: "วันทำงานในเดือน" }, { label: "คัน·เดือน", num: true }, { label: "ขาดทุน", num: true }, { label: "% ขาดทุน", num: true }, { label: "EBIT", num: true }, { label: "EBIT ต่อคัน", num: true }], rows: b.map((x) => [x.label, x.sum.n, x.sum.lossN, fmtPct(div(x.sum.lossN, x.sum.n), 0), fmtFull(x.sum.ebit), fmtFull(div(x.sum.ebit, x.sum.n) ?? 0)]) }}>
      {c.sum.n ? <>
        <Insight>รถที่วิ่งไม่ถึง 20 วันมี <Hot>{fmtNum(low.n)}</Hot> คัน·เดือน EBIT รวม <Hot>{fmtBaht(low.e)}</Hot> · วิ่ง 25 วันขึ้นไปขาดทุนแค่ {fmtPct(div(b[0].sum.lossN, b[0].sum.n), 0)}</Insight>
        <DivBars textW={180} rows={b.map((x) => ({ k: x.k, name: x.label, v: x.sum.ebit, text: `${fmtBaht(x.sum.ebit)} · ${fmtNum(x.sum.n)} คัน · ขาดทุน ${fmtPct(div(x.sum.lossN, x.sum.n), 0)}` }))} />
      </> : EMPTY}
    </DashCard>
  )
}

function AgeTile({ c }: { c: Ctx }) {
  const b = ageBands(c.cur).filter((x) => x.sum.n), per = (s: Sum) => div(s.ebit, s.n) ?? 0
  const worst = b.length ? b.reduce((a, x) => (per(x.sum) < per(a.sum) ? x : a)) : null
  return (
    <DashCard no="4.4" tone="move" wide title="อายุรถกับกำไร" sub="EBIT เฉลี่ยต่อคันต่อเดือน · รถเก่าค่าเสื่อมหมดแล้ว แต่ค่าซ่อมสูงขึ้นและวิ่งได้น้อยวันลง"
      table={{ columns: [{ label: "อายุรถ" }, { label: "คัน·เดือน", num: true }, { label: "EBIT ต่อคัน", num: true }, { label: "EBIT %", num: true }, { label: "ยานยนต์ %", num: true }, { label: "ค่าเสื่อม %", num: true }, { label: "วัน/คัน", num: true }],
        rows: b.map((x) => [x.label, x.sum.n, fmtFull(per(x.sum)), fmtPct(ebitPct(x.sum)), pctOfRev(yanOf(x.sum), x.sum), pctOfRev(x.sum.cost[I_DEP], x.sum), fmtNum(daysPerTruck(x.sum) ?? 0, 1)]) }}>
      {worst ? <>
        <Insight>ต่ำสุดคือรถ <Hot>{worst.label}</Hot> EBIT {fmtFull(per(worst.sum))} บาทต่อคันต่อเดือน · ค่ายานยนต์ {pctOfRev(yanOf(worst.sum), worst.sum)} ของรายได้ วิ่ง {fmtNum(daysPerTruck(worst.sum) ?? 0, 1)} วันต่อเดือน</Insight>
        <DivBars textW={200} rows={b.map((x) => ({ k: x.k, name: x.label, v: per(x.sum), text: `${fmtFull(per(x.sum))} · ซ่อม ${pctOfRev(yanOf(x.sum), x.sum)} · ${fmtNum(daysPerTruck(x.sum) ?? 0, 1)} วัน` }))} />
      </> : EMPTY}
    </DashCard>
  )
}

export function TruckTiles({ c }: { c: Ctx }) {
  return <><DecileTile c={c} /><ClassTile c={c} /><DaysTile c={c} /><AgeTile c={c} /></>
}

