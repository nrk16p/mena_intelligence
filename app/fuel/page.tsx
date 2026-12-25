"use client"

import { useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import { Upload, Download, Loader2, Fuel, FileWarning } from "lucide-react"

import { FuelUpload }         from "@/components/fuel/fuel-upload"
import { FuelProviderSelect, providerLabel } from "@/components/fuel/fuel-provider-select"
import { FuelTable }          from "@/components/fuel/fuel-table"

type Row = Record<string, unknown>

interface FuelResult {
  provider: string   // provider that produced these rows (not the current dropdown value)
  stamp:    number
  rows:     Row[]
}

// Read a reply as JSON when possible; otherwise keep the text
async function readBody(res: Response): Promise<unknown> {
  const text = await res.text()
  try { return JSON.parse(text) } catch { return text }
}

// Pull a readable message out of {detail}/{message}/{error} (FastAPI 422 = detail[].msg)
function errorDetail(body: unknown): string {
  if (!body || typeof body !== "object") return ""
  const b = body as Record<string, unknown>
  const d = b.detail ?? b.message ?? b.error
  if (typeof d === "string") return d
  if (Array.isArray(d)) {
    return d
      .map(x => (x && typeof x === "object" ? (x as Record<string, unknown>).msg : x))
      .filter((x): x is string => typeof x === "string")
      .join(", ")
  }
  return ""
}

function toRows(body: unknown): Row[] | null {
  const list = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as Record<string, unknown>).data)
      ? (body as { data: unknown[] }).data
      : null
  if (!list) return null
  return list.filter((r): r is Row => !!r && typeof r === "object" && !Array.isArray(r))
}

export default function FuelPage() {

  const [file,     setFile]     = useState<File | null>(null)
  const [provider, setProvider] = useState("ppt")
  const [result,   setResult]   = useState<FuelResult | null>(null)
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  const rows = result?.rows ?? []

  function changeProvider(v: string) {
    setProvider(v)
    setResult(null)
    setError(null)
  }

  function changeFile(f: File | null) {
    setFile(f)
    setResult(null)
    setError(null)
  }

  async function upload() {
    if (!file) return
    const base = process.env.NEXT_PUBLIC_URL_API_FUEL
    if (!base) {
      setError("ยังไม่ได้ตั้งค่าที่อยู่ระบบแปลงไฟล์ แจ้งทีม IT")
      return
    }
    const sentProvider = provider
    const formData = new FormData()
    formData.append("file", file)
    setLoading(true)
    setError(null)
    setResult(null)

    let res: Response
    try {
      res = await fetch(`${base}/fuel/${sentProvider}`, { method: "POST", body: formData })
    } catch {
      setError("ต่อระบบแปลงไฟล์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่")
      setLoading(false)
      return
    }

    try {
      const body = await readBody(res)
      if (!res.ok) {
        const msg = errorDetail(body)
        setError(`อัปโหลดไม่สำเร็จ (${res.status})${msg ? ` ${msg}` : ""} ตรวจว่าเลือกผู้ให้บริการตรงกับไฟล์ แล้วลองใหม่`)
        return
      }
      const parsed = toRows(body)
      if (!parsed) {
        setError("อ่านไฟล์นี้ไม่ได้ ตรวจรูปแบบไฟล์แล้วลองใหม่")
        return
      }
      setResult({ provider: sentProvider, stamp: Date.now(), rows: parsed })
    } catch {
      setError("อ่านผลจากระบบแปลงไฟล์ไม่ได้ ลองใหม่อีกครั้ง")
    } finally {
      setLoading(false)
    }
  }

  function downloadExcel() {
    if (!result || !result.rows.length) return
    const ws  = XLSX.utils.json_to_sheet(result.rows)
    const wb  = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Fuel")
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" })
    saveAs(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `fuel_${result.provider}_${result.stamp}.xlsx`)
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 dark:bg-orange-950/40">
              <Fuel size={16} className="text-orange-500" />
            </div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">แปลงไฟล์น้ำมัน</h1>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            อัปโหลดไฟล์จากปั๊ม แล้วโหลดกลับเป็น Excel แบบเดียวกันทุกปั๊ม
          </p>
        </div>
      </div>

      {/* Action card */}
      <div className="rounded-xl border border-gray-200 dark:border-white/8 bg-white dark:bg-[#0f1117] p-5">
        <div className="flex flex-wrap items-end gap-4">

          <FuelProviderSelect value={provider} onChange={changeProvider} disabled={loading} />
          <FuelUpload onFileSelect={changeFile} disabled={loading} />

          <button
            type="button"
            onClick={upload}
            disabled={!file || loading}
            className="flex items-center gap-2 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 px-4 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {loading ? "กำลังแปลงไฟล์..." : "อัปโหลด"}
          </button>

          {rows.length > 0 && (
            <button
              type="button"
              onClick={downloadExcel}
              className="flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-semibold transition-colors"
            >
              <Download size={14} />
              ดาวน์โหลด Excel
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-500 dark:text-red-400">{error}</p>
        )}
      </div>

      {/* Empty state — nothing uploaded yet */}
      {!loading && !result && !error && (
        <div className="rounded-xl border border-dashed border-gray-200 dark:border-white/8 bg-gray-50/50 dark:bg-white/2 py-16 text-center">
          <Fuel size={32} className="mx-auto mb-3 text-gray-300 dark:text-gray-700" />
          <p className="text-sm font-medium text-gray-400 dark:text-gray-600">เลือกผู้ให้บริการและอัปโหลดไฟล์</p>
          <p className="text-xs text-gray-400 dark:text-gray-700 mt-1">รองรับไฟล์ .xlsx, .xls, .csv</p>
        </div>
      )}

      {/* Uploaded but no rows came back */}
      {!loading && result && result.rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-amber-200 dark:border-amber-800/40 bg-amber-50/50 dark:bg-amber-950/10 py-16 text-center">
          <FileWarning size={32} className="mx-auto mb-3 text-amber-400 dark:text-amber-600" />
          <p className="text-sm font-medium text-amber-700 dark:text-amber-400">ไม่พบข้อมูลในไฟล์นี้</p>
          <p className="text-xs text-amber-600/80 dark:text-amber-500/80 mt-1">
            แปลงแบบ {providerLabel(result.provider)} ตรวจว่าเลือกผู้ให้บริการถูก แล้วลองใหม่
          </p>
        </div>
      )}

      {/* Table */}
      {!loading && result && <FuelTable key={result.stamp} data={result.rows} />}

    </div>
  )
}
