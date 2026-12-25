"use client"

import { useState, useCallback, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { FileSpreadsheet, Upload, X, CheckCircle2, AlertCircle, Loader2 } from "lucide-react"

type FileKey = "ldt_file" | "gpm_file" | "cost_file"

// The allocation service reads each file with pandas.read_excel.
// GPM must have sheets "tdm" + "Trailer", the cost file a sheet "all".
const FILE_CONFIGS: { key: FileKey; label: string; description: string }[] = [
  { key: "ldt_file", label: "ไฟล์ LDT", description: "ไฟล์ผลการจัดส่ง (LDT)" },
  { key: "gpm_file", label: "ไฟล์ GPM", description: "ไฟล์ GPM ที่มีชีต tdm และ Trailer" },
  { key: "cost_file", label: "ไฟล์ค่าซ่อม", description: "ไฟล์ค่าซ่อมที่มีชีต all" },
]

const ACCEPT = ".xlsx,.xls,.xlsm"
const ACCEPT_EXT = [".xlsx", ".xls", ".xlsm"]
const TIMEOUT_MS = 5 * 60 * 1000

const API_BASE = (process.env.NEXT_PUBLIC_URL_API_ALLOCATION ?? "").trim().replace(/\/+$/, "")

const isExcel = (file: File) => {
  const name = file.name.toLowerCase()
  return ACCEPT_EXT.some((ext) => name.endsWith(ext))
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`

const RETRY_HINT = "ถ้ายังไม่ได้ แจ้งทีม IT"

/** Turn a failed response into a short Thai message. Never shows raw HTML. */
async function readError(res: Response): Promise<string> {
  let detail = ""
  const type = res.headers.get("content-type") ?? ""
  if (type.includes("json")) {
    try {
      const body = await res.json()
      const d = body?.detail ?? body?.message ?? body?.error
      if (typeof d === "string") detail = d.trim().slice(0, 200)
    } catch {
      // ignore unreadable body
    }
  }

  let base: string
  if (res.status === 413) base = "ไฟล์ใหญ่เกินไป ลองลดขนาดไฟล์แล้วส่งใหม่"
  else if (res.status === 404) base = `ไม่พบระบบคำนวณ (404) ${RETRY_HINT}`
  else if (res.status >= 400 && res.status < 500)
    base = "ไฟล์ไม่ครบหรือไม่ตรงรูปแบบ ตรวจไฟล์แต่ละช่องแล้วลองใหม่"
  else
    base = `คำนวณไม่สำเร็จ (${res.status}) ตรวจว่าใส่ไฟล์ถูกช่องและเป็นเดือนเดียวกัน แล้วลองใหม่ ${RETRY_HINT}`

  return detail ? `${base} — ${detail}` : base
}

/** Dated name so repeat runs don't pile up as allocation_result (1).xlsx, (2)… */
function resultFileName(res: Response): string {
  const header = res.headers.get("content-disposition") ?? ""
  const match = header.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  let base = "allocation_result"
  if (match?.[1]) {
    try {
      base = decodeURIComponent(match[1]).replace(/\.xlsx?$/i, "") || base
    } catch {
      // keep default
    }
  }
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  return `${base}_${stamp}.xlsx`
}

function FileDropZone({
  label,
  description,
  file,
  onFileChange,
  disabled,
}: {
  label: string
  description: string
  file: File | null
  onFileChange: (file: File | null) => void
  disabled: boolean
}) {
  const [isDragging, setIsDragging] = useState(false)
  const [rejectMsg, setRejectMsg] = useState<string | null>(null)

  const pick = useCallback(
    (picked: File | null | undefined) => {
      if (!picked) return
      if (!isExcel(picked)) {
        setRejectMsg(`"${picked.name}" ไม่ใช่ไฟล์ Excel ต้องเป็น .xlsx หรือ .xls`)
        return
      }
      setRejectMsg(null)
      onFileChange(picked)
    },
    [onFileChange]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragging(false)
      pick(e.dataTransfer.files[0])
    },
    [pick]
  )

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
      onDragLeave={(e) => {
        // Moving over the icon/text fires dragleave too; only clear when the pointer really leaves the zone.
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setIsDragging(false)
      }}
      onDrop={handleDrop}
      className={cn(
        "relative rounded-lg border-2 border-dashed p-4 transition-all",
        // Ring only for keyboard focus; same ring style as components/ui/button.
        "has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50",
        isDragging && "border-primary bg-primary/5 scale-[1.01]",
        file ? "border-green-400 bg-green-50 dark:bg-green-950/20" : "border-muted-foreground/25 hover:border-muted-foreground/50 hover:bg-muted/30",
        rejectMsg && !file && "border-destructive/60",
        disabled && "pointer-events-none opacity-60"
      )}
    >
      <label className="flex cursor-pointer items-center gap-4">
        <input
          type="file"
          accept={ACCEPT}
          className="sr-only"
          disabled={disabled}
          aria-label={`เลือก${label}`}
          onChange={(e) => {
            pick(e.target.files?.[0])
            // Clear so picking the same file again (after remove/reset) still fires onChange.
            e.currentTarget.value = ""
          }}
        />

        {/* Icon */}
        <div className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-md",
          file ? "bg-green-100 text-green-600 dark:bg-green-900/40" : "bg-muted text-muted-foreground"
        )}>
          {file
            ? <CheckCircle2 className="h-5 w-5" />
            : <FileSpreadsheet className="h-5 w-5" />
          }
        </div>

        {/* Text */}
        <div className={cn("min-w-0 flex-1 overflow-hidden", file && "pr-8")}>
          <p className="text-sm font-medium leading-none">{label}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={file?.name}>
            {file ? file.name : description}
          </p>
          {file && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatSize(file.size)}
            </p>
          )}
        </div>

        {/* Upload hint or clear */}
        {!file && (
          <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <Upload className="h-3 w-3" />
            <span>เลือกไฟล์</span>
          </div>
        )}
      </label>

      {rejectMsg && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {rejectMsg}
        </p>
      )}

      {/* Clear button */}
      {file && !disabled && (
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); setRejectMsg(null); onFileChange(null) }}
          className="absolute right-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`ลบ${label}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export function FileUploadForm() {
  const [files, setFiles] = useState<Record<FileKey, File | null>>({
    ldt_file: null,
    gpm_file: null,
    cost_file: null,
  })
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle")
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [savedName, setSavedName] = useState<string | null>(null)
  // Bumped on reset so each zone also drops its own "not an Excel file" message.
  const [resetKey, setResetKey] = useState(0)

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const abortReasonRef = useRef<"cancel" | "timeout" | "unmount" | null>(null)

  const allFilesSelected = Object.values(files).every(Boolean)
  const selectedCount = Object.values(files).filter(Boolean).length
  const configMissing = !API_BASE

  const stopTimers = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    intervalRef.current = null
    timeoutRef.current = null
  }, [])

  // Stop the fake progress and the request if the user leaves mid-upload.
  useEffect(() => {
    return () => {
      stopTimers()
      if (abortRef.current) {
        abortReasonRef.current = "unmount"
        abortRef.current.abort()
      }
    }
  }, [stopTimers])

  // A file dropped just outside a zone would make the browser open it and leave the page.
  useEffect(() => {
    const block = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault()
    }
    window.addEventListener("dragover", block)
    window.addEventListener("drop", block)
    return () => {
      window.removeEventListener("dragover", block)
      window.removeEventListener("drop", block)
    }
  }, [])

  const setFile = (key: FileKey) => (file: File | null) => {
    setFiles((prev) => ({ ...prev, [key]: file }))
    // Old result/error belongs to the previous set of files.
    if (status === "success" || status === "error") {
      setStatus("idle")
      setError(null)
      setSavedName(null)
      setProgress(0)
    }
  }

  const handleSubmit = async () => {
    if (!allFilesSelected || configMissing) return

    setStatus("loading")
    setError(null)
    setSavedName(null)
    setProgress(10)

    // Simulate incremental progress since we can't track real upload progress easily
    let tick = 0
    intervalRef.current = setInterval(() => {
      tick += 1
      setProgress(Math.min(10 + tick * 7, 85))
    }, 400)

    const controller = new AbortController()
    abortRef.current = controller
    abortReasonRef.current = null
    timeoutRef.current = setTimeout(() => {
      abortReasonRef.current = "timeout"
      controller.abort()
    }, TIMEOUT_MS)

    try {
      const formData = new FormData()
      for (const [key, file] of Object.entries(files)) {
        formData.append(key, file as File)
      }

      const response = await fetch(`${API_BASE}/allocation/upload`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(await readError(response))
      }

      const type = response.headers.get("content-type") ?? ""
      if (type.includes("json") || type.includes("text/html")) {
        throw new Error(`ระบบคำนวณส่งผลกลับมาไม่ใช่ไฟล์ Excel ลองใหม่อีกครั้ง ${RETRY_HINT}`)
      }

      const blob = await response.blob()
      stopTimers()
      // Cancel/timeout landed after the body arrived: let catch set the right state.
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError")

      setProgress(100)

      const name = resultFileName(response)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      // Safari/Firefox start the download async; revoking right away can cancel it.
      setTimeout(() => URL.revokeObjectURL(url), 1000)

      setSavedName(name)
      setStatus("success")
    } catch (err) {
      stopTimers()
      const reason = abortReasonRef.current
      if (reason === "unmount") return
      setProgress(0)
      if (reason === "cancel") {
        setStatus("idle")
        return
      }
      let msg: string
      if (reason === "timeout") {
        msg = `รอเกิน 5 นาทีแล้วยังคำนวณไม่เสร็จ ลองใหม่อีกครั้ง ${RETRY_HINT}`
      } else if (err instanceof TypeError) {
        // fetch() rejects with TypeError on network/CORS failure ("Failed to fetch")
        msg = `ต่อระบบคำนวณไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่ ${RETRY_HINT}`
      } else if (err instanceof Error && err.message) {
        msg = err.message
      } else {
        msg = `คำนวณไม่สำเร็จ ลองใหม่อีกครั้ง ${RETRY_HINT}`
      }
      setError(msg)
      setStatus("error")
    } finally {
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  const handleCancel = () => {
    if (!abortRef.current) return
    abortReasonRef.current = "cancel"
    abortRef.current.abort()
  }

  const handleReset = () => {
    setFiles({ ldt_file: null, gpm_file: null, cost_file: null })
    setStatus("idle")
    setError(null)
    setSavedName(null)
    setProgress(0)
    setResetKey((k) => k + 1)
  }

  const isLoading = status === "loading"

  return (
    <Card className="w-full max-w-lg shadow-sm">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg">อัปโหลดไฟล์ 3 ไฟล์</CardTitle>
        <CardDescription>
          ใส่ไฟล์ LDT, GPM และค่าซ่อมของเดือนเดียวกัน แล้วกดคำนวณ ได้ไฟล์ผลเป็น Excel
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {configMissing && (
          <div role="alert" className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>ยังไม่ได้ตั้งค่าที่อยู่ระบบคำนวณ ตอนนี้ยังกดคำนวณไม่ได้ แจ้งทีม IT</span>
          </div>
        )}

        {/* File drop zones */}
        {FILE_CONFIGS.map(({ key, label, description }) => (
          <FileDropZone
            key={`${key}-${resetKey}`}
            label={label}
            description={description}
            file={files[key]}
            onFileChange={setFile(key)}
            disabled={isLoading}
          />
        ))}

        {/* Progress */}
        {isLoading && (
          <div className="space-y-1.5">
            <Progress value={progress} className="h-1.5" />
            <p role="status" className="text-center text-xs text-muted-foreground">
              กำลังคำนวณ… ไฟล์ใหญ่อาจใช้เวลาหลายนาที
            </p>
          </div>
        )}

        {/* Success */}
        {status === "success" && (
          <div role="status" className="flex items-start gap-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-400">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">
              ดาวน์โหลดไฟล์ผลแล้ว{savedName ? ` (${savedName})` : ""} ดูในโฟลเดอร์ดาวน์โหลด
            </span>
          </div>
        )}

        {/* Error */}
        {status === "error" && error && (
          <div role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            className="flex-1"
            onClick={handleSubmit}
            disabled={isLoading || !allFilesSelected || configMissing}
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                กำลังคำนวณ…
              </>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" />
                คำนวณ
              </>
            )}
          </Button>

          {isLoading && (
            <Button variant="outline" onClick={handleCancel}>
              ยกเลิก
            </Button>
          )}

          {(status === "success" || status === "error") && (
            <Button variant="outline" onClick={handleReset}>
              เริ่มใหม่
            </Button>
          )}
        </div>

        {/* File count hint */}
        {!isLoading && !allFilesSelected && (
          <p className="text-center text-xs text-muted-foreground">
            เลือกแล้ว {selectedCount} จาก 3 ไฟล์
          </p>
        )}
      </CardContent>
    </Card>
  )
}
