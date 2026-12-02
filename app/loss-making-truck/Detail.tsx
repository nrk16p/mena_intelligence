"use client"

import { useCallback, useEffect, useState } from "react"
import { Lightbulb } from "lucide-react"
import { BUCKETS, BUCKET_LABEL, TH_MONTH, atmsCode, atmsMonth, fmt, historySummary, type Bucket, repairByType, short, type Note, type Snapshot, type Truck, type TruckDetail } from "@/lib/loss-truck"
import { WHY_ITEMS, clsMuted, clsPanel, monthLabel, proposalToDraft } from "./helpers"
import { NoteForm, NoteRow, type Draft } from "./NoteForm"
import { AtmsChip, BarList, Chip, Ebit, EmptyBox, ErrorBox, GapBars, Skeleton } from "./ui"

const CACHE = new Map<string, TruckDetail>()
type Load = { s: "loading" } | { s: "error"; msg: string } | { s: "ok"; d: TruckDetail }
const Sec = ({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) => (
  <section className={`${clsPanel} p-4`}>
    <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white">{title}</h3>
    {help && <p className={`mb-3 text-[12px] ${clsMuted}`}>{help}</p>}
    {!help && <div className="mb-3" />}
    {children}
  </section>
)
const Row = ({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 py-0.5 text-[13px] ${strong ? "border-t border-gray-200 font-semibold dark:border-white/10" : ""}`}><dt className={strong ? "" : clsMuted}>{k}</dt><dd className="text-right tabular-nums">{v}</dd></div>
)

const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>{label}</div><div className="text-[18px] font-semibold tabular-nums">{value}</div>{sub && <div className={`text-[11px] ${clsMuted}`}>{sub}</div>}</div>
)
const BUCKET_COLOR: Record<Bucket, string> = { work: "bg-emerald-500", repair: "bg-rose-500", pm: "bg-rose-300", accident: "bg-orange-500", nodriver: "bg-violet-500",
  leave: "bg-amber-400", noqueue: "bg-sky-400", S: "bg-gray-400", other: "bg-gray-300" }
/** ATMS status days per month (the GPM month and any later month already pulled), so the latest month shows how the truck is doing now. */
function AtmsMonths({ snap, truck }: { snap: Snapshot; truck: Truck }) {
  const months = snap.atms_months ?? []
  if (!months.length) return null
  return (
    <Sec title="สถานะรถรายเดือน (ATMS)" help={`วันต่อสถานะจาก ATMS · เดือนล่าสุดถึง ${months[months.length - 1].to.slice(8, 10)}/${months[months.length - 1].to.slice(5, 7)} · ยังไม่มี GPM ของเดือนที่เลย ${monthLabel(snap.month)} จึงยังไม่มีตัวเงิน`}>
      <div className="space-y-3">
        {months.map(({ month }) => {
          const a = atmsMonth(truck, month)
          return (
            <div key={month}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium">{monthLabel(month)}{month > snap.month && <span className={`ml-1.5 text-[11px] ${clsMuted}`}>ล่าสุด</span>}</span>
                <span className="tabular-nums">{a ? <>วิ่ง <b>{a.work}</b> จาก {a.total} วัน <span className={a.share < 0.65 ? "font-semibold text-rose-600 dark:text-rose-400" : clsMuted}>({Math.round(a.share * 100)}%)</span></> : <span className={clsMuted}>ATMS ไม่มีข้อมูลคันนี้</span>}</span>
              </div>
              {a && <>
                <div className="flex h-3 overflow-hidden rounded-full bg-gray-100 dark:bg-white/6" role="img" aria-label={BUCKETS.filter((b) => a.days[b]).map((b) => `${BUCKET_LABEL[b]} ${a.days[b]} วัน`).join(" · ")}>
                  {BUCKETS.filter((b) => a.days[b]).map((b) => <span key={b} className={BUCKET_COLOR[b]} style={{ width: `${((a.days[b] ?? 0) / a.total) * 100}%` }} />)}
                </div>
                <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] ${clsMuted}`}>
                  {BUCKETS.filter((b) => a.days[b]).map((b) => <span key={b} className="inline-flex items-center gap-1"><span className={`inline-block h-2 w-2 rounded-full ${BUCKET_COLOR[b]}`} />{BUCKET_LABEL[b]} {a.days[b]}</span>)}
                </div>
              </>}
            </div>
          )
        })}
      </div>
    </Sec>
  )
}

