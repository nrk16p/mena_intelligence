"use client"

import { useEffect, useRef, useState } from "react"
import { Save, CheckCircle, RotateCcw, RotateCw } from "lucide-react"
import { renderTemplate, upgradeVsTemplate, DEFAULT_VS_TEMPLATE, DEFAULT_GARAGE_TEMPLATE, VS_TEMPLATE_VARS, GARAGE_TEMPLATE_VARS } from "@/lib/repair-daily"

const PREVIEW_VARS: Record<string, string> = {
  date_thai: "25/6/2569",
  opening_backlog: "69", new_repairs: "9", completed_today: "16",
  closing_backlog: "62", backlog_change: "-7", backlog_change_abs: "7", backlog_change_word: "ลด",
  completed_in: "2", completed_out: "14",
  garage_in_count: "27", garage_out_count: "35",
  waiting_assessment: "9", waiting_approval: "4", waiting_parts: "6",
  in_progress: "16", out_completed: "14", vs_followup_count: "7",
  notes: "",
  received_today: "5", waiting_queue: "3", in_repair: "10",
  waiting_qc: "4", on_hold: "2", overdue_count: "3",
  target_complete: "5", urgent_close: "2", urgent_parts: "3",
  team_reallocation: "1", support_needed: "ขออะไหล่เพิ่มเติม",
}

