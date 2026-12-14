"use client"

import { useMemo, useState } from "react"
import { Download, Search } from "lucide-react"
import { saveAs } from "file-saver"
import { plateRows } from "@/lib/vs-plates"

// ตาม VS → รายการเอกสาร (user 3/12/69: "แต่ละ VS ตรวจสอบข้อมูลตัวเองได้ทุกอย่าง"): every document behind the four money
// columns of the picked person or fleet, ซ่อม/อะไหล่ only like the table above. Each tab's total is the same number as
// the matching column of the row that was picked (the job checks the sums every run).
//   ตัดจ่ายแล้ว = WD lines · รับของแล้วรอเบิก = DD lines not yet issued · PR อนุมัติ = approved PRs still open (this
//   month + 3 months before) · PR รออนุมัติ = PRs not approved and not sent back.
export type WdLine = { date: string; wd: string; plate: string; group: string; fleet: string; category: string; purpose: string; sku: string; item: string; qty: number; cost: number }
export type DdLine = { group: string; fleet?: string; category: string; plate: string; dd: string; pr: string; received: string; item: string; qty: number; open_qty: number; open_amount: number }
export type ApprovedLine = { code: string; date: string; plate: string; group: string; fleet?: string; category: string; total: number; received: number; open: number; split?: Record<string, number>; status: string; carry: boolean; po: string; requester: string; note: string }
export type PendingLine = { code: string; date: string; plate: string; group: string; fleet?: string; category: string; total: number; split?: Record<string, number>; levels_done: number; requester: string; note: string }
export type VsLines = { wd?: WdLine[]; dd?: DdLine[]; approved?: ApprovedLine[]; pending?: PendingLine[] }

const CAT = "ซ่อม"
const COMPANY = new Set(["ML|บริษัท", "MS|บริษัท"])
const fmt = (n: number) => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toLocaleString("en-US")
const ddmm = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—")
const TH = "whitespace-nowrap px-3 py-2.5 text-left font-semibold"
const THR = "whitespace-nowrap px-3 py-2.5 text-right font-semibold"
const TD = "whitespace-nowrap px-3 py-2 text-left"
const TDW = "px-3 py-2 text-left" // wraps: item names, notes
const TDR = "px-3 py-2 text-right"
/** The ซ่อม part of a PR line: its split when the snapshot has one, else the whole line when its main category is ซ่อม. */
const repairOf = (x: { split?: Record<string, number>; category: string }, whole: number) => (x.split ? x.split[CAT] ?? 0 : x.category === CAT ? whole : 0)

type Tab = "wd" | "dd" | "pr" | "pend" | "plate"

