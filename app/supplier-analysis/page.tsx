"use client"

import React, { useState, useMemo, useEffect, useRef } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"

// ── Types ──────────────────────────────────────────────────────────────────────

type RawRow = {
  ซัพพลายเออร์: string
  กลุ่มสินค้า:  string
  รหัสสินค้า:   string
  ชื่อสินค้า:   string
  year:          string
  total_cost:    number
  total_qty:     number
  total_records: number
}

type ProductEntry = {
  รหัสสินค้า:  string
  ชื่อสินค้า:  string
  yearly:      Record<string, number>  // year → cost
  yearly_qty:  Record<string, number>  // year → qty
  total_cost:  number
  total_qty:   number
}

type GroupEntry = {
  กลุ่มสินค้า: string
  products:    ProductEntry[]
  yearly:      Record<string, number>
  total_cost:  number
  total_qty:   number
}

type SupplierEntry = {
  ซัพพลายเออร์: string
  groups:        GroupEntry[]
  yearly:        Record<string, number>
  total_cost:    number
  total_qty:     number
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(v: number) {
  if (!v) return "—"
  return v.toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function fmtM(v: number) {
  if (!v) return "—"
  const a = Math.abs(v)
  // 999,500+ rounds to 1.0M, not "1000K".
  if (a >= 999_500) return (v / 1_000_000).toFixed(1) + "M"
  if (a >= 1_000)   return (v / 1_000).toFixed(0) + "K"
  return Math.round(v).toLocaleString("th-TH")
}

function fmtAvg(v: number) {
  return v.toLocaleString("th-TH", { maximumFractionDigits: 1 })
}

function fmtQty(v: number) {
  return v.toLocaleString("th-TH")
}

// Dropdowns show พ.ศ. first, so the table and export use พ.ศ. too.
function be(y: string) {
  return String(Number(y) + 543)
}

function yearRange(start: number, end: number): string[] {
  const out: string[] = []
  for (let y = start; y <= end; y++) out.push(String(y))
  return out
}

// ── Data processor ─────────────────────────────────────────────────────────────

function buildTree(rows: RawRow[]): SupplierEntry[] {
  // supplier → group → product
  const supplierMap = new Map<string, Map<string, Map<string, ProductEntry>>>()

  for (const r of rows) {
    if (!supplierMap.has(r.ซัพพลายเออร์))
      supplierMap.set(r.ซัพพลายเออร์, new Map())
    const groupMap = supplierMap.get(r.ซัพพลายเออร์)!

    if (!groupMap.has(r.กลุ่มสินค้า))
      groupMap.set(r.กลุ่มสินค้า, new Map())
    const productMap = groupMap.get(r.กลุ่มสินค้า)!

    if (!productMap.has(r.รหัสสินค้า)) {
      productMap.set(r.รหัสสินค้า, {
        รหัสสินค้า: r.รหัสสินค้า,
        ชื่อสินค้า: r.ชื่อสินค้า,
        yearly:     {},
        yearly_qty: {},
        total_cost: 0,
        total_qty:  0,
      })
    }
    const prod = productMap.get(r.รหัสสินค้า)!
    prod.yearly[r.year]     = (prod.yearly[r.year]     ?? 0) + r.total_cost
    prod.yearly_qty[r.year] = (prod.yearly_qty[r.year] ?? 0) + r.total_qty
    prod.total_cost         += r.total_cost
    prod.total_qty          += r.total_qty
  }

  // Build nested entries, sort by total_cost desc at every level
  const suppliers: SupplierEntry[] = []

  for (const [supName, groupMap] of supplierMap) {
    const groups: GroupEntry[] = []
    const supYearly: Record<string, number> = {}
    let supTotal = 0

    for (const [grpName, productMap] of groupMap) {
      const products = Array.from(productMap.values())
        .sort((a, b) => b.total_cost - a.total_cost)

      const grpYearly: Record<string, number> = {}
      let grpTotal = 0
      let grpQty   = 0
      for (const p of products) {
        for (const [y, c] of Object.entries(p.yearly)) {
          grpYearly[y] = (grpYearly[y] ?? 0) + c
          supYearly[y] = (supYearly[y] ?? 0) + c
        }
        grpTotal += p.total_cost
        grpQty   += p.total_qty
        supTotal += p.total_cost
      }

      groups.push({ กลุ่มสินค้า: grpName, products, yearly: grpYearly, total_cost: grpTotal, total_qty: grpQty })
    }

    const supQty = groups.reduce((s, g) => s + g.total_qty, 0)
    groups.sort((a, b) => b.total_cost - a.total_cost)
    suppliers.push({ ซัพพลายเออร์: supName, groups, yearly: supYearly, total_cost: supTotal, total_qty: supQty })
  }

  suppliers.sort((a, b) => b.total_cost - a.total_cost)
  return suppliers
}

// ── Excel export ───────────────────────────────────────────────────────────────

const r2 = (v: number) => Math.round(v * 100) / 100

// Thousands separators on every numeric cell so the sheet reads like the page.
function formatNumbers(ws: XLSX.WorkSheet) {
  for (const [addr, cell] of Object.entries(ws)) {
    if (addr.startsWith("!")) continue
    const c = cell as XLSX.CellObject
    if (c.t === "n") c.z = Number.isInteger(c.v) ? "#,##0" : "#,##0.00"
  }
}

function withAutofilter(ws: XLSX.WorkSheet, rows: number, cols: number) {
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows - 1, c: cols - 1 } }),
  }
}

