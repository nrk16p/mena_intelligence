"use client"

import { useEffect, useId, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { Copy, Save, CheckCircle, RotateCw } from "lucide-react"
import { todayISO, garageToTemplateVars, renderTemplate, toThaiDate, toCount, DEFAULT_GARAGE_TEMPLATE } from "@/lib/repair-daily"
import type { GarageRecord } from "@/lib/repair-daily"

const INPUT_CLS = "w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
const LABEL_CLS = "block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1"
const SECTION_CLS = "rounded-xl border border-gray-100 dark:border-white/8 bg-white dark:bg-white/3 p-5"

function NumInput({ label, value, onChange, disabled }: { label: string; value: number; onChange?: (v: number) => void; disabled?: boolean }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLS}>{label}</label>
      <input
        id={id}
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        value={value}
        onChange={e => onChange?.(toCount(e.target.value))}
        onWheel={e => e.currentTarget.blur()}
        disabled={disabled}
        className={INPUT_CLS}
      />
    </div>
  )
}

type LoadState = { key: string; status: "found" | "new" | "error" }

function GarageFormInner({ initialDate }: { initialDate: string | null }) {
  const dateId = useId()
  const supportId = useId()

  const [date, setDate] = useState(initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : todayISO())
  const [openingBacklog, setOpeningBacklog] = useState(0)
  const [receivedToday, setReceivedToday] = useState(0)
  const [completedToday, setCompletedToday] = useState(0)
  const [waitingQueue, setWaitingQueue] = useState(0)
  const [inRepair, setInRepair] = useState(0)
  const [waitingParts, setWaitingParts] = useState(0)
  const [waitingQc, setWaitingQc] = useState(0)
  const [onHold, setOnHold] = useState(0)
  const [overdueCount, setOverdueCount] = useState(0)
  const [targetComplete, setTargetComplete] = useState(0)
  const [urgentClose, setUrgentClose] = useState(0)
  const [urgentParts, setUrgentParts] = useState(0)
  const [teamReallocation, setTeamReallocation] = useState(0)
  const [supportNeeded, setSupportNeeded] = useState("")
  const [template, setTemplate] = useState(DEFAULT_GARAGE_TEMPLATE)
  const [lineText, setLineText] = useState("")
  const [savedKey, setSavedKey] = useState("")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [savedOk, setSavedOk] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadState, setLoadState] = useState<LoadState | null>(null)

  // loading = no answer yet for this date (stale answers for other dates are ignored)
  const loadKey = `${date}#${reloadTick}`
  const loading = loadState?.key !== loadKey
  const loadError = !loading && loadState?.status === "error"
  const isEdit = !loading && loadState?.status === "found"

  const closingBacklog = openingBacklog + receivedToday - completedToday
  const backlogChange = closingBacklog - openingBacklog
  const statusSum = waitingQueue + inRepair + waitingParts + waitingQc + onHold

  useEffect(() => {
    const key = `${date}#${reloadTick}`
    const ctrl = new AbortController()
    fetch(`/api/repair-daily/garage?from=${date}&to=${date}`, { signal: ctrl.signal })
      .then(async res => {
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.success || !Array.isArray(json.data)) throw new Error("load failed")
        return json.data as GarageRecord[]
      })
      .then(data => {
        if (ctrl.signal.aborted) return
        const r = data.find(x => String(x?.date ?? "").slice(0, 10) === date)
        const st = r?.status
        const nd = r?.next_day
        setOpeningBacklog(toCount(r?.opening_backlog))
        setReceivedToday(toCount(r?.received_today))
        setCompletedToday(toCount(r?.completed_today))
        setWaitingQueue(toCount(st?.waiting_queue))
        setInRepair(toCount(st?.in_repair))
        setWaitingParts(toCount(st?.waiting_parts))
        setWaitingQc(toCount(st?.waiting_qc))
        setOnHold(toCount(st?.on_hold))
        setOverdueCount(toCount(r?.overdue_count))
        setTargetComplete(toCount(nd?.target_complete))
        setUrgentClose(toCount(nd?.urgent_close))
        setUrgentParts(toCount(nd?.urgent_parts))
        setTeamReallocation(toCount(nd?.team_reallocation))
        setSupportNeeded(nd?.support_needed ?? "")
        setLoadState({ key, status: r ? "found" : "new" })
      })
      .catch(() => {
        if (ctrl.signal.aborted) return
        setLoadState({ key, status: "error" })
      })
    return () => ctrl.abort()
  }, [date, reloadTick])

  useEffect(() => {
    let cancelled = false
    fetch("/api/repair-daily/templates")
      .then(r => r.json())
      .then(j => { if (!cancelled && j?.success && typeof j.garage === "string" && j.garage) setTemplate(j.garage) })
      .catch(() => { /* keep the default template */ })
    return () => { cancelled = true }
  }, [])

  const record: GarageRecord = {
    date,
    opening_backlog: openingBacklog,
    received_today: receivedToday,
    completed_today: completedToday,
    closing_backlog: closingBacklog,
    backlog_change: backlogChange,
    status: { waiting_queue: waitingQueue, in_repair: inRepair, waiting_parts: waitingParts, waiting_qc: waitingQc, on_hold: onHold },
    overdue_count: overdueCount,
    next_day: { target_complete: targetComplete, urgent_close: urgentClose, urgent_parts: urgentParts, team_reallocation: teamReallocation, support_needed: supportNeeded },
  }
  const recordKey = JSON.stringify(record)
  const lineStale = !!lineText && savedKey !== recordKey
  const canSave = !!date && !loading && !loadError && !saving && closingBacklog >= 0

  async function handleSave() {
    if (!canSave) return
    setSaving(true)
    setSaveError("")
    setSavedOk(false)
    try {
      const res = await fetch("/api/repair-daily/garage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.success === false) {
        setSaveError(`บันทึกไม่สำเร็จ${json?.error ? ` (${json.error})` : ""} ลองกดบันทึกอีกครั้ง`)
        return
      }
      setLineText(renderTemplate(template, garageToTemplateVars(record)))
      setSavedKey(recordKey)
      setLoadState({ key: loadKey, status: "found" })
      setSavedOk(true)
      setTimeout(() => setSavedOk(false), 2000)
    } catch {
      setSaveError("บันทึกไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วกดบันทึกอีกครั้ง")
    } finally {
      setSaving(false)
    }
  }

  async function handleCopy() {
    setCopyError(false)
    try {
      await navigator.clipboard.writeText(lineText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyError(true)
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">สรุปงานอู่ใน</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {loading ? "กำลังโหลด..." : isEdit ? "แก้ไขรายการที่มีอยู่" : loadError ? "" : "บันทึกรายการใหม่"}
          </p>
        </div>
        <div>
          <label htmlFor={dateId} className={LABEL_CLS}>วันที่<span className="ml-1 text-gray-400">({toThaiDate(date)})</span></label>
          <input
            id={dateId}
            type="date"
            value={date}
            onChange={e => {
              if (!e.target.value) return
              setDate(e.target.value)
              setLineText("")
              setSaveError("")
            }}
            className={INPUT_CLS + " w-44"}
          />
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <span>โหลดข้อมูลวันที่นี้ไม่ได้ เลยปิดช่องกรอกไว้กันบันทึกทับ</span>
          <button
            onClick={() => setReloadTick(t => t + 1)}
            className="flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 px-2.5 py-1 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
          >
            <RotateCw size={12} /> ลองใหม่
          </button>
        </div>
      )}

      <fieldset disabled={loading || loadError} className="space-y-5 disabled:opacity-60">
        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">🔷 สรุปงานอู่ใน</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="คงค้างอู่ในต้นวัน (คัน)" value={openingBacklog} onChange={setOpeningBacklog} />
            <NumInput label="รับเข้าอู่ในวันนี้ (คัน)" value={receivedToday} onChange={setReceivedToday} />
            <NumInput label="ซ่อมเสร็จส่งมอบวันนี้ (คัน)" value={completedToday} onChange={setCompletedToday} />
            <div>
              <p className={LABEL_CLS}>คงค้างอู่ในสิ้นวัน (AUTO)</p>
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {closingBacklog} คัน {backlogChange !== 0 && <span className={backlogChange < 0 ? "text-green-600" : "text-red-500"}>({backlogChange > 0 ? "+" : ""}{backlogChange})</span>}
              </div>
            </div>
          </div>
          {closingBacklog < 0 && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">⚠️ ซ่อมเสร็จมากกว่าคงค้างต้นวัน + รับเข้า คงค้างสิ้นวันติดลบ เช็กตัวเลขก่อนบันทึก</p>
          )}
        </div>

        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">🔧 สถานะรถคงค้างอู่ใน</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="รอขึ้นซ่อม (คัน)" value={waitingQueue} onChange={setWaitingQueue} />
            <NumInput label="กำลังซ่อม (คัน)" value={inRepair} onChange={setInRepair} />
            <NumInput label="รออะไหล่ (คัน)" value={waitingParts} onChange={setWaitingParts} />
            <NumInput label="รอ QC / รอส่งมอบ (คัน)" value={waitingQc} onChange={setWaitingQc} />
            <NumInput label="ชะลอซ่อม (คัน)" value={onHold} onChange={setOnHold} />
          </div>
          {statusSum !== closingBacklog && closingBacklog > 0 && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">⚠️ ผลรวมสถานะ ({statusSum}) ≠ คงค้างสิ้นวัน ({closingBacklog})</p>
          )}
        </div>

        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">⏰ เกินกำหนด & แผนวันถัดไป</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="งานเกินกำหนดอู่ใน (คัน)" value={overdueCount} onChange={setOverdueCount} />
            <NumInput label="เป้าซ่อมเสร็จส่งมอบ (คัน)" value={targetComplete} onChange={setTargetComplete} />
            <NumInput label="งานที่ต้องเร่งปิด (คัน)" value={urgentClose} onChange={setUrgentClose} />
            <NumInput label="งานที่ต้องเร่งอะไหล่ (คัน)" value={urgentParts} onChange={setUrgentParts} />
            <NumInput label="งานที่ต้องจัดช่าง/โยกทีม (คัน)" value={teamReallocation} onChange={setTeamReallocation} />
          </div>
          <div className="mt-4">
            <label htmlFor={supportId} className={LABEL_CLS}>เรื่องที่ต้องขอ Support</label>
            <textarea
              id={supportId}
              value={supportNeeded}
              onChange={e => setSupportNeeded(e.target.value)}
              rows={2}
              className={INPUT_CLS}
              placeholder="………………………………………"
            />
          </div>
        </div>
      </fieldset>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="flex items-center gap-2 rounded-lg bg-gray-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-gray-900 hover:bg-gray-700 dark:hover:bg-gray-100 disabled:opacity-50 transition-colors"
          >
            <Save size={15} />
            {saving ? "กำลังบันทึก..." : "บันทึก & สร้าง LINE Text"}
          </button>
          {savedOk && <span className="flex items-center gap-1 text-sm text-emerald-600 dark:text-emerald-400"><CheckCircle size={14} /> บันทึกแล้ว</span>}
        </div>
        {saveError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{saveError}</p>}
      </div>

      {lineText && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">LINE Text พร้อมคัดลอก</p>
            <button
              onClick={handleCopy}
              disabled={lineStale}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-emerald-900/30 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 transition-colors"
            >
              {copied ? <CheckCircle size={13} /> : <Copy size={13} />}
              {copied ? "คัดลอกแล้ว!" : "คัดลอก"}
            </button>
          </div>
          {lineStale && <p className="mb-2 text-xs text-amber-600 dark:text-amber-400">⚠️ แก้ตัวเลขหลังบันทึก กดบันทึกอีกครั้งเพื่ออัปเดตข้อความ</p>}
          {copyError && <p role="alert" className="mb-2 text-xs text-red-600 dark:text-red-400">คัดลอกไม่ได้ ลากเลือกข้อความด้านล่างแล้วกด Ctrl+C แทน</p>}
          <pre className={`text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap font-mono leading-relaxed ${lineStale ? "opacity-50" : ""}`}>{lineText}</pre>
        </div>
      )}
    </div>
  )
}

// key on ?date= so a new link (sidebar / history edit) opens a fresh form for that day
function GarageFormFromUrl() {
  const urlDate = useSearchParams().get("date")
  return <GarageFormInner key={urlDate ?? ""} initialDate={urlDate} />
}

export default function GaragePage() {
  return (
    <Suspense fallback={<div className="text-sm text-gray-400">กำลังโหลด...</div>}>
      <GarageFormFromUrl />
    </Suspense>
  )
}
