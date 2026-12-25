"use client"

/**
 * The first screen of /mixer-utilize in the layout of HR's MANPOWER REPORT (user 14/12/69: "อยากได้ layout แบบนี้เลย"):
 * 1.1 against target by fleet · 1.2 daily trend · 1.3 by truck size, then 2.1 Pareto · (2.2 in todo.tsx) · 3.1 not running by fleet.
 * Each tile opens with one sentence that reads its own numbers.
 */
import { useContext, useState } from "react"
import { Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, Tooltip, XAxis, YAxis } from "recharts"
import { NO_TARGET, ddmm, fmtMoney, fmtNum, pctTone, type BandsResult, type FleetGroup, type FleetRow, type StatusPoint } from "@/lib/lkb-delivery"
import { OFF_CAUSES, OFF_GROUPS, dayTotal, gapPareto, offIn, type GapRow, type OffCause, type OffGroup, type OffRow } from "@/lib/lkb-delivery-view"
import { BandBars, type BandMetric } from "./charts"
import { BigCtx, ChartFrame, ChartLegend, DashCard, Hot, Insight, NUMS, TipBox } from "./dash"
import { ReasonRows } from "./status-chart"
import { Seg, TONE_TXT, pctTxt } from "./ui"

const DONE = "var(--mp-c1)", MISS = "var(--s2)"
const short = (f: string) => f.replace(/^\(Mixer S\)\s*/, "")
const EMPTY = <p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ไม่มีข้อมูลตามตัวกรอง</p>

// ── 1.1 ──
type FM = "rev" | "q" | "trips" | "days"
const FM_LABEL: Record<FM, string> = { rev: "รายได้", q: "คิว", trips: "เที่ยว", days: "วันทำงาน" }
const pair = (r: FleetRow, m: FM): [number, number] => (m === "rev" ? [r.rev, r.revT] : m === "q" ? [r.q, r.qT] : m === "trips" ? [r.trips, r.tripT] : [r.workDays, r.workT])
const amount = (v: number, m: FM) => (m === "rev" ? fmtMoney(v) : fmtNum(v))
/** tickets not in, or not priced: no result yet, which is not 0% */
const waitFor = (r: FleetRow, m: FM) => (m === "days" ? null : !r.trips ? "ตั๋วยังไม่เข้า" : m === "rev" && r.unpriced >= r.trips ? "รอคิดราคา" : null)
const pctOf = (r: FleetRow, m: FM) => { const [a, t] = pair(r, m); return waitFor(r, m) || t <= 0 ? null : a / t }

