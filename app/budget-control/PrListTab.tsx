"use client"

import { useMemo, useState } from "react"
import { Search } from "lucide-react"

// รายการ PR (user 3/12/69, everyone with page access): the PRs behind PR รออนุมัติ and PR อนุมัติ. The ค้าง column adds
// up to the PR อนุมัติ column of งบคงเหลือ (the job checks it every run). A closed month shows only what was still open
// at month end, i.e. what carries into the next month.
type Category = "ซ่อม" | "PM" | "ยาง"
export type PendingPr = { code: string; date: string; plate: string; group: string; category: Category; total: number; levels_done: number; requester: string; note: string }
export type ApprovedPr = { code: string; date: string; plate: string; group: string; category: Category; total: number; received: number; open: number; status: string; carry: boolean; po: string; requester: string; note: string }

const CAT_LABEL: Record<Category, string> = { ซ่อม: "ซ่อม/อะไหล่", PM: "PM", ยาง: "ยาง" }
const fmt = (n: number) => Math.round(n).toLocaleString("en-US")
const ddmm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—")
const TH = "px-3 py-2.5 text-left font-semibold"
const THR = "px-3 py-2.5 text-right font-semibold"
const TD = "px-3 py-2 text-left"
const TDR = "px-3 py-2 text-right"
const STATUS_TONE: Record<string, string> = {
  "ไม่มี PO": "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  ยังไม่รับ: "bg-gray-100 text-gray-700 ring-gray-200 dark:bg-white/5 dark:text-gray-300 dark:ring-white/10",
  รับบางส่วน: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:ring-emerald-800/50",
  รับครบ: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:ring-emerald-800/50",
}

const PAGE = 25
/** ก่อนหน้า / ถัดไป under a long table; hidden when everything fits on one page. */
function Pager({ page, total, onPage, label }: { page: number; total: number; onPage: (p: number) => void; label: string }) {
  const pages = Math.ceil(total / PAGE)
  if (pages <= 1) return null
  const btn = "min-h-[32px] rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-300 dark:border-white/10 dark:bg-[#0d0f18] dark:text-gray-300 dark:hover:bg-white/5 dark:disabled:text-gray-600"
  return (
    <nav aria-label={`หน้า ${label}`} className="flex flex-wrap items-center justify-end gap-2 text-[13px] text-gray-600 dark:text-gray-400">
      <span>แสดง {page * PAGE + 1}–{Math.min((page + 1) * PAGE, total)} จาก {total}</span>
      <button type="button" className={btn} disabled={page === 0} onClick={() => onPage(page - 1)}>ก่อนหน้า</button>
      <button type="button" className={btn} disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>ถัดไป</button>
    </nav>
  )
}
const slicePage = <T,>(xs: T[], page: number) => xs.slice(page * PAGE, (page + 1) * PAGE)

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
      {options.map(([k, text]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={`min-h-[30px] rounded-lg px-3 text-[13px] ${value === k ? "bg-white font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-[#14161f] dark:text-emerald-300 dark:ring-emerald-800/50" : "text-gray-600 dark:text-gray-400"}`}>{text}</button>
      ))}
    </div>
  )
}

