"use client"

// "ต้องดูวันนี้" and the five KPI cards (design canvas 7/12/69). Each alert links to the table filtered and sorted for it;
// the KPI arrow is the last day against the day before, where the docs carry daily numbers.
import { AlertTriangle, CircleDashed, Truck, Users } from "lucide-react"
import { fmtMoney, fmtNum, pctTone, TRIPS_PER_DAY, type GaugeSum, type StatusPoint } from "@/lib/lkb-delivery"
import { dayTotal, type Alerts, type Focus, type StatusStat } from "@/lib/lkb-delivery-view"
import { Card, MUTED, Meter, NUM, Pill, Spark, STATUS_HEX, TONE_WORD, pctTxt, type Tone } from "./ui"

const ICON_BOX: Record<"bad" | "warn", string> = {
  bad: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300", warn: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
}
const n1 = (v: number) => fmtNum(v, v % 1 ? 1 : 0)

function Alert({ tone, icon, title, sub, link, onGo }: { tone: "bad" | "warn"; icon: React.ReactNode; title: string; sub: string; link: string; onGo: () => void }) {
  return (
    <div className="flex min-w-0 gap-3 rounded-[10px] border border-slate-200 p-3 dark:border-white/10">
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${ICON_BOX[tone]}`}>{icon}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[14px] font-semibold leading-snug" style={NUM}>{title}</span>
        <span className={`text-[12px] ${MUTED}`} style={NUM}>{sub}</span>
        <button type="button" onClick={onGo} className="mt-1 self-start text-[12px] font-semibold text-blue-700 hover:underline dark:text-blue-300">{link} →</button>
      </div>
    </div>
  )
}

export function AlertsCard({ a, period, onFocus }: { a: Alerts; period: string; onFocus: (f: Focus) => void }) {
  const items = [
    a.lowWork.trucks > 0 && (
      <Alert key="w" tone="bad" icon={<AlertTriangle className="size-4" />} title={`${fmtNum(a.lowWork.trucks)} คันวันทำงานไม่ถึงเป้า`}
        sub={`เป้า ≥ ${n1(Math.round(a.lowWork.target * 10) / 10)} วันใน ${fmtNum(a.lowWork.days)} วัน · ${fmtNum(a.lowWork.half)} คันวิ่งไม่ถึงครึ่ง`}
        link="ดูรถวันทำงานต่ำ" onGo={() => onFocus("lowwork")} />
    ),
    a.trips.value != null && a.trips.value < TRIPS_PER_DAY && (
      <Alert key="t" tone="bad" icon={<Truck className="size-4" />} title={`เที่ยว/คัน/วัน ${fmtNum(a.trips.value, 1)} จากเป้า ${fmtNum(TRIPS_PER_DAY, 1)}`}
        sub={[`ขาด ${fmtNum(TRIPS_PER_DAY - a.trips.value, 1)} เที่ยว`, ...a.trips.worst.map((w) => `${w.name} ${fmtNum(w.value, 1)}`)].join(" · ")}
        link="ดูรถเที่ยวต่ำ" onGo={() => onFocus("lowtrips")} />
    ),
    a.driver.perDay >= 0.05 && (
      <Alert key="d" tone="warn" icon={<Users className="size-4" />} title={`คนขับไม่พร้อม ${fmtNum(a.driver.perDay, 1)} คัน/วัน`}
        sub={`ลา ${fmtNum(a.driver.leave, 1)} · รอสรรหา ${fmtNum(a.driver.recruit, 1)} คัน/วัน · ${pctTxt(a.driver.share)} ของรถ`}
        link="ดูรถคนขับลา/รอสรรหา" onGo={() => onFocus("driver")} />
    ),
    a.idle.perDay >= 0.05 && (
      <Alert key="i" tone="warn" icon={<CircleDashed className="size-4" />} title={`ว่าง OP ${fmtNum(a.idle.perDay, 1)} คัน/วัน`}
        sub={`รถพร้อมวิ่งแต่ไม่ได้จ่ายงาน · สูงสุด ${fmtNum(a.idle.max)} คันในวันเดียว`} link="ดูรถว่าง OP" onGo={() => onFocus("idle")} />
    ),
  ].filter(Boolean)
  return (
    <Card aria-labelledby="t-alerts" className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-alerts" className="flex items-center gap-2 text-[16px] font-semibold">
          ต้องดูวันนี้
          <Pill tone={items.length ? "bad" : "good"}>{items.length ? `${items.length} เรื่อง` : "ไม่มี"}</Pill>
        </h2>
        <span className={`text-[12px] ${MUTED}`}>งานฝั่ง OP · การจ่ายงานและคนขับ · {period}</span>
      </div>
      {items.length > 0 && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr))]">{items}</div>}
    </Card>
  )
}

type Kpi = {
  label: string; tone: Tone; status: string; value: string; unit: string; foot: string
  meter?: { p: number | null; max: number; marks: number[] }; spark?: { v: number[]; color: string }; delta?: { v: number | null; good: "up" | "down" }
}
function KpiCard({ k, loading }: { k: Kpi; loading?: boolean }) {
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
        </>
      )}
    </article>
  )
}

// no arrow on revenue / Q: the last day's tickets are still arriving, so it would always read as a drop
const change = (a: number, b: number | null | undefined) => (b ? (a - b) / b : null)

export function KpiCards({ rev, q, stats, points, pass, loading, budget }: {
  rev: GaugeSum; q: GaugeSum; stats: StatusStat[]; points: StatusPoint[]
  pass: { pass: number; of: number }; loading?: boolean; budget?: boolean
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
  const kpis: Kpi[] = [
    { label: "รายได้สะสม", tone: pctTone(pr), status: pr == null ? "ไม่มีเป้า" : `${pctTxt(pr)} ของเป้า`, value: fmtMoney(rev.actual), unit: "บาท",
      foot: `เป้า${budget ? "งบ" : ""} ${fmtMoney(rev.target)}`, meter: { p: pr, ...target } },
    { label: "ปริมาณส่ง Q", tone: pctTone(pq), status: pq == null ? "ไม่มีเป้า" : `${pctTxt(pq)} ของเป้า`, value: fmtNum(q.actual), unit: "คิว",
      foot: `เป้า ${fmtNum(q.target)} คิว`, meter: { p: pq, ...target } },
    { label: "รถวิ่งงาน", tone: runTone, status: TONE_WORD[runTone], value: runP == null ? "—" : (runP * 100).toFixed(1), unit: "% ของรถ",
      foot: `${fmtNum(run, 1)} / ${fmtNum(total, 0)} คัน/วัน`, spark: { v: runShare, color: STATUS_HEX.W },
      delta: { v: runShare.length > 1 ? change(runShare[runShare.length - 1], runShare[runShare.length - 2]) : null, good: "up" } },
    { label: "รถซ่อม", tone: repTone, status: repTone === "good" ? "ปกติ" : repTone === "warn" ? "เฝ้าดู" : "สูง", value: fmtNum(rep, 1), unit: "คัน/วัน",
      foot: `สูงสุด ${fmtNum(s.R?.max ?? 0)} · ล่าสุด ${fmtNum(s.R?.latest ?? 0)}`, spark: { v: points.map((p) => p.R ?? 0), color: STATUS_HEX.R },
      delta: { v: s.R ? change(s.R.latest, s.R.prev) : null, good: "down" } },
    { label: "คันผ่านเป้ารายได้", tone: ratio == null ? "none" : ratio >= 0.5 ? "good" : ratio >= 0.3 ? "warn" : "bad", status: pctTxt(ratio, 0),
      value: fmtNum(pass.pass), unit: `/ ${fmtNum(pass.of)} คัน`, foot: "ผ่าน = 100% ของเป้าขึ้นไป", meter: { p: ratio, max: 1, marks: [] } },
  ]
  return <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))]">{kpis.map((k) => <KpiCard key={k.label} k={k} loading={loading} />)}</div>
}
