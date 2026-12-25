"use client"

/*
 * First screen: headline, 4 KPI cards, two small charts that share the month axis, and "ใครต้องแก้".
 * House rules used here: every money figure carries its month + a tag (จริง / ประมาณการ / สะสม 3 ปี);
 * loss = rose, profit = emerald, estimates = grey (never red/green). Deviation: one headline sentence is kept
 * on purpose (the user asked for it); everything else is numbers.
 */
import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { deptKey, fmt, groupBy, groupSplit, short, shortSigned, type Snapshot, type Truck } from "@/lib/loss-truck"
import { clsMuted, clsPanel, monthLabel } from "./helpers"
import { BarList, Tag } from "./ui"

type K = ReturnType<typeof import("@/lib/loss-truck").kpis>
const pct1 = (n: number) => `${(n * 100).toFixed(1)}%`
const rose = "text-rose-700 dark:text-rose-400"

export function Headline({ snap, K, byDept }: { snap: Snapshot; K: K; byDept: { key: string; n: number; ebit: number }[] }) {
  const ml = monthLabel(snap.month)
  const co = snap.fleet_month[snap.fleet_month.length - 1]?.ebit
  const top = byDept[0]
  return (
    <div className="space-y-0.5">
      <p className="text-[17px] font-semibold text-gray-900 dark:text-white">
        {ml} ขาดทุน {K.n_loss} จาก {K.n} คัน (<span className={rose}>{short(K.ebit_loss)}</span><Tag kind="actual" />)
        {co != null && <> {co >= 0 ? "ทั้งที่บริษัทกำไร" : "บริษัทขาดทุนรวม"} <span className={co >= 0 ? "text-emerald-700 dark:text-emerald-400" : rose}>{shortSigned(co)}</span><Tag kind="actual" /></>}
      </p>
      {K.n_two > 0 && (
        <p className={`text-[14px] ${clsMuted}`}>
          {K.n_two} คันติด 2 เดือน{top && <> · {top.key}ถือ {top.n} คัน ({short(top.ebit)} {monthLabel(snap.month).split(" ")[0]}<Tag kind="actual" />)</>}
        </p>
      )}
    </div>
  )
}

function Card({ label, children, est, onClick, warn }: { label: string; children: React.ReactNode; est?: boolean; onClick?: () => void; warn?: boolean }) {
  const cls = `${clsPanel} flex min-h-[112px] flex-col px-4 py-3 text-left ${est ? "border-dashed border-gray-400 bg-gray-50 dark:border-gray-500 dark:bg-white/[0.03]" : ""} ${warn ? "ring-1 ring-amber-300 dark:ring-amber-700/60" : ""}`
  const inner = <><div className={`flex items-center gap-1.5 text-[12px] ${clsMuted}`}>{label}</div>{children}</>
  return onClick
    ? <button type="button" onClick={onClick} className={`${cls} transition hover:ring-1 hover:ring-emerald-300 focus-visible:outline-2 focus-visible:outline-emerald-500`}>{inner}</button>
    : <div className={cls}>{inner}</div>
}
const Big = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`text-[26px] font-bold leading-tight tabular-nums ${className}`}>{children}</div>
const Sub = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`text-[12px] tabular-nums ${className || clsMuted}`}>{children}</div>

