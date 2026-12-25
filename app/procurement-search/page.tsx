"use client"

import React, { useState, useCallback, useEffect, useRef, useContext, createContext, Suspense } from "react"
import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { Search, ChevronRight, Package, FileText, ShoppingCart, Truck, ArrowLeftRight, Loader2, AlertCircle, RotateCw, SearchX } from "lucide-react"

// ── Types ─────────────────────────────────────────────────────────────────────

type DD = Record<string, unknown>
type Item = Record<string, unknown>
type MR = Record<string, unknown>

type SearchResult = {
  query: string
  type: "WD" | "DD" | "MR" | "PO" | "PR" | "unknown"
  // DD search
  dd?: DD | null
  dd_items?: Item[]
  mr?: MR | null
  mr_parts?: Item[]
  related_wds?: string[]
  // WD search
  dds?: DD[]
  // MR search
  wds?: string[]
  // PO search
  po?: DD | null
  po_code?: string
  // PR search
  pr_code?: string
  pos?: DD[]
  note?: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  MR: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-700",
  WD: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-700",
  DD: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-green-200 dark:border-green-700",
  PO: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-700",
  PR: "bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-300 border-pink-200 dark:border-pink-700",
}

const TYPE_ICONS: Record<string, React.ReactNode> = {
  MR: <Truck className="w-4 h-4" />,
  WD: <ArrowLeftRight className="w-4 h-4" />,
  DD: <Package className="w-4 h-4" />,
  PO: <ShoppingCart className="w-4 h-4" />,
  PR: <FileText className="w-4 h-4" />,
}

const TYPE_LABELS: Record<string, string> = {
  MR: "ใบแจ้งซ่อม",
  WD: "ใบเบิก",
  DD: "ใบรับสินค้า",
  PO: "ใบสั่งซื้อ",
  PR: "ใบขอสั่งซื้อ",
}

type DocType = SearchResult["type"]

// รหัสเอกสาร ATMS: รหัสสาขา + ชนิด + ตัวเลข เช่น SBMR26060269 (สาขาขึ้นต้นด้วยตัวอักษร ยาวได้ถึง 5 ตัว)
const CODE_RE = /^[A-Z][A-Z0-9]{0,4}?(MR|WD|DD|PO|PR)\d{4,}[A-Z0-9-]*$/

function detectType(code: string): DocType {
  const m = CODE_RE.exec(code)
  return m ? (m[1] as DocType) : "unknown"
}

// ช่องแรกที่มีค่า — รองรับทั้งชื่อฟิลด์อังกฤษและหัวคอลัมน์ไทยของ ATMS
function pick(o: Record<string, unknown> | null | undefined, ...keys: string[]): string {
  for (const k of keys) {
    const v = o?.[k]
    if (v != null && v !== "") return String(v)
  }
  return ""
}

function toNum(v: unknown): number | null {
  if (v == null || v === "") return null
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim())
  return Number.isFinite(n) ? n : null
}

// เงิน: ทศนิยม 2 ตำแหน่ง · 0 แสดงเป็น 0.00 ไม่ใช่ช่องว่าง
function fmtMoney(v: unknown, empty = ""): string {
  const n = toNum(v)
  if (n == null) return v == null || v === "" ? empty : String(v)
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtQty(v: unknown): string {
  const n = toNum(v)
  if (n == null) return v == null ? "" : String(v)
  return n.toLocaleString("th-TH", { maximumFractionDigits: 2 })
}

// รหัสที่กำลังเปิดอยู่ — การ์ดของใบนี้ไม่ต้องมีปุ่ม "เปิดใบนี้"
const CurrentQuery = createContext("")

function CodeBadge({ code, type, onClick }: { code: string; type: string; onClick?: (c: string) => void }) {
  const cls = TYPE_COLORS[type] || "bg-gray-100 text-gray-700 border-gray-200"
  return (
    <button
      type="button"
      onClick={() => onClick?.(code)}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-sm font-mono font-medium transition-opacity hover:opacity-80 ${cls}`}
    >
      {TYPE_ICONS[type]}
      {code}
    </button>
  )
}

function NodeCard({ type, code, children, onSearch }: { type: string; code: string; children?: React.ReactNode; onSearch: (c: string) => void }) {
  const cls = TYPE_COLORS[type] || ""
  const current = useContext(CurrentQuery)
  return (
    <div className={`rounded-xl border p-4 ${cls.includes("purple") ? "border-purple-200 dark:border-purple-700 bg-purple-50 dark:bg-purple-900/20" : cls.includes("blue") ? "border-blue-200 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20" : cls.includes("green") ? "border-green-200 dark:border-green-700 bg-green-50 dark:bg-green-900/20" : cls.includes("amber") ? "border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20" : "border-pink-200 dark:border-pink-700 bg-pink-50 dark:bg-pink-900/20"}`}>
      <div className="flex items-center gap-2 mb-2">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold uppercase ${TYPE_COLORS[type]}`}>
          {TYPE_ICONS[type]} {type}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">{TYPE_LABELS[type]}</span>
        {code && code !== current && (
          <button
            type="button"
            onClick={() => onSearch(code)}
            className="ml-auto px-2 py-1 rounded-md text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-white/70 dark:hover:bg-gray-800/60 border border-transparent hover:border-gray-300 dark:hover:border-gray-600"
          >
            เปิดใบนี้
          </button>
        )}
      </div>
      <div className="font-mono font-semibold text-sm mb-2">{code}</div>
      {children}
    </div>
  )
}

