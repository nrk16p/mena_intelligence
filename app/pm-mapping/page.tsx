"use client"

import React, { Suspense, memo, useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { useSession } from "next-auth/react"
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react"

// ── Types ─────────────────────────────────────────────────────────────────────

type PmClass = "PM1" | "PM2" | "PM3" | null

type Item = {
  รหัสสินค้า:  string
  ชื่อสินค้า:  string
  กลุ่มสินค้า: string
  total_cost:   number
  records:      number
  pm_class:     PmClass
  updated_by:   string | null
}

type GroupRow = {
  group:      string
  items:      Item[]
  total_cost: number
  mapped:     number
}

// ── Constants ─────────────────────────────────────────────────────────────────

const PM_OPTIONS: Exclude<PmClass, null>[] = ["PM1", "PM2", "PM3"]

const PM_STYLE: Record<string, { active: string; badge: string }> = {
  PM1: {
    active: "bg-blue-600 text-white border-blue-600",
    badge:  "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
  },
  PM2: {
    active: "bg-amber-500 text-white border-amber-500",
    badge:  "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  PM3: {
    active: "bg-violet-600 text-white border-violet-600",
    badge:  "bg-violet-50 text-violet-600 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
  },
}

// rows shown per group before "แสดงเพิ่ม" (long tables are paged)
const PAGE_SIZE = 20

const fmt = (n: number) =>
  (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 })

const hasDraft = (drafts: Record<string, PmClass>, code: string) =>
  Object.prototype.hasOwnProperty.call(drafts, code)

// res.json() throws on an HTML error page (502/504 from the backend, login redirect)
type ApiResp = { success?: boolean; data?: unknown; error?: string }
async function readJson(res: Response): Promise<ApiResp | null> {
  try { return (await res.json()) as ApiResp } catch { return null }
}

const AUTH_MSG = "หลุดจากระบบหรือไม่มีสิทธิ์ ลองเข้าสู่ระบบใหม่"

// ── Row ───────────────────────────────────────────────────────────────────────