/** nUndecided = null while the meeting notes are loading or failed to load */
export function Kpis({ snap, K, nUndecided, onMeeting }: { snap: Snapshot; K: K; nUndecided: number | null; onMeeting: () => void }) {
  const fm = snap.fleet_month; const cur = fm[fm.length - 1]; const prev = fm.length > 1 ? fm[fm.length - 2] : null
  const share = K.n ? K.n_loss / K.n : 0; const pShare = prev && prev.n ? prev.n_loss / prev.n : null
  const dShare = pShare == null ? null : (share - pShare) * 100
  const ef = snap.est_fleet
  const ml = monthLabel(snap.month); const mShort = ml.split(" ")[0]; const pShort = snap.prev_th.split(" ")[0]
  return (
    <section id="overview-kpi" aria-label="ตัวเลขหลัก" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Card label={`ขาดทุน ${ml}`}>
        <Big className={rose}>{fmt(K.n_loss)} <span className="text-[14px] font-medium">คัน</span></Big>
        <Sub>{pct1(share)} ของรถ{pShare != null && dShare != null && <> · {pShort} {pct1(pShare)} <span className={dShare <= 0 ? "text-emerald-700 dark:text-emerald-400" : rose}>({dShare > 0 ? "+" : "−"}{Math.abs(dShare).toFixed(1)} จุด)</span></>}</Sub>
        <Sub className="mt-auto pt-1 text-gray-800 dark:text-gray-200">EBIT <b className={rose}>{short(K.ebit_loss)}</b> {mShort}<Tag kind="actual" /></Sub>
        {cur && <span className="sr-only">รถทั้งหมด {cur.n} คัน</span>}
      </Card>
      <Card label="ติด 2 เดือน">
        <Big className={rose}>{fmt(K.n_two)} <span className="text-[14px] font-medium">คัน</span></Big>
        <Sub>{mShort} <b className={rose}>{short(K.ebit_two)}</b> · {pShort}+{mShort} <b className={rose}>{short(K.ebit_two2)}</b><Tag kind="actual" /></Sub>
      </Card>
      {ef ? (
        <Card label={`คาดการณ์ ${monthLabel(ef.month).split(" ")[0]}`} est>
          <span className="mt-0.5 w-fit rounded border border-dashed border-gray-400 px-1.5 text-[11px] text-gray-600 dark:border-gray-500 dark:text-gray-300">ประมาณการ ยังไม่ปิดเดือน</span>
          <Big className="text-gray-700 dark:text-gray-200">ราว {ef.loss_sure}–{ef.loss_maybe} <span className="text-[14px] font-medium">คัน</span></Big>
          <Sub className="text-gray-700 dark:text-gray-200">กลาง {ef.loss_point} · EBIT ราว {shortSigned(ef.ebit)} ±{Math.round(ef.band * 100)}%</Sub>
          <Sub className="mt-auto pt-1">นับ {fmt(ef.n_all)} คัน · ไม่มีข้อมูลพอ {ef.n_none} คัน · วิ่งน้อยกว่า {ef.min_days} วัน {ef.n_short} คัน</Sub>
        </Card>
      ) : (
        <Card label="คาดการณ์เดือนหน้า" est><Sub className="mt-2">ยังไม่มีข้อมูลคาดการณ์</Sub></Card>
      )}
      <Card label="ยังไม่มีมติ" onClick={onMeeting} warn={(nUndecided ?? 0) > 0}>
        <Big className={(nUndecided ?? 0) > 0 ? "text-amber-700 dark:text-amber-400" : ""}>{nUndecided == null ? "…" : fmt(nUndecided)}<span className="text-[16px] font-medium text-gray-500 dark:text-gray-400">/{fmt(K.n_two)}</span></Big>
        <Sub>{nUndecided == null ? "ยังโหลดมติไม่ได้ กดไปหมวดมติ" : "คันที่ติด 2 เดือน กดไปหมวดมติ"}</Sub>
      </Card>
    </section>
  )
}

