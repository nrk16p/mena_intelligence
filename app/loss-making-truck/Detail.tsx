"use client"

/*
 * Per-truck "slide": one 16:9 frame (from lg up) used live in the meeting.
 * Header strip + left GPM history + centre summary + right ATMS/estimate/repair + bottom actions.
 * Below lg it stacks into one natural-height column. Nothing may overflow the frame: each zone scrolls inside itself.
 * Deviations from the house dashboard rules: sentences are allowed in the "why" and estimate method lines because
 * this view is read aloud in a meeting.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Info, Lightbulb, Maximize2, Minimize2 } from "lucide-react"
import { BUCKETS, BUCKET_LABEL, TH_MONTH, atmsCode, atmsMonth, deptKey, fmt, gpmSga, historySummary, isChronic, type Bucket, repairByType, short, type Note, type Snapshot, type Truck, type TruckDetail } from "@/lib/loss-truck"
import { PLANT_ERR, clsMuted, monthLabel, proposalToDraft, topGaps } from "./helpers"
import { NoteForm, NoteRow, type Draft } from "./NoteForm"
import { AtmsChip, Chip, Ebit, EmptyBox, ErrorBox, Skeleton, Tag } from "./ui"

const CACHE = new Map<string, TruckDetail>()
const INFLIGHT = new Set<string>()
const BUCKET_COLOR: Record<Bucket, string> = { work: "bg-emerald-500", repair: "bg-rose-500", pm: "bg-rose-300", accident: "bg-orange-500", nodriver: "bg-violet-500",
  leave: "bg-amber-400", noqueue: "bg-sky-400", S: "bg-gray-400", other: "bg-gray-300" }

function fetchDetail(month: string, k: string): Promise<TruckDetail> {
  return fetch(`/api/loss-truck/truck?month=${month}&k=${encodeURIComponent(k)}`, { cache: "no-store" })
    .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok || !j?.success) throw new Error(j?.error || (r.status === 403 ? "ไม่มีสิทธิ์ดูข้อมูลรถ" : "โหลดข้อมูลรถไม่สำเร็จ")); return j.data as TruckDetail })
}
/** quietly warm the cache for the trucks next to this one so ‹ › feels instant */
function prefetch(month: string, k: string) {
  const key = `${month}|${k}`
  if (CACHE.has(key) || INFLIGHT.has(key)) return
  INFLIGHT.add(key)
  fetchDetail(month, k).then((d) => CACHE.set(key, d)).catch(() => {}).finally(() => INFLIGHT.delete(key))
}