type Tab = "vs" | "garage"

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("vs")
  const [vsTemplate, setVsTemplate] = useState("")
  const [garageTemplate, setGarageTemplate] = useState("")
  // last loaded / saved text, to spot unsaved edits
  const [savedText, setSavedText] = useState<Record<Tab, string>>({ vs: "", garage: "" })
  const [loadStatus, setLoadStatus] = useState<"loading" | "ok" | "error">("loading")
  const [reloadTick, setReloadTick] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState("")
  const editorRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let cancelled = false
    const loadTemplates = async () => {
      try {
        const response = await fetch("/api/repair-daily/templates")
        const data = await response.json().catch(() => null)
        if (cancelled) return
        if (!response.ok || !data?.success) {
          setLoadStatus("error")
          return
        }
        const vs = typeof data.vs === "string" && data.vs ? upgradeVsTemplate(data.vs) : DEFAULT_VS_TEMPLATE
        const garage = typeof data.garage === "string" && data.garage ? data.garage : DEFAULT_GARAGE_TEMPLATE
        setVsTemplate(vs)
        setGarageTemplate(garage)
        setSavedText({ vs, garage })
        setLoadStatus("ok")
      } catch {
        if (!cancelled) setLoadStatus("error")
      }
    }
    loadTemplates()
    return () => { cancelled = true }
  }, [reloadTick])

  const current = tab === "vs" ? vsTemplate : garageTemplate
  const setCurrent = tab === "vs" ? setVsTemplate : setGarageTemplate
  const preview = renderTemplate(current, PREVIEW_VARS)
  const vars = tab === "vs" ? VS_TEMPLATE_VARS : GARAGE_TEMPLATE_VARS
  const dirty: Record<Tab, boolean> = {
    vs: loadStatus === "ok" && vsTemplate !== savedText.vs,
    garage: loadStatus === "ok" && garageTemplate !== savedText.garage,
  }
  const unknownVars = Array.from(new Set(Array.from(current.matchAll(/\{\{(\w+)\}\}/g), m => m[1])))
    .filter(k => !vars.some(v => v.key === k))
  const editable = loadStatus === "ok"

  // warn before leaving with unsaved edits
  const anyDirty = dirty.vs || dirty.garage
  useEffect(() => {
    if (!anyDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [anyDirty])

  function insertVar(key: string) {
    const token = `{{${key}}}`
    const el = editorRef.current
    const start = el?.selectionStart ?? current.length
    const end = el?.selectionEnd ?? current.length
    setCurrent(current.slice(0, start) + token + current.slice(end))
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  async function handleSave() {
    if (!editable || !current.trim()) return
    setSaving(true)
    setSaveError("")
    const savingTab = tab
    const text = current
    try {
      const response = await fetch("/api/repair-daily/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: savingTab, template_text: text }),
      })
      const json = await response.json().catch(() => null)
      if (!response.ok || json?.success === false) {
        setSaveError(`บันทึกไม่สำเร็จ${json?.error ? ` (${json.error})` : ""} ลองกดบันทึกอีกครั้ง`)
        return
      }
      setSavedText(s => ({ ...s, [savingTab]: text }))
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setSaveError("บันทึกไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วกดบันทึกอีกครั้ง")
    } finally {
      setSaving(false)
    }
  }

  const TAB_ACTIVE = "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
  const TAB_IDLE = "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/8 hover:text-gray-900 dark:hover:text-white"

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">ตั้งค่า LINE Template</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">แก้ไข template โดยใช้ <code className="bg-gray-100 dark:bg-white/10 px-1 rounded text-xs">{"{{variable}}"}</code> แทนค่าตัวเลข กดชื่อตัวแปรด้านล่างช่องแก้ไขเพื่อแทรก</p>
      </div>

      <div className="flex gap-1 rounded-lg border border-gray-200 dark:border-white/8 bg-gray-50 dark:bg-white/3 p-1 w-fit">
        {(["vs", "garage"] as const).map(t => (
          <button key={t} onClick={() => { setTab(t); setSaveError("") }} aria-pressed={tab === t} className={`flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${tab === t ? TAB_ACTIVE : TAB_IDLE}`}>
            {t === "vs" ? "VS (ภาพรวม)" : "อู่ใน"}
            {dirty[t] && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="ยังไม่ได้บันทึก" aria-label="ยังไม่ได้บันทึก" />}
          </button>
        ))}
      </div>

      {loadStatus === "loading" && <p className="text-sm text-gray-400">กำลังโหลด...</p>}
      {loadStatus === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <span>โหลด template ไม่ได้ ลองใหม่อีกครั้ง</span>
          <button
            onClick={() => { setLoadStatus("loading"); setReloadTick(t => t + 1) }}
            className="flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 px-2.5 py-1 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
          >
            <RotateCw size={12} /> ลองใหม่
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <label htmlFor="template-editor" className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Template Editor</label>
          <textarea
            id="template-editor"
            ref={editorRef}
            value={current}
            onChange={e => setCurrent(e.target.value)}
            disabled={!editable}
            rows={28}
            className="w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 px-4 py-3 text-xs text-gray-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none disabled:opacity-50"
          />
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">ตัวแปรที่ใช้ได้</p>
            <div className="flex flex-wrap gap-1.5">
              {vars.map(v => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insertVar(v.key)}
                  disabled={!editable}
                  title={`{{${v.key}}}`}
                  className="rounded-md border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 px-2 py-1 text-[11px] text-gray-600 dark:text-gray-300 hover:bg-emerald-50 hover:border-emerald-300 dark:hover:bg-emerald-950/30 disabled:opacity-50 transition-colors"
                >
                  {v.label} <code className="text-gray-400">{v.key}</code>
                </button>
              ))}
            </div>
          </div>
          {unknownVars.length > 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400">⚠️ ไม่รู้จักตัวแปร {unknownVars.map(k => `{{${k}}}`).join(", ")} จะแสดงเป็นช่องว่าง เช็กชื่ออีกครั้ง</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleSave}
              disabled={saving || !editable || !current.trim()}
              className="flex items-center gap-2 rounded-lg bg-gray-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-gray-900 hover:bg-gray-700 dark:hover:bg-gray-100 disabled:opacity-50 transition-colors"
            >
              {saved ? <CheckCircle size={15} /> : <Save size={15} />}
              {saved ? "บันทึกแล้ว!" : saving ? "กำลังบันทึก..." : "บันทึก Template"}
            </button>
            <button
              type="button"
              onClick={() => setCurrent(tab === "vs" ? DEFAULT_VS_TEMPLATE : DEFAULT_GARAGE_TEMPLATE)}
              disabled={!editable}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-white/10 px-3 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/8 disabled:opacity-50 transition-colors"
            >
              <RotateCcw size={14} /> ใช้แบบเริ่มต้น
            </button>
          </div>
          {!current.trim() && editable && <p className="text-xs text-amber-600 dark:text-amber-400">template ว่างอยู่ ใส่ข้อความก่อนบันทึก</p>}
          {saveError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{saveError}</p>}
          {dirty[tab === "vs" ? "garage" : "vs"] && (
            <p className="text-xs text-amber-600 dark:text-amber-400">แท็บ{tab === "vs" ? "อู่ใน" : " VS"} ยังมีที่แก้ไว้แต่ยังไม่ได้บันทึก</p>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Preview (ข้อมูลตัวอย่าง)</p>
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-4 min-h-[420px]">
            <pre className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">{preview}</pre>
          </div>
        </div>
      </div>
    </div>
  )
}
