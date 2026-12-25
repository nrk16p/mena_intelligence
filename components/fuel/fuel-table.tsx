"use client"

import { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

// Detect date keys by name or value pattern
const DATE_KEY_RE  = /date|วัน|Date/i
const DATE_VAL_RE  = /^\d{4}-\d{2}-\d{2}$/

// Code-like columns (บัตรน้ำมัน, รหัส…) — never add thousands separators
const ID_KEY_RE = /(^|[^a-z])(id|no)([^a-z]|$)|รหัส|เลข|บัตร|card|ทะเบียน/i

const PAGE_SIZE = 50

function formatDate(val: string): string {
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return val
  const [, , mm, dd] = m
  // DD/M/YYYY (no leading zero on month)
  return `${parseInt(dd)}/${parseInt(mm)}/${m[1]}`
}

function formatCell(key: string, val: unknown): string {
  if (typeof val === "number" && Number.isFinite(val)) {
    // Fractions: cut float noise (1234.5600000001 → 1,234.56), keep up to 4 decimals (litres can have 3).
    // Integers: separators only in amount-like columns, so IDs / card numbers stay as-is.
    if (!Number.isInteger(val) || (isNumericKey(key) && !ID_KEY_RE.test(key))) {
      return val.toLocaleString("th-TH", { maximumFractionDigits: 4 })
    }
    return String(val)
  }
  const s = String(val ?? "")
  if (DATE_KEY_RE.test(key) && DATE_VAL_RE.test(s)) return formatDate(s)
  if (DATE_VAL_RE.test(s)) return formatDate(s)
  return s
}

// Number formatting for columns that look numeric
function isNumericKey(key: string) {
  return /liter|litre|amount|price|cost|น้ำมัน|ราคา|จำนวน|baht|thb|km|dist/i.test(key)
}

// Per-unit columns (price per litre etc.) — summing them means nothing
function isUnitKey(key: string) {
  return /ต่อ|unit|(^|[^a-z])per([^a-z]|$)|\/\s*(l|ลิตร)/i.test(key)
}

// "1,234.50" → 1234.5 ; blanks / text → null
function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v !== "string") return null
  const t = v.replace(/,/g, "").trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

type Row = Record<string, unknown>

interface Props {
  data: Row[]
}

export function FuelTable({ data }: Props) {
  const [page, setPage] = useState(0)

  // Union of keys across all rows (first-seen order) — the backend may drop empty fields per row
  const keys = useMemo(() => {
    const seen = new Set<string>()
    for (const row of data) for (const k of Object.keys(row)) seen.add(k)
    return [...seen]
  }, [data])

  const sums = useMemo(() => {
    return keys
      .filter(k => isNumericKey(k) && !isUnitKey(k))
      .map(k => {
        let sum = 0
        let count = 0
        for (const row of data) {
          const n = toNumber(row[k])
          if (n === null) continue
          sum += n
          count++
        }
        return { key: k, sum, count }
      })
      .filter(s => s.count > 0)
      .slice(0, 2)
  }, [data, keys])

  if (!data.length) return null

  const rowCount  = data.length
  const pageCount = Math.max(1, Math.ceil(rowCount / PAGE_SIZE))
  const safePage  = Math.min(page, pageCount - 1)
  const start     = safePage * PAGE_SIZE
  const pageRows  = data.slice(start, start + PAGE_SIZE)

  return (
    <div className="space-y-4">
      {/* Stats bar */}
      <div className="flex flex-wrap gap-3">
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-white/8 bg-white dark:bg-white/3 px-4 py-2">
          <span className="text-xs text-gray-500 dark:text-gray-400">รายการทั้งหมด</span>
          <span className="text-sm font-bold text-gray-900 dark:text-white">{rowCount.toLocaleString()}</span>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-white/8 bg-white dark:bg-white/3 px-4 py-2">
          <span className="text-xs text-gray-500 dark:text-gray-400">คอลัมน์</span>
          <span className="text-sm font-bold text-gray-900 dark:text-white">{keys.length}</span>
        </div>
        {sums.map(({ key, sum }) => (
          <div key={key} className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-2">
            <span className="text-xs text-emerald-600 dark:text-emerald-400">{key} รวม</span>
            <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
              {sum.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-gray-200 dark:border-white/8 bg-white dark:bg-[#0f1117] overflow-hidden">
        <div className="overflow-auto max-h-[60vh]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gray-50 dark:bg-[#161a22] border-b border-gray-200 dark:border-white/8">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider w-10">#</th>
                {keys.map(key => (
                  <th key={key} className="px-4 py-2.5 text-left align-bottom text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, i) => (
                <tr
                  key={start + i}
                  className="border-b border-gray-50 dark:border-white/4 hover:bg-gray-50 dark:hover:bg-white/3 transition-colors"
                >
                  <td className="px-4 py-2 text-[11px] text-gray-400 dark:text-gray-600 tabular-nums">{start + i + 1}</td>
                  {keys.map(key => {
                    const raw    = row[key]
                    const cell   = formatCell(key, raw)
                    const isNum  = toNumber(raw) !== null
                    const isDate = DATE_VAL_RE.test(String(raw ?? ""))
                    return (
                      <td
                        key={key}
                        className={`px-4 py-2 text-gray-700 dark:text-gray-300 ${isNum ? "text-right tabular-nums whitespace-nowrap" : isDate ? "whitespace-nowrap" : "break-words"}`}
                      >
                        {cell}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Paging */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 dark:border-white/8 px-4 py-2 text-xs text-gray-500 dark:text-gray-400">
          <span className="tabular-nums">
            แสดง {(start + 1).toLocaleString()}–{(start + pageRows.length).toLocaleString()} จาก {rowCount.toLocaleString()} รายการ
          </span>
          {pageCount > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(safePage - 1)}
                disabled={safePage === 0}
                className="flex items-center gap-1 rounded-md border border-gray-200 dark:border-white/10 px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 disabled:pointer-events-none"
              >
                <ChevronLeft size={12} />
                ก่อนหน้า
              </button>
              <span className="tabular-nums">หน้า {safePage + 1} / {pageCount}</span>
              <button
                type="button"
                onClick={() => setPage(safePage + 1)}
                disabled={safePage >= pageCount - 1}
                className="flex items-center gap-1 rounded-md border border-gray-200 dark:border-white/10 px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 disabled:pointer-events-none"
              >
                ถัดไป
                <ChevronRight size={12} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