const Zone = ({ title, help, children, className = "" }: { title: React.ReactNode; help?: string; children: React.ReactNode; className?: string }) => (
  <section className={`flex min-h-0 flex-col rounded-xl border border-gray-200 bg-white p-3 dark:border-white/8 dark:bg-[#0d0f18] lg:overflow-y-auto ${className}`}>
    <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">{title}</h3>
    {help && <p className={`text-[12px] ${clsMuted}`}>{help}</p>}
    <div className="mt-2 min-h-0 flex-1">{children}</div>
  </section>
)
const Line = ({ k, v, strong }: { k: React.ReactNode; v: React.ReactNode; strong?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 py-0.5 text-[13px] ${strong ? "border-t border-gray-200 pt-1 font-semibold dark:border-white/10" : ""}`}>
    <dt className={strong ? "" : clsMuted}>{k}</dt><dd className="text-right tabular-nums">{v}</dd>
  </div>
)

type Load = { s: "loading" } | { s: "error"; msg: string } | { s: "ok"; d: TruckDetail }

/** GPM month by month: days, queue, queue/day, revenue, EBIT with a tiny diverging bar, total row. */
function History({ load, retry }: { load: Load; retry: () => void }) {
  const rows = load.s === "ok" ? load.d.monthly : []
  const h = historySummary(rows)
  const u = h.unit ?? "คิว"
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.ebit)))
  const per = (q: number, d: number) => (d ? (q / d).toFixed(1) : "—")
  return (
    <Zone title={<>GPM ย้อนหลัง<Tag kind="actual" /></>} help="เท่าที่มี · ม.ค. ถึงเดือนล่าสุด · บาท">
      {load.s === "loading" ? <Skeleton className="h-48" /> : load.s === "error" ? <ErrorBox msg={load.msg} onRetry={retry} /> : !rows.length ? <EmptyBox>ไม่มีข้อมูลรายเดือน</EmptyBox> : (
        <table className="w-full text-[12px] tabular-nums">
          <thead className={clsMuted}><tr>
            <th className="py-0.5 text-left font-medium">เดือน · แพล้นท์</th><th className="text-right font-medium">วัน</th><th className="text-right font-medium">{u}</th><th className="text-right font-medium">{u}/วัน</th>
            <th className="text-right font-medium">รายได้</th><th className="text-right font-medium">EBIT</th><th className="w-[44px]"><span className="sr-only">แท่ง EBIT</span></th>
          </tr></thead>
          <tbody>{rows.map((r, i) => {
            const w = (Math.abs(r.ebit) / maxAbs) * 50
            const moved = i > 0 && (rows[i - 1].plant ?? "") !== (r.plant ?? "")
            return (
              <tr key={r.m} className="border-t border-gray-100 dark:border-white/6">
                <td className="max-w-[86px] py-[3px] align-top">{TH_MONTH[r.m - 1]}
                  <span className={`block truncate text-[10.5px] leading-tight ${moved ? "font-medium text-amber-700 dark:text-amber-400" : clsMuted}`} title={moved ? `ย้ายจาก ${rows[i - 1].plant ?? "—"}` : r.plant ?? ""}>{moved && <span aria-hidden>→ </span>}{r.plant ?? "—"}{moved && <span className="sr-only"> (ย้ายแพล้นท์)</span>}</span></td>
                <td className="text-right">{fmt(r.days)}</td><td className="text-right">{fmt(r.qty)}</td>
                <td className="text-right">{per(r.qty, r.days)}</td><td className="text-right">{fmt(r.revenue)}</td><td className="pl-1 text-right"><Ebit v={r.ebit} className="font-medium" /></td>
                <td className="pl-2"><span aria-hidden className="relative block h-2 w-full rounded-sm bg-gray-100 dark:bg-white/6"><span className="absolute inset-y-[-1px] left-1/2 w-px bg-gray-300 dark:bg-white/20" />
                  <span className={`absolute inset-y-0 rounded-sm ${r.ebit < 0 ? "bg-rose-500" : "bg-gray-400"}`} style={r.ebit < 0 ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }} /></span></td>
              </tr>
            )
          })}</tbody>
          <tfoot><tr className="border-t-2 border-gray-200 font-semibold dark:border-white/15">
            <td className="py-1" title="รวมทุกเดือนที่มี · คิว/วัน = คิวรวม ÷ วันรวม">รวม</td><td className="text-right">{fmt(h.days)}</td><td className="text-right">{fmt(h.qty)}</td><td className="text-right">{per(h.qty, h.days)}</td>
            <td className="text-right">{fmt(h.revenue)}</td><td className="pl-1 text-right"><Ebit v={h.ebit} /></td><td />
          </tr></tfoot>
        </table>
      )}
    </Zone>
  )
}

/** The plant the truck is in now (or the last plant it worked at): its work and revenue by month, company + partner trucks. */
function PlantCard({ load, truck, plant }: { load: Load; truck: Truck; plant: Snapshot["plants"][number] | undefined }) {
  const rows = load.s === "ok" ? load.d.plant_month : []
  const u = plant?.unit ?? truck.unit ?? "คิว"
  const maxQ = Math.max(1, ...rows.map((r) => r[1] ?? 0))
  const hasRev = rows.some((r) => r[4] != null)
  return (
    <div className="mt-2 rounded-xl border border-gray-200 p-2.5 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h4 className="text-[13px] font-semibold">แพล้นท์ {plant?.plant ?? truck.plant_use ?? "—"} <Tag kind="actual" /></h4>
        {plant && <span className={`text-[12px] tabular-nums ${clsMuted}`}>รถบริษัทอยู่ตอนนี้ {plant.own_now ?? "—"} คัน</span>}
      </div>
      {truck.plant_src && truck.plant_src !== "แพล้นท์ ATMS ล่าสุด" && <p className="text-[11px] text-amber-700 dark:text-amber-400">{truck.plant_src}</p>}
      {!plant ? <p className={`text-[12px] ${clsMuted}`}>ไม่มีข้อมูลแพล้นท์</p> : (
        <>
          <p className={`mt-0.5 text-[12px] tabular-nums ${clsMuted}`}>
            เดือนหน้าคาด {plant.fc == null ? "—" : `${fmt(plant.fc)} ${u} ±${PLANT_ERR}%`} <Tag kind="est" /> · แนวโน้ม {plant.trend == null ? "—" : `${plant.trend > 0 ? "+" : ""}${(plant.trend * 100).toFixed(0)}%`}
          </p>
          {load.s === "loading" ? <Skeleton className="mt-1 h-20" /> : rows.length > 0 && (
            <table className="mt-1 w-full text-[12px] tabular-nums">
              <thead className={clsMuted}><tr>
                <th className="text-left font-medium">เดือน</th><th className="text-right font-medium">{u}</th><th className="w-[48px]"><span className="sr-only">แท่ง</span></th>
                {hasRev && <th className="text-right font-medium">รายได้</th>}<th className="text-right font-medium">คัน</th><th className="text-right font-medium">{u}/คัน/วัน</th>
              </tr></thead>
              <tbody>{rows.map(([m, q, wd, n, rev]) => (
                <tr key={m} className="border-t border-gray-100 dark:border-white/6">
                  <td className="py-[2px]">{TH_MONTH[m - 1]}</td><td className="text-right">{fmt(q)}</td>
                  <td className="pl-1.5"><span aria-hidden className="block h-1.5 rounded-sm bg-emerald-500/70" style={{ width: `${Math.max(2, ((q ?? 0) / maxQ) * 100)}%` }} /></td>
                  {hasRev && <td className="text-right">{short(rev ?? null)}</td>}<td className="text-right">{n}</td><td className="text-right">{q != null && wd ? (q / wd).toFixed(1) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <p className={`mt-0.5 text-[11px] ${clsMuted}`}>รวมรถบริษัทและรถร่วม · {u}/คัน/วัน = {u}รวม ÷ วันทำงานรวมของทุกคัน</p>
        </>
      )}
    </div>
  )
}

/** EBIT = GPM − SG&A, with depreciation (not cash) as a memo line. One mini waterfall: run result, allocated centre cost, total. */
function Finance({ snap, truck }: { snap: Snapshot; truck: Truck }) {
  const { gpm, sga } = gpmSga(truck)
  const max = Math.max(1, Math.abs(gpm), sga, Math.abs(truck.ebit))
  const bar = (v: number, tone: string) => <span aria-hidden className="relative block h-1.5 w-[70px] rounded-sm bg-gray-100 dark:bg-white/6"><span className="absolute inset-y-[-1px] left-1/2 w-px bg-gray-300 dark:bg-white/20" /><span className={`absolute inset-y-0 rounded-sm ${tone}`} style={{ width: `${Math.max(2, (Math.abs(v) / max) * 50)}%`, ...(v < 0 ? { right: "50%" } : { left: "50%" }) }} /></span>
  const row = (k: React.ReactNode, v: number, tone: string, strong?: boolean) => (
    <div className={`flex items-center gap-2 py-0.5 text-[13px] ${strong ? "border-t border-gray-200 pt-1 font-semibold dark:border-white/10" : ""}`}>
      <span className={`flex-1 ${strong ? "" : clsMuted}`}>{k}</span>{bar(v, tone)}<span className="w-[64px] text-right tabular-nums">{fmt(v)}</span>
    </div>
  )
  return (
    <div className="mt-2 rounded-lg bg-gray-50 px-2 py-1.5 dark:bg-white/5" aria-label={`EBIT ${monthLabel(snap.month)} แยกส่วน`}>
      {truck.gpm == null && truck.sga == null ? <p className={`text-[12px] ${clsMuted}`}>ไม่มีตัวเลข GPM / ส่วนกลางของคันนี้</p> : <>
        {row(gpm < 0 ? "ขาดทุนจากการวิ่ง (GPM)" : "กำไรจากการวิ่ง (GPM)", gpm, gpm < 0 ? "bg-rose-500" : "bg-gray-400")}
        {row("− ส่วนกลางที่ปันมา (SG&A)", -sga, "bg-gray-400")}
        {row("= EBIT", truck.ebit, truck.ebit < 0 ? "bg-rose-500" : "bg-gray-400", true)}
        {truck.dep != null && <div className={`mt-0.5 flex justify-between text-[12px] ${clsMuted}`}><span>ค่าเสื่อม (ไม่ใช่เงินสด)</span><span className="tabular-nums">{fmt(truck.dep)}</span></div>}
      </>}
    </div>
  )
}

function Summary({ snap, truck, load, retry }: { snap: Snapshot; truck: Truck; load: Load; retry: () => void }) {
  const last = load.s === "ok" ? load.d.monthly[load.d.monthly.length - 1] : undefined
  const bench = last?.bench_ebit ?? null
  const gaps = last ? topGaps(last, 3) : []
  const maxG = Math.max(1, ...gaps.map((g) => Math.abs(g.v)))
  return (
    <Zone title="สรุปคันนี้" help={`${monthLabel(snap.month)} เทียบกับคันปกติ`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Ebit v={truck.ebit} className="text-[34px] font-bold leading-none" />
        <span className="text-[13px] font-medium">{truck.ebit < 0 ? "ขาดทุน" : "กำไร"} EBIT {monthLabel(snap.month)}<Tag kind="actual" /></span>
      </div>
      <p className={`mt-0.5 text-[13px] tabular-nums ${clsMuted}`}>
        {load.s === "loading" ? "คันปกติ …" : bench == null ? "คันปกติ — (ไม่มีตัวเทียบ)" : <>คันปกติ {fmt(bench)} · ต่างกัน <b className={truck.ebit - bench < 0 ? "text-rose-700 dark:text-rose-400" : ""}>{fmt(truck.ebit - bench)}</b></>}
      </p>
      <Finance snap={snap} truck={truck} />
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip tone="rose">ขาดทุน {truck.loss_n}/{truck.n_m} เดือน</Chip>
        <Chip tone="amber">ติดกัน {truck.streak} เดือน</Chip>
        {isChronic(truck) && <span title="ขาดทุนเดือนนี้ และขาดทุนรวม 5 เดือนขึ้นไปจากทุกเดือนที่มีข้อมูล ไม่จำเป็นต้องติดกัน"><Chip tone="rose">ขาดทุนต่อเนื่อง</Chip></span>}
        <Chip tone="emerald">{deptKey(truck.dept)}</Chip>
        {truck.cause && <Chip>{truck.cause}</Chip>}
      </div>
      {truck.why ? <p className="mt-2 line-clamp-3 text-[13px] font-medium text-gray-900 dark:text-gray-100" title={truck.why}>{truck.why}</p> : <p className={`mt-2 text-[13px] ${clsMuted}`}>ยังไม่มีคำอธิบายของคันนี้</p>}
      <h4 className="mb-1 mt-3 text-[13px] font-semibold">แย่กว่าคันปกติ 3 อย่างแรก</h4>
      {load.s === "loading" ? <Skeleton className="h-16" /> : load.s === "error" ? <ErrorBox msg={load.msg} onRetry={retry} />
        : !last ? <EmptyBox>ไม่มีตัวเลขรายเดือน</EmptyBox>
        : !gaps.length ? <p className={`text-[13px] ${clsMuted}`}>ไม่มีด้านไหนแย่กว่าคันปกติ</p> : (
          <ul className="space-y-1.5">{gaps.map((g) => (
            <li key={g.key} title={g.hint}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]"><span>{g.label}</span><span className="font-medium text-rose-700 tabular-nums dark:text-rose-400">{fmt(g.v)} <span className="text-[12px] font-normal">แย่กว่า</span></span></div>
              <span className="mt-0.5 block h-1.5 rounded-full bg-gray-100 dark:bg-white/6"><span className="block h-full rounded-full bg-rose-500" style={{ width: `${(Math.abs(g.v) / maxG) * 100}%` }} /></span>
            </li>
          ))}</ul>
        )}
      <dl className="mt-3 border-t border-gray-100 pt-1.5 dark:border-white/6">
        <Line k={<>ค่าซ่อม ({truck.rep.mr ?? 0} ใบ)<Tag kind="cum" /></>} v={<b>{short(truck.rep.total)}</b>} />
        <Line k={<>เฉลี่ยต่อเดือน<Tag kind="cum" /></>} v={short(truck.rep.per_m)} />
      </dl>
    </Zone>
  )
}

function Latest({ snap, truck, load }: { snap: Snapshot; truck: Truck; load: Load }) {
  const am = snap.atms_months?.length ? snap.atms_months[snap.atms_months.length - 1].month : snap.month
  const later = am > snap.month
  const a = atmsMonth(truck, am)
  const est = truck.est && truck.est.month === am ? truck.est : null
  const plant = snap.plants.find((p) => p.key === truck.plant_key)
  const code = atmsCode(truck.atms.status)
  const rt = load.s === "ok" ? repairByType(load.d.repair).slice(0, 3) : []
  const rmax = Math.max(1, ...rt.map((x) => x.amount))
  const to = snap.atms_months?.[snap.atms_months.length - 1]?.to
  return (
    <Zone title={`${monthLabel(am)} จาก ATMS`} help={later ? `ยังไม่มี GPM เดือนนี้${to ? ` · ข้อมูลถึง ${Number(to.slice(8, 10))}/${Number(to.slice(5, 7))}` : ""}` : "เดือนเดียวกับ GPM"}>
      {a ? (
        <>
          <div className="flex items-baseline justify-between text-[13px]">
            <span>วิ่ง <b className="text-[16px] tabular-nums">{a.work}</b> จาก {a.total} วัน</span>
            <span className={`tabular-nums ${a.share < 0.65 ? "font-semibold text-rose-700 dark:text-rose-400" : clsMuted}`}>{Math.round(a.share * 100)}%{a.share < 0.65 ? " · ต่ำ" : ""}</span>
          </div>
          <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/6" role="img" aria-label={BUCKETS.filter((b) => a.days[b]).map((b) => `${BUCKET_LABEL[b]} ${a.days[b]} วัน`).join(" · ")}>
            {BUCKETS.filter((b) => a.days[b]).map((b) => <span key={b} className={BUCKET_COLOR[b]} style={{ width: `${((a.days[b] ?? 0) / a.total) * 100}%` }} />)}
          </div>
          <div className={`mt-1 flex flex-wrap gap-x-2.5 text-[12px] ${clsMuted}`}>
            {BUCKETS.filter((b) => a.days[b]).map((b) => <span key={b} className="inline-flex items-center gap-1"><span className={`inline-block size-2 rounded-full ${BUCKET_COLOR[b]}`} />{BUCKET_LABEL[b]} {a.days[b]}</span>)}
          </div>
        </>
      ) : <p className={`text-[13px] ${clsMuted}`}>ATMS ไม่มีข้อมูลคันนี้ในเดือนนี้</p>}

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
        <AtmsChip code={code} /><span>{truck.atms.status ?? "ไม่มีสถานะ"}{truck.atms.sub ? ` · ${truck.atms.sub}` : ""}</span>
      </div>
      <dl className="mt-1 grid grid-cols-2 gap-x-4">
        <Line k="คนขับ" v={truck.atms.driver ?? "—"} /><Line k="อู่" v={truck.atms.garage ?? "—"} />
        <Line k="คาดซ่อมเสร็จ" v={truck.atms.expect ?? "—"} />
        <Line k="แพล้นท์" v={<>{truck.atms.plant ?? "—"}{truck.atms.moved && <> <Chip tone="amber" title={`แพล้นท์ใน GPM คือ ${truck.plant}`}>ย้ายแล้ว</Chip></>}</>} />
      </dl>

      {later && (
        <div className="mt-2 rounded-lg border border-dashed border-gray-400 bg-gray-50 p-2 dark:border-gray-500 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center gap-1.5"><h4 className="text-[13px] font-semibold">คาดการณ์ {monthLabel(am)} (ยังไม่ปิดเดือน)</h4><Tag kind="est" /></div>
          {est ? (
            <>
              {est.work_days < 5 && <p className={`mt-1 text-[12px] font-medium text-gray-700 dark:text-gray-200`}>จอดเกือบทั้งเดือน · ส่วนใหญ่คือค่าคงที่</p>}
              <dl className="mt-1">
                <Line k={`รายได้ (${est.work_days} วัน × ${fmt(est.rev_per_day)})`} v={<>≈ {fmt(est.rev)} <span className={`text-[12px] ${clsMuted}`}>±{Math.round((snap.est_fleet?.band ?? 0.15) * 100)}%</span></>} />
                <Line k="− ค่าเที่ยว + น้ำมัน" v={fmt(-Math.abs(est.var_cost))} />
                <Line k="− ค่าคงที่" v={fmt(-Math.abs(est.fixed))} />
                <Line k="− ซ่อมจากใบเบิก" v={fmt(-Math.abs(est.repair))} />
                <Line k="= EBIT ประมาณ" v={<>≈ <Ebit v={est.ebit} plain className="text-[15px] font-bold" />{snap.est_fleet && <span className={`text-[12px] ${clsMuted}`}> (±{short(snap.est_fleet.err_baht)})</span>}</>} strong />
              </dl>
              <details className="mt-1 text-[12px]">
                <summary className={`inline-flex cursor-pointer items-center gap-1 ${clsMuted}`}><Info className="size-3.5" aria-hidden />วิธีคิดและความคลาด</summary>
                <p className="mt-1">{snap.sources.est ?? "—"}</p>
                <p className={`mt-1 ${clsMuted}`}>ย้อนทดสอบ: {snap.sources.est_backtest ?? "—"}{snap.sources.est_wd_to ? ` · ใบเบิกซ่อมถึง ${snap.sources.est_wd_to}` : ""}</p>
              </details>
            </>
          ) : <p className={`mt-1 text-[13px] ${clsMuted}`}>ประมาณไม่ได้ (3 เดือนล่าสุดไม่มีรายได้)</p>}
        </div>
      )}

      <PlantCard load={load} truck={truck} plant={plant} />

      <h4 className="mb-1 mt-2 text-[13px] font-semibold">ค่าซ่อม<Tag kind="cum" /></h4>
      <div className="grid grid-cols-3 gap-1.5 text-center">
        {([["ปี 67", truck.rep.y67], ["ปี 68", truck.rep.y68], ["ปี 69", truck.rep.y69]] as const).map(([l, v]) => (
          <div key={l} className="rounded-lg bg-gray-50 px-1 py-1 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>{l}</div><div className="text-[14px] font-semibold tabular-nums">{short(v)}</div></div>
        ))}
      </div>
      {load.s === "loading" ? <Skeleton className="mt-1.5 h-12" /> : rt.length > 0 && (
        <ul className="mt-1.5 space-y-1">{rt.map((x) => (
          <li key={x.type} className="flex items-center gap-2 text-[12px]">
            <span className="w-[96px] shrink-0 truncate" title={x.type}>{x.type}</span>
            <span className="h-1.5 flex-1 rounded-full bg-gray-100 dark:bg-white/6"><span className="block h-full rounded-full bg-amber-500" style={{ width: `${Math.max(2, (x.amount / rmax) * 100)}%` }} /></span>
            <span className="w-[52px] shrink-0 text-right tabular-nums">{short(x.amount)}</span>
          </li>
        ))}</ul>
      )}
    </Zone>
  )
}

export function Detail({ snap, truck, list, onNav, notes, notesState = "ok", onCreated, onStatus, onDeleted }: {
  snap: Snapshot; truck: Truck; list: Truck[]; onNav: (k: string) => void
  notes: Note[]; notesState?: "loading" | "error" | "ok"; onCreated: (n: Note) => void; onStatus: (id: string, s: Note["status"]) => void; onDeleted: (id: string) => void
}) {
  const key = `${snap.month}|${truck.k}`
  const [, setVer] = useState(0)
  const [tick, setTick] = useState(0)
  const [errRes, setErrRes] = useState<{ key: string; msg: string } | null>(null)
  const [draft, setDraft] = useState<(Draft & { k: string; idx: number }) | null>(null)
  const [isFs, setIsFs] = useState(false); const [fsErr, setFsErr] = useState("")
  const frame = useRef<HTMLDivElement>(null)

  const cached = CACHE.get(key)
  const load: Load = cached ? { s: "ok", d: cached } : errRes?.key === key ? { s: "error", msg: errRes.msg } : { s: "loading" }
  const retry = () => { setErrRes(null); setTick((t) => t + 1) }

  useEffect(() => {
    if (CACHE.has(key)) return
    let alive = true
    fetchDetail(snap.month, truck.k)
      .then((d) => { CACHE.set(key, d); if (alive) setVer((v) => v + 1) })
      .catch((e: Error) => { if (alive) setErrRes({ key, msg: e.message }) })
    return () => { alive = false }
  }, [key, snap.month, truck.k, tick])

  const idx = list.findIndex((t) => t.k === truck.k)
  const prev = idx > 0 ? list[idx - 1] : null
  const next = idx >= 0 ? list[idx + 1] ?? null : list[0] ?? null
  const ready = load.s === "ok"
  useEffect(() => {
    if (!ready) return
    if (prev) prefetch(snap.month, prev.k)
    if (next) prefetch(snap.month, next.k)
  }, [ready, prev, next, snap.month])

  useEffect(() => {
    const on = () => setIsFs(document.fullscreenElement === frame.current)
    document.addEventListener("fullscreenchange", on)
    return () => document.removeEventListener("fullscreenchange", on)
  }, [])
  const toggleFs = useCallback(async () => {
    setFsErr("")
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (!document.fullscreenEnabled || !frame.current) setFsErr("เบราว์เซอร์นี้เปิดเต็มจอไม่ได้")
      else await frame.current.requestFullscreen()
    } catch { setFsErr("เปิดเต็มจอไม่สำเร็จ ลองกดใหม่") }
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    const tg = e.target as HTMLElement
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === "ArrowLeft" && prev) { e.preventDefault(); onNav(prev.k) }
    else if (e.key === "ArrowRight" && next) { e.preventDefault(); onNav(next.k) }
  }

  const d = load.s === "ok" ? load.d : null
  const code = atmsCode(truck.atms.status)
  const myDraft = draft && draft.k === truck.k ? draft : null
  const navBtn = "inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[13px] font-medium text-gray-800 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-[#14161f] dark:text-gray-200 dark:hover:bg-white/8"

  return (
    <div ref={frame} tabIndex={-1} onKeyDown={onKey} role="region" aria-label={`รายละเอียดรถ ${truck.no}`}
      className={`flex w-full flex-col gap-3 border border-gray-200 bg-gray-50 p-3 outline-none dark:border-white/8 dark:bg-[#07080d] lg:grid lg:aspect-video lg:grid-rows-[auto_minmax(0,1fr)_minmax(0,33%)] ${isFs ? "overflow-auto rounded-none" : "rounded-2xl lg:overflow-hidden"}`}>
      {/* header strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-white/8 dark:bg-[#0d0f18]">
        <h2 className="text-[22px] font-bold leading-none tabular-nums">{truck.no}</h2>
        <span className={`text-[13px] ${clsMuted}`}>{truck.k} · {truck.fleet} · {truck.size}{truck.age != null ? ` · อายุ ${truck.age} ปี` : ""}</span>
        <span className="flex items-center gap-3 text-[13px]">
          <span>EBIT {monthLabel(snap.month)} <Ebit v={truck.ebit} className="text-[16px] font-bold" /><Tag kind="actual" /></span>
          <span className={clsMuted}>ติดกัน {truck.streak} เดือน</span>
          <AtmsChip code={code} />
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {fsErr && <span role="alert" className="text-[12px] text-rose-700 dark:text-rose-400">{fsErr}</span>}
          <span className={`text-[12px] tabular-nums ${clsMuted}`} aria-live="polite">{idx >= 0 ? <>คันที่ <b className="text-[14px] text-gray-900 dark:text-white">{idx + 1}</b> / {list.length}</> : `นอกรายการ · ${list.length} คัน`}<span className="hidden xl:inline"> · ลูกศร ← → เปลี่ยนคัน</span></span>
          <button type="button" className={navBtn} disabled={!prev} onClick={() => prev && onNav(prev.k)} title="ลูกศรซ้าย"><ChevronLeft className="size-4" aria-hidden />ก่อนหน้า</button>
          <button type="button" className={navBtn} disabled={!next} onClick={() => next && onNav(next.k)} title="ลูกศรขวา">ถัดไป<ChevronRight className="size-4" aria-hidden /></button>
          <button type="button" className={navBtn} onClick={toggleFs} aria-pressed={isFs}>{isFs ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}{isFs ? "ออกเต็มจอ" : "เต็มจอ"}</button>
        </span>
      </div>

      {/* three zones */}
      <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)_minmax(0,1.2fr)]">
        <History load={load} retry={retry} />
        <Summary snap={snap} truck={truck} load={load} retry={retry} />
        <Latest snap={snap} truck={truck} load={load} />
      </div>

      {/* bottom: actions */}
      <div className="grid min-h-0 gap-3 lg:grid-cols-2">
        <Zone title="ต้องทำอะไรต่อ" help="เลือกข้อเสนอของ Agent แล้วแก้ต่อในฟอร์มทางขวา">
          {load.s === "loading" ? <Skeleton className="h-16" /> : load.s === "error" ? <ErrorBox msg={load.msg} onRetry={retry} />
            : d && d.proposals.length ? (
              <ul className="space-y-1.5">{d.proposals.map((p, i) => {
                const on = myDraft?.idx === i
                return (
                  <li key={`${p.agent}-${p.no}-${i}`}>
                    <button type="button" aria-pressed={on} onClick={() => setDraft({ id: Date.now() + i, k: truck.k, idx: i, ...proposalToDraft(p) })}
                      className={`flex w-full items-start gap-2 rounded-lg p-2 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-emerald-500 ${on ? "bg-emerald-50 ring-1 ring-emerald-300 dark:bg-emerald-950/30 dark:ring-emerald-700/60" : "bg-gray-50 hover:bg-gray-100 dark:bg-white/5 dark:hover:bg-white/8"}`}>
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                      <span className="min-w-0 flex-1"><span className="block">{p.proposal}</span><span className={`block text-[12px] ${clsMuted}`}>{p.agent} · {p.dept}{p.priority ? ` · ${p.priority}` : ""}{p.money ? ` · ${p.money}` : ""}</span></span>
                      <span className={`shrink-0 text-[12px] font-medium ${on ? "text-emerald-800 dark:text-emerald-300" : "text-emerald-700 dark:text-emerald-400"}`}>{on ? "เลือกอยู่" : "ใช้เป็นโน้ต"}</span>
                    </button>
                  </li>
                )
              })}</ul>
            ) : <EmptyBox>ยังไม่มีข้อเสนอของคันนี้</EmptyBox>}
        </Zone>
        <div className="grid min-h-0 gap-3 sm:grid-cols-2">
          <Zone title="บันทึกมติ" help="พิมพ์เอง หรือเลือกข้อเสนอ">
            <NoteForm key={truck.k} truck={truck} month={snap.month} draft={myDraft} onCreated={onCreated} compact />
          </Zone>
          <Zone title={notesState === "ok" ? `มติของคันนี้ (${notes.length})` : "มติของคันนี้"} help="เปลี่ยนสถานะหรือลบได้">
            {notesState === "loading" ? <Skeleton className="h-12" /> : notesState === "error" ? <ErrorBox msg="โหลดมติไม่ได้ กดลองใหม่ที่ตารางด้านบนก่อนบันทึก จะได้ไม่ซ้ำ" /> : notes.length ? <ul className="space-y-2">{notes.map((n) => <NoteRow key={n._id} note={n} onStatus={onStatus} onDeleted={onDeleted} />)}</ul> : <EmptyBox>ยังไม่มีมติ</EmptyBox>}
          </Zone>
        </div>
      </div>
    </div>
  )
}
