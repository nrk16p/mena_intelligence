"use client"

import { useEffect, useId, useRef, useState } from "react"

// ตัวกรอง "กลุ่มสินค้า" แบบ multi-select ใช้ร่วมกันหลายหน้า KPI
// สีกำหนดเองทุกจุด (แผงพื้นขาว) — กันโหมดมืดทำชื่อกลุ่มเป็นตัวขาวบนพื้นขาว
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
  const border = "#E5E7EB"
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
    <div style={{ position: "relative", display: "inline-block" }}>
      <button
        ref={triggerRef}
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        style={{
          padding: "6px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
          border: `1px solid ${filtering ? "#2563EB" : border}`,
          background: filtering ? "#EFF6FF" : "#fff",
          color: "#111827", display: "inline-flex", alignItems: "center", gap: 6,
        }}
      >
        <span aria-hidden>🔎</span> กรองกลุ่มสินค้า ({selected.size}/{allGroups.length}) <span aria-hidden>▾</span>
      </button>
      {open && (
        <>
          <div onClick={() => close()} style={{ position: "fixed", inset: 0, zIndex: 30 }} />
          <div
            ref={panelRef}
            tabIndex={-1}
            id={panelId}
            role="dialog"
            aria-label="เลือกกลุ่มสินค้า"
            style={{
              position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 31,
              width: 300, maxWidth: "calc(100vw - 24px)", maxHeight: 400, display: "flex", flexDirection: "column",
              background: "#fff", color: "#111827", outline: "none",
              border: `1px solid ${border}`, borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,.12)", padding: 10,
            }}
          >
            <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              {defaultGroups && (
                <button onClick={() => onChange(new Set(defaultGroups))} style={{ ...miniBtn, background: "#EFF6FF", borderColor: "#2563EB", color: "#1D4ED8" }}>เฉพาะอะไหล่</button>
              )}
              <button onClick={() => onChange(new Set(allGroups))} style={miniBtn}>เลือกทั้งหมด</button>
              <button onClick={() => onChange(new Set())} style={miniBtn}>ล้าง</button>
            </div>
            <input
              ref={searchRef}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหากลุ่ม…"
              aria-label="ค้นหากลุ่มสินค้า"
              style={{
                width: "100%", boxSizing: "border-box", padding: "6px 10px", marginBottom: 6, borderRadius: 6,
                border: `1px solid ${border}`, background: "#fff", color: "#111827", fontSize: 13,
              }}
            />
            {selected.size === 0 && (
              <div style={{ fontSize: 12, color: "#B45309", padding: "2px 4px 6px" }}>ยังไม่ได้เลือกกลุ่ม — ติ๊กอย่างน้อย 1 กลุ่ม</div>
            )}
            <div style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
              {shown.map((g) => (
                <label key={g} title={g} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 4px", fontSize: 13, cursor: "pointer", borderRadius: 6, color: "#111827" }}>
                  <input type="checkbox" checked={selected.has(g)} onChange={() => toggle(g)} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g}</span>
                </label>
              ))}
              {shown.length === 0 && (
                <div style={{ fontSize: 12.5, color: "#6B7280", padding: "8px 4px" }}>ไม่พบกลุ่มที่ค้นหา</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const miniBtn: React.CSSProperties = {
  flex: 1, padding: "5px 8px", borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: "pointer",
  border: "1px solid #E5E7EB", background: "#F9FAFB", color: "#374151",
}