/** Two small panels on the same month axis: share of trucks in loss, and the money. */
export function TrendCharts({ snap }: { snap: Snapshot }) {
  const rows = snap.fleet_month.map((f) => ({
    th: f.th, pct: f.n ? (f.n_loss / f.n) * 100 : 0, n_loss: f.n_loss, n: f.n,
    // months without the split keep the whole loss in the GPM part
    gpm: (f.gpm_loss ?? f.ebit_loss) / 1e6, sga: -(f.sga_loss ?? 0) / 1e6, loss: f.ebit_loss / 1e6, co: f.ebit / 1e6,
  }))
  const tick = { fontSize: 11, fill: "#9ca3af" }
  const margin = { top: 14, right: 8, bottom: 0, left: 0 }
  return (
    <div className={`${clsPanel} p-4`}>
      <h2 className="text-[16px] font-semibold">ตั้งแต่ต้นปี</h2>
      <div className={`mt-1 flex items-center gap-1 text-[12px] ${clsMuted}`}>% ของรถที่ขาดทุน · ตัวเลขในแท่ง = จำนวนคันที่ขาดทุน<Tag kind="actual" /></div>
      <div className="h-[112px]" role="img" aria-label={`สัดส่วนรถขาดทุนรายเดือน ${rows.map((r) => `${r.th} ${r.pct.toFixed(0)}% (${r.n_loss}/${r.n} คัน)`).join(" ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={margin}>
            <CartesianGrid vertical={false} stroke="#9ca3af" strokeOpacity={0.15} />
            <XAxis dataKey="th" hide />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={34} domain={[0, (m: number) => Math.ceil(m / 10) * 10]} tickCount={3} tickFormatter={(v) => `${v}%`} />
            <Tooltip cursor={{ fill: "#9ca3af", fillOpacity: 0.08 }} contentStyle={{ borderRadius: 10, fontSize: 13 }}
              formatter={(v, _n, item) => [`${Number(v).toFixed(1)}% · ${item?.payload?.n_loss ?? "—"} จาก ${item?.payload?.n ?? "—"} คัน`, "ขาดทุน"]} />
            <Bar dataKey="pct" fill="#f43f5e" fillOpacity={0.8} radius={[3, 3, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="pct" content={(p) => {
                // % on top; truck count white inside the bar, or after the % when the bar is too short to hold it
                const r = rows[Number(p.index)]; if (!r) return null
                const x = Number(p.x) + Number(p.width) / 2, y = Number(p.y), h = Number(p.height); const fits = h >= 14
                return (
                  <g>
                    <text x={x} y={y - 4} textAnchor="middle" fontSize={10} fill="#6b7280">{`${r.pct.toFixed(0)}%${fits ? "" : ` · ${r.n_loss}`}`}</text>
                    {fits && <text x={x} y={y + h - 4} textAnchor="middle" fontSize={10} fontWeight={600} fill="#ffffff">{r.n_loss}</text>}
                  </g>
                )
              }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] ${clsMuted}`}>
        <span>EBIT รถที่ขาดทุน (ล้านบาท) · ตัวเลขใต้แท่ง = รวม<Tag kind="actual" /></span>
        <span className="inline-flex items-center gap-1"><i className="inline-block size-2 rounded-sm bg-rose-500" />วิ่ง (GPM)</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block size-2 rounded-sm bg-gray-400" />ส่วนกลาง (SG&A)</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block size-2 rounded-full bg-emerald-500" />EBIT บริษัท</span>
      </div>
      <div className="h-[150px]" role="img" aria-label={`EBIT รถที่ขาดทุนและ EBIT บริษัท รายเดือน ${rows.map((r) => `${r.th} ${r.loss.toFixed(2)} ล้าน บริษัท ${r.co.toFixed(2)} ล้าน`).join(" · ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ ...margin, top: 8 }} stackOffset="sign">
            <CartesianGrid vertical={false} stroke="#9ca3af" strokeOpacity={0.15} />
            <XAxis dataKey="th" tick={tick} tickLine={false} axisLine={false} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={34} tickCount={4} domain={[(m: number) => Math.min(0, m * 1.2), (m: number) => Math.max(0, m * 1.15)]}
              tickFormatter={(v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}M`} />
            <ReferenceLine y={0} stroke="#6b7280" strokeOpacity={0.6} />
            <Tooltip cursor={{ fill: "#9ca3af", fillOpacity: 0.08 }} contentStyle={{ borderRadius: 10, fontSize: 13 }}
              formatter={(v, n) => [`${Number(v) < 0 ? "−" : "+"}${Math.abs(Number(v)).toFixed(2)} ล้านบาท`, { gpm: Number(v) < 0 ? "ขาดทุนจากการวิ่ง (GPM)" : "กำไรจากการวิ่ง (GPM)", sga: "ส่วนกลาง (SG&A)", loss: "รวม EBIT รถที่ขาดทุน", co: "EBIT บริษัท" }[String(n)] ?? String(n)]} />
            <Bar dataKey="gpm" stackId="l" fill="#f43f5e" fillOpacity={0.85} isAnimationActive={false} />
            <Bar dataKey="sga" stackId="l" fill="#9ca3af" fillOpacity={0.75} radius={[0, 0, 3, 3]} isAnimationActive={false} />
            {/* invisible line at the month total (bottom of the stack) only to label it: every month's loss readable without hovering */}
            <Line dataKey="loss" stroke="none" dot={false} activeDot={false} legendType="none" isAnimationActive={false}>
              <LabelList dataKey="loss" position="bottom" offset={4} formatter={(v) => `${Number(v) < 0 ? "−" : "+"}${Math.abs(Number(v)).toFixed(1)}`} style={{ fontSize: 10, fontWeight: 600, fill: "#be123c" }} />
            </Line>
            <Line dataKey="co" stroke="#10b981" strokeWidth={2} dot={{ r: 3, fill: "#10b981" }} isAnimationActive={false}>
              <LabelList dataKey="co" position="top" formatter={(v) => `${Number(v) >= 0 ? "+" : "−"}${Math.abs(Number(v)).toFixed(1)}`} style={{ fontSize: 10, fill: "#059669" }} />
            </Line>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** "ใครต้องแก้": loss per owning department (2-month trucks), split into running (GPM) and allocated SG&A. */
export function DeptBox({ snap, two, decided, picked, onPick }: { snap: Snapshot; two: Truck[]; decided: Set<string>; picked: string; onPick: (dept: string) => void }) {
  const groups = groupSplit(two, (t) => deptKey(t.dept))
  const byCause = groupBy(two, (t) => t.cause ?? "ไม่ระบุ")
  const mShort = monthLabel(snap.month).split(" ")[0]
  const maxE = Math.max(1, ...groups.map((g) => Math.abs(g.gpm) + Math.abs(g.sga)))
  return (
    <div className={`${clsPanel} p-4`}>
      <h2 className="text-[16px] font-semibold">ใครต้องแก้</h2>
      <p className={`mb-2 text-[12px] ${clsMuted}`}>รถติด 2 เดือน · EBIT {mShort}<Tag kind="actual" /> · กดแผนกเพื่อกรองตาราง</p>
      {groups.length === 0 ? <p className={`text-[13px] ${clsMuted}`}>ไม่มีรถในกลุ่มนี้</p> : (
        <ul className="space-y-0.5">
          {groups.map((g) => {
            const nDone = two.filter((t) => deptKey(t.dept) === g.key && decided.has(t.k)).length
            const tot = Math.abs(g.gpm) + Math.abs(g.sga) || 1; const w = ((Math.abs(g.gpm) + Math.abs(g.sga)) / maxE) * 100
            return (
              <li key={g.key}>
                <button type="button" aria-pressed={picked === g.key} onClick={() => onPick(g.key)}
                  className={`block w-full rounded-lg px-2 py-1.5 text-left ${picked === g.key ? "bg-emerald-50 ring-1 ring-emerald-300 dark:bg-emerald-950/30 dark:ring-emerald-700/60" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}>
                  <span className="flex items-baseline gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate font-medium">{g.key} <span className={`font-normal ${clsMuted}`}>{g.n} คัน</span></span>
                    <span className={`tabular-nums font-semibold ${g.ebit < 0 ? rose : ""}`}>{short(g.ebit)}</span>
                    <span className={`w-[72px] shrink-0 text-right text-[12px] tabular-nums ${nDone === g.n ? "text-emerald-700 dark:text-emerald-400" : clsMuted}`}>มีมติ {nDone}/{g.n}</span>
                  </span>
                  <span aria-hidden className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/6" style={{ width: `${Math.max(2, w)}%` }}>
                    <span className="h-full bg-rose-500" style={{ width: `${(Math.abs(g.gpm) / tot) * 100}%` }} /><span className="h-full bg-gray-400" style={{ width: `${(Math.abs(g.sga) / tot) * 100}%` }} />
                  </span>
                  <span className={`mt-0.5 block text-[12px] tabular-nums ${clsMuted}`}>{g.gpm < 0 ? "ขาดทุนจากการวิ่ง" : "กำไรจากการวิ่ง"} (GPM) {short(g.gpm)} · ส่วนกลางที่ปันมา (SG&A) {short(-g.sga)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {byCause.length > 0 && (
        <>
          <h3 className="mb-1 mt-3 text-[13px] font-semibold">แยกตามสาเหตุ <span className={`font-normal ${clsMuted}`}>EBIT {mShort}<Tag kind="actual" /></span></h3>
          <BarList rows={byCause.slice(0, 5).map((g) => ({ key: g.key, value: g.ebit, sub: `${g.n} คัน` }))} color="bg-amber-500" />
        </>
      )}
    </div>
  )
}