export function FleetTargetTile({ groups }: { groups: FleetGroup[] }) {
  const [m, setM] = useState<FM>("rev")
  const rows = groups.flatMap((g) => g.rows.filter((r) => r.fleet !== NO_TARGET).map((r) => ({ r, name: `${short(r.fleet)}${groups.length > 1 ? ` ${g.size}` : ""}` })))
  const judged = rows.map((x) => ({ ...x, p: pctOf(x.r, m) })).filter((x): x is typeof x & { p: number } => x.p != null).sort((a, b) => a.p - b.p)
  const low = judged[0], high = judged[judged.length - 1]
  const cell = (r: FleetRow, k: FM) => waitFor(r, k) ?? pctTxt(pctOf(r, k))
  return (
    <DashCard no="1.1" tone="force" title="ผลงานต่อเป้า · ฟลีท"
      table={{ columns: [{ label: "ฟลีท" }, { label: "คัน", num: true }, { label: "รายได้", num: true }, { label: "คิว", num: true }, { label: "เที่ยว", num: true }, { label: "วันทำงาน", num: true }],
        rows: rows.map(({ r, name }) => [name, r.trucks, cell(r, "rev"), cell(r, "q"), cell(r, "trips"), cell(r, "days")]) }}>
      {low && <Insight>ต่ำสุด <Hot>{low.name}</Hot> ทำได้ <Hot>{pctTxt(low.p)}</Hot> ของเป้า{high !== low && <> · สูงสุด <b className="text-(--mp-c1)">{high.name}</b> {pctTxt(high.p)}</>}</Insight>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Seg label="ตัววัด" size="sm" value={m} set={setM} items={[["rev", "รายได้"], ["q", "คิว"], ["trips", "เที่ยว"], ["days", "วันทำงาน"]]} />
        <ChartLegend items={[{ label: "ทำได้", color: DONE }, { label: "ยังขาด", color: MISS }]} />
      </div>
      <ul className="flex flex-1 flex-col justify-evenly gap-1.5" style={NUMS}>
        {rows.map(({ r, name }) => {
          const p = pctOf(r, m), w = waitFor(r, m), [a, t] = pair(r, m)
          return (
            <li key={name} title={p == null ? `${name} · ${w ?? "ไม่มีเป้า"}` : `${name} · ${fmtNum(r.trucks)} คัน · ${FM_LABEL[m]} ทำได้ ${amount(a, m)} / เป้า ${amount(t, m)}`}
              className="grid grid-cols-[80px_minmax(0,1fr)_124px] items-center gap-2 text-[12px]">
              <span className="truncate text-right text-(--dash-mut)">{name}</span>
              {p == null ? <span className="h-4 rounded-[3px] bg-(--dash-mid)" /> : (
                <span className="flex h-4 overflow-hidden rounded-[3px]" style={{ background: p < 1 ? MISS : DONE }}><span style={{ width: `${Math.min(1, p) * 100}%`, background: DONE }} /></span>
              )}
              {p == null ? <span className="text-(--dash-mut)">{w ?? "ไม่มีเป้า"}</span> : <span className="whitespace-nowrap font-semibold">{pctTxt(p)}{a < t ? ` · ขาด ${amount(t - a, m)}` : ""}</span>}
            </li>
          )
        })}
      </ul>
    </DashCard>
  )
}

// ── 1.2 ──
const MAX_LABELS = 16
/** which days get a number: all of them in the expanded box or up to MAX_LABELS days, else every second day ending on the last */
const labelled = (i: number, n: number, big: boolean) => big || n <= MAX_LABELS || (n - 1 - i) % 2 === 0
type RunPoint = { date: string; w: number; all: number; off: number; share: number; v: number }
function RunChart({ data, unit, lo, hi, pad }: { data: RunPoint[]; unit: "n" | "p"; lo: number; hi: number; pad: number }) {
  const big = useContext(BigCtx)
  const n = data.length
  const fmt = (v: unknown) => (unit === "p" ? `${v}%` : fmtNum(Number(v)))
  return (
    <ChartFrame height={250}>
      <ComposedChart data={data} margin={{ top: 18, right: 18, bottom: 0, left: -8 }}>
        <defs><linearGradient id="mu-run" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={DONE} stopOpacity={0.22} /><stop offset="100%" stopColor={DONE} stopOpacity={0.02} /></linearGradient></defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={12} padding={{ left: 18, right: 8 }} />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} domain={[Math.max(0, Math.floor(lo - pad)), Math.ceil(hi + pad * 0.5)]} tickFormatter={(v) => (unit === "p" ? `${v}%` : fmtNum(v))} />
        <Tooltip content={(t) => { const d = t.payload?.[0]?.payload as RunPoint | undefined; return t.active && d ? <TipBox title={d.date} lines={[{ label: "วิ่งงาน", value: `${fmtNum(d.w)} คัน (${pctTxt(d.share)})`, color: DONE }, { label: "ไม่ได้วิ่ง", value: `${fmtNum(d.off)} คัน`, color: MISS }, { label: "รวม", value: `${fmtNum(d.all)} คัน` }]} /> : null }} />
        {unit === "n" && <Line dataKey="all" stroke="var(--dash-ink-2)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <Area dataKey="v" type="linear" stroke={DONE} strokeWidth={2.2} fill="url(#mu-run)" dot={n <= MAX_LABELS || big ? { r: 2.5, fill: DONE, strokeWidth: 0 } : false} isAnimationActive={false}>
          <LabelList dataKey="v" content={(p) => {
            const i = Number(p.index), x = Number(p.x), y = Number(p.y)
            if (!labelled(i, n, big) || !Number.isFinite(x + y)) return null
            return <text x={x} y={y - 6} textAnchor="middle" fontSize={big && n > MAX_LABELS ? 11 : 11.5} fontWeight={600} fill="var(--dash-ink)">{fmt(p.value)}</text>
          }} />
        </Area>
      </ComposedChart>
    </ChartFrame>
  )
}
export function TrendTile({ points, avg }: { points: StatusPoint[]; avg: Record<string, number> }) {
  const [what, setWhat] = useState<"run" | "off">("run")
  const [unit, setUnit] = useState<"n" | "p">("n")
  if (!points.length) return <DashCard no="1.2" tone="force" wide title="แนวโน้มรถวิ่งงาน รายวัน"><p className="py-8 text-center text-[12.5px] text-(--dash-mut)">ยังไม่มีสถานะรายวัน</p></DashCard>
  const data = points.map((p) => { const t = dayTotal(p), w = p.W ?? 0; return { date: ddmm(p.date), w, all: t, off: t - w, share: t ? w / t : 0, v: unit === "n" ? w : t ? Math.round((w / t) * 1000) / 10 : 0 } })
  const last = data[data.length - 1], meanAll = data.reduce((s, d) => s + d.all, 0) / data.length
  const diff = last.w - (avg.W ?? 0), off = last.off - (meanAll - (avg.W ?? 0))
  const vals = data.flatMap((d) => (unit === "n" ? [d.v, d.all] : [d.v])), lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(2, (hi - lo) * 0.18)
  const sign = (v: number) => `${v >= 0 ? "+" : "−"}${fmtNum(Math.abs(v), 1)}`
  return (
    <DashCard no="1.2" tone="force" wide title={what === "run" ? "แนวโน้มรถวิ่งงาน รายวัน" : "รถไม่ได้วิ่ง แยกสาเหตุ รายวัน"}
      action={<>
        {what === "run" && <Seg dark label="หน่วย" size="sm" value={unit} set={setUnit} items={[["n", "คัน"], ["p", "%"]]} />}
        <Seg dark label="ดูอะไร" size="sm" value={what} set={setWhat} items={[["run", "วิ่งงาน"], ["off", "ไม่ได้วิ่ง"]]} />
      </>}
      table={{ columns: [{ label: "วันที่" }, { label: "วิ่งงาน", num: true }, { label: "% วิ่ง", num: true }, { label: "ไม่ได้วิ่ง", num: true }, { label: "ซ่อม", num: true }, { label: "ลา", num: true }, { label: "ว่าง OP", num: true }, { label: "รอสรรหา", num: true }, { label: "ไม่ลงสถานะ", num: true }],
        rows: points.map((p, i) => [data[i].date, data[i].w, pctTxt(data[i].share), data[i].off, p.R ?? 0, p.L ?? 0, p.I ?? 0, p.S ?? 0, p.N ?? 0]).reverse() }}>
      <Insight>ล่าสุด ({last.date}) วิ่ง <b className="text-(--mp-c1)">{fmtNum(last.w)}</b> จาก {fmtNum(last.all)} คัน ({pctTxt(last.share)}) · เทียบเฉลี่ยของช่วง {diff < 0 ? <Hot>{sign(diff)} คัน</Hot> : <b className="text-(--mp-c1)">{sign(diff)} คัน</b>} · ไม่ได้วิ่ง {fmtNum(last.off)} คัน ({sign(off)})</Insight>
      {what === "off" ? <ReasonRows points={points} avg={avg} /> : (
        <>
          <ChartLegend items={[{ label: unit === "n" ? "รถวิ่งงาน" : "% รถที่วิ่งงาน", color: DONE }, ...(unit === "n" ? [{ label: "รถทั้งหมดที่มีสถานะ", color: "var(--dash-ink-2)", dashed: true }] : [])]} />
          <RunChart data={data} unit={unit} lo={lo} hi={hi} pad={pad} />
        </>
      )}
    </DashCard>
  )
}

// ── 1.3 ──
export function SizeTile({ groups, bands }: { groups: FleetGroup[]; bands: Record<BandMetric, BandsResult> }) {
  const [v, setV] = useState<"size" | "spread">("size")
  const sizes = groups.map((g) => ({ g, t: g.total, p: pctOf(g.total, "rev") }))
  const worst = [...sizes].filter((x) => x.p != null).sort((a, b) => a.p! - b.p!)[0]
  const b = bands.rev
  return (
    <DashCard no="1.3" tone="force" title={v === "size" ? "เทียบขนาดโม่" : "รถถึงเป้ากี่คัน"}
      table={v === "size" ? { columns: [{ label: "ขนาด" }, { label: "คัน", num: true }, { label: "รายได้", num: true }, { label: "เที่ยว", num: true }, { label: "วันทำงาน", num: true }, { label: "ผ่านเป้า", num: true }],
        rows: sizes.map(({ g, t }) => [g.size, t.trucks, pctTxt(pctOf(t, "rev")), pctTxt(pctOf(t, "trips")), pctTxt(pctOf(t, "days")), `${fmtNum(t.pass.rev[0])}/${fmtNum(t.pass.rev[1])}`]) }
        : { columns: [{ label: "ช่วงรายได้" }, { label: "คัน", num: true }], rows: b.bands.map((x) => [x.label || "—", x.count]) }}>
      <Insight>{v === "size"
        ? worst ? <>ห่างเป้ารายได้มากสุด <Hot>{worst.g.label}</Hot> ทำได้ {pctTxt(worst.p)} · ขาด {fmtMoney(Math.max(0, worst.t.revT - worst.t.rev))} บาท</> : "ยังไม่มีผลเทียบเป้า"
        : <>ถึงเป้ารายได้ <b className="text-(--mp-c1)">{fmtNum(b.pass)}</b> คัน · ยังไม่ถึง <Hot>{fmtNum(b.fail)}</Hot> คัน</>}</Insight>
      <span><Seg label="ดูแบบ" size="sm" value={v} set={setV} items={[["size", "ขนาดโม่"], ["spread", "จำนวนคัน"]]} /></span>
      {v === "spread" ? <BandBars bands={bands} /> : (
        <div className="flex flex-1 flex-col gap-2.5" style={NUMS}>
          {sizes.map(({ g, t, p }) => (
            <div key={g.size} className="flex flex-1 flex-col justify-center gap-2 rounded-lg border border-(--dash-ring) px-3 py-2.5">
              <p className="flex items-baseline justify-between gap-2"><span className="text-[13px] font-bold">{g.label}</span><span className={`text-[18px] font-bold leading-none ${p == null ? "text-(--dash-mut)" : ""}`}>{p == null ? waitFor(t, "rev") ?? "–" : pctTxt(p)}</span></p>
              <span className="flex h-2 overflow-hidden rounded-full" style={{ background: p == null ? "var(--dash-mid)" : p < 1 ? MISS : DONE }}><span style={{ width: `${Math.min(1, p ?? 0) * 100}%`, background: DONE }} /></span>
              <dl className="grid grid-cols-[1.7fr_1fr_1.1fr] gap-1.5 text-[11.5px]">
                <Fact k="รายได้ / เป้า" v={`${fmtMoney(t.rev)} / ${fmtMoney(t.revT)}`} />
                <Fact k="เที่ยว % เป้า" v={pctTxt(pctOf(t, "trips"))} tone={TONE_TXT[pctTone(pctOf(t, "trips"))]} />
                <Fact k="ผ่านเป้า" v={`${fmtNum(t.pass.rev[0])}/${fmtNum(t.pass.rev[1])} คัน`} />
              </dl>
            </div>
          ))}
        </div>
      )}
    </DashCard>
  )
}
const Fact = ({ k, v, tone = "" }: { k: string; v: string; tone?: string }) => <div className="min-w-0"><dt className="truncate text-(--dash-mut)">{k}</dt><dd className={`whitespace-nowrap text-[12px] font-bold ${tone}`}>{v}</dd></div>

// ── 2.1 ──
export function ParetoTile({ groups, onPick }: { groups: FleetGroup[]; onPick: (r: GapRow) => void }) {
  const [by, setBy] = useState<"plant" | "fleet">("plant")
  const { rows, total, of, rest } = gapPareto(groups, by)
  const word = by === "plant" ? "แพล้นท์" : "ฟลีท"
  const data = rows.map((r) => ({ ...r, cumPct: Math.round(r.cum * 1000) / 10 }))
  const top = rows[0], n = rows.length
  return (
    <DashCard no="2.1" tone="gap" wide title={`${word}ที่ขาดรายได้ (Pareto)`}
      action={<Seg dark label="แยกตาม" size="sm" value={by} set={setBy} items={[["plant", "แพล้นท์"], ["fleet", "ฟลีท"]]} />}
      table={{ columns: [{ label: word }, { label: "ฟลีท", num: true }, { label: "คัน", num: true }, { label: "ขาด (บาท)", num: true }, { label: "% เป้า", num: true }, { label: "% สะสม", num: true }], rows: rows.map((r) => [r.name, `${short(r.fleet)} ${r.size}`, r.trucks, fmtMoney(r.gap), pctTxt(r.pct), pctTxt(r.cum, 0)]) }}>
      {top ? (
        <>
          <Insight>{n === 1 ? <><Hot>{top.name}</Hot> ขาด <Hot>{fmtMoney(top.gap)} บาท</Hot> ทำได้ {pctTxt(top.pct)} ของเป้า · {fmtNum(top.trucks)} คัน</>
            : <>ขาดรวม <Hot>{fmtMoney(total)} บาท</Hot> ใน {fmtNum(of)} {word}{rest > 0 && <> · <b>{fmtNum(n)} {word}แรก</b> = {pctTxt(rows[n - 1].cum, 0)} ของที่ขาด</>} · มากสุด <Hot>{top.name}</Hot> {fmtMoney(top.gap)} ({fmtNum(top.trucks)} คัน) · กดแท่งเพื่อกรอง{word}</>}</Insight>
          <ChartLegend items={[{ label: "รายได้ที่ขาดจากเป้ารายคัน", color: MISS }, ...(n > 1 ? [{ label: "% สะสม", color: "var(--dash-ink-2)" }] : [])]} />
          <ChartFrame height={250}>
            <ComposedChart data={data} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="key" interval={0} tickLine={false} axisLine={false} height={38} tick={(t) => <NameTick x={t.x} y={t.y} row={data[t.index]} by={by} />} />
              <YAxis yAxisId="v" tickLine={false} axisLine={false} width={58} tickFormatter={(v) => fmtMoney(v)} />
              <YAxis yAxisId="p" hide={n === 1} orientation="right" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} width={42} tickFormatter={(v) => `${v}%`} />
              <Tooltip cursor={{ fill: "var(--dash-hover)" }} content={(t) => { const d = t.payload?.[0]?.payload as (typeof data)[number] | undefined; return t.active && d ? <TipBox title={d.plant ? `${d.plant} · ${short(d.fleet)} ${d.size}` : d.name} lines={[{ label: "ขาด", value: `${fmtMoney(d.gap)} บาท`, color: MISS }, { label: "ทำได้", value: `${pctTxt(d.pct)} ของเป้า` }, { label: "รถ", value: `${fmtNum(d.trucks)} คัน` }, { label: "% สะสม", value: `${d.cumPct}%` }]} /> : null }} />
              <Bar yAxisId="v" dataKey="gap" fill={MISS} maxBarSize={44} isAnimationActive={false} className="cursor-pointer" onClick={(_, i) => onPick(rows[i])}>
                <LabelList dataKey="gap" position="top" formatter={(v) => fmtMoney(Number(v))} style={{ fill: "var(--dash-ink)", fontSize: 11.5, fontWeight: 700 }} />
              </Bar>
              {n > 1 && <Line yAxisId="p" dataKey="cumPct" stroke="var(--dash-ink-2)" strokeWidth={1.8} dot={{ r: 2.5, fill: "var(--dash-ink-2)", strokeWidth: 0 }} isAnimationActive={false} />}
            </ComposedChart>
          </ChartFrame>
          {rest > 0 && <p className="text-[11.5px] text-(--dash-mut)">อีก {fmtNum(rest)} {word}ดูได้ที่ตาราง {by === "plant" ? "4.2" : "4.3"}</p>}
        </>
      ) : EMPTY}
    </DashCard>
  )
}
function NameTick({ x, y, row, by }: { x?: number | string; y?: number | string; row?: GapRow; by: "plant" | "fleet" }) {
  if (!row) return <g />
  const cut = (s: string) => (s.length > 11 ? `${s.slice(0, 10)}…` : s)
  return (
    <g transform={`translate(${x},${y})`}><title>{row.name}</title>
      <text y={10} textAnchor="middle" fontSize={11} fill="var(--dash-ink-2)">{cut(row.name)}</text>
      <text y={24} textAnchor="middle" fontSize={10.5} fill="var(--dash-mut)">{by === "plant" ? `${short(row.fleet)} ${row.size}` : `${fmtNum(row.trucks)} คัน`}</text>
    </g>
  )
}

// ── 3.1 ──
const CAUSE_COLOR: Record<OffCause, string> = { BA: "var(--s2)", B: "color-mix(in srgb, var(--s2) 58%, #3b0f00)", RO: "color-mix(in srgb, var(--s2) 45%, var(--dash-surface))", S: "var(--s3)", L: "var(--s4)", I: "var(--s5)", N: "var(--dash-axis)" }
const GROUP_COLOR: Record<OffGroup, string> = { repair: "var(--s2)", driver: "var(--s4)", idle: "var(--s5)" }
const CAUSE = Object.fromEntries(OFF_CAUSES.map((c) => [c.k, c])) as Record<OffCause, (typeof OFF_CAUSES)[number]>
export function OffTile({ rows }: { rows: OffRow[] }) {
  const cols = OFF_GROUPS.flatMap((g) => [{ label: `${g.label} รวม`, v: (r: OffRow) => offIn(r, g.k) }, ...g.causes.map((c) => ({ label: CAUSE[c].label, v: (r: OffRow) => r.by[c] }))])
  const sum = (v: (r: OffRow) => number) => fmtNum(rows.reduce((s, r) => s + v(r), 0), 1)
  return (
    <DashCard no="3.1" tone="move" title="รถไม่ได้วิ่ง · แยกสาเหตุ"
      table={{ columns: [{ label: "ฟลีท" }, { label: "รวม", num: true }, ...cols.map((c) => ({ label: c.label, num: true }))], rows: rows.map((r) => [r.name, fmtNum(r.total, 1), ...cols.map((c) => fmtNum(c.v(r), 1))]), total: ["รวม", sum((r) => r.total), ...cols.map((c) => sum(c.v))] }}>
      {rows.length ? <OffBody rows={rows} /> : EMPTY}
    </DashCard>
  )
}
/** three groups on top, each a button; the fleets below show all three, or the picked group split by its causes */
function OffBody({ rows }: { rows: OffRow[] }) {
  const big = useContext(BigCtx)
  const [pick, setPick] = useState<OffGroup | null>(null)
  const f1 = (v: number) => fmtNum(v, 1)
  const total = rows.reduce((s, r) => s + r.total, 0), own = rows.reduce((s, r) => s + r.own, 0)
  const groups = OFF_GROUPS.map((g) => ({ ...g, n: rows.reduce((s, r) => s + offIn(r, g.k), 0) }))
  const top = groups.reduce((a, b) => (b.n > a.n ? b : a)), gMax = Math.max(...groups.map((g) => g.n))
  const on = groups.find((g) => g.k === pick)
  const parts = on ? on.causes.map((c) => ({ key: c as string, label: CAUSE[c].label, color: CAUSE_COLOR[c], v: (r: OffRow) => r.by[c] })) : groups.map((g) => ({ key: g.k as string, label: g.label, color: GROUP_COLOR[g.k], v: (r: OffRow) => offIn(r, g.k) }))
  const list = rows.map((r) => ({ r, n: on ? offIn(r, on.k) : r.total })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)
  const max = Math.max(...list.map((x) => x.n), 0.1)
  return (
    <>
      <Insight>เฉลี่ยวันละ <b>{f1(total)}</b> คัน · มากสุด <Hot>{top.label}</Hot> {pctTxt(top.n / total, 0)} · จัดส่งแก้เองได้ <b className="text-(--s1)">{f1(own)}</b> คัน</Insight>
      <div role="group" aria-label="กลุ่มสาเหตุ" className={`grid gap-1.5 ${big ? "sm:grid-cols-3" : ""}`} style={NUMS}>
        {groups.map((g) => (
          <button key={g.k} type="button" aria-pressed={pick === g.k} onClick={() => setPick(pick === g.k ? null : g.k)} title={pick === g.k ? "กดอีกครั้งเพื่อดูทุกกลุ่ม" : `ดู${g.label}รายฟลีท`}
            className={`flex cursor-pointer flex-col gap-1 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${pick === g.k ? "border-(--dash-ink-2) bg-(--dash-mid)" : "border-(--dash-ring) hover:bg-(--dash-hover)"}`}>
            <span className="flex w-full items-baseline gap-2"><span className="flex-1 text-[12.5px] font-semibold">{g.label}</span><b className="text-[16px] leading-none">{f1(g.n)}</b><span className="w-8 text-right text-[11.5px] text-(--dash-mut)">{pctTxt(g.n / total, 0)}</span></span>
            <span className="block h-1.5 w-full rounded-full bg-(--dash-mid)"><span className="block h-1.5 rounded-full" style={{ width: `${(g.n / Math.max(gMax, 0.1)) * 100}%`, background: GROUP_COLOR[g.k] }} /></span>
            <span className="text-[11.5px] text-(--dash-ink-2)">{g.causes.map((c) => `${CAUSE[c].label} ${f1(rows.reduce((s, r) => s + r.by[c], 0))}`).join(" · ")}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-(--dash-ink-2)">
        <b className="text-[12px] text-(--dash-ink)">รายฟลีท{on ? ` · ${on.label}` : ""}</b>
        {parts.map((p) => <span key={p.key} className="inline-flex items-center gap-1"><span aria-hidden className="size-2 rounded-[2px]" style={{ background: p.color }} />{p.label}</span>)}
        {on && <button type="button" onClick={() => setPick(null)} className="ml-auto cursor-pointer font-semibold text-(--s1) hover:underline">ดูทุกกลุ่ม</button>}
      </div>
      <ul className="flex flex-1 flex-col gap-1.5" style={NUMS}>
        {list.map(({ r, n }) => (
          <li key={r.key} title={`${r.name} · ${parts.filter((p) => p.v(r) > 0).map((p) => `${p.label} ${f1(p.v(r))}`).join(" · ")} คัน/วัน`} className="grid grid-cols-[80px_minmax(0,1fr)_34px] items-center gap-2 text-[12px]">
            <span className="truncate text-right text-(--dash-mut)">{r.name}</span>
            <span className={`flex gap-px overflow-hidden rounded-[3px] ${big ? "h-6" : "h-3.5"}`} style={{ width: `${(n / max) * 100}%` }}>
              {parts.filter((p) => p.v(r) > 0).map((p) => <span key={p.key} className="flex items-center justify-center overflow-hidden text-[11px] font-semibold text-white" style={{ flex: `${p.v(r)} 0 0`, background: p.color }}>{big && p.v(r) / max > 0.04 ? f1(p.v(r)) : null}</span>)}
            </span>
            <span className="text-right font-semibold">{f1(n)}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11.5px] text-(--dash-mut)">คัน/วัน · กดกลุ่มเพื่อดูแยกสาเหตุ · BA = มีพจส.ประจำ, B = ไม่มี</p>
    </>
  )
}