export default function PrListTab({ pending, approved, groupLabel, next }: {
  pending: PendingPr[] | undefined; approved: ApprovedPr[] | undefined; groupLabel: (g: string) => string; next: string | null
}) {
  const [q, setQ] = useState("")
  const [group, setGroup] = useState("all")
  const [status, setStatus] = useState("all")
  const [pendPage, setPendPage] = useState(0)
  const [apprPage, setApprPage] = useState(0)
  const groups = useMemo(() => [...new Set([...(pending ?? []), ...(approved ?? [])].map((p) => p.group))].sort(), [pending, approved])
  const hit = (p: { code: string; plate: string | null; requester: string | null; note: string | null; group: string }) => {
    const s = q.trim().toLowerCase()
    return (group === "all" || p.group === group) && (!s || [p.code, p.plate, p.requester, p.note].some((x) => (x ?? "").toLowerCase().includes(s)))
  }
  const pend = (pending ?? []).filter(hit).sort((a, b) => b.total - a.total)
  const appr = (approved ?? []).filter(hit).filter((p) => status === "all" || (status === "carry" ? p.carry : p.status === status))
  // a filter change goes back to page 1; clamp if the list got shorter after a reload
  const pp = Math.min(pendPage, Math.max(Math.ceil(pend.length / PAGE) - 1, 0))
  const ap = Math.min(apprPage, Math.max(Math.ceil(appr.length / PAGE) - 1, 0))
  const reset = () => { setPendPage(0); setApprPage(0) }

  if (!approved) {
    return <p className="rounded-xl border border-gray-200 bg-white p-4 text-[14px] text-gray-700 dark:border-white/8 dark:bg-[#0d0f18] dark:text-gray-300">รายการ PR ยังไม่พร้อม รอรอบคำนวณถัดไป (ทุกชั่วโมง 07:25–20:25)</p>
  }
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative">
          <span className="sr-only">ค้นหา</span>
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); reset() }} placeholder="เลข PR · ทะเบียน · ผู้ขอ"
            className="h-[38px] w-[240px] rounded-xl border border-gray-200 bg-white pl-8 pr-3 text-[13px] dark:border-white/10 dark:bg-[#0d0f18]" />
        </label>
        {groups.length > 1 && <Chips label="กลุ่ม" value={group} onChange={(g) => { setGroup(g); reset() }} options={[["all", "ทุกกลุ่ม"], ...groups.map((g) => [g, groupLabel(g)] as [string, string])]} />}
      </div>

      {!next && (
        <section aria-label="PR รออนุมัติ" className="grid gap-2">
          <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">
            PR รออนุมัติ <span className="font-normal text-gray-500 dark:text-gray-400">· {pend.length} ใบ · {fmt(pend.reduce((s, p) => s + p.total, 0))}</span>
          </h2>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
            <table className="w-full min-w-[1000px] border-collapse text-[14px] tabular-nums">
              <thead>
                <tr className="bg-gray-50 text-[12px] text-gray-600 dark:bg-white/3 dark:text-gray-400">
                  <th scope="col" className={TH}>เลข PR</th><th scope="col" className={TH}>วันที่</th><th scope="col" className={TH}>ทะเบียน</th>
                  <th scope="col" className={TH}>กลุ่ม</th><th scope="col" className={TH}>ประเภท</th><th scope="col" className={THR}>ยอด</th>
                  <th scope="col" className={TH}>สถานะ</th><th scope="col" className={TH}>ผู้ขอ</th><th scope="col" className={TH}>หมายเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {slicePage(pend, pp).map((p) => (
                  <tr key={p.code} className="border-t border-gray-100 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                    <th scope="row" className={`${TD} font-medium`}>{p.code}</th>
                    <td className={TD}>{ddmm(p.date)}</td><td className={TD}>{p.plate || "—"}</td><td className={TD}>{groupLabel(p.group)}</td>
                    <td className={TD}>{CAT_LABEL[p.category] ?? p.category}</td>
                    <td className={`${TDR} font-semibold text-amber-700 dark:text-amber-400`}>{fmt(p.total)}</td>
                    <td className={TD}>
                      <span className="whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-[12px] text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50">
                        {p.levels_done ? `ผ่าน ${p.levels_done} ขั้น · รอขั้น ${p.levels_done + 1}` : "รอขั้น 1"}
                      </span>
                    </td>
                    <td className={TD}>{p.requester || "—"}</td>
                    <td className={`${TD} max-w-[320px] truncate text-gray-600 dark:text-gray-400`} title={p.note ?? undefined}>{p.note || "—"}</td>
                  </tr>
                ))}
                {!pend.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">ไม่มี PR รออนุมัติ</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={pp} total={pend.length} onPage={setPendPage} label="PR รออนุมัติ" />
        </section>
      )}

      <section aria-label="PR อนุมัติ" className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">
            {next ? `PR ที่ยังค้างตอนสิ้นเดือน ยกไป ${next}` : "PR อนุมัติ ที่ยังรับของไม่ครบ"}{" "}
            <span className="font-normal text-gray-500 dark:text-gray-400">· {appr.length} ใบ · ค้าง {fmt(appr.reduce((s, p) => s + p.open, 0))}</span>
          </h2>
          <Chips label="สถานะ" value={status} onChange={(v) => { setStatus(v); setApprPage(0) }}
            options={[["all", "ทั้งหมด"], ["ไม่มี PO", "ไม่มี PO"], ["ยังไม่รับ", "ยังไม่รับ"], ["รับบางส่วน", "รับบางส่วน"], ["carry", "ยกมาจากเดือนก่อน"]]} />
        </div>
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
          <table className="w-full min-w-[1100px] border-collapse text-[14px] tabular-nums">
            <thead>
              <tr className="bg-gray-50 text-[12px] text-gray-600 dark:bg-white/3 dark:text-gray-400">
                <th scope="col" className={TH}>เลข PR</th><th scope="col" className={TH}>วันที่</th><th scope="col" className={TH}>ทะเบียน</th>
                <th scope="col" className={TH}>กลุ่ม</th><th scope="col" className={TH}>ประเภท</th><th scope="col" className={THR}>ยอด PR</th>
                <th scope="col" className={THR}>รับแล้ว</th><th scope="col" className={`${THR} bg-emerald-50/60 dark:bg-emerald-950/20`}>ค้าง</th>
                <th scope="col" className={TH}>สถานะ</th><th scope="col" className={TH}>PO</th><th scope="col" className={TH}>ผู้ขอ</th>
              </tr>
            </thead>
            <tbody>
              {slicePage(appr, ap).map((p) => (
                <tr key={p.code} className="border-t border-gray-100 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <th scope="row" className={`${TD} font-medium`} title={p.note || undefined}>{p.code}</th>
                  <td className={TD}>{ddmm(p.date)}</td><td className={TD}>{p.plate || "—"}</td><td className={TD}>{groupLabel(p.group)}</td>
                  <td className={TD}>{CAT_LABEL[p.category] ?? p.category}</td>
                  <td className={TDR}>{fmt(p.total)}</td>
                  <td className={`${TDR} text-gray-600 dark:text-gray-400`}>{p.received ? fmt(p.received) : "—"}</td>
                  <td className={`${TDR} bg-emerald-50/50 font-semibold dark:bg-emerald-950/20`}>{fmt(p.open)}</td>
                  <td className={TD}>
                    <span className="inline-flex flex-wrap gap-1">
                      <span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] ring-1 ${STATUS_TONE[p.status] ?? STATUS_TONE["ยังไม่รับ"]}`}>{p.status}</span>
                      {p.carry && <span className="whitespace-nowrap rounded-md bg-gray-100 px-2 py-0.5 text-[12px] text-gray-600 ring-1 ring-gray-200 dark:bg-white/5 dark:text-gray-400 dark:ring-white/10">ยกมา</span>}
                    </span>
                  </td>
                  <td className={`${TD} text-gray-600 dark:text-gray-400`}>{p.po || "—"}</td>
                  <td className={TD}>{p.requester || "—"}</td>
                </tr>
              ))}
              {!appr.length && <tr><td colSpan={11} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">ไม่มีรายการ</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={ap} total={appr.length} onPage={setApprPage} label="PR อนุมัติ" />
      </section>
    </div>
  )
}
