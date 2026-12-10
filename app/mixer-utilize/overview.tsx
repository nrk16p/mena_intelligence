"use client"

// "ต้องดูวันนี้" and the five KPI cards (design canvas 7/12/69). Each alert links to the table filtered and sorted for it;
// the KPI arrow is the last day against the day before, where the docs carry daily numbers.
import { fmtMoney, fmtNum, pctTone, TRIPS_PER_DAY, type FleetGroup, type GaugeSum, type PerDay, type StatusPoint } from "@/lib/lkb-delivery"
import { dayTotal, type Alerts, type Focus, type StatusStat } from "@/lib/lkb-delivery-view"
import { MUTED, Meter, NUM, Pill, Spark, STATUS_HEX, TONE_TXT, TONE_WORD, pctTxt, type Tone } from "./ui"

export type Group = "target" | "status"

/** page heading for one of the two subjects: results against target, and working-day status (user 10/12/69) */
export function SectionHead({ id, group, title, sub }: { id: string; group: Group; title: string; sub: string }) {
  return (
    <div className="flex items-stretch gap-3 pt-2">
      <span aria-hidden className={`w-1.5 shrink-0 rounded-full ${group === "target" ? "bg-blue-600" : "bg-teal-600"}`} />
      <div className="flex min-w-0 flex-col">
        <h2 id={id} className="text-[20px] font-semibold leading-tight">{title}</h2>
        <span className={`text-[13px] ${MUTED}`} style={NUM}>{sub}</span>
      </div>
    </div>
  )
}

/** change against the same days of the month before; `good` says which direction is the good one */
function Versus({ now, was, good, label, fmt }: { now: number | null; was: number | null | undefined; good: "up" | "down"; label: string; fmt: (v: number) => string }) {
  if (was == null || now == null) return null
  const d = now - was, flat = Math.abs(d) < 1e-9
  const tone = flat ? MUTED : (d > 0) === (good === "up") ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"
  return (
    <span className={`text-[12px] ${MUTED}`} style={NUM} title="เทียบช่วงวันเดียวกันของเดือนก่อน">
      {label} {fmt(was)} <b className={`font-semibold ${tone}`}>{flat ? "เท่าเดิม" : `${d > 0 ? "▲" : "▼"} ${was ? pctTxt(Math.abs(d) / Math.abs(was)) : fmt(Math.abs(d))}`}</b>
    </span>
  )
}
export type PrevTotals = { label: string; rev: number; q: number; trips: number; work: number }

type Kpi = {
  group: Group; label: string; tone: Tone; status: string; value: string; unit: string; foot: string
  meter?: { p: number | null; max: number; marks: number[] }; spark?: { v: number[]; color: string }; delta?: { v: number | null; good: "up" | "down" }; link?: { label: string; focus: Focus }
  cmp?: { now: number | null; was: number | null | undefined; good: "up" | "down"; fmt: (v: number) => string }
}
const LINK = "mt-auto self-start pt-1 text-[12px] font-semibold text-blue-700 hover:underline dark:text-blue-300"

function KpiCard({ k, loading, onFocus, prevLabel }: { k: Kpi; loading?: boolean; onFocus?: (f: Focus) => void; prevLabel?: string }) {
  const d = k.delta?.v
  const dTone = d == null || Math.abs(d) < 0.0005 ? "text-slate-500" : (d > 0) === (k.delta!.good === "up") ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"
  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#14161f]">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <h3 className={`text-[12px] font-medium ${MUTED}`}>{k.label}</h3>
        <Pill tone={k.tone}>{k.status}</Pill>
      </div>
      {loading ? (
        <div aria-hidden className="flex flex-col gap-3"><div className="h-8 w-3/5 rounded-md bg-slate-100 dark:bg-white/10" /><div className="h-2 rounded bg-slate-100 dark:bg-white/10" /><div className="h-3.5 w-4/5 rounded bg-slate-100 dark:bg-white/10" /></div>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <span className="text-[28px] font-bold leading-tight tracking-[-0.02em]" style={NUM}>{k.value}</span>
            <span className={`text-[13px] ${MUTED}`}>{k.unit}</span>
          </div>
          <div className="flex h-7 items-center">
            {k.meter ? <Meter p={k.meter.p} tone={k.tone} max={k.meter.max} marks={k.meter.marks} /> : k.spark ? <Spark values={k.spark.v} color={k.spark.color} label={`${k.label} รายวัน`} /> : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[12px]" style={NUM}>
            <span className={MUTED}>{k.foot}</span>
            {d != null && <span className={`font-semibold ${dTone}`} title="วันล่าสุดเทียบวันก่อนหน้า">{d > 0 ? "▲" : d < 0 ? "▼" : ""} {pctTxt(Math.abs(d))}</span>}
          </div>
          {k.cmp && prevLabel && <Versus {...k.cmp} label={prevLabel} />}
          {k.link && onFocus && <button type="button" onClick={() => onFocus(k.link!.focus)} className={LINK}>{k.link.label} →</button>}
        </>
      )}
    </article>
  )
}

