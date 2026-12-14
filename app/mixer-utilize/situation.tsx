"use client"

/**
 * Two tiles that read the numbers for the delivery team (user 13/12/69: "อะไรที่ถึงเป้าแล้ว อะไรที่ยัง ยังเพราะอะไร · ควรทำอะไรต่อ ·
 * ภาพรวมรายแพล้นท์ เฉลี่ยรายคันและเป้าหมาย · จำนวนเที่ยวงานเฉลี่ยเทียบเป้า"). The reading itself is `fleetSituation` / `plantRows`
 * in lib/lkb-delivery-view: rules on the fleet rows and the day status, no model.
 */
import { Fragment, useState } from "react"
import { ChevronRight, CircleCheck } from "lucide-react"
import { fmtMoney, fmtNum, pctTone, TRIPS_PER_DAY } from "@/lib/lkb-delivery"
import type { FleetSit, PlantRow } from "@/lib/lkb-delivery-view"
import { TONE_HEX, TONE_TXT, pctTxt } from "./ui"
import { DashCard, NUMS } from "./dash"

/** one target of one fleet: the % in the target colour with a tick when reached, or why there is nothing to judge yet */
function Mark({ c }: { c: FleetSit["rev"] }) {
  if (c.wait) return <span className="text-[11.5px] text-(--dash-mut)">{c.wait}</span>
  if (c.pct == null) return <span className="text-(--dash-axis)">–</span>
  return (
    <span className={`inline-flex items-center justify-end gap-1 font-bold ${TONE_TXT[pctTone(c.pct)]}`}>
      {c.reached ? <CircleCheck size={13} aria-hidden /> : null}{pctTxt(c.pct)}
    </span>
  )
}

/** under the %: a truck's average over its target, then the same a working day */
function Avg({ v, day, dp = 1 }: { v: [number, number] | null; day?: number | null; dp?: number }) {
  if (!v) return null
  return (
    <span className="mt-0.5 block text-[11.5px] leading-snug font-normal text-(--dash-mut)">
      <span className="block"><span className="font-semibold text-(--dash-ink)">{fmtNum(v[0], dp)}</span> / {fmtNum(v[1], dp)}</span>
      {day != null && <span className="block"><span className="font-semibold text-(--dash-ink)">{day.toFixed(1)}</span> ต่อวัน</span>}
    </span>
  )
}

/** per fleet, for the round or range the page is on; a fleet opens to its plants (user 13/12/69: "วิเคราะห์เป็นรายฟลีท" ·
 *  "วิเคราะห์เป็นรายรอบ" · "ดูรายแพล้นท์ได้ในแต่ละฟลีท" · "แยกเป็นสิ่งที่จัดส่งต้องทำเองและต้องไปตามต่อกับแผนกอื่น") */
export function SituationTile({ items, period }: { items: FleetSit[]; period: string }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const flip = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const done = items.filter((x) => !x.parked && !x.why.length).length
  const all = items.filter((x) => x.plants.length).map((x) => x.key), allOpen = all.length > 0 && all.every((k) => open.has(k))
  return (
    <DashCard no="4.1" tone="head" full title={`สถานการณ์รายฟลีท · ${period}`}
      action={<button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(all))} className="h-6 cursor-pointer rounded-md bg-white/10 px-2 text-[11.5px] text-white ring-1 ring-white/20 ring-inset hover:bg-white/20">{allOpen ? "หุบทุกฟลีท" : "เปิดทุกแพล้นท์"}</button>}
      sub={`${fmtNum(items.length)} ฟลีท · ถึงเป้าครบ ${fmtNum(done)} ฟลีท · กดชื่อฟลีทเพื่อดูรายแพล้นท์ · ใต้ % = เฉลี่ยต่อคัน ทำได้ / เป้า และเฉลี่ยต่อคันต่อวันวิ่ง · เปลี่ยนรอบที่แถบบนแล้วช่องนี้คิดใหม่ตามรอบนั้น · อ่านตามกติกา: ตั๋วยังไม่เข้าหรือยังไม่ลงราคา → รถที่วิ่ง 3 วันขึ้นไปแต่ไม่มีตั๋ว (ไม่นับในค่าต่อวัน) → เที่ยวต่อคันต่อวันวิ่งต่ำกว่า ${TRIPS_PER_DAY} เกิน 10% → วันทำงานที่ขาดแยกสาเหตุ`}>
      <div className="-mx-3 -mt-2.5 max-h-[620px] overflow-auto">
        <table className="table-fixed @[900px]:table-auto w-full border-collapse text-[12.5px]" style={NUMS}>
          <thead>
            <tr>
              <th className={`${TH} w-[27%] @[900px]:w-auto left-0 z-20 text-left`}>ฟลีท › แพล้นท์</th>
              <th className={`${TH} text-right`}>รายได้</th>
              <th className={`${TH} text-right`}>คิว<span className="block font-normal">เฉลี่ย/คัน</span></th>
              <th className={`${TH} text-right`}>เที่ยว<span className="block font-normal">เฉลี่ย/คัน</span></th>
              <th className={`${TH} text-right`}>วันทำงาน<span className="block font-normal">เฉลี่ย/คัน</span></th>
              <th className={`${TH} hidden @[900px]:table-cell text-left`}>ยังเพราะ</th>
              <th className={`${TH} hidden @[900px]:table-cell text-left`}>จัดส่งทำเอง</th>
              <th className={`${TH} hidden @[900px]:table-cell text-left`}>ตามต่อกับแผนกอื่น</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <Fragment key={x.key}>
                <SitRow x={x} open={open.has(x.key)} onToggle={x.plants.length ? () => flip(x.key) : undefined} />
                {open.has(x.key) && x.plants.map((p) => <SitRow key={p.key} x={p} plant />)}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </DashCard>
  )
}

