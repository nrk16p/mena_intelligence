"use client"

// Row detail (user 7/12/69: "คลิกตรงรายบรรทัดแล้วเห็นข้อมูลรายละเอียดจากตั๋วและวันทำงาน"): every day of the period with
// its ATMS status, plant and totals, and under it the ticket lines counted that day. Fetched on open, one truck at a time.
// Shown as a popup card over the page (user 7/12/69: "ทำเป็น pop up card"), closed by ✕, Esc or a click outside.
import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { DAY_TYPE_LABEL, ddmm, fmtNum, noQTruck, pctTone, transferOf, transferSummary, tripPct, tripTarget, truckDays, type RoundDoc, type TicketLine, type TruckDetail } from "@/lib/lkb-delivery"
import { statusName } from "@/lib/lkb-status-name"
import { STATUS_HEX, TONE_HEX, TONE_TXT } from "./ui"
import { errText, readJson } from "./load-error"

const KIND: Record<TicketLine["kind"], string> = { trip: "เที่ยว", lump: "บรรทัดเหมา", move_fee: "ค่าโอนย้าย" }
// day status dot in the page's status colours (design canvas 7/12/69)
const TYPE_CODE: Record<string, string> = { work: "W", repair: "R", leave: "L", idle: "I", recruit: "S", none: "N" }
const td = "whitespace-nowrap px-2 py-1 text-right"

const pct = (p: number | null | undefined) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`)

/** `doc` = the row on screen with its target figures; without it (a to-do truck outside the period) only the days and tickets */
export function TruckDetailCard({ doc, plate, label, owner, fleet, plant, from, to, onClose }: { doc?: RoundDoc; plate: string; label: string; owner?: string; fleet?: string | null; plant?: string | null; from: string; to: string; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev }
  }, [onClose])
  const [data, setData] = useState<TruckDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const ac = new AbortController()
    fetch(`/api/lkb-delivery/truck?${new URLSearchParams({ plate, from, to })}`, { signal: ac.signal })
      .then((r) => readJson<{ success: boolean; data: TruckDetail; error?: string }>(r))
      .then((j) => setData(j.data))
      .catch((e) => { if (!ac.signal.aborted) setErr(errText(e)) })
    return () => ac.abort()
  }, [plate, from, to])
  const d = doc
  const mainFleet = d ? d.fleet : fleet
  const mainPlant = d ? d.plant : plant
  const moves = data ? transferSummary(truckDays(data), mainFleet) : null
  const stats: [string, string, number | null, string?][] = !d ? [] : [
    ["รายได้", `ทำได้ ${fmtNum(d.actual.rev)} / เป้า ${fmtNum(d.target.rev_round)}`, d.pct.rev_cum],
    ...(noQTruck(d) ? [] : [["Q", `ทำได้ ${fmtNum(d.actual.q, 1)} / เป้า ${fmtNum(d.target.q_round)}`, d.pct.q_cum] as [string, string, number | null]]),
    ["เที่ยว", `ทำได้ ${fmtNum(d.actual.trips)} / เป้า ${fmtNum(tripTarget(d))}`, tripPct(d)],
    ["วันทำงาน", fmtNum(d.days.work, d.days.work % 1 ? 1 : 0), null, `เสีย ${fmtNum(d.days.lost, d.days.lost % 1 ? 1 : 0)} วัน`],
  ]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={`ตั๋วและวันทำงาน ${label}`}
        className="flex max-h-[88vh] w-full max-w-[960px] flex-col overflow-hidden rounded-[14px] border border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink) shadow-[0_12px_32px_rgba(15,23,42,0.14)]">
        <div className="flex items-start gap-3 border-b border-(--dash-ring) px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[16px] font-semibold">{label}</span>
              {plate !== label && <span className="text-[12px] text-(--dash-mut)">{plate}</span>}
              <span className="text-[12px] text-(--dash-mut)">{mainFleet ?? "ไม่มีฟลีท"}{mainPlant ? ` · ${mainPlant}` : ""}{owner ? ` · ${owner}` : ""}</span>
            </div>
            <div className="text-[12px] text-(--dash-mut)">{ddmm(from)}–{ddmm(to)}{d ? "" : " · ช่วงของรายการต้องทำ · ยอดเทียบเป้าดูในตารางรายคัน"}</div>
          </div>
          <button ref={closeBtn} type="button" aria-label="ปิด" onClick={onClose}
            className="ml-auto rounded-md p-1 text-(--dash-mut) hover:bg-(--dash-mid) hover:text-(--dash-ink-2)"><X className="size-4" /></button>
        </div>
        <div className={`grid grid-cols-2 gap-2 border-b border-(--dash-ring) px-5 py-3 ${!d ? "sm:grid-cols-4" : stats.length > 3 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
          {stats.map(([k, v, p, sub]) => (
            <div key={k} className="flex flex-col gap-1 rounded-lg border border-(--dash-ring) px-3 py-2">
              <div className="flex items-baseline justify-between gap-2 text-[12px] text-(--dash-mut)"><span>{k}</span>
                {sub ? <span>{sub}</span> : <span className={`font-semibold ${TONE_TXT[pctTone(p)]}`}>{pct(p)}</span>}</div>
              <div className="text-[14px] font-semibold">{v}</div>
              {!sub && <span className="block h-1 rounded-full bg-(--dash-mid)"><span className="block h-1 rounded-full" style={{ width: `${Math.min(1, p ?? 0) * 100}%`, background: TONE_HEX[pctTone(p)] }} /></span>}
            </div>
          ))}
          <div className="flex flex-col gap-1 rounded-lg border border-(--dash-ring) px-3 py-2"
            title="1 วันที่โอนย้าย = 1 ครั้ง · นับวันที่สถานะเป็นรถโอน (Aอ, Aอส) หรือวันที่ตั๋วทุกใบมาจากฟลีทหรือแพล้นท์อื่น">
            <div className="text-[12px] text-(--dash-mut)">โอนย้าย</div>
            <div className="text-[14px] font-semibold">{moves ? `${fmtNum(moves.times)} ครั้ง` : err ? "—" : "…"}</div>
            {moves && moves.to.length > 0 && <div className="truncate text-[11.5px] text-(--dash-mut)" title={moves.to.join(", ")}>ไป {moves.to.join(", ")}</div>}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <TruckDetailPanel data={data} err={err} from={from} to={to} mainFleet={mainFleet} />
        </div>
      </div>
    </div>
  )
}

