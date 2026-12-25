"use client"

import { createContext, useCallback, useContext, useMemo, useState } from "react"
import { usePathname } from "next/navigation"

interface AiStateValue {
  pageContext: string
  pageLabel: string
  triggerQuestion: string
}

interface AiActionsValue {
  setAiContext: (context: string, label?: string) => void
  clearAiContext: () => void
  fireTriggerQuestion: (q: string) => void
  clearTriggerQuestion: () => void
}

type AiContextValue = AiStateValue & AiActionsValue

const EMPTY_STATE: AiStateValue = { pageContext: "", pageLabel: "", triggerQuestion: "" }

// Split in two so pages that only push data (useSetAiContext) don't re-render
// every time the context string or a question chip changes.
const AiStateContext = createContext<AiStateValue>(EMPTY_STATE)
const AiActionsContext = createContext<AiActionsValue>({
  setAiContext: () => {},
  clearAiContext: () => {},
  fireTriggerQuestion: () => {},
  clearTriggerQuestion: () => {},
})

export function AiContextProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [pageContext, setPageContext]         = useState("")
  const [pageLabel, setPageLabel]             = useState("")
  const [triggerQuestion, setTriggerQuestion] = useState("")
  const [seenPath, setSeenPath]               = useState(pathname)

  // Page data belongs to the page that pushed it. On navigation drop it during
  // render (before the new page's effects run), so other pages don't answer
  // from it and the next page can push its own data.
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    setPageContext("")
    setPageLabel("")
    setTriggerQuestion("")
  }

  const setAiContext = useCallback((context: string, label = "") => {
    setPageContext(context)
    setPageLabel(label)
  }, [])

  const clearAiContext = useCallback(() => {
    setPageContext("")
    setPageLabel("")
  }, [])

  const fireTriggerQuestion = useCallback((q: string) => {
    setTriggerQuestion(q)
  }, [])

  const clearTriggerQuestion = useCallback(() => {
    setTriggerQuestion("")
  }, [])

  const actions = useMemo<AiActionsValue>(
    () => ({ setAiContext, clearAiContext, fireTriggerQuestion, clearTriggerQuestion }),
    [setAiContext, clearAiContext, fireTriggerQuestion, clearTriggerQuestion],
  )
  const state = useMemo<AiStateValue>(
    () => ({ pageContext, pageLabel, triggerQuestion }),
    [pageContext, pageLabel, triggerQuestion],
  )

  return (
    <AiActionsContext.Provider value={actions}>
      <AiStateContext.Provider value={state}>
        {children}
      </AiStateContext.Provider>
    </AiActionsContext.Provider>
  )
}

export function useAiContext(): AiContextValue {
  const state = useContext(AiStateContext)
  const actions = useContext(AiActionsContext)
  return useMemo(() => ({ ...state, ...actions }), [state, actions])
}

/** Actions only: no re-render when page data or the chip question changes. */
export function useAiActions(): AiActionsValue {
  return useContext(AiActionsContext)
}

export function useSetAiContext() {
  return useContext(AiActionsContext).setAiContext
}

// ── Shared helpers for the AI widgets ────────────────────────────────────────

/**
 * Short Thai text for a failed AI call. The backend body is never shown: it can
 * be an HTML gateway page or a developer hint (ngrok, env var names).
 * status 0 = no response at all (offline, DNS, connection cut).
 */
export function aiErrorText(status: number, body = ""): string {
  if (status === 0) return "ต่อ AI ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่"
  if (status === 401 || status === 403) return "หมดเวลาเข้าระบบ รีเฟรชหน้าแล้วเข้าสู่ระบบใหม่"
  if (status === 504 || /นานเกินไป|timeout|timed out/i.test(body)) return "AI ตอบช้าเกินไป ลองใหม่อีกครั้ง"
  if (status === 503) return "AI ยังไม่พร้อมตอนนี้ ลองใหม่อีกสักครู่"
  return `AI ตอบไม่ได้ (รหัส ${status}) ลองใหม่อีกครั้ง`
}

/**
 * Strip one list marker from a model line: a bullet (• - * ·) or a "1." / "1)"
 * number. A bare leading number ("45% ของ…"), a decimal ("1.5 ล้าน") or a
 * minus sign ("-5%", "-0.5") is kept; "-ค่าซ่อม" (dash without space) is a bullet.
 * Trailing Chinese/fullwidth punctuation is removed too.
 */
export function cleanAiLine(line: string): string {
  return line
    .replace(/^(?:[•\*·]|-(?![\d.])|\d{1,2}[\.\)．](?!\d))\s*/, "")
    .replace(/[，。、！？]+$/, "")
    .trim()
}