/** Revenue and work Jan → latest: averages on top, then month by month with a total row. */
function History({ load, monthTh, retry }: { load: Load; monthTh: string; retry: () => void }) {
  const rows = load.s === "ok" ? load.d.monthly : []
  const h = historySummary(rows)
  const u = h.unit ?? "คิว"
  const num1 = (v: number | null) => (v == null ? "—" : v.toFixed(1))
  return (
    <Sec title={`รายได้และงาน ย้อนหลัง ม.ค. ถึง ${monthTh}`} help={`จากไฟล์ GPM · ${u}/วัน = ${u}รวม ÷ วันทำงานรวม · เฉลี่ยต่อเดือนนับเฉพาะเดือนที่มีข้อมูล`}>
      {load.s === "loading" ? <Skeleton className="h-40" /> : load.s === "error" ? <ErrorBox msg={load.msg} onRetry={retry} /> : !rows.length ? <EmptyBox>ไม่มีข้อมูลรายเดือน</EmptyBox> : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="รายได้เฉลี่ยต่อเดือน" value={short(h.rev_per_month)} sub={`รวม ${short(h.revenue)} · ${h.months} เดือน`} />
            <Stat label={`${u}รวม`} value={fmt(h.qty)} sub={`เฉลี่ย ${fmt(h.qty / h.months)} ${u}/เดือน`} />
            <Stat label="วันทำงานรวม" value={fmt(h.days)} sub={`เฉลี่ย ${num1(h.days_per_month)} วัน/เดือน`} />
            <Stat label={`${u}/วัน เฉลี่ย`} value={num1(h.qty_per_day)} sub={`รายได้ ${fmt(h.rev_per_day)} บาท/วัน`} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px] tabular-nums">
              <thead className={`text-[12px] ${clsMuted}`}><tr>{["เดือน", "วันทำงาน", u, `${u}/วัน`, "รายได้", "รายได้/วัน", "EBIT", "สาเหตุ"].map((x, i) => <th key={x + i} className={`py-1 font-medium ${i === 0 || i === 7 ? "text-left" : "text-right"}`}>{x}</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.m} className="border-t border-gray-100 dark:border-white/6">
                  <td className="py-1">{TH_MONTH[r.m - 1]}</td><td className="text-right">{fmt(r.days)}</td><td className="text-right">{fmt(r.qty)}</td>
                  <td className="text-right">{r.days ? (r.qty / r.days).toFixed(1) : "—"}</td><td className="text-right">{fmt(r.revenue)}</td>
                  <td className="text-right">{r.days ? fmt(r.revenue / r.days) : "—"}</td><td className="text-right"><Ebit v={r.ebit} /></td><td className="pl-3 text-left">{r.cause ?? "—"}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr className="border-t-2 border-gray-200 font-semibold dark:border-white/15">
                <td className="py-1.5">รวม / เฉลี่ย</td><td className="text-right">{fmt(h.days)}</td><td className="text-right">{fmt(h.qty)}</td><td className="text-right">{num1(h.qty_per_day)}</td>
                <td className="text-right">{fmt(h.revenue)}</td><td className="text-right">{fmt(h.rev_per_day)}</td><td className="text-right"><Ebit v={h.ebit} /></td><td />
              </tr></tfoot>
            </table>
          </div>
        </>
      )}
    </Sec>
  )
}

