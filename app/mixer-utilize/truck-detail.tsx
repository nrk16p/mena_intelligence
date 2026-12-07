"use client"

// Row detail (user 7/12/69: "คลิกตรงรายบรรทัดแล้วเห็นข้อมูลรายละเอียดจากตั๋วและวันทำงาน"): every day of the period with
// its ATMS status, plant and totals, and under it the ticket lines counted that day. Fetched on open, one truck at a time.
import { useEffect, useState } from "react"
import { DAY_TYPE_LABEL, ddmm, fmtNum, truckDays, type TicketLine, type TruckDetail } from "@/lib/lkb-delivery"

const KIND: Record<TicketLine["kind"], string> = { trip: "เที่ยว", lump: "บรรทัดเหมา", move_fee: "ค่าโอนย้าย" }
const TYPE_TONE: Record<string, string> = {
  work: "text-gray-700 dark:text-gray-300", repair: "text-orange-700 dark:text-orange-300", leave: "text-orange-700 dark:text-orange-300",
  idle: "text-orange-700 dark:text-orange-300", recruit: "text-orange-700 dark:text-orange-300", none: "text-amber-700 dark:text-amber-400",
}
const td = "whitespace-nowrap px-2 py-1 text-right"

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
        <span className="font-medium text-gray-700 dark:text-gray-200">{plate} · {ddmm(from)}–{ddmm(to)}</span>
        <span>{fmtNum(days.length)} วัน · ตั๋ว {fmtNum(lines)} ใบ</span>
        {gpm && <span title="เดือนที่มี GPM ใช้ยอดเดือนจาก GPM แล้วกระจายลงวันตามสัดส่วนตั๋ว">รายได้ / คิว / เที่ยวต่อวัน = GPM กระจายตามตั๋ว · ค่าจัดส่งในตั๋ว = ATMS</span>}
      </div>
      <div className="max-h-[420px] overflow-auto rounded-lg border border-gray-200 dark:border-white/10">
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