// no arrow on revenue / Q: the last day's tickets are still arriving, so it would always read as a drop
const change = (a: number, b: number | null | undefined) => (b ? (a - b) / b : null)

export function KpiCards({ rev, q, stats, points, pass, loading, budget, group, a, onFocus, prev }: {
  rev: GaugeSum; q: GaugeSum; stats: StatusStat[]; points: StatusPoint[]
  pass: { pass: number; of: number }; loading?: boolean; budget?: boolean; group?: Group; a?: Alerts; onFocus?: (f: Focus) => void; prev?: { label: string; stats: StatusStat[] }
}) {
  const pr = rev.target ? rev.actual / rev.target : null, pq = q.target ? q.actual / q.target : null
  const s = Object.fromEntries(stats.map((x) => [x.k, x]))
  const total = stats.reduce((a, x) => a + x.avg, 0)
  const run = s.W?.avg ?? 0, rep = s.R?.avg ?? 0
  const runP = total ? run / total : null
  const runShare = points.map((p) => { const t = dayTotal(p); return t ? (p.W ?? 0) / t : 0 })
  const ratio = pass.of ? pass.pass / pass.of : null
  const runTone: Tone = runP == null ? "none" : runP >= 0.9 ? "good" : runP >= 0.8 ? "warn" : "bad"
  const repShare = total ? rep / total : 0
  const repTone: Tone = repShare > 0.08 ? "bad" : repShare > 0.04 ? "warn" : "good"
  const target = { max: 1.2, marks: [1] }
  // the month before, same days: the same shares and averages from its own status days
  const ps = prev ? Object.fromEntries(prev.stats.map((x) => [x.k, x])) : null
  const pTotal = prev ? prev.stats.reduce((t, x) => t + x.avg, 0) : 0
  const was = (k: string) => (ps && pTotal ? ps[k]?.avg ?? 0 : null)
  const pShare = (v: number | null) => (v == null || !pTotal ? null : v / pTotal)
  const f1 = (v: number) => fmtNum(v, 1), fp = (v: number) => pctTxt(v)
  const kpis: Kpi[] = [
    { group: "target", label: "รายได้สะสม", tone: pctTone(pr), status: pr == null ? "ไม่มีเป้า" : `${pctTxt(pr)} ของเป้า`, value: fmtMoney(rev.actual), unit: "บาท",
      foot: `เป้า${budget ? "งบ" : ""} ${fmtMoney(rev.target)}`, meter: { p: pr, ...target } },
    { group: "target", label: "ปริมาณส่ง Q", tone: pctTone(pq), status: pq == null ? "ไม่มีเป้า" : `${pctTxt(pq)} ของเป้า`, value: fmtNum(q.actual), unit: "คิว",
      foot: `เป้า ${fmtNum(q.target)} คิว`, meter: { p: pq, ...target } },
    { group: "status", label: "รถวิ่งงาน", tone: runTone, status: TONE_WORD[runTone], value: runP == null ? "—" : (runP * 100).toFixed(1), unit: "% ของรถ",
      foot: `${fmtNum(run, 1)} / ${fmtNum(total, 0)} คัน/วัน`, spark: { v: runShare, color: STATUS_HEX.W },
      delta: { v: runShare.length > 1 ? change(runShare[runShare.length - 1], runShare[runShare.length - 2]) : null, good: "up" },
      cmp: { now: runP, was: pShare(was("W")), good: "up", fmt: fp } },
    { group: "status", label: "รถซ่อม", tone: repTone, status: repTone === "good" ? "ปกติ" : repTone === "warn" ? "เฝ้าดู" : "สูง", value: fmtNum(rep, 1), unit: "คัน/วัน",
      foot: `สูงสุด ${fmtNum(s.R?.max ?? 0)} · ล่าสุด ${fmtNum(s.R?.latest ?? 0)}`, spark: { v: points.map((p) => p.R ?? 0), color: STATUS_HEX.R },
      delta: { v: s.R ? change(s.R.latest, s.R.prev) : null, good: "down" }, cmp: { now: rep, was: was("R"), good: "down", fmt: f1 } },
    { group: "target", label: "คันผ่านเป้ารายได้", tone: ratio == null ? "none" : ratio >= 0.5 ? "good" : ratio >= 0.3 ? "warn" : "bad", status: pctTxt(ratio, 0),
      value: fmtNum(pass.pass), unit: `/ ${fmtNum(pass.of)} คัน`, foot: "ผ่าน = 100% ของเป้าขึ้นไป", meter: { p: ratio, max: 1, marks: [] } },
  ]
  if (a) {
    const drv: Tone = a.driver.share > 0.05 ? "bad" : a.driver.share > 0.02 ? "warn" : "good"
    const idleShare = total ? a.idle.perDay / total : 0
    const idl: Tone = idleShare > 0.05 ? "bad" : idleShare > 0.02 ? "warn" : "good"
    kpis.push(
      { group: "status", label: "คนขับไม่พร้อม", tone: drv, status: `${pctTxt(a.driver.share)} ของรถ`, value: fmtNum(a.driver.perDay, 1), unit: "คัน/วัน",
        foot: `ลา ${fmtNum(a.driver.leave, 1)} · รอสรรหา ${fmtNum(a.driver.recruit, 1)}`, link: { label: "ดูรถคนขับลา/รอสรรหา", focus: "driver" },
        cmp: { now: a.driver.perDay, was: ps && pTotal ? (ps.L?.avg ?? 0) + (ps.S?.avg ?? 0) : null, good: "down", fmt: f1 } },
      { group: "status", label: "ว่าง OP", tone: idl, status: `${pctTxt(idleShare)} ของรถ`, value: fmtNum(a.idle.perDay, 1), unit: "คัน/วัน",
        foot: `สูงสุด ${fmtNum(a.idle.max)} คันในวันเดียว`, link: { label: "ดูรถว่าง OP", focus: "idle" }, cmp: { now: a.idle.perDay, was: was("I"), good: "down", fmt: f1 } },
    )
  }
  const shown = group ? kpis.filter((k) => k.group === group) : kpis
  return <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))]">{shown.map((k) => <KpiCard key={k.label} k={k} loading={loading} onFocus={onFocus} prevLabel={prev?.label} />)}</div>
}