function SitRow({ x, plant, open, onToggle }: { x: FleetSit; plant?: boolean; open?: boolean; onToggle?: () => void }) {
  const bg = plant ? "bg-(--dash-sunken)" : "bg-(--dash-surface)"
  const none = <span className="text-(--dash-axis)">–</span>
  const why = x.why.length ? <List items={x.why} dot="var(--dash-down)" />
    : <span className="inline-flex items-center gap-1 font-semibold text-(--dash-up)"><CircleCheck size={13} aria-hidden />ถึงเป้าครบ</span>
  const own = x.own.length ? <List items={x.own} dot="var(--dash-accent)" /> : null
  const follow = x.follow.length ? (
    <ul className="flex flex-col gap-1 leading-snug">
      {x.follow.map((f) => (
        <li key={f.dept + f.text}><span className="mr-1.5 rounded bg-(--dash-warn-bg) px-1.5 py-px text-[11px] font-semibold text-(--dash-warn)">{f.dept}</span>{f.text}</li>
      ))}
    </ul>
  ) : null
  return (
    <>
    <tr className={`transition-colors hover:bg-(--dash-hover) ${plant ? "bg-(--dash-sunken)" : ""}`}>
      <th scope="row" className={`${TD} !whitespace-normal @[900px]:!whitespace-nowrap sticky left-0 ${bg} text-left ${plant ? "pl-8 font-medium" : "font-semibold"}`}>
        {onToggle ? (
          <button type="button" onClick={onToggle} aria-expanded={open} title={open ? "ซ่อนแพล้นท์" : "ดูรายแพล้นท์"} className="-ml-1 inline-flex cursor-pointer items-center gap-1 rounded px-1 hover:bg-(--dash-mid)">
            <ChevronRight size={14} aria-hidden className={`text-(--mp-c1) transition-transform ${open ? "rotate-90" : ""}`} />{x.name} <span className="font-normal text-(--dash-mut)">{x.size}</span>
          </button>
        ) : <>{x.name}{plant ? null : <span className="font-normal text-(--dash-mut)"> {x.size}</span>}</>}
        <span className={`block text-[11.5px] font-normal text-(--dash-mut) ${onToggle ? "pl-5" : ""}`}>{fmtNum(x.trucks)} คัน{!plant && x.plants.length ? ` · ${fmtNum(x.plants.length)} แพล้นท์` : ""}</span>
      </th>
      <td className={`${TD} text-right`}><Mark c={x.rev} /></td>
      <td className={`${TD} text-right`}><Mark c={x.q} /><Avg v={x.avg.q} day={x.avg.qDay} dp={0} /></td>
      <td className={`${TD} text-right`}><Mark c={x.trips} /><Avg v={x.avg.trips} day={x.tripsDay} /></td>
      <td className={`${TD} text-right`}><Mark c={x.days} /><Avg v={x.avg.days} /></td>
      <td className={`${TD} hidden w-[27%] !whitespace-normal @[900px]:table-cell`}>{why}</td>
      <td className={`${TD} hidden w-[21%] !whitespace-normal @[900px]:table-cell`}>{own ?? none}</td>
      <td className={`${TD} hidden w-[19%] !whitespace-normal @[900px]:table-cell`}>{follow ?? none}</td>
    </tr>
    {/* tablet: the same three readings on their own line, so the table never scrolls sideways */}
    <tr className={`@[900px]:hidden ${plant ? "bg-(--dash-sunken)" : ""}`}>
      <td colSpan={5} className={`${TD} !whitespace-normal ${plant ? "pl-8" : "pl-4"}`}>
        <div className="flex flex-col gap-2 pb-1">
          {why}
          {own && <div><p className="mb-0.5 text-[11.5px] font-semibold text-(--dash-mut)">จัดส่งทำเอง</p>{own}</div>}
          {follow && <div><p className="mb-0.5 text-[11.5px] font-semibold text-(--dash-mut)">ตามต่อกับแผนกอื่น</p>{follow}</div>}
        </div>
      </td>
    </tr>
    </>
  )
}

function List({ items, dot }: { items: string[]; dot: string }) {
  return (
    <ul className="flex flex-col gap-1 leading-snug text-(--dash-ink)">
      {items.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="mt-[7px] size-1.5 flex-none rounded-full" style={{ background: dot }} />{t}</li>)}
    </ul>
  )
}