const ItemRow = memo(function ItemRow({
  it, cls, isDirty, disabled, onSet,
}: {
  it:       Item
  cls:      PmClass
  isDirty:  boolean
  disabled: boolean
  onSet:    (it: Item, cls: PmClass) => void
}) {
  const savedBy = !isDirty && it.pm_class && it.updated_by ? it.updated_by : null
  return (
    <tr className={`border-b last:border-b-0 ${isDirty ? "bg-amber-50/50 dark:bg-amber-500/10" : "hover:bg-gray-50/60 dark:hover:bg-white/5"}`}>
      <td className="hidden px-5 py-2 font-mono text-xs text-gray-600 sm:table-cell">{it.รหัสสินค้า}</td>
      <td className="px-3 py-2 text-gray-800 dark:text-gray-100">
        <span className="block font-mono text-[11px] text-gray-500 sm:hidden">{it.รหัสสินค้า}</span>
        <span className="break-words">{it.ชื่อสินค้า}</span>
        <span className="block text-xs tabular-nums text-gray-500 sm:hidden">฿{fmt(it.total_cost)} · {it.records} ครั้ง</span>
        {savedBy && (
          <span className="block text-[10px] text-gray-400" title={savedBy}>ตั้งโดย {savedBy.split("@")[0]}</span>
        )}
      </td>
      <td className="hidden px-3 py-2 text-right tabular-nums text-gray-800 dark:text-gray-100 sm:table-cell">฿{fmt(it.total_cost)}</td>
      <td className="hidden px-3 py-2 text-right tabular-nums text-xs text-gray-400 md:table-cell">{it.records}</td>
      <td className="px-3 py-2 sm:px-5">
        <div className="flex items-center justify-end gap-1">
          {isDirty && <span className="mr-1 text-[10px] text-amber-500" title="ยังไม่บันทึก">●</span>}
          {PM_OPTIONS.map((pm) => {
            const active = cls === pm
            return (
              <button
                key={pm}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                aria-label={`${it.รหัสสินค้า} เป็น ${pm}`}
                onClick={() => onSet(it, active ? null : pm)}
                title={active ? "กดอีกครั้งเพื่อล้าง" : `ตั้งเป็น ${pm}`}
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 sm:px-2.5 ${
                  active
                    ? PM_STYLE[pm].active
                    : "border-gray-200 text-gray-300 hover:border-gray-300 hover:text-gray-500 dark:border-white/15 dark:text-gray-500 dark:hover:text-gray-300"
                }`}
              >
                {pm}
              </button>
            )
          })}
        </div>
      </td>
    </tr>
  )
})

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PmMappingPage() {
  return (
    <Suspense fallback={<div className="text-sm text-gray-400">กำลังโหลด…</div>}>
      <PmMappingContent />
    </Suspense>
  )
}

function PmMappingContent() {
  const searchParams = useSearchParams()
  const { data: session } = useSession()

  const [items, setItems]         = useState<Item[]>([])
  const [loading, setLoading]     = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  // pending edits: code → new pm_class (null = clear)
  const [drafts, setDrafts]       = useState<Record<string, PmClass>>({})
  const [saving, setSaving]       = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt]     = useState<Date | null>(null)

  const [search, setSearch]             = useState("")
  // /pm-mapping?unmapped=1 (link from PM Cost "ยังไม่ mapping") opens with the filter on
  const [unmappedOnly, setUnmappedOnly] = useState(() => searchParams.get("unmapped") === "1")
  const [collapsed, setCollapsed]       = useState<Set<string>>(new Set())
  const [rowLimit, setRowLimit]         = useState<Record<string, number>>({})

  // ── Load ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const ctrl = new AbortController()
    const run = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const res = await fetch("/api/pm-mapping", { signal: ctrl.signal })
        if (res.status === 401 || res.status === 403) throw new Error(AUTH_MSG)
        const json = await readJson(res)
        if (!res.ok || !json?.success || !Array.isArray(json.data)) {
          throw new Error(`โหลดรายการไม่ได้ (รหัส ${res.status}) ลองกดโหลดใหม่`)
        }
        setItems(json.data as Item[])
      } catch (e) {
        if (ctrl.signal.aborted) return
        setLoadError(
          e instanceof TypeError ? "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ เช็กเน็ตแล้วกดโหลดใหม่"
            : (e instanceof Error && e.message) || "โหลดรายการไม่ได้ ลองกดโหลดใหม่"
        )
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }
    run()
    return () => ctrl.abort()
  }, [reloadKey])

  // ── Derived ─────────────────────────────────────────────────────────────────
  const effectiveClass = (it: Item): PmClass =>
    hasDraft(drafts, it.รหัสสินค้า) ? drafts[it.รหัสสินค้า] : it.pm_class

  const mappedCount = useMemo(
    () => items.filter((it) => effectiveClass(it) !== null).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, drafts]
  )

  const pmTotals = useMemo(() => {
    const t: Record<string, { count: number; cost: number }> = {
      PM1: { count: 0, cost: 0 }, PM2: { count: 0, cost: 0 }, PM3: { count: 0, cost: 0 },
    }
    items.forEach((it) => {
      const c = effectiveClass(it)
      if (c) { t[c].count += 1; t[c].cost += Number(it.total_cost) || 0 }
    })
    return t
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, drafts])

  const q = search.trim().toLowerCase()
  const filterActive = q !== "" || unmappedOnly

  const groups = useMemo<GroupRow[]>(() => {
    const filtered = items.filter((it) => {
      // filter on the saved value so a row stays visible (amber dot) after it is clicked, until Save
      if (unmappedOnly && it.pm_class !== null) return false
      if (!q) return true
      return (
        String(it.รหัสสินค้า ?? "").toLowerCase().includes(q) ||
        String(it.ชื่อสินค้า ?? "").toLowerCase().includes(q) ||
        String(it.กลุ่มสินค้า ?? "").toLowerCase().includes(q)
      )
    })
    const map = new Map<string, Item[]>()
    filtered.forEach((it) => {
      const g = it.กลุ่มสินค้า || "ไม่ระบุกลุ่ม"
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(it)
    })
    return Array.from(map.entries())
      .map(([group, its]) => ({
        group,
        items:      its.sort((a, b) => b.total_cost - a.total_cost),
        total_cost: its.reduce((s, i) => s + (Number(i.total_cost) || 0), 0),
        mapped:     its.filter((i) => effectiveClass(i) !== null).length,
      }))
      .sort((a, b) => b.total_cost - a.total_cost)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, drafts, q, unmappedOnly])

  const dirtyCount = Object.keys(drafts).length

  // unsaved edits: warn before the tab closes/reloads or a menu link leaves the page
  useEffect(() => {
    if (!dirtyCount) return
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = "" }
    const onLinkClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      if (!window.confirm(`มี ${dirtyCount} รายการยังไม่บันทึก ออกจากหน้านี้เลยไหม (ที่แก้จะหาย)`)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener("beforeunload", onUnload)
    document.addEventListener("click", onLinkClick, true)
    return () => {
      window.removeEventListener("beforeunload", onUnload)
      document.removeEventListener("click", onLinkClick, true)
    }
  }, [dirtyCount])

  // ── Actions ─────────────────────────────────────────────────────────────────
  const setItemClass = useCallback((it: Item, cls: PmClass) => {
    setDrafts((prev) => {
      const next = { ...prev }
      if (cls === it.pm_class) delete next[it.รหัสสินค้า]   // back to saved state
      else next[it.รหัสสินค้า] = cls
      return next
    })
  }, [])

  const bulkAssign = (groupItems: Item[], cls: PmClass) => {
    // rows already set to another PM would be overwritten → ask first
    const overwrite = groupItems.filter((it) => {
      const c = effectiveClass(it)
      return c !== null && c !== cls
    }).length
    if (overwrite > 0 && !window.confirm(
      cls
        ? `มี ${overwrite} รายการที่ตั้ง PM อื่นไว้แล้ว จะเปลี่ยนเป็น ${cls} ทั้งหมด ต่อเลยไหม`
        : `จะล้าง PM ${overwrite} รายการที่ตั้งไว้แล้ว ต่อเลยไหม`
    )) return
    setDrafts((prev) => {
      const next = { ...prev }
      groupItems.forEach((it) => {
        if (cls === it.pm_class) delete next[it.รหัสสินค้า]
        else next[it.รหัสสินค้า] = cls
      })
      return next
    })
  }

  const discard = () => {
    if (!dirtyCount || saving) return
    if (!window.confirm(`ยกเลิก ${dirtyCount} รายการที่แก้ไว้ กลับไปค่าที่บันทึกล่าสุด?`)) return
    setDrafts({})
    setSaveError(null)
  }

  const save = async () => {
    if (!dirtyCount || saving) return
    // snapshot: only what is sent gets merged/cleared after the save
    const sent = drafts
    setSaving(true)
    setSaveError(null)
    try {
      const byCode = new Map(items.map((it) => [it.รหัสสินค้า, it]))
      const payload = Object.entries(sent).map(([code, cls]) => {
        const it = byCode.get(code)
        return {
          รหัสสินค้า:  code,
          ชื่อสินค้า:  it?.ชื่อสินค้า ?? "",
          กลุ่มสินค้า: it?.กลุ่มสินค้า ?? "",
          pm_class:     cls,
        }
      })
      const res = await fetch("/api/pm-mapping", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ items: payload }),
      })
      if (res.status === 401 || res.status === 403) throw new Error(`บันทึกไม่สำเร็จ ${AUTH_MSG} รายการที่แก้ยังอยู่`)
      const json = await readJson(res)
      if (!res.ok || !json?.success) {
        throw new Error(`บันทึกไม่สำเร็จ (รหัส ${res.status}) รายการที่แก้ยังอยู่ กดบันทึกอีกครั้ง`)
      }
      const me = session?.user?.email ?? null
      setItems((prev) => prev.map((it) =>
        hasDraft(sent, it.รหัสสินค้า)
          ? { ...it, pm_class: sent[it.รหัสสินค้า], updated_by: me ?? it.updated_by }
          : it
      ))
      setDrafts((prev) => {
        const next = { ...prev }
        for (const [code, cls] of Object.entries(sent)) {
          if (hasDraft(next, code) && next[code] === cls) delete next[code]
        }
        return next
      })
      setSavedAt(new Date())
    } catch (e) {
      setSaveError(
        e instanceof TypeError
          ? "บันทึกไม่สำเร็จ เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ รายการที่แก้ยังอยู่ กดบันทึกอีกครั้ง"
          : (e instanceof Error && e.message) || "บันทึกไม่สำเร็จ รายการที่แก้ยังอยู่ กดบันทึกอีกครั้ง"
      )
    } finally {
      setSaving(false)
    }
  }

  const toggleGroup = (g: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(g)) next.delete(g)
      else next.add(g)
      return next
    })
  }

  const allCollapsed = groups.length > 0 && groups.every((g) => collapsed.has(g.group))

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">ตั้งค่ารหัสงาน PM</h1>
            <span className="text-xs text-gray-400">PM Mapping</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 tracking-wide dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              PM ความเย็น · PM น้ำมันเครื่อง · PM ช่วงล่าง
            </span>
          </div>
          <p className="text-xs text-gray-400">กำหนด PM1 / PM2 / PM3 ให้แต่ละรหัสสินค้า ใช้ทำรายงาน PM Cost</p>
        </div>
        {savedAt && !dirtyCount && (
          <span className="text-xs text-emerald-600 dark:text-emerald-400" role="status">
            ✓ บันทึกแล้ว {savedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>

      {/* Load error */}
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 dark:border-red-500/40 dark:hover:bg-red-500/20"
          >
            <RotateCcw size={12} aria-hidden="true" /> {loading ? "กำลังโหลด…" : "โหลดใหม่"}
          </button>
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border bg-white px-5 py-4">
          <p className="text-xs text-gray-400">ความคืบหน้า</p>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {mappedCount}<span className="text-sm font-medium text-gray-400"> / {items.length}</span>
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: items.length ? `${(mappedCount / items.length) * 100}%` : "0%" }}
            />
          </div>
        </div>
        {PM_OPTIONS.map((pm) => (
          <div key={pm} className="rounded-2xl border bg-white px-5 py-4">
            <p className="text-xs text-gray-400">{pm}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{pmTotals[pm].count}<span className="text-sm font-medium text-gray-400"> รายการ</span></p>
            <p className="mt-0.5 text-xs text-gray-400">฿{fmt(pmTotals[pm].cost)}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหา รหัสสินค้า / ชื่อสินค้า / กลุ่มสินค้า…"
          aria-label="ค้นหารหัส ชื่อ หรือกลุ่มสินค้า"
          className="w-full rounded-xl border px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 sm:w-72"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={unmappedOnly}
            onChange={(e) => setUnmappedOnly(e.target.checked)}
            className="h-4 w-4 rounded accent-emerald-600"
          />
          แสดงเฉพาะที่ยังไม่กำหนด
        </label>
        <button
          type="button"
          onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(groups.map((g) => g.group)))}
          className="rounded-xl border px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50 dark:hover:bg-white/5"
        >
          {allCollapsed ? "ขยายทั้งหมด" : "ย่อทั้งหมด"}
        </button>
        {loading && items.length > 0 && (
          <span className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-400 animate-pulse motion-reduce:animate-none">กำลังโหลด…</span>
        )}
      </div>

      {/* Groups */}
      <div className="space-y-3">
        {loading && items.length === 0 && (
          <div aria-busy="true" aria-label="กำลังโหลดรายการ" className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-gray-100 motion-reduce:animate-none" />
            ))}
          </div>
        )}
        {!loading && !loadError && groups.length === 0 && (
          <div className="rounded-2xl border bg-white px-5 py-10 text-center text-sm text-gray-400">
            {items.length === 0
              ? "ยังไม่มีรายการเบิกงาน PM"
              : unmappedOnly && !q
                ? "✓ กำหนด PM ครบทุกรายการแล้ว"
                : "ไม่พบรายการที่ค้นหา ลองคำอื่นหรือปิดตัวกรอง"}
          </div>
        )}
        {groups.map((g) => {
          const isCollapsed = collapsed.has(g.group)
          const limit = rowLimit[g.group] ?? PAGE_SIZE
          const shown = g.items.slice(0, limit)
          const rest  = g.items.length - shown.length
          return (
            <div key={g.group} className="overflow-hidden rounded-2xl border bg-white">
              {/* Group header */}
              <div className="flex flex-wrap items-center gap-3 border-b bg-gray-50/70 px-3 py-3 dark:bg-white/5 sm:px-5">
                <button
                  type="button"
                  onClick={() => toggleGroup(g.group)}
                  aria-expanded={!isCollapsed}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  {isCollapsed
                    ? <ChevronRight size={14} className="shrink-0 text-gray-400" aria-hidden="true" />
                    : <ChevronDown size={14} className="shrink-0 text-gray-400" aria-hidden="true" />}
                  <span className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{g.group}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    g.mapped === g.items.length ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-gray-100 text-gray-400"
                  }`}>
                    {g.mapped}/{g.items.length}
                  </span>
                  <span className="shrink-0 text-xs text-gray-400">฿{fmt(g.total_cost)}</span>
                </button>
                {/* Bulk assign — applies to every row that matches the current filter */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-gray-400">
                    {filterActive ? `ที่กรองไว้ ${g.items.length} รายการ →` : "ทั้งกลุ่ม →"}
                  </span>
                  {PM_OPTIONS.map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      disabled={saving}
                      onClick={() => bulkAssign(g.items, pm)}
                      aria-label={`ตั้ง${filterActive ? `ที่กรองไว้ ${g.items.length} รายการในกลุ่ม` : "ทั้งกลุ่ม"} ${g.group} เป็น ${pm}`}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 ${PM_STYLE[pm].badge}`}
                    >
                      {pm}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => bulkAssign(g.items, null)}
                    aria-label={`ล้าง PM ${filterActive ? `ที่กรองไว้ ${g.items.length} รายการในกลุ่ม` : "ทั้งกลุ่ม"} ${g.group}`}
                    className="rounded-lg border px-2.5 py-1 text-[11px] font-medium text-gray-400 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/10"
                  >
                    ล้าง
                  </button>
                </div>
              </div>

              {/* Items */}
              {!isCollapsed && (
                <>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-[11px] text-gray-400">
                        <th className="hidden px-5 py-2 font-medium sm:table-cell">รหัสสินค้า</th>
                        <th className="px-3 py-2 font-medium">ชื่อสินค้า</th>
                        <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">ต้นทุนรวม</th>
                        <th className="hidden px-3 py-2 text-right font-medium md:table-cell">จำนวนครั้ง</th>
                        <th className="px-3 py-2 text-right font-medium sm:px-5">กลุ่ม PM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((it) => (
                        <ItemRow
                          key={it.รหัสสินค้า}
                          it={it}
                          cls={effectiveClass(it)}
                          isDirty={hasDraft(drafts, it.รหัสสินค้า)}
                          disabled={saving}
                          onSet={setItemClass}
                        />
                      ))}
                    </tbody>
                  </table>
                  {rest > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2 border-t px-3 py-2 text-xs">
                      <span className="text-gray-400">แสดง {shown.length} จาก {g.items.length}</span>
                      <button
                        type="button"
                        onClick={() => setRowLimit((p) => ({ ...p, [g.group]: limit + PAGE_SIZE }))}
                        className="rounded-lg border px-3 py-1 font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-white/5"
                      >
                        แสดงเพิ่ม {Math.min(PAGE_SIZE, rest)}
                      </button>
                      {rest > PAGE_SIZE && (
                        <button
                          type="button"
                          onClick={() => setRowLimit((p) => ({ ...p, [g.group]: g.items.length }))}
                          className="rounded-lg px-2 py-1 font-medium text-gray-500 hover:underline"
                        >
                          แสดงทั้งหมด
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>

      {/* Sticky save bar — stays in view on a long list while there are unsaved edits */}
      {(dirtyCount > 0 || saveError) && (
        <div className="sticky bottom-0 z-20 rounded-2xl border bg-white px-4 py-3 pr-16 shadow-lg sm:pr-20">
          {saveError && (
            <p role="alert" className="mb-2 text-xs font-medium text-red-600 dark:text-red-300">{saveError}</p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {dirtyCount > 0 && (
              <span className="mr-auto text-xs font-medium text-amber-600 dark:text-amber-400" role="status">
                {dirtyCount} รายการยังไม่บันทึก
              </span>
            )}
            <button
              type="button"
              onClick={discard}
              disabled={!dirtyCount || saving}
              className="rounded-xl border px-4 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/5"
            >
              ยกเลิกที่แก้
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!dirtyCount || saving}
              className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${
                dirtyCount && !saving
                  ? "bg-gray-900 text-white hover:bg-gray-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                  : "bg-gray-100 text-gray-300 dark:text-gray-600"
              }`}
            >
              {saving ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
