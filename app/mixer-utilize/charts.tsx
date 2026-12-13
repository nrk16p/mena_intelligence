"use client"

// The two chart rows of the design canvas (7/12/69): how trucks spread against target (beside the earlier status chart),
// then target vs actual per fleet (the reasons card was taken off, user 7/12/69). Built from the same docs as the table below.
import { useState } from "react"
import { fmtMoney, fmtNum, pctTone, type BandsResult, type FleetGroup, type PerDay } from "@/lib/lkb-delivery"
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts"
import { Card, CardHead, MUTED, NUM, Seg, TONE_HEX, TONE_TXT, pctTxt } from "./ui"
import { ChartFrame, ChartLegend, DashCard, TipBox } from "./dash"

type Metric = "rev" | "q" | "days"
/** การกระจายผลงานรายคัน: the five ranges of targetBands, three that miss and two that pass, as horizontal bars */
export function Distribution({ bands, className = "" }: { bands: Record<Metric, BandsResult>; className?: string }) {
  const [m, setM] = useState<Metric>("rev")
  const b = bands[m]
  const max = Math.max(1, ...b.bands.map((x) => x.count))
  const shown = b.pass + b.fail
  const COLORS = ["var(--dash-down)", "color-mix(in srgb, var(--dash-down) 62%, var(--dash-surface))", "color-mix(in srgb, var(--dash-down) 34%, var(--dash-surface))", "color-mix(in srgb, var(--dash-up) 50%, var(--dash-surface))", "var(--dash-up)"]
  return (
    <DashCard no="1.3" tone="gap" wide title="รถถึงเป้ากี่คัน · การกระจายรายคัน" className={className} sub={`${fmtNum(shown)} คันมีเป้า${b.noTarget ? ` · ${fmtNum(b.noTarget)} คันไม่มีเป้า` : ""}`}
      action={<Seg dark label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "คิว"], ["days", "วันทำงาน"]]} />}
      table={{ columns: [{ label: "ช่วง" }, { label: "คัน", num: true }], rows: b.bands.map((x) => [x.label || "—", x.count]) }}>
     <div className="flex h-full flex-col gap-4">
      <div className="flex gap-3" style={NUM}>
        <div className="flex-1 rounded-lg bg-(--dash-up-bg) px-3 py-2"><div className="text-[12px] text-(--dash-up)">ผ่าน</div><div className="text-[20px] font-semibold text-(--dash-up)">{fmtNum(b.pass)} <span className="text-[12px] font-medium">คัน</span></div></div>
        <div className="flex-1 rounded-lg bg-(--dash-down-bg) px-3 py-2"><div className="text-[12px] text-(--dash-down)">ไม่ผ่าน</div><div className="text-[20px] font-semibold text-(--dash-down)">{fmtNum(b.fail)} <span className="text-[12px] font-medium">คัน</span></div></div>
      </div>
      <div className="flex flex-col gap-2" style={NUM}>
        {b.bands.map((x, i) => (
          <div key={x.k} className="grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-2 text-[12px]">
            <span className={`truncate ${MUTED}`} title={x.label}>{x.label || "—"}</span>
            <span className="h-3.5 rounded bg-(--dash-mid)"><span className="block h-3.5 rounded" style={{ width: `${(x.count / max) * 100}%`, background: COLORS[i] }} /></span>
            <span className="text-right font-semibold">{fmtNum(x.count)}</span>
          </div>
        ))}
      </div>
      <p className={`mt-auto text-[12px] ${MUTED}`}>
        {b.target != null ? `เป้าเฉลี่ย ${b.exact ? "" : "~"}${m === "rev" ? fmtMoney(b.target) : fmtNum(b.target, m === "days" ? 1 : 0)} ${b.unit}/คัน · ผ่าน = 100% ขึ้นไป` : "ไม่มีเป้า"}
      </p>
     </div>
    </DashCard>
  )
}

