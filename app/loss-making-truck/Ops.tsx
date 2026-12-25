"use client"

/*
 * "ฝั่งปฏิบัติการ": two collapsible cards between the overview and the truck table.
 * Left: loss trucks that worked < 20 ATMS days last GPM month and came back (≥ 20) or are still stuck in the latest ATMS month.
 * Right: ยานยนต์ loss trucks with garage, repair days and repair cost. Click a row to open the truck slide.
 * Deviation: no charts here, lists only — these are work lists for dispatch and maintenance.
 */
import { useMemo, useState } from "react"
import { ChevronDown, ArrowDown, ArrowUp } from "lucide-react"
import { BUCKETS, BUCKET_LABEL, atmsMonth, deptKey, expectState, fmt, parseExpect, repairDays, resumeGroup, short, type Snapshot, type Truck } from "@/lib/loss-truck"
import { clsMuted, clsPanel, monthShort } from "./helpers"
import { Chip, EmptyBox, Tag } from "./ui"

const summary = "flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden"
const th = "px-2 py-1.5 font-medium"

/** Main ATMS status of one month = the group with the most days. */
function mainStatus(t: Truck, m: string): string {
  const a = atmsMonth(t, m); if (!a) return "—"
  const b = [...BUCKETS].sort((x, y) => (a.days[y] ?? 0) - (a.days[x] ?? 0))[0]
  return BUCKET_LABEL[b]
}
const dm = (s: string | null) => { const d = parseExpect(s); return d ? `${d.getDate()}/${d.getMonth() + 1}` : s ?? "—" }