function TruckDetailPanel({ data, err, from, to, mainFleet }: { data: TruckDetail | null; err: string | null; from: string; to: string; mainFleet?: string | null }) {
  if (err) return <div className="px-3 py-3 text-[12px] text-(--dash-down)">{err}</div>
  if (!data) return <div className="px-3 py-3 text-[12px] text-(--dash-mut)">กำลังโหลดตั๋วและวันทำงาน…</div>
  const days = truckDays(data)
  if (!days.length) return <div className="px-3 py-3 text-[12px] text-(--dash-mut)">ไม่มีข้อมูลรายวันของคันนี้ในช่วง {ddmm(from)}–{ddmm(to)}</div>
  const gpm = days.some((d) => d.src === "gpm")
  const lines = data.tickets.length
  const moved = days.map((d) => transferOf(d, mainFleet))
  return (
    <div className="px-3 py-2">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3 text-[12px] text-(--dash-mut)">
        <span>{fmtNum(days.length)} วัน · ตั๋ว {fmtNum(lines)} ใบ</span>
        {gpm && <span title="เดือนที่มี GPM ใช้ยอดเดือนจาก GPM แล้วกระจายลงวันตามสัดส่วนตั๋ว">รายได้ / คิว / เที่ยวต่อวัน = GPM กระจายตามตั๋ว · ค่าจัดส่งในตั๋ว = ATMS</span>}
      </div>
      <div className="rounded-lg border border-(--dash-ring)">
        {/* phones: ปลายทาง drops out and the columns size to their text, so numbers don't run into each other; LDT stays (user 13/12/69) */}
        <table className="w-full border-collapse text-[12px] sm:table-fixed" style={{ fontVariantNumeric: "tabular-nums" }}>
          <thead className="sticky top-0 bg-(--dash-surface) text-[11px] text-(--dash-mut)">
            <tr>
              <th className="w-[7%] px-2 py-1 text-left font-normal">วันที่</th>
              <th className="w-[21%] px-2 py-1 text-left font-normal">สถานะ</th>
              <th className="w-[24%] px-2 py-1 text-left font-normal">แพล้นท์ / บริการ</th>
              <th className="w-[14%] px-2 py-1 text-left font-normal">LDT</th>
              <th className="hidden px-2 py-1 text-left font-normal sm:table-cell">ปลายทาง</th>
              <th className={`${td} w-[6%] font-normal`}>เที่ยว</th>
              <th className={`${td} w-[6%] font-normal`}>Q</th>
              <th className={`${td} w-[9%] font-normal`}>รายได้ ฿</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => (
              <DayRows key={d.date} d={d} moved={moved[i]} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function DayRows({ d, moved }: { d: ReturnType<typeof truckDays>[number]; moved: string | null }) {
  return (
    <>
      <tr className="border-t border-(--dash-ring) bg-(--dash-surface)">
        <td className="whitespace-nowrap px-2 py-1 font-medium">{ddmm(d.date)}</td>
        <td className="px-2 py-1">
          <span className="mr-1.5 inline-block size-2 rounded-sm align-middle" style={{ background: STATUS_HEX[TYPE_CODE[d.day_type] ?? "N"] }} />{DAY_TYPE_LABEL[d.day_type]}
          {d.work_frac > 0 && d.work_frac < 1 ? <span className="ml-1 text-(--dash-mut)">({d.work_frac} วัน)</span> : null}
          {moved != null && (
            <span className="ml-1.5 rounded bg-(--dash-mid) px-1.5 py-px text-[11px] font-medium text-(--dash-ink-2)"
              title={moved ? `วันนี้วิ่งให้ ${moved} (ไม่ใช่ฟลีท/แพล้นท์ประจำ) · ยังนับเป็นวันทำงาน` : "สถานะ ATMS เป็นรถโอน · ยังนับเป็นวันทำงาน"}>
              โอนย้าย{moved ? ` → ${moved}` : ""}
            </span>
          )}
          {d.status ? <span className="block pl-3.5 text-[11px] text-(--dash-mut)"><b className="font-semibold text-(--dash-ink-2)">{d.status}</b> {statusName(d.status) ?? "ไม่มีในตารางรหัส"}</span> : null}
        </td>
        <td className="max-w-[110px] truncate px-2 py-1 text-(--dash-ink-2) sm:max-w-none">{d.plant}</td>
        {/* every day with trips must show its LDT (user 13/12/69); say so when the lines are missing, never leave it blank */}
        <td colSpan={2} className="hidden whitespace-nowrap px-2 py-1 text-[11px] text-(--dash-warn) sm:table-cell">{d.trips > 0 && !d.lines.length ? "ไม่พบ LDT ของวันนี้" : null}</td>
        <td className="px-2 py-1 text-[11px] text-(--dash-warn) sm:hidden">{d.trips > 0 && !d.lines.length ? "ไม่พบ LDT ของวันนี้" : null}</td>
        <td className={td}>{d.trips ? fmtNum(d.trips) : ""}</td>
        <td className={td}>{d.q ? fmtNum(d.q, 1) : ""}</td>
        <td className={td}>{d.rev ? fmtNum(d.rev) : ""}{d.unpriced_trips ? <span className="ml-0.5 text-(--dash-warn)" title={`รอคิดราคา ${d.unpriced_trips} เที่ยว`}>*</span> : null}</td>
      </tr>
      {d.lines.map((t, i) => (
        <tr key={i} className="bg-(--dash-surface)/60 text-(--dash-mut)">
          <td />
          <td className="whitespace-nowrap px-2 py-0.5 pl-4 text-[11px]">{KIND[t.kind]}</td>
          <td className="max-w-[110px] truncate px-2 py-0.5 text-[11px] sm:max-w-none" title={`${t.service} · ${t.plant ?? ""}`}>{t.plant ?? "—"} · {t.service}</td>
          <td className="whitespace-nowrap px-2 py-0.5 text-[11px]">{t.ldt ?? "—"}</td>
          <td className="hidden truncate px-2 py-0.5 text-[11px] sm:table-cell" title={[t.shipto, t.province].filter(Boolean).join(" · ")}>{[t.shipto, t.province].filter(Boolean).join(" · ") || "—"}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.trip ? 1 : ""}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.q ? fmtNum(t.q, 1) : t.weight && t.kind === "trip" ? <span title="ไม่นับ Q (โม่เล็ก / UMO / เกิน 12)">({fmtNum(t.weight, 1)})</span> : ""}</td>
          <td className={`${td} py-0.5 text-[11px]`}>{t.amount ? fmtNum(t.amount) : t.kind === "trip" ? <span className="text-(--dash-warn)">รอคิดราคา</span> : "0"}</td>
        </tr>
      ))}
    </>
  )
}
