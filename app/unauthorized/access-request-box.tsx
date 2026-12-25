"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Copy } from "lucide-react"

// กล่องข้อความขอสิทธิ์ + ปุ่มคัดลอก ใช้ร่วมกันระหว่าง /unauthorized และ /pending-access
// message = null แปลว่ายังโหลดบัญชีไม่เสร็จ → แสดงโครงกล่องและปิดปุ่มไว้
export function AccessRequestBox({
  message,
  children,
}: {
  message: string | null
  children?: React.ReactNode
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  function selectMessage() {
    const el = boxRef.current
    const sel = typeof window !== "undefined" ? window.getSelection() : null
    if (!el || !sel) return
    const range = document.createRange()
    range.selectNodeContents(el)
    sel.removeAllRanges()
    sel.addRange(range)
  }

  async function copy() {
    if (!message) return
    if (timer.current) clearTimeout(timer.current)
    try {
      if (!navigator.clipboard) throw new Error("no clipboard")
      await navigator.clipboard.writeText(message)
      setState("copied")
      timer.current = setTimeout(() => setState("idle"), 2000)
    } catch {
      // http preview / เบราว์เซอร์ในไลน์มักไม่ให้คัดลอก → เลือกข้อความให้ผู้ใช้กดคัดลอกเอง
      setState("failed")
      selectMessage()
    }
  }

  return (
    <>
      {message ? (
        <div
          ref={boxRef}
          className="mb-2 w-full max-w-md select-all rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-left text-[13px] text-gray-700 break-all dark:border-white/10 dark:bg-white/5 dark:text-gray-300"
        >
          {message}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="mb-2 h-[46px] w-full max-w-md animate-pulse rounded-xl border border-gray-200 bg-gray-100 dark:border-white/10 dark:bg-white/5"
        />
      )}
      <p aria-live="polite" className="mb-4 min-h-[18px] max-w-md text-xs text-gray-500 dark:text-gray-400">
        {state === "failed"
          ? "คัดลอกไม่ได้ กดค้างที่ข้อความแล้วเลือกคัดลอก"
          : state === "copied"
            ? "คัดลอกแล้ว วางในไลน์หรืออีเมลส่งให้แอดมินได้เลย"
            : ""}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={copy}
          disabled={!message}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {state === "copied" ? "คัดลอกแล้ว" : "คัดลอกข้อความขอสิทธิ์"}
        </button>
        {children}
      </div>
    </>
  )
}