function BackStuck({ snap, trucks, am, onPick }: { snap: Snapshot; trucks: Truck[]; am: string; onPick: (k: string) => void }) {
  const [tab, setTab] = useState<"back" | "stuck">("back")
  const pm = snap.month; const ps = monthShort(pm), cs = monthShort(am)
  const { back, stuck } = useMemo(() => {
    const loss = trucks.filter((t) => t.ebit < 0)
    const w = (t: Truck, m: string) => t.atms_m?.[m]?.work ?? 0
    return {
      back: loss.filter((t) => resumeGroup(t, pm, am) === "back").sort((a, b) => a.ebit - b.ebit),
      stuck: loss.filter((t) => resumeGroup(t, pm, am) === "stuck").sort((a, b) => w(a, am) - w(b, am) || a.ebit - b.ebit),
    }
  }, [trucks, pm, am])
  const list = tab === "back" ? back : stuck
  return (
    <details open className={`${clsPanel} min-w-0 p-4`}>
      <summary className={summary}>
        <span><h3 className="inline text-[16px] font-semibold">กลับมาวิ่งแล้วใน {cs}</h3><span className={`ml-2 text-[12px] ${clsMuted}`}>รถขาดทุนที่วิ่ง {ps} ไม่ถึง 20 วัน</span></span>
        <ChevronDown className="size-4 shrink-0 text-gray-400" aria-hidden />
      </summary>
      <div role="radiogroup" aria-label="กลุ่ม" className="mt-3 grid grid-cols-2 gap-2">
        {([["back", "กลับมาวิ่งแล้ว", back.length, `${cs} วิ่งตั้งแต่ 20 วัน`], ["stuck", "ยังค้าง", stuck.length, `${cs} ยังไม่ถึง 20 วัน`]] as const).map(([v, l, n, s]) => (
          <button key={v} type="button" role="radio" aria-checked={tab === v} onClick={() => setTab(v)}
            className={`rounded-xl border px-3 py-2 text-left ${tab === v ? "border-emerald-300 bg-emerald-50 dark:border-emerald-700/60 dark:bg-emerald-950/30" : "border-gray-200 hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5"}`}>
            <span className={`block text-[12px] ${clsMuted}`}>{l}</span><span className="text-[22px] font-bold tabular-nums">{n}<span className="text-[13px] font-medium text-gray-500 dark:text-gray-400"> คัน</span></span><span className={`block text-[12px] ${clsMuted}`}>{s}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 max-h-[300px] overflow-auto rounded-xl border border-gray-100 dark:border-white/6">
        {list.length === 0 ? <div className="p-3"><EmptyBox>ไม่มีรถในกลุ่มนี้</EmptyBox></div> : (
          <table className="w-full text-[13px]">
            <thead className={`sticky top-0 bg-gray-50 text-[12px] dark:bg-[#14161f] ${clsMuted}`}><tr><th className={`${th} text-left`}>เบอร์</th><th className={`${th} text-left`}>ฟลีท</th><th className={`${th} text-right`}>วันวิ่ง {ps}→{cs}</th><th className={`${th} text-left`}>สถานะหลัก {cs}</th></tr></thead>
            <tbody>{list.map((t) => (
              <tr key={t.k} tabIndex={0} onClick={() => onPick(t.k)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(t.k) } }}
                className="cursor-pointer border-t border-gray-100 outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 dark:border-white/6 dark:hover:bg-white/5">
                <td className="whitespace-nowrap px-2 py-1 font-bold">{t.no}</td><td className="px-2">{t.fleet}</td>
                <td className="px-2 text-right tabular-nums">{t.atms_m?.[pm]?.work ?? 0} → <b>{t.atms_m?.[am]?.work ?? 0}</b></td>
                <td className="px-2">{mainStatus(t, am)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </details>
  )
}

function Yanyon({ snap, trucks, am, onPick }: { snap: Snapshot; trucks: Truck[]; am: string | null; onPick: (k: string) => void }) {
  const [two, setTwo] = useState(true); const [desc, setDesc] = useState(true)
  const today = useMemo(() => new Date(), [])
  const pm = snap.month
  const rows = useMemo(() => trucks.filter((t) => t.ebit < 0 && deptKey(t.dept) === "ยานยนต์" && (!two || t.streak >= 2))
    .sort((a, b) => (desc ? -1 : 1) * ((a.rep.total ?? -1) - (b.rep.total ?? -1))), [trucks, two, desc])
  return (
    <details open className={`${clsPanel} min-w-0 p-4`}>
      <summary className={summary}>
        <span><h3 className="inline text-[16px] font-semibold">ยานยนต์</h3><span className={`ml-2 text-[12px] ${clsMuted}`}>{rows.length} คัน · กดแถวเพื่อเปิดคัน</span></span>
        <ChevronDown className="size-4 shrink-0 text-gray-400" aria-hidden />
      </summary>
      <label className="mt-3 inline-flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={two} onChange={(e) => setTwo(e.target.checked)} className="size-4 accent-emerald-600" />เฉพาะติด 2 เดือน</label>
      <div className="mt-2 max-h-[372px] overflow-auto rounded-xl border border-gray-100 dark:border-white/6">
        {rows.length === 0 ? <div className="p-3"><EmptyBox>ไม่มีรถยานยนต์ในกลุ่มนี้</EmptyBox></div> : (
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className={`sticky top-0 bg-gray-50 text-[12px] dark:bg-[#14161f] ${clsMuted}`}>
              <tr>
                <th className={`${th} text-left`}>เบอร์</th><th className={`${th} text-right`}>อายุ</th>
                <th className={`${th} text-right`} title="วันซ่อม + PM จาก ATMS">ซ่อม {monthShort(pm)}{am && am !== pm ? ` / ${monthShort(am)}` : ""}</th>
                <th className={`${th} text-right`} aria-sort={desc ? "descending" : "ascending"}>
                  <button type="button" onClick={() => setDesc((d) => !d)} className="inline-flex items-center gap-0.5 font-medium">ค่าซ่อม<Tag kind="cum" />{desc ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />}</button>
                </th>
                <th className={`${th} text-right`}>ต่อเดือน</th><th className={`${th} text-left`}>อู่</th><th className={`${th} text-left`}>คาดเสร็จ</th><th className={`${th} text-left`}>ข้อเสนอ</th>
              </tr>
            </thead>
            <tbody>{rows.map((t) => {
              const es = expectState(t, today); const a = repairDays(t, pm); const b = am && am !== pm ? repairDays(t, am) : null
              return (
                <tr key={t.k} tabIndex={0} onClick={() => onPick(t.k)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(t.k) } }}
                  className="cursor-pointer border-t border-gray-100 outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 dark:border-white/6 dark:hover:bg-white/5">
                  <td className="whitespace-nowrap px-2 py-1 font-bold">{t.no}</td>
                  <td className="px-2 text-right tabular-nums">{t.age ?? "—"}</td>
                  <td className="px-2 text-right tabular-nums">{a ?? "—"}{am && am !== pm && <> / {b ?? "—"}</>}</td>
                  <td className="px-2 text-right tabular-nums font-medium">{fmt(t.rep.total)}</td>
                  <td className="px-2 text-right tabular-nums">{short(t.rep.per_m)}</td>
                  <td className="max-w-[120px] truncate px-2" title={t.atms.garage ?? ""}>{t.atms.garage ?? "—"}</td>
                  <td className="whitespace-nowrap px-2">
                    {es === "late" ? <><span className="tabular-nums">{dm(t.atms.expect)}</span> <Chip tone="rose">เลยกำหนด</Chip></>
                      : es === "missing" ? <Chip tone="amber">ไม่มีวันคาดเสร็จ</Chip>
                      : <span className="tabular-nums">{t.atms.expect ? dm(t.atms.expect) : "—"}</span>}
                  </td>
                  <td className="px-2">{t.rep_kind ? <Chip>{t.rep_kind}</Chip> : <span className="text-gray-400">—</span>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
      </div>
    </details>
  )
}

export function Ops({ snap, trucks, am, onPick }: { snap: Snapshot; trucks: Truck[]; am: string | null; onPick: (k: string) => void }) {
  return (
    <section id="ops" aria-label="ฝั่งปฏิบัติการ" className="scroll-mt-14">
      <h2 className="mb-2 text-[16px] font-semibold">ฝั่งปฏิบัติการ</h2>
      {/* side by side only when the ยานยนต์ table fits without sideways scroll; on 1366–1536 laptops the cards stack */}
      <div className="grid grid-cols-1 items-start gap-4 min-[1600px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        {am && am > snap.month ? <BackStuck snap={snap} trucks={trucks} am={am} onPick={onPick} />
          : <div className={`${clsPanel} p-4`}><EmptyBox>ยังไม่มีสถานะ ATMS เดือนหลัง GPM</EmptyBox></div>}
        <Yanyon snap={snap} trucks={trucks} am={am} onPick={onPick} />
      </div>
    </section>
  )
}
