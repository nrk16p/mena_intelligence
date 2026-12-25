// app/repair-daily/history/page.tsx
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Edit2, Copy, CheckCircle, RotateCw } from "lucide-react"
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList } from "recharts"
import { todayISO, vsToTemplateVars, garageToTemplateVars, renderTemplate, toThaiDate, toThaiDayMonth, toThaiMonthLabel, upgradeVsTemplate, DEFAULT_VS_TEMPLATE, DEFAULT_GARAGE_TEMPLATE } from "@/lib/repair-daily"
import type { VSRecord, GarageRecord } from "@/lib/repair-daily"

function monthRange(offset = 0) {
  // month math from the Bangkok date, so server render and browser agree (no month overflow either)
  const [y0, m0] = todayISO().split("-").map(Number)
  const total = y0 * 12 + (m0 - 1) + offset
  const y = Math.floor(total / 12)
  const month = total - y * 12 + 1
  const m = String(month).padStart(2, "0")
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate()
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${last}`, label: toThaiMonthLabel(y, month) }
}

type MonthData = { key: string; ok: boolean; vs: VSRecord[]; garage: GarageRecord[] }

async function getList<T>(url: string, signal: AbortSignal): Promise<T[]> {
  const res = await fetch(url, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.success || !Array.isArray(json.data)) throw new Error("load failed")
  return json.data as T[]
}

const TH_CLS = "px-2 sm:px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap"
const TD_CLS = "px-2 sm:px-4 py-3 text-right text-gray-700 dark:text-gray-300"
const TOOLTIP_STYLE = { borderRadius: 8, fontSize: 12, border: "1px solid #E5E7EB", color: "#111827" }
const ICON_BTN = "p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/8 transition-colors"

export default function HistoryPage() {
  const router = useRouter()
  const [tab, setTab] = useState<"vs" | "garage">("vs")
  const [monthOffset, setMonthOffset] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [month, setMonth] = useState<MonthData | null>(null)
  const [templates, setTemplates] = useState({ vs: DEFAULT_VS_TEMPLATE, garage: DEFAULT_GARAGE_TEMPLATE })
  const [copiedDate, setCopiedDate] = useState<string | null>(null)
  const [copyError, setCopyError] = useState(false)

  const range = monthRange(monthOffset)
  const loadKey = `${range.from}#${reloadTick}`
  // only show data that belongs to the month on screen
  const loading = month?.key !== loadKey
  const loadError = !loading && !month?.ok
  const vsData = !loading && month ? month.vs : []
  const garageData = !loading && month ? month.garage : []

  useEffect(() => {
    let cancelled = false
    fetch("/api/repair-daily/templates")
      .then(r => r.json())
      .then(j => {
        if (cancelled || !j?.success) return
        setTemplates({
          vs: typeof j.vs === "string" && j.vs ? upgradeVsTemplate(j.vs) : DEFAULT_VS_TEMPLATE,
          garage: typeof j.garage === "string" && j.garage ? j.garage : DEFAULT_GARAGE_TEMPLATE,
        })
      })
      .catch(() => { /* keep the default templates */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const key = `${range.from}#${reloadTick}`
    const ctrl = new AbortController()
    Promise.all([
      getList<VSRecord>(`/api/repair-daily/vs?from=${range.from}&to=${range.to}`, ctrl.signal),
      getList<GarageRecord>(`/api/repair-daily/garage?from=${range.from}&to=${range.to}`, ctrl.signal),
    ]).then(([vs, garage]) => {
      if (ctrl.signal.aborted) return
      setMonth({
        key,
        ok: true,
        vs: vs.filter(r => typeof r?.date === "string").sort((a, b) => a.date.localeCompare(b.date)),
        garage: garage.filter(r => typeof r?.date === "string").sort((a, b) => a.date.localeCompare(b.date)),
      })
    }).catch(() => {
      if (ctrl.signal.aborted) return
      setMonth({ key, ok: false, vs: [], garage: [] })
    })
    return () => ctrl.abort()
  }, [range.from, range.to, reloadTick])

  async function copyLine(record: VSRecord | GarageRecord, type: "vs" | "garage") {
    const vars = type === "vs" ? vsToTemplateVars(record as VSRecord) : garageToTemplateVars(record as GarageRecord)
    const text = renderTemplate(type === "vs" ? templates.vs : templates.garage, vars)
    setCopyError(false)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedDate(record.date)
      setTimeout(() => setCopiedDate(null), 2000)
    } catch {
      setCopyError(true)
    }
  }

  const rows = tab === "vs" ? vsData : garageData
  const chartData = rows.map(r => ({
    day: String(parseInt(r.date.slice(8, 10))),
    label: toThaiDayMonth(r.date),
    closing_backlog: r.closing_backlog,
    completed_today: r.completed_today,
  }))
  const tooltipLabel = (_: unknown, payload: readonly { payload?: { label?: string } }[]) => payload?.[0]?.payload?.label ?? ""

  const TAB_ACTIVE = "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
  const TAB_IDLE = "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/8 hover:text-gray-900 dark:hover:text-white"

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">ประวัติรายงานซ่อม</h1>
        <div className="flex items-center gap-2">
          <button onClick={() => setMonthOffset(o => o - 1)} aria-label="เดือนก่อน" title="เดือนก่อน" className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/8 transition-colors">‹</button>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 w-24 text-center" aria-live="polite">{range.label}</span>
          <button onClick={() => setMonthOffset(o => Math.min(0, o + 1))} aria-label="เดือนถัดไป" title="เดือนถัดไป" className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/8 transition-colors disabled:opacity-40" disabled={monthOffset >= 0}>›</button>
        </div>
      </div>

      <div className="flex gap-1 rounded-lg border border-gray-200 dark:border-white/8 bg-gray-50 dark:bg-white/3 p-1 w-fit">
        {(["vs", "garage"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${tab === t ? TAB_ACTIVE : TAB_IDLE}`}>
            {t === "vs" ? "VS (ภาพรวม)" : "อู่ใน"}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-gray-400">กำลังโหลด...</p>}

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <span>โหลดประวัติเดือนนี้ไม่ได้ ลองใหม่อีกครั้ง</span>
          <button
            onClick={() => setReloadTick(t => t + 1)}
            className="flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 px-2.5 py-1 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
          >
            <RotateCw size={12} /> ลองใหม่
          </button>
        </div>
      )}

      {copyError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">คัดลอกไม่ได้ เบราว์เซอร์ไม่ให้ใช้คลิปบอร์ด ลองกดอีกครั้ง หรือเปิดหน้านี้ใน Chrome</p>
      )}

      {chartData.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-gray-100 dark:border-white/8 bg-white dark:bg-white/3 p-4 text-gray-500 dark:text-gray-400">
            <p className="text-xs font-medium mb-3">📈 คงค้างสิ้นวัน (Backlog Trend) · วันที่</p>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={chartData} margin={{ top: 18, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
                <XAxis dataKey="day" interval={0} tick={{ fontSize: 10, fill: "currentColor" }} />
                <YAxis tick={{ fontSize: 10, fill: "currentColor" }} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={tooltipLabel} />
                <Line type="monotone" dataKey="closing_backlog" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} name="คงค้าง" isAnimationActive={false}>
                  <LabelList dataKey="closing_backlog" position="top" fontSize={10} fill="currentColor" />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-xl border border-gray-100 dark:border-white/8 bg-white dark:bg-white/3 p-4 text-gray-500 dark:text-gray-400">
            <p className="text-xs font-medium mb-3">📊 ซ่อมเสร็จต่อวัน · วันที่</p>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData} margin={{ top: 18, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
                <XAxis dataKey="day" interval={0} tick={{ fontSize: 10, fill: "currentColor" }} />
                <YAxis tick={{ fontSize: 10, fill: "currentColor" }} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={tooltipLabel} cursor={{ fill: "currentColor", fillOpacity: 0.08 }} />
                <Bar dataKey="completed_today" fill="#059669" radius={[4, 4, 0, 0]} name="เสร็จ" isAnimationActive={false}>
                  <LabelList dataKey="completed_today" position="top" fontSize={10} fill="currentColor" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-gray-100 dark:border-white/8 bg-white dark:bg-white/3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-white/8">
              <th className={`text-left ${TH_CLS}`}>วันที่</th>
              <th className={`text-right ${TH_CLS}`}>ต้นวัน</th>
              {tab === "vs" ? (
                <>
                  <th className={`text-right ${TH_CLS}`}>รับใหม่</th>
                  <th className={`text-right ${TH_CLS}`}>เสร็จ</th>
                  <th className={`text-right ${TH_CLS}`}>สิ้นวัน</th>
                  <th className={`text-right ${TH_CLS}`}>อู่ใน</th>
                  <th className={`text-right ${TH_CLS}`}>อู่นอก</th>
                </>
              ) : (
                <>
                  <th className={`text-right ${TH_CLS}`}>รับเข้า</th>
                  <th className={`text-right ${TH_CLS}`}>เสร็จ</th>
                  <th className={`text-right ${TH_CLS}`}>สิ้นวัน</th>
                  <th className={`text-right ${TH_CLS}`}>เกินกำหนด</th>
                </>
              )}
              <th className="px-2 sm:px-4 py-3"><span className="sr-only">จัดการ</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading && !loadError && (
              <tr><td colSpan={tab === "vs" ? 8 : 7} className="text-center py-8 text-sm text-gray-400">ไม่มีข้อมูลในเดือนนี้</td></tr>
            )}
            {tab === "vs" && [...vsData].reverse().map(r => (
              <tr key={r.date} className="border-b border-gray-50 dark:border-white/4 hover:bg-gray-50 dark:hover:bg-white/3 transition-colors">
                <td className="px-2 sm:px-4 py-3 text-gray-700 dark:text-gray-300 font-mono text-xs whitespace-nowrap">{toThaiDate(r.date)}</td>
                <td className={TD_CLS}>{r.opening_backlog}</td>
                <td className={TD_CLS}>{r.new_repairs}</td>
                <td className={TD_CLS}>{r.completed_today}</td>
                <td className="px-2 sm:px-4 py-3 text-right font-semibold text-gray-900 dark:text-white">{r.closing_backlog}</td>
                <td className={TD_CLS}>{r.garage_in_count}</td>
                <td className={TD_CLS}>{r.garage_out_count}</td>
                <td className="px-2 sm:px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button onClick={() => router.push(`/repair-daily/vs?date=${r.date}`)} className={`${ICON_BTN} hover:text-gray-700 dark:hover:text-gray-200`} title="แก้ไข" aria-label={`แก้ไขรายงาน VS วันที่ ${toThaiDate(r.date)}`}><Edit2 size={13} /></button>
                    <button onClick={() => copyLine(r, "vs")} className={`${ICON_BTN} hover:text-emerald-600 dark:hover:text-emerald-400`} title="คัดลอก LINE" aria-label={`คัดลอกข้อความ LINE วันที่ ${toThaiDate(r.date)}`}>
                      {copiedDate === r.date ? <CheckCircle size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {tab === "garage" && [...garageData].reverse().map(r => (
              <tr key={r.date} className="border-b border-gray-50 dark:border-white/4 hover:bg-gray-50 dark:hover:bg-white/3 transition-colors">
                <td className="px-2 sm:px-4 py-3 text-gray-700 dark:text-gray-300 font-mono text-xs whitespace-nowrap">{toThaiDate(r.date)}</td>
                <td className={TD_CLS}>{r.opening_backlog}</td>
                <td className={TD_CLS}>{r.received_today}</td>
                <td className={TD_CLS}>{r.completed_today}</td>
                <td className="px-2 sm:px-4 py-3 text-right font-semibold text-gray-900 dark:text-white">{r.closing_backlog}</td>
                <td className={TD_CLS}>{r.overdue_count}</td>
                <td className="px-2 sm:px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button onClick={() => router.push(`/repair-daily/garage?date=${r.date}`)} className={`${ICON_BTN} hover:text-gray-700 dark:hover:text-gray-200`} title="แก้ไข" aria-label={`แก้ไขรายงานอู่ใน วันที่ ${toThaiDate(r.date)}`}><Edit2 size={13} /></button>
                    <button onClick={() => copyLine(r, "garage")} className={`${ICON_BTN} hover:text-emerald-600 dark:hover:text-emerald-400`} title="คัดลอก LINE" aria-label={`คัดลอกข้อความ LINE วันที่ ${toThaiDate(r.date)}`}>
                      {copiedDate === r.date ? <CheckCircle size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