export default function VsDocs({ title, fleets, lines, closed, month, truckNos }: { title: string; fleets: string[]; lines: VsLines; closed: boolean; month?: string; truckNos?: Record<string, string> }) {
  const [tab, setTab] = useState<Tab>("wd")
  const [q, setQ] = useState("")
  const mine = useMemo(() => {
    const set = new Set(fleets)
    const ours = (x: { group: string; fleet?: string }) => COMPANY.has(x.group) && !!x.fleet && set.has(x.fleet)
    return {
      wd: (lines.wd ?? []).filter((x) => ours(x) && x.category === CAT),
      dd: (lines.dd ?? []).filter((x) => ours(x) && x.category === CAT),
      pr: (lines.approved ?? []).filter(ours).map((x) => ({ ...x, mine: repairOf(x, x.open) })).filter((x) => x.mine > 0.5),
      pend: (lines.pending ?? []).filter(ours).map((x) => ({ ...x, mine: repairOf(x, x.total) })).filter((x) => x.mine > 0.5),
    }
  }, [fleets, lines])
  // รายทะเบียน (user 13/12/69): the same lines summed per truck; a click on a truck searches its plate in the document tabs
  const allPlates = useMemo(() => plateRows({
    wd: mine.wd.map((x) => ({ plate: x.plate, fleet: x.fleet, amount: x.cost, doc: x.wd })),
    dd: mine.dd.map((x) => ({ plate: x.plate, fleet: x.fleet, amount: x.open_amount, doc: x.dd })),
    pr: mine.pr.map((x) => ({ plate: x.plate, fleet: x.fleet, amount: x.mine, doc: x.code })),
    pend: closed ? [] : mine.pend.map((x) => ({ plate: x.plate, fleet: x.fleet, amount: x.mine, doc: x.code })),
  }, truckNos), [mine, closed, truckNos])
  const noOf = (plate: string) => truckNos?.[(plate ?? "").replace(/\s/gu, "")] ?? ""
  const noCell = (plate: string) => <td className={`${TD} font-semibold`}>{noOf(plate) || <span className="font-normal text-gray-400">—</span>}</td>
  const s = q.trim().toLowerCase()
  const has = (...xs: (string | undefined)[]) => !s || xs.some((x) => (x ?? "").toLowerCase().includes(s))
  const wd = mine.wd.filter((x) => has(x.wd, x.plate, noOf(x.plate), x.item, x.sku, x.purpose))
  const dd = [...mine.dd].sort((a, b) => b.open_amount - a.open_amount).filter((x) => has(x.dd, x.pr, x.plate, noOf(x.plate), x.item))
  const pr = [...mine.pr].sort((a, b) => b.mine - a.mine).filter((x) => has(x.code, x.plate, noOf(x.plate), x.po, x.requester, x.note))
  const pend = [...mine.pend].sort((a, b) => b.mine - a.mine).filter((x) => has(x.code, x.plate, noOf(x.plate), x.requester, x.note))
  const plates = allPlates.filter((x) => has(x.plate, x.no, x.fleet))
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0)
  const tabs: [Tab, string, number, number][] = [
    ["wd", "ตัดจ่ายแล้ว (WD)", mine.wd.length, sum(mine.wd, (x) => x.cost)],
    ["dd", closed ? "รอเบิก (ยกไป)" : "รับของแล้วรอเบิก (DD)", mine.dd.length, sum(mine.dd, (x) => x.open_amount)],
    ["pr", closed ? "PR อนุมัติ (ยกไป)" : "PR อนุมัติ", mine.pr.length, sum(mine.pr, (x) => x.mine)],
    ...(closed ? [] : [["pend", "PR รออนุมัติ", mine.pend.length, sum(mine.pend, (x) => x.mine)] as [Tab, string, number, number]]),
  ]
  // Excel (user 13/12/69): one file, one sheet per tab, the rows the search leaves on screen
  const r2 = (n: number) => Math.round(n * 100) / 100
  async function exportExcel() {
    const XLSX = await import("xlsx")
    const wb = XLSX.utils.book_new()
    const add = (name: string, rows: Record<string, string | number>[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name)
    add("รายทะเบียน", plates.map((x) => ({ เบอร์รถ: x.no, ทะเบียน: x.plate, ฟลีท: x.fleet, เอกสาร: x.docs, "ตัดจ่ายแล้ว (WD)": r2(x.wd), "รอเบิก (DD)": r2(x.dd), "PR อนุมัติ": r2(x.pr), ...(closed ? {} : { "PR รออนุมัติ": r2(x.pend) }), รวมใช้: r2(x.used) })))
    add("WD", wd.map((x) => ({ วันที่: x.date, WD: x.wd, เบอร์รถ: noOf(x.plate), ทะเบียน: x.plate, ฟลีท: x.fleet, รหัสอะไหล่: x.sku, อะไหล่: x.item, จุดประสงค์: x.purpose, จำนวน: x.qty, มูลค่า: r2(x.cost) })))
    add("รอเบิก DD", dd.map((x) => ({ รับเข้า: x.received, DD: x.dd, PR: x.pr, เบอร์รถ: noOf(x.plate), ทะเบียน: x.plate, ฟลีท: x.fleet ?? "", อะไหล่: x.item, รับ: x.qty, ยังไม่เบิก: x.open_qty, มูลค่ารอเบิก: r2(x.open_amount) })))
    add("PR อนุมัติ", pr.map((x) => ({ วันที่: x.date, PR: x.code, เบอร์รถ: noOf(x.plate), ทะเบียน: x.plate, ฟลีท: x.fleet ?? "", ยกมา: x.carry ? "ยกมา" : "", สถานะรับของ: x.status, PO: x.po, ผู้ขอ: x.requester, หมายเหตุ: x.note, "ยอด PR": r2(x.total), รับแล้ว: r2(x.received), "ค้าง (ซ่อม)": r2(x.mine) })))
    if (!closed) add("PR รออนุมัติ", pend.map((x) => ({ วันที่: x.date, PR: x.code, เบอร์รถ: noOf(x.plate), ทะเบียน: x.plate, ฟลีท: x.fleet ?? "", "อนุมัติแล้ว (ระดับ)": x.levels_done, ผู้ขอ: x.requester, หมายเหตุ: x.note, "ยอด (ซ่อม)": r2(x.mine) })))
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    const name = ["รายการเอกสาร", title.replace(/[\\/:*?"<>|]/g, " ").trim(), month, s && "ตามคำค้น"].filter(Boolean).join("_")
    saveAs(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`)
  }
  const shownSum = tab === "plate" ? sum(plates, (x) => x.used) : tab === "wd" ? sum(wd, (x) => x.cost) : tab === "dd" ? sum(dd, (x) => x.open_amount) : tab === "pr" ? sum(pr, (x) => x.mine) : sum(pend, (x) => x.mine)
  const shownN = tab === "plate" ? plates.length : tab === "wd" ? wd.length : tab === "dd" ? dd.length : tab === "pr" ? pr.length : pend.length

  return (
    <section aria-label={`รายการเอกสาร ${title}`} className="rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-3.5 py-3 dark:border-white/5">
        <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">รายการเอกสาร · {title}</h2>
        <span className="text-[12px] text-gray-500 dark:text-gray-400">{fleets.join(", ") || "—"} · ซ่อม/อะไหล่</span>
        <div className="flex-1" />
        <label className="relative">
          <span className="sr-only">ค้นหาเลขเอกสาร ทะเบียน หรือชื่ออะไหล่</span>
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="เลขเอกสาร ทะเบียน เบอร์รถ อะไหล่"
            className="min-h-[36px] w-64 rounded-lg border border-gray-200 bg-white pl-8 pr-3 text-[13px] dark:border-white/10 dark:bg-[#14161f]" />
        </label>
        <button type="button" onClick={exportExcel} disabled={!mine.wd.length && !mine.dd.length && !mine.pr.length && !mine.pend.length}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-white/10 dark:bg-[#14161f] dark:text-gray-200 dark:hover:bg-white/5">
          <Download size={14} aria-hidden="true" /> ส่งออก Excel
        </button>
      </div>
      <div role="tablist" aria-label="คอลัมน์" className="flex flex-wrap gap-1 px-3.5 pt-3">
        {tabs.map(([k, label, n, total]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`flex min-h-[52px] flex-col items-start rounded-lg px-3.5 py-1.5 text-left ring-1 ${tab === k ? "bg-emerald-50 ring-emerald-300 dark:bg-emerald-950/30 dark:ring-emerald-800/60" : "ring-gray-200 hover:bg-gray-50 dark:ring-white/10 dark:hover:bg-white/5"}`}>
            <span className={`text-[12px] ${tab === k ? "font-semibold text-emerald-800 dark:text-emerald-300" : "text-gray-600 dark:text-gray-400"}`}>{label} · {n} ใบ</span>
            <span className={`text-[16px] font-semibold ${k === "pend" ? "text-amber-700 dark:text-amber-400" : "text-gray-900 dark:text-white"}`}>{fmt(total)}</span>
          </button>
        ))}
        <button type="button" role="tab" aria-selected={tab === "plate"} onClick={() => setTab("plate")}
          className={`ml-auto flex min-h-[52px] flex-col items-start rounded-lg px-3.5 py-1.5 text-left ring-1 ${tab === "plate" ? "bg-emerald-50 ring-emerald-300 dark:bg-emerald-950/30 dark:ring-emerald-800/60" : "ring-gray-200 hover:bg-gray-50 dark:ring-white/10 dark:hover:bg-white/5"}`}>
          <span className={`text-[12px] ${tab === "plate" ? "font-semibold text-emerald-800 dark:text-emerald-300" : "text-gray-600 dark:text-gray-400"}`}>รายทะเบียน · {allPlates.length} คัน</span>
          <span className="text-[16px] font-semibold text-gray-900 dark:text-white">{fmt(sum(allPlates, (x) => x.used))}</span>
        </button>
      </div>
      <div className="mt-3 max-h-[560px] overflow-auto">
        <table className="w-full min-w-[960px] border-collapse text-[13px]">
          {tab === "plate" && (
            <>
              <thead className="sticky top-0 bg-gray-50 text-[12px] text-gray-600 dark:bg-[#14161f] dark:text-gray-400">
                <tr><th className={TH}>เบอร์รถ</th><th className={TH}>ทะเบียน</th><th className={TH}>ฟลีท</th><th className={THR}>เอกสาร</th><th className={THR}>ตัดจ่ายแล้ว (WD)</th><th className={THR}>{closed ? "รอเบิก (ยกไป)" : "รอเบิก (DD)"}</th><th className={THR}>{closed ? "PR อนุมัติ (ยกไป)" : "PR อนุมัติ"}</th>{!closed && <th className={THR}>PR รออนุมัติ</th>}<th className={THR}>รวมใช้</th></tr>
              </thead>
              <tbody>
                {plates.map((x) => (
                  <tr key={x.plate} className="border-t border-gray-100 dark:border-white/5">
                    <td className={`${TD} font-semibold`}>{x.no || <span className="font-normal text-gray-400">—</span>}</td>
                    <td className={`${TD} font-medium`}>
                      <button type="button" onClick={() => { setQ(x.plate); setTab("wd") }} title="ดูเอกสารของคันนี้" className="rounded text-emerald-800 underline decoration-emerald-300 underline-offset-2 hover:decoration-emerald-600 dark:text-emerald-300">{x.plate}</button>
                    </td>
                    <td className={TD}>{x.fleet}</td><td className={`${TDR} text-gray-600 dark:text-gray-400`}>{x.docs}</td>
                    <td className={TDR}>{x.wd ? fmt(x.wd) : "—"}</td><td className={TDR}>{x.dd ? fmt(x.dd) : "—"}</td><td className={TDR}>{x.pr ? fmt(x.pr) : "—"}</td>
                    {!closed && <td className={`${TDR} text-amber-700 dark:text-amber-400`}>{x.pend ? fmt(x.pend) : "—"}</td>}
                    <td className={`${TDR} font-semibold`}>{fmt(x.used)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "wd" && (
            <>
              <thead className="sticky top-0 bg-gray-50 text-[12px] text-gray-600 dark:bg-[#14161f] dark:text-gray-400">
                <tr><th className={TH}>วันที่</th><th className={TH}>WD</th><th className={TH}>เบอร์รถ</th><th className={TH}>ทะเบียน</th><th className={TH}>ฟลีท</th><th className={TH}>อะไหล่</th><th className={TH}>จุดประสงค์</th><th className={THR}>จำนวน</th><th className={THR}>มูลค่า</th></tr>
              </thead>
              <tbody>
                {wd.map((x, i) => (
                  <tr key={`${x.wd}|${x.sku}|${i}`} className="border-t border-gray-100 dark:border-white/5">
                    <td className={TD}>{ddmm(x.date)}</td><td className={`${TD} font-medium`}>{x.wd}</td>{noCell(x.plate)}<td className={TD}>{x.plate}</td><td className={TD}>{x.fleet}</td>
                    <td className={TDW}><span className="text-gray-500">{x.sku}</span> {x.item}</td><td className={`${TD} text-gray-600 dark:text-gray-400`}>{x.purpose}</td>
                    <td className={TDR}>{x.qty}</td><td className={TDR}>{fmt(x.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "dd" && (
            <>
              <thead className="sticky top-0 bg-gray-50 text-[12px] text-gray-600 dark:bg-[#14161f] dark:text-gray-400">
                <tr><th className={TH}>รับเข้า</th><th className={TH}>DD</th><th className={TH}>PR</th><th className={TH}>เบอร์รถ</th><th className={TH}>ทะเบียน</th><th className={TH}>ฟลีท</th><th className={TH}>อะไหล่</th><th className={THR}>รับ</th><th className={THR}>ยังไม่เบิก</th><th className={THR}>มูลค่ารอเบิก</th></tr>
              </thead>
              <tbody>
                {dd.map((x, i) => (
                  <tr key={`${x.dd}|${i}`} className="border-t border-gray-100 dark:border-white/5">
                    <td className={TD}>{ddmm(x.received)}</td><td className={`${TD} font-medium`}>{x.dd}</td><td className={TD}>{x.pr}</td>{noCell(x.plate)}<td className={TD}>{x.plate}</td><td className={TD}>{x.fleet}</td>
                    <td className={TDW}>{x.item}</td><td className={TDR}>{x.qty}</td><td className={TDR}>{x.open_qty}</td><td className={TDR}>{fmt(x.open_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "pr" && (
            <>
              <thead className="sticky top-0 bg-gray-50 text-[12px] text-gray-600 dark:bg-[#14161f] dark:text-gray-400">
                <tr><th className={TH}>วันที่</th><th className={TH}>PR</th><th className={TH}>เบอร์รถ</th><th className={TH}>ทะเบียน</th><th className={TH}>ฟลีท</th><th className={TH}>สถานะรับของ</th><th className={TH}>PO</th><th className={THR}>ยอด PR</th><th className={THR}>รับแล้ว</th><th className={THR}>ค้าง (ซ่อม)</th></tr>
              </thead>
              <tbody>
                {pr.map((x) => (
                  <tr key={x.code} className="border-t border-gray-100 dark:border-white/5" title={x.note}>
                    <td className={TD}>{ddmm(x.date)}{x.carry && <span className="ml-1.5 rounded bg-gray-100 px-1 text-[11px] text-gray-600 dark:bg-white/5 dark:text-gray-400">ยกมา</span>}</td>
                    <td className={`${TD} font-medium`}>{x.code}</td>{noCell(x.plate)}<td className={TD}>{x.plate}</td><td className={TD}>{x.fleet}</td><td className={TD}>{x.status}</td>
                    <td className={`${TD} text-gray-600 dark:text-gray-400`}>{x.po || "—"}</td><td className={TDR}>{fmt(x.total)}</td><td className={TDR}>{fmt(x.received)}</td><td className={TDR}>{fmt(x.mine)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "pend" && (
            <>
              <thead className="sticky top-0 bg-gray-50 text-[12px] text-gray-600 dark:bg-[#14161f] dark:text-gray-400">
                <tr><th className={TH}>วันที่</th><th className={TH}>PR</th><th className={TH}>เบอร์รถ</th><th className={TH}>ทะเบียน</th><th className={TH}>ฟลีท</th><th className={TH}>อนุมัติแล้ว</th><th className={TH}>ผู้ขอ</th><th className={TH}>หมายเหตุ</th><th className={THR}>ยอด (ซ่อม)</th></tr>
              </thead>
              <tbody>
                {pend.map((x) => (
                  <tr key={x.code} className="border-t border-gray-100 dark:border-white/5">
                    <td className={TD}>{ddmm(x.date)}</td><td className={`${TD} font-medium`}>{x.code}</td>{noCell(x.plate)}<td className={TD}>{x.plate}</td><td className={TD}>{x.fleet}</td>
                    <td className={TD}>{x.levels_done} ระดับ</td><td className={TD}>{x.requester}</td><td className={`${TD} max-w-[320px] truncate text-gray-600 dark:text-gray-400`} title={x.note}>{x.note}</td><td className={TDR}>{fmt(x.mine)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-emerald-50/60 font-semibold dark:border-white/10 dark:bg-emerald-950/20">
              <td className={TD} colSpan={2}>รวม {shownN} {tab === "plate" ? "คัน" : "รายการ"}{s && " (ตามคำค้น)"}</td>
              {tab === "plate" ? (
                <>
                  <td colSpan={2} /><td className={TDR}>{fmt(sum(plates, (x) => x.wd))}</td><td className={TDR}>{fmt(sum(plates, (x) => x.dd))}</td><td className={TDR}>{fmt(sum(plates, (x) => x.pr))}</td>
                  {!closed && <td className={`${TDR} text-amber-700 dark:text-amber-400`}>{fmt(sum(plates, (x) => x.pend))}</td>}
                </>
              ) : <td colSpan={tab === "pend" || tab === "wd" ? 6 : 7} />}
              <td className={TDR}>{fmt(shownSum)}</td>
            </tr>
          </tfoot>
        </table>
        {shownN === 0 && <p className="px-3.5 py-6 text-center text-[13px] text-gray-500 dark:text-gray-400">{s ? "ไม่พบรายการที่ค้นหา" : "ไม่มีรายการ"}</p>}
      </div>
    </section>
  )
}