const TH = "sticky top-0 z-10 whitespace-nowrap border-b border-(--dash-grid) bg-(--dash-sunken) px-1.5 @[900px]:px-2.5 py-1.5 text-[11.5px] font-semibold text-(--dash-mut)"
const TD = "border-b border-(--dash-grid) px-1.5 @[900px]:px-2.5 py-1.5 align-top whitespace-nowrap"

/** done over target for one truck, the % under it in the target colour */
function Pair({ a, t, p, fmt }: { a: number | null; t: number | null; p: number | null; fmt: (v: number) => string }) {
  if (t == null || a == null) return <span className="text-(--dash-axis)">–</span>
  return (
    <>
      <span className="font-semibold text-(--dash-ink)">{fmt(a)}</span><span className="text-(--dash-mut)"> / {fmt(t)}</span>
      <span className={`block text-[11.5px] font-semibold ${p == null ? "text-(--dash-mut)" : TONE_TXT[pctTone(p)]}`}>{p == null ? "รอข้อมูล" : pctTxt(p)}</span>
    </>
  )
}

export function PlantTile({ rows }: { rows: PlantRow[] }) {
  const n = rows.filter((r) => r.tripsDay != null && r.tripsDay < TRIPS_PER_DAY * 0.9).length
  return (
    <DashCard no="4.2" tone="head" full title="ภาพรวมรายแพล้นท์ · เฉลี่ยต่อคันเทียบเป้า"
      sub={`${fmtNum(rows.length)} แพล้นท์ เรียงจากเที่ยวต่อคันต่อวันวิ่งน้อยสุด · ${fmtNum(n)} แพล้นท์ต่ำกว่าเป้า ${TRIPS_PER_DAY} เที่ยวเกิน 10% · ตัวเลขคู่ = ทำได้ / เป้า ต่อคัน ในช่วงที่เลือก`}>
      <div className="-mx-3 -mt-2.5 max-h-[440px] overflow-auto">
        <table className="w-full border-collapse text-[12.5px]" style={NUMS}>
          <thead>
            <tr>
              <th className={`${TH} left-0 z-20 text-left`}>ฟลีท · แพล้นท์</th>
              <th className={`${TH} text-right`}>คัน</th>
              <th className={`${TH} text-left`}>เที่ยว/คัน/วัน<span className="hidden @[900px]:inline">วิ่ง</span> · เป้า {TRIPS_PER_DAY}</th>
              <th className={`${TH} text-right`}>รายได้/คัน</th>
              <th className={`${TH} hidden text-right @[900px]:table-cell`}>คิว/คัน</th>
              <th className={`${TH} hidden text-right @[900px]:table-cell`}>วันทำงาน/คัน</th>
              <th className={`${TH} text-left`}>จุดที่ต้องดู</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const p = r.tripsDay == null ? null : r.tripsDay / TRIPS_PER_DAY
              return (
                <tr key={r.key} className="transition-colors hover:bg-(--dash-hover)">
                  <th scope="row" className={`${TD} sticky left-0 bg-(--dash-surface) text-left font-medium`}>
                    {r.plant}<span className="block text-[11.5px] font-normal text-(--dash-mut)">{r.fleet} {r.size}</span>
                  </th>
                  <td className={`${TD} text-right text-(--dash-ink-2)`}>{fmtNum(r.trucks)}</td>
                  <td className={`${TD} @[900px]:min-w-[170px]`}>
                    {p == null ? <span className="text-(--dash-mut)">ตั๋วยังไม่เข้า</span> : (
                      <span className="flex items-center gap-2">
                        <span className={`w-8 text-right font-bold ${TONE_TXT[pctTone(p)]}`}>{r.tripsDay!.toFixed(1)}</span>
                        <span className="relative h-2 flex-1 rounded-full bg-(--dash-mid)">
                          <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, p / 1.25) * 100}%`, background: TONE_HEX[pctTone(p)] }} />
                          <span aria-hidden className="absolute -inset-y-0.5 w-px bg-(--dash-ink-2)" style={{ left: "80%" }} />
                        </span>
                      </span>
                    )}
                  </td>
                  <td className={`${TD} text-right`}><Pair a={r.rev} t={r.revT} p={r.pRev} fmt={(v) => fmtMoney(v)} /></td>
                  <td className={`${TD} hidden text-right @[900px]:table-cell`}><Pair a={r.q} t={r.qT} p={r.pQ} fmt={(v) => fmtNum(v, 0)} /></td>
                  <td className={`${TD} hidden text-right @[900px]:table-cell`}><Pair a={r.work} t={r.workT} p={r.pDays} fmt={(v) => fmtNum(v, 1)} /></td>
                  <td className={`${TD} !whitespace-normal text-left ${r.look ? "text-(--dash-ink)" : "text-(--dash-up)"}`}>{r.look ?? "ถึงเป้า"}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </DashCard>
  )
}
