"use client"

// Row detail (user 7/12/69: "คลิกตรงรายบรรทัดแล้วเห็นข้อมูลรายละเอียดจากตั๋วและวันทำงาน"): every day of the period with
// its ATMS status, plant and totals, and under it the ticket lines counted that day. Fetched on open, one truck at a time.
// Shown as a popup card over the page (user 7/12/69: "ทำเป็น pop up card"), closed by ✕, Esc or a click outside.
import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { DAY_TYPE_LABEL, ddmm, fmtNum, noQTruck, tripPct, tripTarget, truckDays, type RoundDoc, type TicketLine, type TruckDetail } from "@/lib/lkb-delivery"

const KIND: Record<TicketLine["kind"], string> = { trip: "เที่ยว", lump: "บรรทัดเหมา", move_fee: "ค่าโอนย้าย" }
const TYPE_TONE: Record<string, string> = {
  work: "text-gray-700 dark:text-gray-300", repair: "text-orange-700 dark:text-orange-300", leave: "text-orange-700 dark:text-orange-300",
  idle: "text-orange-700 dark:text-orange-300", recruit: "text-orange-700 dark:text-orange-300", none: "text-amber-700 dark:text-amber-400",
}
const td = "whitespace-nowrap px-2 py-1 text-right"

const pct = (p: number | null | undefined) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`)

export function TruckDetailCard({ doc, plate, label, owner, from, to, onClose }: { doc: RoundDoc; plate: string; label: string; owner?: string; from: string; to: string; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev }
  }, [onClose])
  const d = doc
  const stats: [string, string, string?][] = [
    ["รายได้", `${fmtNum(d.target.rev_round)} / ${fmtNum(d.actual.rev)}`, pct(d.pct.rev_cum)],
    ...(noQTruck(d) ? [] : [["Q", `${fmtNum(d.target.q_round)} / ${fmtNum(d.actual.q, 1)}`, pct(d.pct.q_cum)] as [string, string, string]]),
    ["เที่ยว", `${fmtNum(tripTarget(d))} / ${fmtNum(d.actual.trips)}`, pct(tripPct(d))],
    ["วันทำงาน", fmtNum(d.days.work, d.days.work % 1 ? 1 : 0), `เสีย ${fmtNum(d.days.lost, d.days.lost % 1 ? 1 : 0)} วัน`],
  ]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={`ตั๋วและวันทำงาน ${label}`}
        className="flex max-h-[88vh] w-full max-w-[760px] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0d0f18]">
        <div className="flex items-start gap-3 border-b border-gray-200 px-4 py-3 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[15px] font-semibold">{label}</span>
              {plate !== label && <span className="text-[12px] text-gray-500">{plate}</span>}
              <span className="text-[12px] text-gray-500">{d.fleet ?? "ไม่มีฟลีท"}{d.plant ? ` · ${d.plant}` : ""}{owner ? ` · ${owner}` : ""}</span>
            </div>
            <div className="text-[12px] text-gray-500">{ddmm(from)}–{ddmm(to)} · เป้า / จริง</div>
          </div>
          <button ref={closeBtn} type="button" aria-label="ปิด" onClick={onClose}
            className="ml-auto rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10"><X className="size-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 border-b border-gray-200 px-4 py-2.5 sm:grid-cols-4 dark:border-white/10" style={{ fontVariantNumeric: "tabular-nums" }}>
          {stats.map(([k, v, sub]) => (
            <div key={k} className="rounded-lg bg-gray-50 px-2.5 py-1.5 dark:bg-white/5">
              <div className="text-[11px] text-gray-500">{k}</div>
              <div className="text-[13px] font-medium">{v}</div>
              {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
            </div>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <TruckDetailPanel plate={plate} from={from} to={to} />
        </div>
      </div>
    </div>
  )
}

export function TruckDetailPanel({ plate, from, to }: { plate: string; from: string; to: string }) {
  const [data, setData] = useState<TruckDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const ac = new AbortController()
    fetch(`/api/lkb-delivery/truck?${new URLSearchParams({ plate, from, to })}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((j) => { if (!j.success) throw new Error(j.error ?? "โหลดไม่ได้"); setData(j.data) })
      .catch((e) => { if (!ac.signal.aborted) setErr(e.message) })
    return () => ac.abort()
  }, [plate, from, to])

  if (err) return <div className="px-3 py-3 text-[12px] text-red-600">{err}</div>
  if (!data) return <div className="px-3 py-3 text-[12px] text-gray-500">กำลังโหลดตั๋วและวันทำงาน…</div>
  const days = truckDays(data)
  if (!days.length) return <div className="px-3 py-3 text-[12px] text-gray-500">ไม่มีข้อมูลรายวันของคันนี้ในช่วง {ddmm(from)}–{ddmm(to)}</div>
  const gpm = days.some((d) => d.src === "gpm")
  const lines = data.tickets.length
  return (
    <div className="px-3 py-2">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3 text-[12px] text-gray-500">
        <span>{fmtNum(days.length)} วัน · ตั๋ว {fmtNum(lines)} ใบ</span>
        {gpm && <span title="เดือนที่มี GPM ใช้ยอดเดือนจาก GPM แล้วกระจายลงวันตามสัดส่วนตั๋ว">รายได้ / คิว / เที่ยวต่อวัน = GPM กระจายตามตั๋ว · ค่าจัดส่งในตั๋ว = ATMS</span>}
      </div>
      <div className="rounded-lg border border-gray-200 dark:border-white/10">
        <table className="w-full border-collapse text-[12px]" style={{ fontVariantNumeric: "tabular-nums" }}>
          <thead className="sticky top-0 bg-gray-50 text-[11px] text-gray-500 dark:bg-[#14161f]">
            <tr>
              <th className="px-2 py-1 text-left font-normal">วันที่</th>
              <th className="px-2 py-1 text-left font-normal">สถานะ</th>
              <th className="px-2 py-1 text-left font-normal">แพล้นท์ / บริการ</th>
              <th className={`${td} font-normal`}>เที่ยว</th>
              <th className={`${td} font-normal`}>Q</th>
              <th className={`${td} font-normal`}>รายได้ ฿</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <DayRows key={d.date} d={d} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function DayRows({ d }: { d: ReturnType<typeof truckDays>[number] }) {
  return (
    <>
      <tr className="border-t border-gray-200 bg-white dark:border-white/10 dark:bg-[#0d0f18]">
        <td className="whitespace-nowrap px-2 py-1 font-medium">{ddmm(d.date)}</td>
        <td className={`whitespace-nowrap px-2 py-1 ${TYPE_TONE[d.day_type] ?? ""}`}>
          {DAY_TYPE_LABEL[d.day_type]}{d.status ? <span className="ml-1 text-gray-400">{d.status}</span> : null}
          {d.work_frac > 0 && d.work_frac < 1 ? <span className="ml-1 text-gray-400">({d.work_frac} วัน)</span> : null}
        </td>
        <td className="max-w-[240px] truncate px-2 py-1 text-gray-600 dark:text-gray-400">{d.plant}</td>
        <td className={td}>{d.trips ? fmtNum(d.trips) : ""}</td>
        <td className={td}>{d.q ? fmtNum(d.q, 1) : ""}</td>
        <td className={td}>{d.rev ? fmtNum(d.rev) : ""}{d.unpriced_trips ? <span className="ml-0.5 text-amber-700" title={`รอคิดราคา ${d.unpriced_trips} เที่ยว`}>*</span> : null}</td>
      </tr>
      {d.lines.map((t, i) => (
        <tr key={i} className="bg-gray-50/60 text-gray-500 dark:bg-white/[0.02]">
          <td />
          <td className="whitespace-nowrap px-2 py-0.5 pl-4 text-[11px]">{KIND[t.kind]}</td>
          <td className="max-w-[240px] truncate px-2 py-0.5 text-[11px]" title={`${t.service} · ${t.plant ?? ""}`}>{t.plant ?? "—"} · {t.service}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.trip ? 1 : ""}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.q ? fmtNum(t.q, 1) : t.weight && t.kind === "trip" ? <span title="ไม่นับ Q (โม่เล็ก / UMO / เกิน 12)">({fmtNum(t.weight, 1)})</span> : ""}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.amount ? fmtNum(t.amount) : t.kind === "trip" ? <span className="text-amber-700">รอคิดราคา</span> : "0"}</td>
        </tr>
      ))}
    </>
  )
}
