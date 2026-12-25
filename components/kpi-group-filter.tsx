"use client"

import { useEffect, useId, useRef, useState } from "react"
import { ChevronDown, Search } from "lucide-react"

// ตัวกรอง "กลุ่มสินค้า" แบบ multi-select ใช้ร่วมกันหลายหน้า KPI
// ทุกจุดกำหนดสีพื้นและสีตัวอักษรคู่กันทั้งโหมดสว่าง/มืด — กันชื่อกลุ่มเป็นตัวขาวบนพื้นขาว
export function GroupFilter({
  allGroups,
  selected,
  onChange,
  defaultGroups,
}: {
  allGroups: string[]
  selected: Set<string>
  onChange: (s: Set<string>) => void
  defaultGroups?: string[] // ชุดเริ่มต้น (เฉพาะอะไหล่) — ถ้ามี จะโชว์ปุ่มรีเซ็ต
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const toggle = (g: string) => {
    const s = new Set(selected)
    if (s.has(g)) s.delete(g)
    else s.add(g)
    onChange(s)
  }
  const close = (refocus = false) => {
    setOpen(false)
    setQ("")
    if (refocus) triggerRef.current?.focus()
  }

  // เปิดแล้วย้าย focus ไปช่องค้นหา (มือถือ focus ที่แผงแทน ไม่ให้คีย์บอร์ดเด้งบังรายการ) · กด Esc ปิดแล้วคืน focus ให้ปุ่ม
  useEffect(() => {
    if (!open) return
    if (window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus()
    else panelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setOpen(false)
      setQ("")
      triggerRef.current?.focus()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open])

  const query = q.trim().toLowerCase()
  const shown = query ? allGroups.filter((g) => g.toLowerCase().includes(query)) : allGroups
  const filtering = selected.size < allGroups.length

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer text-gray-900 dark:text-gray-100 ${
          filtering
            ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-500/15"
            : "border-gray-200 bg-white hover:bg-gray-50 dark:border-white/10 dark:bg-neutral-900 dark:hover:bg-white/5"
        }`}
      >
        <Search size={14} aria-hidden="true" /> กรองกลุ่มสินค้า ({selected.size}/{allGroups.length}) <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <>
          <div onClick={() => close()} className="fixed inset-0 z-30" />
          <div
            ref={panelRef}
            tabIndex={-1}
            id={panelId}
            role="dialog"
            aria-label="เลือกกลุ่มสินค้า"
            className="absolute right-0 top-[calc(100%+6px)] z-31 flex w-[300px] max-w-[calc(100vw-24px)] max-h-[400px] flex-col rounded-xl border border-gray-200 bg-white p-2.5 text-gray-900 shadow-[0_8px_24px_rgba(0,0,0,.12)] outline-none dark:border-white/10 dark:bg-neutral-900 dark:text-gray-100"
          >
            <div className="mb-2 flex flex-wrap gap-2">
              {defaultGroups && (
                <button type="button" onClick={() => onChange(new Set(defaultGroups))} className={`${MINI_BTN} border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-500/15 dark:text-blue-300`}>เฉพาะอะไหล่</button>
              )}
              <button type="button" onClick={() => onChange(new Set(allGroups))} className={`${MINI_BTN} ${MINI_PLAIN}`}>เลือกทั้งหมด</button>
              <button type="button" onClick={() => onChange(new Set())} className={`${MINI_BTN} ${MINI_PLAIN}`}>ล้าง</button>
            </div>
            <input
              ref={searchRef}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหากลุ่ม…"
              aria-label="ค้นหากลุ่มสินค้า"
              className="mb-1.5 box-border w-full rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] text-gray-900 placeholder:text-gray-400 dark:border-white/10 dark:bg-neutral-800 dark:text-gray-100 dark:placeholder:text-gray-500"
            />
            {selected.size === 0 && (
              <div className="px-1 pt-0.5 pb-1.5 text-xs text-amber-700 dark:text-amber-400">ยังไม่ได้เลือกกลุ่ม — ติ๊กอย่างน้อย 1 กลุ่ม</div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {shown.map((g) => (
                <label key={g} title={g} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-[5px] text-[13px] text-gray-900 hover:bg-gray-50 dark:text-gray-100 dark:hover:bg-white/5">
                  <input type="checkbox" checked={selected.has(g)} onChange={() => toggle(g)} />
                  <span className="truncate">{g}</span>
                </label>
              ))}
              {shown.length === 0 && (
                <div className="px-1 py-2 text-[12.5px] text-gray-500 dark:text-gray-400">ไม่พบกลุ่มที่ค้นหา</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const MINI_BTN = "flex-1 cursor-pointer rounded-md border px-2 py-[5px] text-xs font-semibold"
const MINI_PLAIN = "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10"