function exportExcel(suppliers: SupplierEntry[], years: string[], fileTag: string) {
  // Sheet 1 — one row per supplier, years across.
  const supHeader = [
    "อันดับ", "ซัพพลายเออร์", "จำนวนกลุ่มสินค้า", "จำนวนรหัสสินค้า",
    ...years.map(y => `${be(y)} (บาท)`), "รวม (บาท)", "จำนวนรับ",
  ]
  const supRows = suppliers.map((s, i) => [
    i + 1,
    s.ซัพพลายเออร์,
    s.groups.length,
    s.groups.reduce((n, g) => n + g.products.length, 0),
    ...years.map(y => r2(s.yearly[y] ?? 0)),
    r2(s.total_cost),
    r2(s.total_qty),
  ])
  const totalRow = [
    "", "รวมทุกซัพพลายเออร์", "", "",
    ...years.map(y => r2(suppliers.reduce((n, s) => n + (s.yearly[y] ?? 0), 0))),
    r2(suppliers.reduce((n, s) => n + s.total_cost, 0)),
    r2(suppliers.reduce((n, s) => n + s.total_qty, 0)),
  ]
  const wsSup = XLSX.utils.aoa_to_sheet([supHeader, ...supRows, totalRow])
  wsSup["!cols"] = [
    { wch: 7 }, { wch: 44 }, { wch: 15 }, { wch: 15 },
    ...years.map(() => ({ wch: 14 })), { wch: 16 }, { wch: 12 },
  ]
  // Filter covers the supplier rows only, so sorting never drags the total row in.
  withAutofilter(wsSup, supRows.length + 1, supHeader.length)
  formatNumbers(wsSup)

  // Sheet 2 — flat detail: supplier repeated on every line so it filters/pivots cleanly.
  const detHeader = [
    "ซัพพลายเออร์", "กลุ่มสินค้า", "รหัสสินค้า", "ชื่อสินค้า",
    ...years.flatMap(y => [`${be(y)} (บาท)`, `${be(y)} จำนวน`]),
    "รวม (บาท)", "จำนวนรับ", "ราคาเฉลี่ย/หน่วย",
  ]
  const detRows = suppliers.flatMap(s =>
    s.groups.flatMap(g =>
      g.products.map(p => [
        s.ซัพพลายเออร์,
        g.กลุ่มสินค้า,
        p.รหัสสินค้า,
        p.ชื่อสินค้า,
        ...years.flatMap(y => [r2(p.yearly[y] ?? 0), r2(p.yearly_qty[y] ?? 0)]),
        r2(p.total_cost),
        r2(p.total_qty),
        p.total_qty ? r2(p.total_cost / p.total_qty) : 0,
      ])
    )
  )
  const wsDet = XLSX.utils.aoa_to_sheet([detHeader, ...detRows])
  wsDet["!cols"] = [
    { wch: 36 }, { wch: 24 }, { wch: 16 }, { wch: 40 },
    ...years.flatMap(() => [{ wch: 13 }, { wch: 10 }]),
    { wch: 15 }, { wch: 11 }, { wch: 14 },
  ]
  withAutofilter(wsDet, detRows.length + 1, detHeader.length)
  formatNumbers(wsDet)

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, wsSup, "ซัพพลายเออร์")
  XLSX.utils.book_append_sheet(wb, wsDet, "รายละเอียดสินค้า")
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" })
  saveAs(
    new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `supplier-analysis_${fileTag}.xlsx`
  )
}

// ── Supplier Multi-Autocomplete ────────────────────────────────────────────────

// Rendering thousands of names on every keystroke is slow; typing narrows it.
const MAX_OPTIONS = 200