const BULLET_MAX = 1.2
function Bullet({ v, big }: { v: number | null; big?: boolean }) {
  return (
    <span className={`relative block w-full rounded bg-(--dash-mid) ${big ? "h-4" : "h-3"}`}>
      <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(1, (v ?? 0) / BULLET_MAX) * 100}%`, background: TONE_HEX[pctTone(v)] }} />
      {[0.8, 1].map((t) => <span key={t} aria-hidden className={`absolute -inset-y-0.5 w-px ${t === 1 ? "bg-(--dash-ink)" : "bg-(--dash-ink-2)"}`} style={{ left: `${(t / BULLET_MAX) * 100}%` }} />)}
    </span>
  )
}

/** เป้า vs จริง รายฟลีท: a bullet bar per fleet (0–120%, ticks at 80 / 100), the size total on top */
export function FleetTarget({ groups }: { groups: FleetGroup[] }) {
  const sizes = groups.map((g) => g.size)
  const [size, setSize] = useState<"ML" | "MS">("ML")
  const [m, setM] = useState<"rev" | "q">("rev")
  const g = groups.find((x) => x.size === size) ?? groups[0]
  if (!g) return null
  const metric = g.size === "MS" ? "rev" : m
  const p = (r: { rev: number; revT: number; q: number; qT: number }) => (metric === "rev" ? (r.revT ? r.rev / r.revT : null) : r.qT ? r.q / r.qT : null)
  // revenue not in yet: no tickets, or every trip still waiting for a price (same words as the fleet table)
  const wait = (r: { trips: number; unpriced: number }) => (!r.trips ? "ตั๋วยังไม่เข้า" : metric === "rev" && r.unpriced >= r.trips ? "รอคิดราคา" : null)
  const rows = g.rows.filter((r) => (metric === "rev" ? r.revT : r.qT) > 0)
  return (
    <Card aria-labelledby="t-fleet" className="flex min-w-0 flex-[1_1_420px] flex-col gap-4 p-5">
      <CardHead id="t-fleet" title="เป้า vs จริง รายฟลีท" sub="เส้นดำ = เป้า 100% · เส้นเทา = 80%"
        right={<div className="flex flex-wrap gap-2">
          {sizes.length > 1 && <Seg label="ขนาดโม่" size="sm" value={g.size} set={setSize} items={sizes.map((s) => [s, s])} />}
          {g.size === "ML" && <Seg label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "Q"]]} />}
        </div>} />
      <div className="flex flex-col gap-1.5 rounded-lg bg-(--dash-surface) p-3" style={NUM}>
        <div className="flex items-baseline justify-between text-[13px]"><span className="font-semibold">รวม {g.size} · {fmtNum(g.total.trucks)} คัน</span>
          <span className={`font-bold ${TONE_TXT[pctTone(p(g.total))]}`}>{pctTxt(p(g.total))}</span></div>
        <Bullet v={p(g.total)} big />
        <div className={`text-[12px] ${MUTED}`}>{metric === "rev" ? `${fmtMoney(g.total.rev)} / ${fmtMoney(g.total.revT)} บาท` : `${fmtNum(g.total.q)} / ${fmtNum(g.total.qT)} คิว`}</div>
      </div>
      <div className="flex flex-col gap-2.5" style={NUM}>
        {rows.map((r) => (
          <div key={r.fleet} className="grid grid-cols-[minmax(70px,120px)_minmax(0,1fr)_56px] items-center gap-3 text-[13px]">
            <span className="truncate" title={r.fleet}>{r.fleet.replace(/^\(Mixer S\)\s*/, "")} <span className={`text-[11px] ${MUTED}`}>{fmtNum(r.trucks)}</span></span>
            {/* no tickets yet: the fleet's data isn't in, not 0% (same as the fleet table) */}
            {wait(r) ? <span className={`text-[12px] ${MUTED}`}>{wait(r)}</span> : <Bullet v={p(r)} />}
            <span className={`text-right font-semibold ${wait(r) ? MUTED : TONE_TXT[pctTone(p(r))]}`}>{wait(r) ? "—" : pctTxt(p(r))}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

/** ประสิทธิภาพรายคัน (was ผลิตภาพต่อคันต่อวัน, user 7/12/69): revenue, Q and trips per truck per working day against the same per-day target */
export function Productivity({ items }: { items: PerDay[] }) {
  return (
    <Card aria-labelledby="t-prod" className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 p-5">
      <CardHead id="t-prod" title="ประสิทธิภาพรายคัน" sub="ต่อวันที่รถวิ่งงาน · เทียบเป้าต่อวัน" />
      <div className="flex flex-1 flex-col justify-between gap-3" style={NUM}>
        {items.map((it) => {
          const p = it.value != null && it.target ? it.value / it.target : null
          const tone = pctTone(p)
          const dec = it.k === "rev" ? 0 : 1
          const gap = it.value != null && it.target != null ? it.value - it.target : null
          return (
            <div key={it.k} className="flex flex-col gap-2 rounded-lg border border-(--dash-ring) px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-[12px] font-medium ${MUTED}`}>{it.label} / คัน / วัน</span>
                <span className={`text-[12px] font-semibold ${TONE_TXT[tone]}`}>{pctTxt(p)}</span>
              </div>
              <div className="flex items-baseline gap-1.5"><span className="text-[24px] font-bold leading-tight">{it.value == null ? "—" : fmtNum(it.value, dec)}</span>
                <span className={`text-[13px] ${MUTED}`}>{it.unit}</span></div>
              <span className="relative block h-2 rounded-full bg-(--dash-mid)">
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, (p ?? 0) / 1.2) * 100}%`, background: TONE_HEX[tone] }} />
                <span aria-hidden className="absolute -inset-y-0.5 w-px bg-(--dash-ink)" style={{ left: `${100 / 1.2}%` }} />
              </span>
              <div className={`flex justify-between text-[12px] ${MUTED}`}>
                <span>เป้า {it.target == null ? "—" : fmtNum(it.target, dec)}</span>
                {gap != null && <span className={gap < 0 ? "font-semibold text-(--dash-down)" : "font-semibold text-(--dash-up)"}>{gap < 0 ? "ขาด" : "เกิน"} {fmtNum(Math.abs(gap), dec)}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ── % of target per fleet as horizontal bars, the same card as HR's "สัดส่วนคนต่อเป้า แยกกลุ่มงาน" (user 11/12/69) ──
type FM = "rev" | "q" | "trips" | "days"
const FM_LABEL: Record<FM, string> = { rev: "รายได้", q: "คิว", trips: "เที่ยว", days: "วันทำงาน" }
const fleetPct = (r: FleetGroup["total"], m: FM) => {
  const [a, t] = m === "rev" ? [r.rev, r.revT] : m === "q" ? [r.q, r.qT] : m === "trips" ? [r.trips, r.tripT] : [r.workDays, r.workT]
  return t > 0 ? a / t : null
}
/** tickets not in, or not priced: the fleet has no result yet, which is not 0% */
const fleetWait = (r: FleetGroup["total"], m: FM) => (m === "days" ? null : !r.trips ? "ตั๋วยังไม่เข้า" : m === "rev" && r.unpriced >= r.trips ? "รอคิดราคา" : null)

export function FleetBars({ groups, className = "" }: { groups: FleetGroup[]; className?: string }) {
  const [m, setM] = useState<FM>("rev")
  const rows = groups.flatMap((g) => g.rows.map((r) => ({ r, name: `${r.fleet.replace(/^\(Mixer S\)\s*/, "")}${groups.length > 1 ? ` ${g.size}` : ""}` })))
  const data = rows.map(({ r, name }) => {
    const w = fleetWait(r, m), p = w ? null : fleetPct(r, m)
    return { name, trucks: r.trucks, pct: p == null ? 0 : Math.round(p * 1000) / 10, has: p != null, wait: w, tag: w ?? (p == null ? "ไม่มีเป้า" : `${(p * 100).toFixed(1)}%`) }
  })
  const max = Math.ceil((Math.max(100, ...data.map((d) => d.pct)) + 20) / 25) * 25
  const cell = (r: FleetGroup["total"], k: FM) => fleetWait(r, k) ?? pctTxt(fleetPct(r, k))
  return (
    <DashCard no="1.2" tone="force" wide title="ผลงานต่อเป้า · ฟลีท" sub={`${FM_LABEL[m]}ที่ทำได้ ÷ เป้า · เส้นประ = เป้า 100% · ตัวเลขใต้ชื่อ = จำนวนคัน`} className={className}
      legend={<ChartLegend items={[{ label: "ถึงเป้า", color: "var(--dash-up)" }, { label: "80–99.9%", color: "var(--s4)" }, { label: "ต่ำกว่า 80%", color: "var(--dash-down)" }]} />}
      action={<Seg dark label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "คิว"], ["trips", "เที่ยว"], ["days", "วันทำงาน"]]} />}
      table={{ columns: [{ label: "ฟลีท" }, { label: "คัน", num: true }, { label: "รายได้", num: true }, { label: "คิว", num: true }, { label: "เที่ยว", num: true }, { label: "วันทำงาน", num: true }],
        rows: rows.map(({ r, name }) => [name, r.trucks, cell(r, "rev"), cell(r, "q"), cell(r, "trips"), cell(r, "days")]) }}>
      {data.length ? (
        <ChartFrame height={Math.max(160, data.length * 44 + 24)}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid horizontal={false} />
            <XAxis type="number" domain={[0, max]} ticks={Array.from({ length: max / 25 + 1 }, (_, i) => i * 25)} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
            <YAxis type="category" dataKey="name" width={92} interval={0} tickLine={false} axisLine={false} tick={(t) => <FleetTick {...t} data={data} />} />
            <Tooltip cursor={{ fill: "var(--dash-hover)" }} content={(t) => {
              const d = t.payload?.[0]?.payload as (typeof data)[number] | undefined
              return t.active && d ? <TipBox title={`${d.name} · ${fmtNum(d.trucks)} คัน`} lines={[{ label: `${FM_LABEL[m]} เทียบเป้า`, value: d.tag }]} /> : null
            }} />
            <ReferenceLine x={100} stroke="var(--dash-ink-2)" strokeDasharray="5 4" />
            <Bar dataKey="pct" radius={[0, 4, 4, 0]} maxBarSize={20} minPointSize={2} isAnimationActive={false}>
              {data.map((d) => <Cell key={d.name} fill={TONE_HEX[d.has ? pctTone(d.pct / 100) : "none"]} />)}
              <LabelList dataKey="tag" position="right" style={{ fill: "var(--dash-ink-2)", fontSize: 11.5 }} />
            </Bar>
          </BarChart>
        </ChartFrame>
      ) : <p className={`py-8 text-center text-[12.5px] ${MUTED}`}>ไม่มีข้อมูลในตัวกรองนี้</p>}
    </DashCard>
  )
}

function FleetTick({ x, y, payload, data }: { x?: number | string; y?: number | string; payload?: { value: string }; data: { name: string; trucks: number }[] }) {
  const d = data.find((r) => r.name === payload?.value)
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={-6} y={-2} textAnchor="end" fontSize={12} fill="var(--dash-ink)">{payload?.value}</text>
      <text x={-6} y={12} textAnchor="end" fontSize={11} fill="var(--dash-mut)">{d ? `${fmtNum(d.trucks)} คัน` : ""}</text>
    </g>
  )
}