function Connector({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center py-1">
      <div className="w-px h-4 bg-gray-300 dark:bg-gray-600" />
      {label && <span className="text-xs text-gray-400 dark:text-gray-500 px-2 py-0.5 bg-gray-100 dark:bg-gray-800 rounded">{label}</span>}
      <ChevronRight className="w-4 h-4 text-gray-400 rotate-90" />
    </div>
  )
}

function ItemsTable({ items }: { items: Item[] }) {
  if (!items.length) return null
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400">
            <th className="px-3 py-2 text-left font-medium">กลุ่มสินค้า</th>
            <th className="px-3 py-2 text-left font-medium">สินค้า</th>
            <th className="px-3 py-2 text-right font-medium">จำนวน</th>
            <th className="px-3 py-2 text-right font-medium">ราคาต่อหน่วย</th>
            <th className="px-3 py-2 text-right font-medium">รวม</th>
            <th className="px-3 py-2 text-left font-medium">หมายเหตุ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
          {items.map((it, i) => (
            <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
              <td className="px-3 py-1.5 text-gray-600 dark:text-gray-300">{String(it.parts_group || "")}</td>
              <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200 font-mono">{String(it.item || "")}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{fmtQty(it.qty)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(it.unit_price)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums font-medium">{fmtMoney(it.total)}</td>
              <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400 max-w-[200px] truncate">{String(it.remark || "")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DDCard({ dd, items, onSearch }: { dd: DD; items: Item[]; onSearch: (c: string) => void }) {
  const code = String(dd.deposit_code || "")
  return (
    <NodeCard type="DD" code={code} onSearch={onSearch}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-gray-600 dark:text-gray-300">
        <span>คลัง: <b>{String(dd.warehouse || "—")}</b></span>
        <span>ยอด: <b className="tabular-nums">{fmtMoney(dd.amount, "—")}</b></span>
        <span>รับเมื่อ: {String(dd.received_at || "—")}</span>
        <span>ผู้ใช้: {String(dd.user || "—")}</span>
        {!!dd.supplier && <span className="col-span-2">ซัพพลายเออร์: {String(dd.supplier)}</span>}
        {!!dd.withdraw_ref && <span className="col-span-2">อ้างอิง WD: <CodeBadge code={String(dd.withdraw_ref)} type="WD" onClick={onSearch} /></span>}
        {!!dd.purchase_order && <span className="col-span-2">อ้างอิง PO: <CodeBadge code={String(dd.purchase_order)} type="PO" onClick={onSearch} /></span>}
      </div>
      <ItemsTable items={items.filter(it => it.deposit_id === dd.deposit_id)} />
    </NodeCard>
  )
}

function MRPartsTable({ parts }: { parts: Item[] }) {
  if (!parts.length) return null
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400">
            <th className="px-3 py-2 text-left font-medium">กลุ่ม</th>
            <th className="px-3 py-2 text-left font-medium">อะไหล่</th>
            <th className="px-3 py-2 text-right font-medium">จำนวน</th>
            <th className="px-3 py-2 text-right font-medium">ราคาต่อหน่วย</th>
            <th className="px-3 py-2 text-right font-medium">รวม</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
          {parts.map((it, i) => (
            <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
              <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400">{String(it.parts_group || "")}</td>
              <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200 font-mono">{String(it.part || "")}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{fmtQty(it.qty)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(it.unit_price)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums font-medium">{fmtMoney(it.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function MRCard({ mr, parts, onSearch }: { mr: MR; parts?: Item[]; onSearch: (c: string) => void }) {
  const code = String(mr.request_code || "")
  return (
    <NodeCard type="MR" code={code} onSearch={onSearch}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-gray-600 dark:text-gray-300">
        <span>ทะเบียน: <b>{String(mr.plate_no || "—")}</b></span>
        <span>สาขา: {String(mr.branch || "—")}</span>
        <span>แจ้งซ่อม: {String(mr.reported_at || "—")}</span>
        <span>ช่าง: {String(mr.mechanic || "—")}</span>
        {!!mr.owner_type && <span className="col-span-2">ประเภท: {String(mr.owner_type)}</span>}
        {!!mr.step && <span className="col-span-2">ขั้นตอน: {String(mr.step)}</span>}
      </div>
      {parts && parts.length > 0 && <MRPartsTable parts={parts} />}
    </NodeCard>
  )
}

function PendingNode({ type }: { type: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-4 opacity-60">
      <div className="flex items-center gap-2 mb-1">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold uppercase ${TYPE_COLORS[type] || ""}`}>
          {TYPE_ICONS[type]} {type}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">{TYPE_LABELS[type]} · ยังไม่มีข้อมูล</span>
      </div>
    </div>
  )
}

function NotFound({ type, code }: { type: string; code: string }) {
  return (
    <div className="max-w-2xl flex items-start gap-3 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-4">
      <SearchX className="w-5 h-5 shrink-0 text-gray-400 mt-0.5" />
      <div>
        <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
          ไม่พบ{TYPE_LABELS[type] || "เอกสาร"} <span className="font-mono">{code}</span>
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">ตรวจรหัสอีกครั้ง หรือเอกสารอาจยังไม่เข้าระบบ</p>
      </div>
    </div>
  )
}

// note จากหลังบ้าน → คำไทยที่คนอ่านแล้วรู้ว่าต้องทำอะไร
function noteText(note: string): string {
  if (/not yet indexed/i.test(note)) return "ยังค้นด้วยเลข PR ไม่ได้ ลองค้นด้วยเลข PO หรือ DD แทน"
  return "ข้อมูลส่วนนี้ยังไม่ครบ"
}

// ── Chain Renderer ─────────────────────────────────────────────────────────────

function ChainView({ result, onSearch }: { result: SearchResult; onSearch: (c: string) => void }) {
  const { type, query } = result

  if (type === "DD") {
    const dd = result.dd
    const items = result.dd_items || []
    const mr = result.mr
    const mrParts = result.mr_parts || []
    const wds = result.related_wds || []
    if (!dd) return <NotFound type="DD" code={query} />
    return (
      <div className="flex flex-col items-stretch max-w-2xl">
        {mr && (<><MRCard mr={mr} parts={mrParts} onSearch={onSearch} /><Connector label="ออกใบเบิก" /></>)}
        {wds.length > 0 && !mr && (
          <><PendingNode type="MR" /><Connector label="ออกใบเบิก" /></>
        )}
        {wds.map(wd => (
          <div key={wd}><CodeBadge code={wd} type="WD" onClick={onSearch} /><Connector label="คืนสินค้า" /></div>
        ))}
        <DDCard dd={dd} items={items} onSearch={onSearch} />
      </div>
    )
  }

  if (type === "WD") {
    const dds = result.dds || []
    const items = result.dd_items || []
    const mr = result.mr
    const mrParts = result.mr_parts || []
    if (!mr && dds.length === 0) return <NotFound type="WD" code={query} />
    return (
      <div className="flex flex-col items-stretch max-w-2xl">
        {mr
          ? <><MRCard mr={mr} parts={mrParts} onSearch={onSearch} /><Connector label="ออกใบเบิก" /></>
          : <><PendingNode type="MR" /><Connector label="ออกใบเบิก" /></>
        }
        <NodeCard type="WD" code={query} onSearch={onSearch}>
          <p className="text-xs text-gray-500 dark:text-gray-400">รหัสใบเบิก · พบ DD คืนสินค้า: {dds.length} ใบ</p>
        </NodeCard>
        {dds.length > 0 && <Connector label="คืนสินค้า" />}
        {dds.map((dd, i) => (
          <div key={i}>
            {i > 0 && <div className="h-2" />}
            <DDCard dd={dd} items={items} onSearch={onSearch} />
          </div>
        ))}
        {dds.length === 0 && (
          <p className="text-xs text-gray-400 mt-2">ยังไม่มี DD คืนสินค้าที่อ้างอิง WD นี้</p>
        )}
      </div>
    )
  }

  if (type === "MR") {
    const mr = result.mr
    const wds = result.wds || []
    const dds = result.dds || []
    const items = result.dd_items || []
    const mrParts = result.mr_parts || []
    if (!mr) return <NotFound type="MR" code={query} />
    return (
      <div className="flex flex-col items-stretch max-w-2xl">
        <MRCard mr={mr} parts={mrParts} onSearch={onSearch} />
        {wds.length === 0 && <p className="text-xs text-gray-400 mt-3">ยังไม่มีใบเบิก (WD) ที่เชื่อมกับ MR นี้</p>}
        {wds.map(wd => {
          const relDDs = dds.filter((dd: DD) => String(dd.withdraw_ref) === wd)
          return (
            <div key={wd}>
              <Connector label="ออกใบเบิก" />
              <NodeCard type="WD" code={wd} onSearch={onSearch}>
                <p className="text-xs text-gray-500">พบ DD คืนสินค้า: {relDDs.length} ใบ</p>
              </NodeCard>
              {relDDs.map((dd: DD, i: number) => (
                <div key={i}>
                  <Connector label="คืนสินค้า" />
                  <DDCard dd={dd} items={items} onSearch={onSearch} />
                </div>
              ))}
            </div>
          )
        })}
      </div>
    )
  }

  if (type === "PO") {
    const po = result.po
    const dds = result.dds || []
    const items = result.dd_items || []
    if (!po && dds.length === 0) return <NotFound type="PO" code={query} />
    const prCode = pick(po, "pr_code", "ใบขอสั่งซื้อ (PR)")
    const supplier = pick(po, "supplier", "ซัพพลายเออร์")
    const vehicle = pick(po, "vehicle", "ทะเบียน")
    const status = pick(po, "status", "สถานะการรับสินค้า")
    return (
      <div className="flex flex-col items-stretch max-w-2xl">
        {prCode
          ? <NodeCard type="PR" code={prCode} onSearch={onSearch} />
          : <PendingNode type="PR" />}
        <Connector label="อนุมัติสั่งซื้อ" />
        <NodeCard type="PO" code={query} onSearch={onSearch}>
          <div className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5">
            {vehicle && <div>รถ: <b>{vehicle}</b></div>}
            {supplier && <div>ซัพพลายเออร์: {supplier}</div>}
            {status && <div>สถานะรับสินค้า: {status}</div>}
            <div className="text-gray-500 dark:text-gray-400">พบใบรับสินค้า (DD): {dds.length} ใบ</div>
          </div>
        </NodeCard>
        {dds.length > 0 && <Connector label="รับสินค้า" />}
        {dds.map((dd: DD, i: number) => (
          <div key={i}>
            {i > 0 && <div className="h-2" />}
            <DDCard dd={dd} items={items} onSearch={onSearch} />
          </div>
        ))}
      </div>
    )
  }

  if (type === "PR") {
    const note = result.note
    const pos = result.pos || []
    const dds = result.dds || []
    const items = result.dd_items || []
    if (!note && pos.length === 0) return <NotFound type="PR" code={query} />
    const poCodes = pos.map(po => pick(po, "po_code", "รหัส"))
    // DD ที่ไม่ตรงกับ PO ใบไหนในรายการ — แสดงท้ายสุด ไม่ให้หาย
    const orphanDDs = dds.filter(dd => { const c = String(dd.purchase_order ?? ""); return !c || !poCodes.includes(c) })
    return (
      <div className="flex flex-col items-stretch max-w-2xl">
        <PendingNode type="MR" />
        <Connector label="ขอซื้อ" />
        <NodeCard type="PR" code={query} onSearch={onSearch}>
          {note && <p className="text-xs text-amber-700 dark:text-amber-400">{noteText(note)}</p>}
          {!note && <p className="text-xs text-gray-500 dark:text-gray-400">พบใบสั่งซื้อ (PO): {pos.length} ใบ</p>}
        </NodeCard>
        {pos.map((po: DD, i: number) => {
          const poCode = poCodes[i]
          const relDDs = poCode ? dds.filter(dd => String(dd.purchase_order ?? "") === poCode) : []
          return (
            <div key={`${poCode}-${i}`}>
              <Connector label="สั่งซื้อ" />
              <NodeCard type="PO" code={poCode} onSearch={onSearch}>
                <div className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5">
                  <div>รถ: {pick(po, "vehicle", "ทะเบียน") || "—"}</div>
                  <div>ซัพพลายเออร์: {pick(po, "supplier", "ซัพพลายเออร์") || "—"}</div>
                  <div className="text-gray-500 dark:text-gray-400">พบใบรับสินค้า (DD): {relDDs.length} ใบ</div>
                </div>
              </NodeCard>
              {relDDs.map((dd: DD, j: number) => (
                <div key={j}>
                  <Connector label="รับสินค้า" />
                  <DDCard dd={dd} items={items} onSearch={onSearch} />
                </div>
              ))}
            </div>
          )
        })}
        {orphanDDs.map((dd: DD, i: number) => (
          <div key={`o${i}`}>
            <Connector label="รับสินค้า" />
            <DDCard dd={dd} items={items} onSearch={onSearch} />
          </div>
        ))}
      </div>
    )
  }

  return <NotFound type="unknown" code={query} />
}

// ── Page ───────────────────────────────────────────────────────────────────────

const EXAMPLES = ["SBDD26060615", "SBWD26060650", "SBPO26060489", "SBMR26060269", "SBPR26060417"]

const FORMAT_HINT = "รหัสไม่ตรงรูปแบบ ใส่เลขเต็ม เช่น SBMR26060269 หรือ SBPO26060489"

class UserError extends Error {}

async function fetchResult(code: string, signal: AbortSignal): Promise<SearchResult> {
  let res: Response
  try {
    res = await fetch(`/api/procurement-search?q=${encodeURIComponent(code)}`, { signal, cache: "no-store" })
  } catch (e) {
    if (signal.aborted) throw e
    throw new UserError("เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่")
  }
  if (res.status === 401) throw new UserError("หมดเวลาล็อกอิน รีเฟรชหน้าแล้วล็อกอินใหม่")
  if (res.status === 403) throw new UserError("บัญชีนี้ยังไม่มีสิทธิ์ค้นเอกสารจัดซื้อ ขอสิทธิ์กับทีมไอที")
  const isJson = (res.headers.get("content-type") || "").includes("json")
  const data = isJson ? await res.json().catch(() => null) : null
  if (!res.ok) throw new UserError(`ค้นหาไม่สำเร็จ (รหัส ${res.status}) ลองใหม่อีกครั้ง`)
  if (!data) throw new UserError("โหลดผลไม่ได้ ลองรีเฟรชหน้าแล้วค้นใหม่")
  if (data.error) {
    console.error("procurement-search:", data.error)
    throw new UserError("ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง ถ้ายังไม่ได้ให้แจ้งทีมไอที")
  }
  return data as SearchResult
}

function ProcurementSearch() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  // รหัสใน URL (?q=) คือใบที่เปิดอยู่ — รีเฟรช/แชร์ลิงก์/กด Back ได้
  const urlQ = (params.get("q") || "").trim().toUpperCase()

  const [input, setInput] = useState(urlQ)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<SearchResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const reqIdRef = useRef(0)

  const run = useCallback(async (code: string) => {
    // ยกเลิกคำค้นก่อนหน้า — ผลเก่าที่กลับมาช้าจะไม่ทับผลใหม่
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const id = ++reqIdRef.current
    setInput(code)
    setError(null)
    setResult(null)
    if (detectType(code) === "unknown") {
      setHint(FORMAT_HINT)
      setLoading(false)
      return
    }
    setHint(null)
    setLoading(true)
    try {
      const data = await fetchResult(code, ctrl.signal)
      if (id !== reqIdRef.current) return
      setResult(data)
      setHistory(prev => [code, ...prev.filter(h => h !== code)].slice(0, 10))
    } catch (e) {
      if (ctrl.signal.aborted || id !== reqIdRef.current) return
      setError(e instanceof UserError ? e.message : "ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง")
    } finally {
      if (id === reqIdRef.current) setLoading(false)
    }
  }, [])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    reqIdRef.current++
    setInput("")
    setResult(null)
    setError(null)
    setHint(null)
    setLoading(false)
  }, [])

  useEffect(() => {
    // กด Back กลับมาหน้าเปล่า (ไม่มี ?q=) → ล้างผลเก่า
    if (urlQ) void run(urlQ)
    else reset()
  }, [urlQ, run, reset])

  useEffect(() => () => abortRef.current?.abort(), [])

  const search = useCallback((q: string) => {
    const code = q.trim().toUpperCase()
    if (!code) return
    if (detectType(code) === "unknown") {
      setInput(code)
      setHint(FORMAT_HINT)
      return
    }
    if (code === urlQ) { void run(code); return }
    router.push(`${pathname}?q=${encodeURIComponent(code)}`)
  }, [urlQ, run, router, pathname])

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">ค้นหาเอกสารจัดซื้อ</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          ใส่เลข MR · WD · DD · PO · PR แล้วดูเอกสารที่เชื่อมกันทั้งสาย
        </p>
      </div>

      {/* Search bar */}
      <div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={input}
              onChange={e => { setInput(e.target.value.toUpperCase()); setHint(null) }}
              onKeyDown={e => e.key === "Enter" && search(input)}
              aria-label="รหัสเอกสาร"
              aria-invalid={!!hint}
              aria-describedby={hint ? "ps-hint" : undefined}
              placeholder="SBMR… / SBWD… / SBDD… / SBPO… / SBPR…"
              autoComplete="off"
              spellCheck={false}
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => search(input)}
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            ค้นหา
          </button>
        </div>
        {hint && <p id="ps-hint" className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{hint}</p>}
      </div>

      {/* Examples */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-xs text-gray-400">ตัวอย่าง:</span>
        {EXAMPLES.map(ex => <CodeBadge key={ex} code={ex} type={detectType(ex)} onClick={search} />)}
      </div>

      {/* History */}
      {history.length > 1 && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs text-gray-400">ล่าสุด:</span>
          {history.slice(1).map(h => <CodeBadge key={h} code={h} type={detectType(h)} onClick={search} />)}
        </div>
      )}

      {/* Error */}
      {error && (
        <div role="alert" className="flex items-center gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => urlQ && void run(urlQ)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-700 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <RotateCw className="w-3.5 h-3.5" /> ลองใหม่
          </button>
        </div>
      )}

      {/* Loading */}
      <div aria-live="polite" className="sr-only">{loading ? `กำลังค้นหา ${urlQ}` : ""}</div>
      {loading && (
        <div aria-busy="true" className="max-w-2xl space-y-2 animate-pulse">
          <p className="text-sm text-gray-500 dark:text-gray-400">กำลังค้นหา <span className="font-mono">{urlQ}</span>…</p>
          <div className="h-24 rounded-xl bg-gray-100 dark:bg-gray-800" />
          <div className="h-24 rounded-xl bg-gray-100 dark:bg-gray-800" />
        </div>
      )}

      {/* Results */}
      {result && !loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-sm font-bold ${TYPE_COLORS[result.type] || "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700"}`}>
              {TYPE_ICONS[result.type]} {result.type}
            </span>
            <span className="font-mono font-semibold text-gray-800 dark:text-gray-200">{result.query}</span>
            <span className="text-xs text-gray-400">{TYPE_LABELS[result.type] || "ไม่รู้จัก"}</span>
          </div>
          <CurrentQuery.Provider value={result.query}>
            <ChainView result={result} onSearch={search} />
          </CurrentQuery.Provider>
        </div>
      )}
    </div>
  )
}

export default function ProcurementSearchPage() {
  return (
    <Suspense fallback={<div className="text-sm text-gray-400">กำลังโหลด…</div>}>
      <ProcurementSearch />
    </Suspense>
  )
}