function SupplierAutocomplete({
  inputId,
  labelId,
  options,
  selected,
  onChange,
  disabled,
  loading,
}: {
  inputId:   string
  labelId:   string
  options:   string[]
  selected:  string[]
  onChange:  (v: string[]) => void
  disabled?: boolean
  loading?:  boolean
}) {
  const [query,  setQuery]  = useState("")
  const [open,   setOpen]   = useState(false)
  const [active, setActive] = useState(-1)
  const containerRef         = useRef<HTMLDivElement>(null)
  const inputRef             = useRef<HTMLInputElement>(null)
  const listRef              = useRef<HTMLUListElement>(null)
  const listId               = `${inputId}-list`

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node))
        setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim()
    return options.filter(o => !selected.includes(o) && (!q || o.toLowerCase().includes(q)))
  }, [query, options, selected])
  const shown     = filtered.length > MAX_OPTIONS ? filtered.slice(0, MAX_OPTIONS) : filtered
  const activeIdx = active < shown.length ? active : -1

  // Keep the keyboard-highlighted option in view.
  useEffect(() => {
    if (!open || activeIdx < 0) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIdx, open])

  function add(opt: string) {
    onChange([...selected, opt])
    setQuery("")
    setActive(-1)
    inputRef.current?.focus()
  }

  function remove(opt: string) {
    onChange(selected.filter(s => s !== opt))
  }

  function clearAll() {
    onChange([])
    setQuery("")
    setActive(-1)
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        setOpen(true)
        if (shown.length) setActive(Math.min(activeIdx + 1, shown.length - 1))
        break
      case "ArrowUp":
        e.preventDefault()
        if (shown.length) setActive(Math.max(activeIdx - 1, 0))
        break
      case "Enter":
        // Enter picks the highlighted name. With text typed but nothing picked,
        // don't submit — that would search every supplier instead of this one.
        if (open && activeIdx >= 0 && shown[activeIdx]) {
          e.preventDefault()
          add(shown[activeIdx])
        } else if (query.trim()) {
          e.preventDefault()
          setOpen(true)
        }
        break
      case "Escape":
        if (open) {
          e.preventDefault()
          setOpen(false)
        }
        break
      case "Backspace":
        if (!query && selected.length > 0) remove(selected[selected.length - 1])
        break
      case "Tab":
        setOpen(false)
        break
    }
  }

  function highlight(text: string) {
    const q = query.trim()
    if (!q) return <>{text}</>
    const idx = text.toLowerCase().indexOf(q.toLowerCase())
    if (idx === -1) return <>{text}</>
    return (
      <>
        {text.slice(0, idx)}
        <mark className="bg-yellow-100 text-yellow-800 dark:bg-yellow-500/30 dark:text-yellow-100 rounded-sm not-italic">
          {text.slice(idx, idx + q.length)}
        </mark>
        {text.slice(idx + q.length)}
      </>
    )
  }

  const emptyText = loading
    ? "กำลังโหลดรายชื่อ…"
    : options.length === 0
      ? "ไม่มีรายชื่อซัพพลายเออร์"
      : query.trim()
        ? "ไม่พบซัพพลายเออร์ชื่อนี้"
        : "เลือกครบแล้ว"

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={e => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      {/* Input box with chips */}
      <div
        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-300 cursor-text min-h-[38px]"
        onClick={() => {
          if (disabled) return
          setOpen(true)
          inputRef.current?.focus()
        }}
      >
        {/* Selected chips */}
        {selected.map(s => (
          <span
            key={s}
            className="inline-flex items-center gap-1 text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200 px-2 py-0.5 rounded-full shrink-0 max-w-full"
          >
            <span className="truncate" title={s}>{s}</span>
            <button
              type="button"
              onClick={e => { e.stopPropagation(); remove(s) }}
              className="hover:text-indigo-900 dark:hover:text-white leading-none shrink-0"
              aria-label={`เอา ${s} ออก`}
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </span>
        ))}

        {/* Text input */}
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-labelledby={labelId}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && activeIdx >= 0 ? `${listId}-${activeIdx}` : undefined}
          autoComplete="off"
          value={query}
          disabled={disabled}
          placeholder={loading ? "กำลังโหลดรายชื่อ…" : selected.length === 0 ? "พิมพ์ชื่อเพื่อค้นหา (ว่างไว้ = ทั้งหมด)" : "เพิ่ม..."}
          onChange={e => {
            setQuery(e.target.value)
            setActive(e.target.value.trim() ? 0 : -1)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="flex-1 min-w-[80px] bg-transparent dark:bg-transparent! text-sm text-gray-900 placeholder-gray-400 focus:outline-none disabled:opacity-50"
        />

        {/* Clear all */}
        {selected.length > 0 && (
          <button
            type="button"
            onClick={e => { e.stopPropagation(); clearAll() }}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 shrink-0 ml-1"
            title="ล้างที่เลือกทั้งหมด"
            aria-label="ล้างซัพพลายเออร์ที่เลือก"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute z-50 top-full mt-1 left-0 right-0 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto"
          // Keep focus in the input so the blur handler doesn't close the list when
          // clicking an option, the scrollbar or the note at the bottom.
          onMouseDown={e => e.preventDefault()}
        >
          {shown.length === 0 ? (
            <p className="px-3 py-3 text-xs text-gray-400 text-center">{emptyText}</p>
          ) : (
            <>
              <ul ref={listRef} id={listId} role="listbox" aria-labelledby={labelId} aria-multiselectable="true">
                {shown.map((opt, i) => (
                  <li
                    key={opt}
                    id={`${listId}-${i}`}
                    data-idx={i}
                    role="option"
                    aria-selected={i === activeIdx}
                    title={opt}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => add(opt)}
                    className={`cursor-pointer px-3 py-2 text-sm truncate ${
                      i === activeIdx
                        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                        : "text-gray-800 dark:text-gray-200"
                    }`}
                  >
                    {highlight(opt)}
                  </li>
                ))}
              </ul>
              {filtered.length > shown.length && (
                <p className="px-3 py-2 text-[11px] text-gray-400 text-center border-t border-gray-100">
                  แสดง {shown.length} จาก {filtered.length} ราย พิมพ์ชื่อเพิ่มเพื่อกรอง
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ── Layout constants ───────────────────────────────────────────────────────────
// Every row (headers, grand total, supplier, group, product) uses px-5 + gap-2 and
// the same right-hand columns, so numbers line up under their year headings.

const QTY_W    = 80   // w-20
const NAME_MIN = 160

function colWidth(yearCount: number) {
  // fewer years → wider, more years → narrower
  return yearCount <= 3 ? 88 : yearCount <= 5 ? 76 : 64
}

// Narrowest width at which nothing is clipped; below this the table scrolls sideways.
function rowMinWidth(yearCount: number, colW: number) {
  const border = 2, padX = 40, rank = 24, chevron = 16, gap = 8
  const items  = 3 + yearCount + 2 // rank, chevron, name, years…, total, qty
  return border + padX + rank + chevron + NAME_MIN + (yearCount + 1) * colW + QTY_W + gap * (items - 1)
}

const DASH_LIGHT = "text-gray-200 dark:text-gray-700"
const DASH       = "text-gray-300 dark:text-gray-600"

// ── Row components ─────────────────────────────────────────────────────────────

function ProductRow({
  product,
  years,
  colW,
}: {
  product: ProductEntry
  years:   string[]
  colW:    string
}) {
  const totalAvg = product.total_qty && product.total_cost ? product.total_cost / product.total_qty : null
  return (
    <div className="flex items-center gap-2 px-5 py-1.5 border-b border-gray-50 hover:bg-gray-50/60 dark:hover:bg-white/5 group">
      {/* Indent spacer */}
      <span className="w-8 shrink-0" />

      {/* Code */}
      <span className="font-mono text-[10px] text-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300 px-1.5 py-0.5 rounded shrink-0 leading-tight">
        {product.รหัสสินค้า}
      </span>

      {/* Name */}
      <span className="text-xs text-gray-600 flex-1 min-w-0 truncate" title={product.ชื่อสินค้า}>
        {product.ชื่อสินค้า}
      </span>

      {/* Year columns */}
      {years.map(y => {
        const cost = product.yearly[y]
        const qty  = product.yearly_qty[y]
        const avg  = cost && qty ? cost / qty : null
        return (
          <span
            key={y}
            className="flex flex-col items-end shrink-0 text-xs"
            style={{ width: colW }}
          >
            <span className="tabular-nums text-gray-700">
              {cost ? fmt(cost) : <span className={DASH_LIGHT}>—</span>}
            </span>
            {qty ? (
              <span className="tabular-nums text-[9px] text-gray-400 leading-tight">
                รับ {fmtQty(qty)}
              </span>
            ) : null}
            {avg ? (
              <span className="tabular-nums text-[9px] text-amber-500 leading-tight">
                ฿{fmtAvg(avg)}
              </span>
            ) : null}
          </span>
        )
      })}

      {/* Total */}
      <span className="flex flex-col items-end tabular-nums text-right text-xs font-semibold text-gray-700 shrink-0" style={{ width: colW }}>
        <span>{fmt(product.total_cost)}</span>
        {totalAvg ? (
          <span className="text-[9px] text-amber-500 font-normal leading-tight">
            เฉลี่ย ฿{fmtAvg(totalAvg)}
          </span>
        ) : null}
      </span>

      {/* Qty */}
      <span className="tabular-nums text-right text-xs text-emerald-600 dark:text-emerald-400 shrink-0 w-20">
        {product.total_qty ? fmtQty(product.total_qty) : <span className={DASH_LIGHT}>—</span>}
      </span>
    </div>
  )
}

function GroupSection({
  group,
  years,
  colW,
}: {
  group: GroupEntry
  years: string[]
  colW:  string
}) {
  const [open, setOpen] = useState(false)

  return (
    <div>
      {/* Group header */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-5 py-2 bg-gray-50/80 hover:bg-gray-100/80 dark:bg-white/5 dark:hover:bg-white/10 border-b border-gray-100 text-left"
      >
        {/* Chevron */}
        <svg
          className={`w-3 h-3 text-gray-400 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
        </svg>

        {/* Group name */}
        <span className="text-xs font-semibold text-gray-700 flex-1 min-w-0 truncate" title={group.กลุ่มสินค้า}>
          {group.กลุ่มสินค้า}
        </span>

        {/* SKU count */}
        <span className="text-[10px] text-gray-400 shrink-0">{group.products.length} รายการ</span>

        {/* Year columns */}
        {years.map(y => (
          <span
            key={y}
            className="tabular-nums text-right text-xs text-gray-500 shrink-0"
            style={{ width: colW }}
          >
            {group.yearly[y] ? fmtM(group.yearly[y]) : <span className={DASH_LIGHT}>—</span>}
          </span>
        ))}

        {/* Total */}
        <span
          className="tabular-nums text-right text-xs font-bold text-violet-700 dark:text-violet-300 shrink-0"
          style={{ width: colW }}
        >
          {fmtM(group.total_cost)}
        </span>

        {/* Qty */}
        <span className="tabular-nums text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 w-20">
          {group.total_qty ? fmtQty(group.total_qty) : <span className={DASH_LIGHT}>—</span>}
        </span>
      </button>

      {/* Products */}
      {open && (
        <div>
          {group.products.map(p => (
            <ProductRow key={p.รหัสสินค้า} product={p} years={years} colW={colW} />
          ))}
        </div>
      )}
    </div>
  )
}

const SupplierBlock = React.memo(function SupplierBlock({
  supplier,
  years,
  colW,
  rank,
}: {
  supplier: SupplierEntry
  years:    string[]
  colW:     string
  rank:     number
}) {
  const [open, setOpen] = useState(rank <= 5)

  const grandTotal = supplier.total_cost
  const skuCount   = supplier.groups.reduce((s, g) => s + g.products.length, 0)

  return (
    <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-sm">
      {/* Supplier header */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-5 py-3 bg-gray-50 border-b border-gray-200 hover:bg-gray-100 text-left"
      >
        {/* Rank */}
        <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300 text-xs font-bold flex items-center justify-center shrink-0">
          {rank}
        </span>

        {/* Chevron */}
        <svg
          className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>

        {/* Name + group/SKU count under it, so the name keeps its room */}
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-sm font-bold text-gray-900 truncate" title={supplier.ซัพพลายเออร์}>
            {supplier.ซัพพลายเออร์}
          </span>
          <span className="text-[10px] text-gray-400 truncate">
            {supplier.groups.length} กลุ่ม · {skuCount} รายการ
          </span>
        </span>

        {/* Year costs */}
        {years.map(y => (
          <span
            key={y}
            className="tabular-nums text-right text-xs font-semibold text-gray-600 shrink-0"
            style={{ width: colW }}
          >
            {supplier.yearly[y] ? fmtM(supplier.yearly[y]) : <span className={DASH}>—</span>}
          </span>
        ))}

        {/* Grand total */}
        <span
          className="tabular-nums text-right text-sm font-extrabold text-indigo-700 dark:text-indigo-300 shrink-0"
          style={{ width: colW }}
        >
          ฿{fmtM(grandTotal)}
        </span>

        {/* Qty */}
        <span className="tabular-nums text-right text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0 w-20">
          {supplier.total_qty ? fmtQty(supplier.total_qty) : <span className={DASH}>—</span>}
        </span>
      </button>

      {/* Groups */}
      {open && (
        <div>
          {supplier.groups.map(g => (
            <GroupSection
              key={g.กลุ่มสินค้า}
              group={g}
              years={years}
              colW={colW}
            />
          ))}
        </div>
      )}
    </div>
  )
})

// ── Column header row ──────────────────────────────────────────────────────────

function ColumnHeaders({ years, colW }: { years: string[]; colW: string }) {
  return (
    <div className="flex items-center gap-2 px-5 py-2 bg-white border border-gray-200 rounded-xl shadow-sm sticky top-0 z-10">
      <span className="flex-1 min-w-0 truncate text-[10px] font-bold uppercase tracking-widest text-gray-400">
        ซัพพลายเออร์ / กลุ่ม / รหัสสินค้า
      </span>
      {years.map(y => (
        <span
          key={y}
          className="text-[10px] font-bold uppercase tracking-widest text-indigo-500 dark:text-indigo-400 text-right shrink-0"
          style={{ width: colW }}
          title={`ค.ศ. ${y}`}
        >
          {be(y)}
        </span>
      ))}
      <span
        className="text-[10px] font-bold uppercase tracking-widest text-gray-500 text-right shrink-0"
        style={{ width: colW }}
      >
        รวม
      </span>
      <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 text-right shrink-0 w-20">
        จำนวน
      </span>
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────────

const CUR_YEAR = new Date().getFullYear()
const YEAR_OPTIONS = Array.from({ length: CUR_YEAR - 2019 }, (_, i) => String(2020 + i))
const PAGE_SIZE = 30

// Error we wrote ourselves (already in Thai); anything else is a network failure.
class SearchError extends Error {}

type SearchedFilters = {
  id:        number
  start:     string
  end:       string
  suppliers: string[]
  warehouse: string
}

export default function SupplierAnalysisPage() {
  const [startYear,      setStartYear]      = useState(String(CUR_YEAR - 2))
  const [endYear,        setEndYear]        = useState(String(CUR_YEAR))
  const [selectedSuppliers, setSelectedSuppliers] = useState<string[]>([])
  const [selectedWarehouse, setSelectedWarehouse]  = useState("")

  const [supplierOptions,  setSupplierOptions]  = useState<string[]>([])
  const [warehouseOptions, setWarehouseOptions] = useState<string[]>([])
  const [optionsLoading,   setOptionsLoading]   = useState(true)
  const [optionsError,     setOptionsError]     = useState("")

  const [rows,       setRows]       = useState<RawRow[]>([])
  const [loading,    setLoading]    = useState(false)
  const [error,      setError]      = useState("")
  const [hasSearched,setHasSearched]= useState(false)
  // Filters the shown data was fetched with — not the live dropdowns — so the
  // table, summary and export always describe the same search.
  const [searched, setSearched] = useState<SearchedFilters>({
    id: 0, start: String(CUR_YEAR - 2), end: String(CUR_YEAR), suppliers: [], warehouse: "",
  })
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const searchCtrl = useRef<AbortController | null>(null)

  // Load dropdown options once on mount
  useEffect(() => {
    const ctrl = new AbortController()
    fetch("/api/cost/supplier-analysis/options", { cache: "no-store", signal: ctrl.signal })
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const json = await r.json()
        if (!json?.success) throw new Error(json?.error || "options failed")
        setSupplierOptions(Array.isArray(json.suppliers) ? json.suppliers : [])
        setWarehouseOptions(Array.isArray(json.warehouses) ? json.warehouses : [])
      })
      .catch(err => {
        if (ctrl.signal.aborted) return
        console.error("supplier-analysis options:", err)
        setOptionsError("โหลดรายชื่อซัพพลายเออร์/คลังไม่ได้ รีเฟรชหน้าเพื่อลองใหม่ (ค้นหาแบบทั้งหมดยังได้)")
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setOptionsLoading(false)
      })
    return () => ctrl.abort()
  }, [])

  // Drop a running search when leaving the page.
  useEffect(() => () => searchCtrl.current?.abort(), [])

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()

    // Only the newest search may write results.
    searchCtrl.current?.abort()
    const ctrl = new AbortController()
    searchCtrl.current = ctrl

    const [start, end] = Number(startYear) <= Number(endYear) ? [startYear, endYear] : [endYear, startYear]
    const suppliersAtSearch = [...selectedSuppliers]
    const warehouseAtSearch = selectedWarehouse

    setLoading(true)
    setError("")
    setHasSearched(true)

    const params = new URLSearchParams({ startYear: start, endYear: end })
    if (suppliersAtSearch.length > 0) params.set("supplier",  suppliersAtSearch.join(","))
    if (warehouseAtSearch)            params.set("warehouse", warehouseAtSearch)

    try {
      const res = await fetch(`/api/cost/supplier-analysis?${params}`, { cache: "no-store", signal: ctrl.signal })
      if (res.status === 401)
        throw new SearchError("หลุดจากระบบ รีเฟรชหน้าแล้วเข้าสู่ระบบใหม่")
      if (!res.ok)
        throw new SearchError(`โหลดข้อมูลไม่ได้ (รหัส ${res.status}) ลองกดค้นหาอีกครั้ง`)
      let json: { success?: boolean; data?: unknown; error?: string } | null = null
      try {
        json = await res.json()
      } catch {
        throw new SearchError("ข้อมูลที่ได้กลับมาอ่านไม่ได้ ลองกดค้นหาอีกครั้ง")
      }
      if (!json?.success) {
        console.error("supplier-analysis:", json?.error)
        throw new SearchError("โหลดข้อมูลไม่ได้ ลองกดค้นหาอีกครั้ง")
      }
      if (ctrl.signal.aborted) return
      setRows(Array.isArray(json.data) ? (json.data as RawRow[]) : [])
      setSearched(prev => ({
        id: prev.id + 1, start, end, suppliers: suppliersAtSearch, warehouse: warehouseAtSearch,
      }))
      setVisibleCount(PAGE_SIZE)
    } catch (err) {
      if (ctrl.signal.aborted) return
      // Clear old results so they can't be read as the answer to this search.
      setRows([])
      setError(
        err instanceof SearchError
          ? err.message
          : "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองกดค้นหาอีกครั้ง",
      )
    } finally {
      if (searchCtrl.current === ctrl) {
        searchCtrl.current = null
        setLoading(false)
      }
    }
  }

  // Columns follow the range the data was fetched for, not the dropdowns, so
  // changing a year without re-searching can't mislabel the table or the export.
  const years    = useMemo(
    () => yearRange(Number(searched.start), Number(searched.end)),
    [searched.start, searched.end],
  )
  const suppliers = useMemo(() => buildTree(rows), [rows])

  const colWpx   = colWidth(years.length)
  const colW     = `${colWpx}px`
  const minWidth = rowMinWidth(years.length, colWpx)

  const grandTotal  = suppliers.reduce((s, x) => s + x.total_cost, 0)
  const grandQty    = suppliers.reduce((s, x) => s + x.total_qty,  0)
  const grandYearly = useMemo(() => {
    const map: Record<string, number> = {}
    for (const s of suppliers)
      for (const [y, c] of Object.entries(s.yearly))
        map[y] = (map[y] ?? 0) + c
    return map
  }, [suppliers])

  const visibleSuppliers = suppliers.slice(0, visibleCount)
  const remaining        = suppliers.length - visibleSuppliers.length
  const commaSuppliers   = selectedSuppliers.filter(s => s.includes(","))

  const yearLabel = searched.start === searched.end
    ? `ปี ${be(searched.start)}`
    : `ปี ${be(searched.start)}–${be(searched.end)}`
  const fileTag = [
    `${be(searched.start)}-${be(searched.end)}`,
    searched.warehouse && searched.warehouse.replace(/[\\/:*?"<>|\s]+/g, "-"),
    searched.suppliers.length > 0 && `${searched.suppliers.length}ราย`,
  ].filter(Boolean).join("_")

  const labelCls  = "text-[10px] font-bold text-gray-400 uppercase tracking-widest"
  const selectCls = "rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"

  return (
    <div className="flex flex-col gap-6">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">วิเคราะห์ยอดซื้อรายซัพพลายเออร์</h1>
        <p className="text-sm text-gray-500 mt-1">
          จัดกลุ่มตาม ซัพพลายเออร์ → กลุ่มสินค้า → รหัสสินค้า · เปรียบเทียบรายปี
        </p>
      </div>

      {/* Filter form */}
      <form onSubmit={handleSearch} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          <div className="flex flex-col gap-1">
            <label htmlFor="sa-start-year" className={labelCls}>ปีเริ่มต้น</label>
            <select
              id="sa-start-year"
              value={startYear}
              onChange={e => {
                const v = e.target.value
                setStartYear(v)
                // Keep the range valid: a start after the end would just return "no data".
                if (Number(v) > Number(endYear)) setEndYear(v)
              }}
              className={selectCls}
            >
              {YEAR_OPTIONS.map(y => <option key={y} value={y}>{be(y)} ({y})</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="sa-end-year" className={labelCls}>ปีสิ้นสุด</label>
            <select
              id="sa-end-year"
              value={endYear}
              onChange={e => {
                const v = e.target.value
                setEndYear(v)
                if (Number(v) < Number(startYear)) setStartYear(v)
              }}
              className={selectCls}
            >
              {YEAR_OPTIONS.map(y => <option key={y} value={y}>{be(y)} ({y})</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label id="sa-supplier-label" htmlFor="sa-supplier" className={labelCls}>
              ซัพพลายเออร์
              {selectedSuppliers.length > 0 && (
                <span className="ml-2 text-indigo-500 dark:text-indigo-400 normal-case font-normal">
                  · {selectedSuppliers.length} รายการ
                </span>
              )}
            </label>
            <SupplierAutocomplete
              inputId="sa-supplier"
              labelId="sa-supplier-label"
              options={supplierOptions}
              selected={selectedSuppliers}
              onChange={setSelectedSuppliers}
              disabled={optionsLoading}
              loading={optionsLoading}
            />
            {commaSuppliers.length > 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                ชื่อที่มีลูกน้ำ (,) ยังค้นไม่ได้ ผลของ {commaSuppliers.join(" / ")} อาจไม่ขึ้น
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="sa-warehouse" className={labelCls}>
              คลังสินค้า
            </label>
            <select
              id="sa-warehouse"
              value={selectedWarehouse}
              onChange={e => setSelectedWarehouse(e.target.value)}
              disabled={optionsLoading}
              className={selectCls}
            >
              <option value="">ทั้งหมด</option>
              {warehouseOptions.map(w => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </div>

        </div>

        {optionsError && (
          <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{optionsError}</p>
        )}

        <div className="flex justify-end mt-4">
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg disabled:opacity-50 transition-colors shadow-sm"
          >
            {loading ? (
              <><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" aria-hidden="true" />กำลังโหลด...</>
            ) : "ค้นหา"}
          </button>
        </div>
      </form>

      {/* Error */}
      {error && (
        <div role="alert" className="rounded-xl p-4 text-sm bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Empty state */}
      {!hasSearched && !loading && (
        <div className="bg-white border border-gray-200 rounded-xl p-16 text-center shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 flex items-center justify-center mx-auto mb-4">
            <svg className="w-5 h-5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <p className="text-sm font-semibold text-gray-700">เลือกช่วงปีแล้วกด ค้นหา</p>
          <p className="text-xs text-gray-400 mt-1">ยอดซื้อแยกรายปี จัดกลุ่มตามซัพพลายเออร์ กลุ่มสินค้า และรหัสสินค้า</p>
        </div>
      )}

      {/* First load */}
      {loading && suppliers.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-12 flex items-center justify-center gap-2 text-sm text-gray-400 shadow-sm">
          <span className="w-4 h-4 border-2 border-indigo-200 border-t-indigo-500 rounded-full animate-spin" aria-hidden="true" />
          กำลังโหลดข้อมูล…
        </div>
      )}

      {/* No results */}
      {hasSearched && !loading && !error && suppliers.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-12 text-center text-sm text-gray-400 shadow-sm">
          ไม่พบยอดซื้อใน{yearLabel}
          {searched.warehouse ? ` คลัง ${searched.warehouse}` : ""}
          {searched.suppliers.length > 0 ? ` ของซัพพลายเออร์ที่เลือก` : ""} ลองขยายช่วงปีหรือเอาตัวกรองออก
        </div>
      )}

      {/* Results */}
      {suppliers.length > 0 && (
        <div
          aria-busy={loading}
          className={`flex flex-col gap-6 transition-opacity ${loading ? "opacity-60" : ""}`}
        >
          {/* Summary bar */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 bg-indigo-50 border border-indigo-100 rounded-xl dark:bg-indigo-500/10">
            <span className="basis-full text-[11px] text-indigo-600 dark:text-indigo-300">
              {yearLabel} · คลัง: {searched.warehouse || "ทั้งหมด"} · ซัพพลายเออร์:{" "}
              {searched.suppliers.length > 0 ? `เลือก ${searched.suppliers.length} ราย` : "ทั้งหมด"}
            </span>
            <span className="text-xs font-bold text-indigo-700 dark:text-indigo-200">
              {suppliers.length} ซัพพลายเออร์
            </span>
            <span className="text-xs text-indigo-500 dark:text-indigo-300">
              {suppliers.reduce((s, x) => s + x.groups.length, 0)} กลุ่มสินค้า
            </span>
            <span className="text-xs text-indigo-500 dark:text-indigo-300">
              {suppliers.reduce((s, x) => s + x.groups.reduce((gs, g) => gs + g.products.length, 0), 0)} รหัสสินค้า
            </span>
            <span className="ml-auto text-sm font-extrabold text-indigo-800 dark:text-indigo-100 tabular-nums">
              รวมทั้งหมด ฿{fmt(grandTotal)}
            </span>
            <button
              type="button"
              onClick={() => exportExcel(suppliers, years, fileTag)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors"
              title="ชีตแรก 1 แถวต่อซัพพลายเออร์ · ชีตสองรายละเอียดรายรหัสสินค้า (ทุกซัพพลายเออร์ที่ค้นได้)"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
              </svg>
              ดาวน์โหลด Excel
            </button>
          </div>

          {/* Table: headers, total and rows share one min-width and scroll sideways
              together on narrow screens; on wide screens it stays un-clipped so the
              header row can stick to the top. */}
          <div className="overflow-x-auto lg:overflow-visible pb-1">
            <div className="flex flex-col gap-6" style={{ minWidth }}>
              {/* Column headers */}
              <ColumnHeaders years={years} colW={colW} />

              {/* Grand total row */}
              <div className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 border border-indigo-600 rounded-xl text-white">
                <span className="text-xs font-bold flex-1 min-w-0 truncate">รวมทุกซัพพลายเออร์</span>
                {years.map(y => (
                  <span
                    key={y}
                    className="tabular-nums text-right text-xs font-semibold shrink-0"
                    style={{ width: colW }}
                  >
                    {grandYearly[y] ? fmtM(grandYearly[y]) : <span className="opacity-30">—</span>}
                  </span>
                ))}
                <span
                  className="tabular-nums text-right text-sm font-extrabold shrink-0"
                  style={{ width: colW }}
                >
                  ฿{fmtM(grandTotal)}
                </span>
                <span className="tabular-nums text-right text-xs font-bold text-emerald-200 shrink-0 w-20">
                  {fmtQty(grandQty)}
                </span>
              </div>

              {/* Supplier blocks — key carries the search id so expand state resets per search */}
              <div className="flex flex-col gap-4">
                {visibleSuppliers.map((s, i) => (
                  <SupplierBlock
                    key={`${searched.id}-${s.ซัพพลายเออร์}`}
                    supplier={s}
                    years={years}
                    colW={colW}
                    rank={i + 1}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Paging */}
          {suppliers.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-gray-500">
              <span>แสดง {visibleSuppliers.length} จาก {suppliers.length} ราย</span>
              {remaining > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                    className="px-4 py-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 shadow-sm"
                  >
                    แสดงเพิ่มอีก {Math.min(PAGE_SIZE, remaining)} ราย
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(suppliers.length)}
                    className="text-indigo-600 dark:text-indigo-300 hover:underline"
                  >
                    แสดงทั้งหมด
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