// ── the four targets, one card each in the same shape (user 10/12/69: "เป้าหมาย รายได้ คิว เที่ยว วันทำงาน") ──
// % of target on top, then actual / target, the same thing per truck per day, and how many trucks pass.
type TargetCardData = {
  k: string; label: string; p: number | null; gap: number; gapTxt: (v: number) => string; main: string; per: string; pass: [number, number]; link?: { label: string; focus: Focus }
  now: number; was?: number; fmt: (v: number) => string
}
export function TargetCards({ rev, q, groups, perDay, budget, onFocus, prev }: {
  rev: GaugeSum; q: GaugeSum; groups: FleetGroup[]; perDay: PerDay[]; budget?: boolean; onFocus: (f: Focus) => void; prev?: PrevTotals | null
}) {
  const sum = (f: (g: FleetGroup["total"]) => number) => groups.reduce((a, g) => a + f(g.total), 0)
  const pass = (m: "rev" | "q" | "trips" | "days"): [number, number] => [sum((t) => t.pass[m][0]), sum((t) => t.pass[m][1])]
  const pd = Object.fromEntries(perDay.map((x) => [x.k, x]))
  const div = (a: number, b: number) => (b > 0 ? a / b : null)
  const trips = sum((t) => t.trips), tripT = sum((t) => t.tripT), work = sum((t) => t.workDays), workT = sum((t) => t.workT), trucks = sum((t) => t.trucks)
  const perTxt = (x: PerDay | undefined, dec: number, unit: string) => (x?.value == null ? "—" : `ทำได้ ${fmtNum(x.value, dec)} / เป้า ${x.target == null ? "—" : fmtNum(x.target, dec)} ${unit}`)
  const cards: TargetCardData[] = [
    { k: "rev", label: "รายได้", p: div(rev.actual, rev.target), gap: rev.target - rev.actual, gapTxt: (v) => `${fmtMoney(v)} บาท`, main: `ทำได้ ${fmtMoney(rev.actual)} / เป้า${budget ? "งบ" : ""} ${fmtMoney(rev.target)} บาท`,
      per: `${perTxt(pd.rev, 0, "บาท")} ต่อคันต่อวันวิ่ง`, pass: pass("rev"), now: rev.actual, was: prev?.rev, fmt: fmtMoney },
    { k: "q", label: "คิว", p: div(q.actual, q.target), gap: q.target - q.actual, gapTxt: (v) => `${fmtNum(v)} คิว`, main: `ทำได้ ${fmtNum(q.actual)} / เป้า ${fmtNum(q.target)} คิว`, per: `${perTxt(pd.q, 1, "คิว")} ต่อคันต่อวันวิ่ง`, pass: pass("q"), now: q.actual, was: prev?.q, fmt: (v) => fmtNum(v) },
    { k: "trips", label: "เที่ยว", p: div(trips, tripT), gap: tripT - trips, gapTxt: (v) => `${fmtNum(v)} เที่ยว`, main: `ทำได้ ${fmtNum(trips)} / เป้า ${fmtNum(tripT)} เที่ยว`,
      per: `ทำได้ ${pd.trips?.value == null ? "—" : fmtNum(pd.trips.value, 1)} / เป้า ${fmtNum(TRIPS_PER_DAY, 1)} เที่ยว ต่อคันต่อวันวิ่ง`, pass: pass("trips"), link: { label: "ดูรถเที่ยวต่ำ", focus: "lowtrips" }, now: trips, was: prev?.trips, fmt: (v) => fmtNum(v) },
    { k: "days", label: "วันทำงาน", p: div(work, workT), gap: workT - work, gapTxt: (v) => `${fmtNum(v, 1)} คัน·วัน`, main: `ทำได้ ${fmtNum(work, 1)} / เป้า ${fmtNum(workT, 1)} คัน·วัน`,
      per: `ทำได้ ${trucks ? fmtNum(work / trucks, 1) : "—"} / เป้า ${trucks ? fmtNum(workT / trucks, 1) : "—"} วัน ต่อคัน`, pass: pass("days"), link: { label: "ดูรถวันทำงานต่ำ", focus: "lowwork" }, now: work, was: prev?.work, fmt: (v) => fmtNum(v, 1) },
  ]
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
      {cards.map((c) => {
        const tone = pctTone(c.p)
        return (
          <article key={c.k} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#14161f]" style={NUM}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold">{c.label}</h3>
              <Pill tone={tone}>{c.p == null ? "ไม่มีเป้า" : TONE_WORD[tone]}</Pill>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className={`text-[30px] font-bold leading-tight tracking-[-0.02em] ${TONE_TXT[tone]}`}>{pctTxt(c.p)}</span>
              <span className={`text-[12px] ${MUTED}`}>ของเป้า</span>
            </div>
            <Meter p={c.p} tone={tone} max={1.2} marks={[0.8, 1]} />
            {/* the gap first: what OP still has to close (user 10/12/69: "ให้ OP ดูง่ายเพื่อทำให้ถึงเป้า") */}
            {c.p != null && (c.gap > 0
              ? <span className="text-[15px] font-semibold text-red-700 dark:text-red-400">ขาดอีก {c.gapTxt(c.gap)}</span>
              : <span className="text-[15px] font-semibold text-green-700 dark:text-green-400">เกินเป้า {c.gapTxt(-c.gap)}</span>)}
            <span className="text-[13px] font-medium">{c.main}</span>
            <span className={`text-[12px] ${MUTED}`}>{c.per}</span>
            <span className={`text-[12px] ${MUTED}`}>ผ่านเป้า <b className="font-semibold text-slate-900 dark:text-slate-100">{fmtNum(c.pass[0])}</b> / {fmtNum(c.pass[1])} คัน</span>
            {prev && <Versus now={c.now} was={c.was} good="up" label={prev.label} fmt={c.fmt} />}
            {c.link && <button type="button" onClick={() => onFocus(c.link!.focus)} className={LINK}>{c.link.label} →</button>}
          </article>
        )
      })}
    </div>
  )
}
