"use client"

import { pill } from "./dash"
import { useMemo, useRef, useState } from "react"
import { Check, ChevronDown, Search, X } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/**
 * Fleet / แพล้นท์ filter as a type-to-search list (user 6/12/69: "ตัวกรองทั้งหมดเป็น auto completed search").
 * Opens with an Animate UI popover; type to narrow, ↑↓ Enter to pick, Esc to close. "" = all.
 */
export function FilterCombo({ label, value, set, all, items, dark }: { label: string; value: string; set: (v: string) => void; all: string; items: string[]; dark?: boolean }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [hi, setHi] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return ["", ...items.filter((x) => !s || x.toLowerCase().includes(s))]
  }, [items, q])
  const at = Math.min(hi, list.length - 1)
  const pick = (v: string) => { set(v); setOpen(false); setQ(""); setHi(0) }
  const move = (i: number) => {
    setHi(i)
    listRef.current?.children[i]?.scrollIntoView({ block: "nearest" })
  }
  const on = !!value
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setQ(""); setHi(0) } }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label}
          className={dark ? `${pill(on)} max-w-72` : `inline-flex h-9 min-w-[150px] max-w-[220px] items-center justify-between gap-1.5 rounded-lg border px-3 text-[13px] ${on
            ? "border-(--dash-ink-2) bg-(--dash-hover) text-(--s1)"
            : "border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink)"}`}>
          {dark && <span className={on ? "text-(--dash-mut)" : "text-white/65"}>{label}</span>}
          <span className={`truncate ${dark ? "font-semibold" : ""}`}>{value || all}</span>
          {on
            ? <X className={`size-3.5 shrink-0 ${dark ? "text-(--dash-mut)" : "text-(--s1)"}`} aria-label={`ล้าง ${label}`} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); set("") }} />
            : <ChevronDown className={`size-3.5 shrink-0 ${dark ? "text-white/70" : "text-(--dash-mut)"}`} />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <div className="relative border-b border-(--dash-grid)">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--dash-mut)" />
          <input autoFocus role="combobox" aria-expanded aria-controls={`combo-${label}`} aria-activedescendant={`combo-${label}-${at}`}
            placeholder={`ค้น${label}`} value={q}
            onChange={(e) => { setQ(e.target.value); setHi(0) }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); move(Math.min(at + 1, list.length - 1)) }
              else if (e.key === "ArrowUp") { e.preventDefault(); move(Math.max(at - 1, 0)) }
              else if (e.key === "Enter") { e.preventDefault(); if (list[at] != null) pick(list[at]) }
            }}
            className="h-9 w-full bg-transparent pl-8 pr-2 text-[13px] outline-none" />
        </div>
        <ul ref={listRef} id={`combo-${label}`} role="listbox" aria-label={label} className="max-h-72 overflow-auto py-1">
          {list.map((v, i) => (
            <li key={v || "__all"} id={`combo-${label}-${i}`} role="option" aria-selected={v === value}
              onMouseDown={(e) => { e.preventDefault(); pick(v) }} onMouseEnter={() => setHi(i)}
              className={`flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-[13px] ${i === at ? "bg-(--dash-hover)" : ""} ${v ? "" : "text-(--dash-mut)"}`}>
              <Check className={`size-3.5 shrink-0 ${v === value ? "text-(--s1)" : "invisible"}`} />
              <span className="truncate">{v || all}</span>
            </li>
          ))}
          {list.length === 1 && <li className="px-2.5 py-2 text-[12px] text-(--dash-mut)">ไม่พบ “{q}”</li>}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
