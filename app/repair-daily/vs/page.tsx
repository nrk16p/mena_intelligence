"use client"

import { useEffect, useId, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { Copy, Save, CheckCircle, RotateCw } from "lucide-react"
import { todayISO, vsToTemplateVars, renderTemplate, toThaiDate, toCount, upgradeVsTemplate, DEFAULT_VS_TEMPLATE } from "@/lib/repair-daily"
import type { VSRecord } from "@/lib/repair-daily"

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

function VSFormInner({ initialDate }: { initialDate: string | null }) {
  const dateId = useId()
  const notesId = useId()

  const [date, setDate] = useState(initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : todayISO())
  const [openingBacklog, setOpeningBacklog] = useState(0)
  const [newRepairs, setNewRepairs] = useState(0)
  const [completedToday, setCompletedToday] = useState(0)
  const [completedIn, setCompletedIn] = useState(0)
  const [completedOut, setCompletedOut] = useState(0)
  const [garageInCount, setGarageInCount] = useState(0)
  const [garageOutCount, setGarageOutCount] = useState(0)
  const [waitingAssessment, setWaitingAssessment] = useState(0)
  const [waitingApproval, setWaitingApproval] = useState(0)
  const [waitingParts, setWaitingParts] = useState(0)
  const [inProgress, setInProgress] = useState(0)
  const [outCompleted, setOutCompleted] = useState(0)
  const [vsFollowup, setVsFollowup] = useState(0)
  const [notes, setNotes] = useState("")
  const [template, setTemplate] = useState(DEFAULT_VS_TEMPLATE)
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

  const closingBacklog = openingBacklog + newRepairs - completedToday
  const backlogChange = closingBacklog - openingBacklog

  useEffect(() => {
    const key = `${date}#${reloadTick}`
    const ctrl = new AbortController()
    fetch(`/api/repair-daily/vs?from=${date}&to=${date}`, { signal: ctrl.signal })
      .then(async res => {
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.success || !Array.isArray(json.data)) throw new Error("load failed")
        return json.data as VSRecord[]
      })
      .then(data => {
        if (ctrl.signal.aborted) return
        const r = data.find(x => String(x?.date ?? "").slice(0, 10) === date)
        const s = r?.garage_out_status
        setOpeningBacklog(toCount(r?.opening_backlog))
        setNewRepairs(toCount(r?.new_repairs))
        setCompletedToday(toCount(r?.completed_today))
        setCompletedIn(toCount(r?.completed_in))
        setCompletedOut(toCount(r?.completed_out))
        setGarageInCount(toCount(r?.garage_in_count))
        setGarageOutCount(toCount(r?.garage_out_count))
        setWaitingAssessment(toCount(s?.waiting_assessment))
        setWaitingApproval(toCount(s?.waiting_approval))
        setWaitingParts(toCount(s?.waiting_parts))
        setInProgress(toCount(s?.in_progress))
        setOutCompleted(toCount(s?.completed))
        setVsFollowup(toCount(r?.vs_followup_count))
        setNotes(r?.notes ?? "")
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
      .then(j => { if (!cancelled && j?.success && typeof j.vs === "string" && j.vs) setTemplate(upgradeVsTemplate(j.vs)) })
      .catch(() => { /* keep the default template */ })
    return () => { cancelled = true }
  }, [])

  const record: VSRecord = {
    date,
    opening_backlog: openingBacklog,
    new_repairs: newRepairs,
    completed_today: completedToday,
    closing_backlog: closingBacklog,
    backlog_change: backlogChange,
    completed_in: completedIn,
    completed_out: completedOut,
    garage_in_count: garageInCount,
    garage_out_count: garageOutCount,
    garage_out_status: {
      waiting_assessment: waitingAssessment,
      waiting_approval: waitingApproval,
      waiting_parts: waitingParts,
      in_progress: inProgress,
      completed: outCompleted,
    },
    vs_followup_count: vsFollowup,
    notes,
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
      const res = await fetch("/api/repair-daily/vs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.success === false) {
        setSaveError(`บันทึกไม่สำเร็จ${json?.error ? ` (${json.error})` : ""} ลองกดบันทึกอีกครั้ง`)
        return
      }
      setLineText(renderTemplate(template, vsToTemplateVars(record)))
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
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">รายงานสรุปการแจ้งซ่อม (VS)</h1>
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
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">🔷 สรุปภาพรวมงานแจ้งซ่อม</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="คงค้างต้นวัน (คัน)" value={openingBacklog} onChange={setOpeningBacklog} />
            <NumInput label="รับแจ้งซ่อมใหม่วันนี้ (คัน)" value={newRepairs} onChange={setNewRepairs} />
            <NumInput label="ซ่อมเสร็จส่งมอบวันนี้ (คัน)" value={completedToday} onChange={setCompletedToday} />
            <div>
              <p className={LABEL_CLS}>คงค้างสิ้นวันรวม (AUTO)</p>
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {closingBacklog} คัน {backlogChange !== 0 && <span className={backlogChange < 0 ? "text-green-600" : "text-red-500"}>({backlogChange > 0 ? "+" : ""}{backlogChange})</span>}
              </div>
            </div>
            <NumInput label="อู่ในเสร็จ (คัน)" value={completedIn} onChange={setCompletedIn} />
            <NumInput label="อู่นอกเสร็จ (คัน)" value={completedOut} onChange={setCompletedOut} />
          </div>
          {closingBacklog < 0 && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">⚠️ ซ่อมเสร็จมากกว่าคงค้างต้นวัน + รับใหม่ คงค้างสิ้นวันติดลบ เช็กตัวเลขก่อนบันทึก</p>
          )}
        </div>

        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">🔧 แยกคงค้างสิ้นวัน</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="🏭 อู่ใน (คัน)" value={garageInCount} onChange={setGarageInCount} />
            <NumInput label="↗️ อู่นอก (คัน)" value={garageOutCount} onChange={setGarageOutCount} />
          </div>
          {garageInCount + garageOutCount !== closingBacklog && closingBacklog > 0 && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">⚠️ อู่ใน + อู่นอก ({garageInCount + garageOutCount}) ≠ คงค้างสิ้นวัน ({closingBacklog})</p>
          )}
        </div>

        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">↗️ สถานะอู่นอก</p>
          <div className="grid grid-cols-2 gap-4">
            <NumInput label="รอประเมิน (คัน)" value={waitingAssessment} onChange={setWaitingAssessment} />
            <NumInput label="รออนุมัติซ่อม (คัน)" value={waitingApproval} onChange={setWaitingApproval} />
            <NumInput label="รออะไหล่ (คัน)" value={waitingParts} onChange={setWaitingParts} />
            <NumInput label="อยู่ระหว่างซ่อม (คัน)" value={inProgress} onChange={setInProgress} />
            <NumInput label="เสร็จ (คัน)" value={outCompleted} onChange={setOutCompleted} />
          </div>
        </div>

        <div className={SECTION_CLS}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">🎯 แผนติดตามวันถัดไป</p>
          <NumInput label="งานอู่นอกที่ต้องเร่งติดตาม (คัน)" value={vsFollowup} onChange={setVsFollowup} />
          <div className="mt-4">
            <label htmlFor={notesId} className={LABEL_CLS}>หมายเหตุ</label>
            <textarea
              id={notesId}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
              className={INPUT_CLS}
              placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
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
function VSFormFromUrl() {
  const urlDate = useSearchParams().get("date")
  return <VSFormInner key={urlDate ?? ""} initialDate={urlDate} />
}

export default function VSPage() {
  return (
    <Suspense fallback={<div className="text-sm text-gray-400">กำลังโหลด...</div>}>
      <VSFormFromUrl />
    </Suspense>
  )
}