export function Detail({ snap, truck, notes, onCreated, onStatus, onDeleted }: {
  snap: Snapshot; truck: Truck; notes: Note[]; onCreated: (n: Note) => void; onStatus: (id: string, s: Note["status"]) => void; onDeleted: (id: string) => void
}) {
  const [load, setLoad] = useState<Load>(() => { const h = CACHE.get(`${snap.month}|${truck.k}`); return h ? { s: "ok", d: h } : { s: "loading" } })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [tick, setTick] = useState(0)
  const key = `${snap.month}|${truck.k}`
  const retry = () => { setLoad({ s: "loading" }); setTick((t) => t + 1) }

  useEffect(() => {
    if (CACHE.has(key)) return
    let alive = true
    fetch(`/api/loss-truck/truck?month=${snap.month}&k=${encodeURIComponent(truck.k)}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok || !j?.success) throw new Error(j?.error || (r.status === 403 ? "ไม่มีสิทธิ์ดูข้อมูลรถ" : "โหลดข้อมูลรถไม่สำเร็จ")); return j.data as TruckDetail })
      .then((d) => { if (!alive) return; CACHE.set(key, d); setLoad({ s: "ok", d }) })
      .catch((e: Error) => { if (alive) setLoad({ s: "error", msg: e.message }) })
    return () => { alive = false }
  }, [key, snap.month, truck.k, tick])
  const pickProposal = useCallback((i: number, p: TruckDetail["proposals"][number]) => setDraft({ id: Date.now() + i, ...proposalToDraft(p) }), [])

  const d = load.s === "ok" ? load.d : null
  const last = d?.monthly[d.monthly.length - 1]
  const plant = snap.plants.find((p) => p.key === truck.plant_key)
  const moved = truck.atms.moved
  const code = atmsCode(truck.atms.status)

  return (
    <div className="space-y-4" aria-live="polite">
      <div className={`${clsPanel} flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3`}>
        <h2 className="text-lg font-bold tabular-nums">{truck.no}</h2>
        <span className={`text-[13px] ${clsMuted}`}>{truck.k} · {truck.fleet} · {truck.size}{truck.brand ? ` · ${truck.brand}` : ""}{truck.age != null ? ` · อายุ ${truck.age} ปี` : ""}</span>
        <span className="ml-auto flex items-center gap-3 text-[13px]">
          <span>เดือนนี้ <Ebit v={truck.ebit} className="font-semibold" /></span>
          <span className={clsMuted}>ติดกัน {truck.streak} เดือน</span>
          <AtmsChip code={code} />
        </span>
      </div>

      <History load={load} monthTh={monthLabel(snap.month)} retry={retry} />
      <AtmsMonths snap={snap} truck={truck} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Sec title="ทำไมขาดทุน" help={last ? `เทียบกับคันปกติ ${monthLabel(snap.month)} · ติดลบ = แย่กว่า` : undefined}>
            {truck.why ? <p className="mb-3 text-[14px] font-medium text-gray-900 dark:text-gray-100">{truck.why}</p> : <p className={`mb-3 text-[13px] ${clsMuted}`}>ยังไม่มีคำอธิบายของคันนี้</p>}
            {load.s === "loading" ? <Skeleton className="h-40" /> : load.s === "error" ? <ErrorBox msg={load.msg} onRetry={retry} />
              : last ? <GapBars rows={WHY_ITEMS.map((w) => ({ key: w.key, label: w.label, hint: w.hint, v: last[w.key] as number | null }))} /> : <EmptyBox>ไม่มีตัวเลขรายเดือน</EmptyBox>}
          </Sec>

          <Sec title="เดือนนี้เสียไปเท่าไร" help={last && last.bench_ebit != null ? `คันปกติได้ ${fmt(last.bench_ebit)} บาท` : undefined}>
            {load.s === "loading" ? <Skeleton className="h-52" /> : last ? (
              <dl>
                <Row k="รายได้" v={fmt(last.revenue)} />
                <Row k="ค่าเที่ยวคนขับ" v={fmt(-last.pay)} /><Row k="น้ำมัน" v={fmt(-last.fuel)} />
                <Row k="อะไหล่" v={fmt(-last.parts)} /><Row k="ยาง" v={fmt(-last.tires)} /><Row k="PM" v={fmt(-last.pm)} /><Row k="อุบัติเหตุ" v={fmt(-last.accident)} />
                <Row k="จป." v={fmt(-last.jp)} /><Row k="HR" v={fmt(-last.hr)} /><Row k="อื่น ๆ" v={fmt(-last.other_expense)} /><Row k="ค่าเสื่อม" v={fmt(-last.depreciation)} />
                <Row k="กำไรขั้นต้น (GPM)" v={<Ebit v={last.gpm} />} strong /><Row k="ค่าบริหาร (SG&A)" v={fmt(-last.sga)} />
                <Row k="EBIT" v={<Ebit v={last.ebit} className="font-bold" />} strong /><Row k="เงินสดสุทธิ" v={<Ebit v={last.cashflow} />} />
              </dl>
            ) : load.s === "error" ? null : <EmptyBox>ไม่มีข้อมูล</EmptyBox>}
          </Sec>

          <Sec title="ค่าซ่อม 3 ปี" help={`${truck.rep.mr ?? 0} ใบซ่อม · เฉลี่ย ${short(truck.rep.per_m)} ต่อเดือน`}>
            <div className="mb-3 grid grid-cols-4 gap-2 text-center">
              {([["ปี 67", truck.rep.y67], ["ปี 68", truck.rep.y68], ["ปี 69", truck.rep.y69], ["รวม", truck.rep.total]] as const).map(([l, v]) => (
                <div key={l} className="rounded-xl bg-gray-50 px-2 py-2 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>{l}</div><div className="text-[15px] font-semibold tabular-nums">{short(v)}</div></div>
              ))}
            </div>
            {load.s === "loading" ? <Skeleton className="h-24" /> : d ? (() => { const r = repairByType(d.repair).slice(0, 8); return r.length ? <BarList rows={r.map((x) => ({ key: x.type, value: x.amount }))} color="bg-amber-500" /> : <EmptyBox>ไม่มีประวัติซ่อม</EmptyBox> })() : null}
          </Sec>
        </div>

        <div className="space-y-4">
          <Sec title="ตอนนี้รถอยู่ไหน" help="จาก ATMS">
            <div className="mb-3 flex flex-wrap items-center gap-2"><AtmsChip code={code} /><span className="text-[13px]">{truck.atms.status ?? "ไม่มีสถานะ"}{truck.atms.sub ? ` · ${truck.atms.sub}` : ""}</span></div>
            <dl>
              <Row k="ลูกค้า" v={truck.atms.cust ?? "—"} />
              <Row k="แพล้นท์ตอนนี้" v={<>{truck.atms.plant ?? "—"} {moved && <Chip tone="amber" title={`แพล้นท์ใน GPM คือ ${truck.plant}`}>ย้ายแล้ว</Chip>}</>} />
              {moved && <Row k="แพล้นท์ใน GPM" v={truck.plant} />}
              <Row k="คนขับ" v={truck.atms.driver ?? "—"} /><Row k="อู่" v={truck.atms.garage ?? "—"} /><Row k="คาดว่าซ่อมเสร็จ" v={truck.atms.expect ?? "—"} />
            </dl>
          </Sec>

          <Sec title="งานที่แพล้นท์ของรถคันนี้" help={`ใช้แพล้นท์ ${truck.plant_use ?? "—"}${truck.plant_src ? ` (${truck.plant_src})` : ""} · ตัวเลขข้างหน้าเป็นประมาณการ`}>
            {load.s === "loading" ? <Skeleton className="h-28" /> : (
              <>
                {plant && (
                  <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-gray-50 px-2 py-2 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>เดือนหน้า (ประมาณการ)</div><div className="text-[15px] font-semibold tabular-nums">{plant.fc == null ? "—" : fmt(plant.fc)} {plant.unit}</div></div>
                    <div className="rounded-xl bg-gray-50 px-2 py-2 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>แนวโน้ม</div><div className="text-[15px] font-semibold tabular-nums">{plant.trend == null ? "—" : `${plant.trend > 0 ? "+" : ""}${(plant.trend * 100).toFixed(0)}%`}</div></div>
                    <div className="rounded-xl bg-gray-50 px-2 py-2 dark:bg-white/5"><div className={`text-[12px] ${clsMuted}`}>ต่อคันต่อวัน</div><div className="text-[15px] font-semibold tabular-nums">{plant.q_truck_d == null ? "—" : plant.q_truck_d.toFixed(1)}</div></div>
                  </div>
                )}
                {d && d.plant_month.length ? (
                  <table className="w-full text-[13px] tabular-nums">
                    <thead className={`text-[12px] ${clsMuted}`}><tr><th className="py-1 text-left font-medium">เดือน</th><th className="text-right font-medium">ปริมาณ</th><th className="pl-3 text-right font-medium">คัน</th><th className="pl-3 text-right font-medium">วันทำงานรวม</th><th className="pl-3 text-right font-medium">ต่อคันต่อวัน</th></tr></thead>
                    {/* w = working days summed over every truck in the plant, so per truck per day = qty ÷ w */}
                    <tbody>{d.plant_month.map(([m, q, w, n]) => (
                      <tr key={m} className="border-t border-gray-100 dark:border-white/6"><td className="py-1">{TH_MONTH[m - 1]}</td><td className="text-right">{fmt(q)}</td><td className="pl-3 text-right">{n}</td><td className="pl-3 text-right">{fmt(w)}</td><td className="pl-3 text-right">{q != null && w ? (q / w).toFixed(1) : "—"}</td></tr>
                    ))}</tbody>
                  </table>
                ) : !plant ? <EmptyBox>ไม่มีข้อมูลแพล้นท์</EmptyBox> : null}
              </>
            )}
          </Sec>

          <Sec title="ต้องทำอะไรต่อ" help="เลือกข้อเสนอของ Agent หรือพิมพ์เอง แล้วบันทึกเป็นมติ">
            {d && d.proposals.length > 0 && (
              <ul className="mb-3 space-y-1.5">
                {d.proposals.map((p, i) => (
                  <li key={`${p.agent}-${p.no}-${i}`} className="flex items-start gap-2 rounded-xl bg-gray-50 p-2.5 text-[13px] dark:bg-white/5">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                    <div className="min-w-0 flex-1"><p>{p.proposal}</p><p className={`text-[12px] ${clsMuted}`}>{p.agent} · {p.dept}{p.priority ? ` · ${p.priority}` : ""}{p.money ? ` · ${p.money}` : ""}</p></div>
                    <button type="button" onClick={() => pickProposal(i, p)} className="shrink-0 rounded-md border border-emerald-300 px-2 py-1 text-[12px] font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/30">ใช้เป็นโน้ต</button>
                  </li>
                ))}
              </ul>
            )}
            <NoteForm truck={truck} month={snap.month} draft={draft} onCreated={onCreated} />
            {notes.length > 0 && (
              <div className="mt-4"><h4 className="mb-1.5 text-[13px] font-semibold">มติของคันนี้ ({notes.length})</h4>
                <ul className="space-y-2">{notes.map((n) => <NoteRow key={n._id} note={n} onStatus={onStatus} onDeleted={onDeleted} />)}</ul></div>
            )}
          </Sec>
        </div>
      </div>

    </div>
  )
}
