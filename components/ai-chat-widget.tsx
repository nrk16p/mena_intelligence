"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { Bot, Send, X, Loader2, RotateCcw, Database } from "lucide-react"
import { aiErrorText, useAiContext } from "@/lib/ai-context"

type Role = "user" | "assistant"

interface Message {
  id: string
  role: Role
  content: string
  error?: boolean
  /** Asked on a page that sends no data to the AI: the reply may not match real numbers */
  noData?: boolean
  /** Question to resend from an error bubble */
  retry?: string
}

function BotAvatar() {
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
      <Bot size={14} />
    </div>
  )
}

function UserAvatar() {
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-200 dark:bg-white/10 text-gray-600 dark:text-gray-300 text-[11px] font-semibold">
      U
    </div>
  )
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 py-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-gray-400 dark:bg-gray-500 animate-bounce"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  )
}

// Pages that push their data to the AI (useSetAiContext): ภาพรวมค่าซ่อมบำรุง (/cost),
// ค้นหารายการเบิก (/transaction-detail), ภาพรวมการใช้งานรถ (/truck_utilize_analysis)
const DATA_PAGES = "ภาพรวมค่าซ่อมบำรุง, ค้นหารายการเบิก หรือภาพรวมการใช้งานรถ"
const DATA_PATHS = ["/cost", "/transaction-detail", "/truck_utilize_analysis"]

const WELCOME = `สวัสดีครับ ผมเป็นผู้ช่วย AI ของ MENA Transport\n\nเปิดหน้า ${DATA_PAGES} แล้วค้นหาข้อมูลก่อน จากนั้นถามได้เลย เช่น\n• "ค่าใช้จ่ายรวมเดือนนี้เท่าไหร่"\n• "กลุ่มไหนค่าใช้จ่ายสูงสุด"\n• "เทียบกับปีที่แล้วเป็นยังไง"`

// Stable session ID per browser tab (server manages history by this ID)
function getSessionId(): string {
  if (typeof window === "undefined") return "default"
  let id = sessionStorage.getItem("ai_session_id")
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem("ai_session_id", id)
  }
  return id
}

export function AiChatWidget() {
  const { pageContext, pageLabel, triggerQuestion, clearTriggerQuestion } = useAiContext()
  const pathname = usePathname()
  const onDataPage = DATA_PATHS.includes(pathname)

  const [open, setOpen]         = useState(false)
  const [messages, setMessages] = useState<Message[]>([{ id: "welcome", role: "assistant", content: WELCOME }])
  const [input, setInput]       = useState("")
  const [loading, setLoading]   = useState(false)
  // Chip question waiting for the current reply to finish
  const [queued, setQueued]     = useState("")
  const bottomRef               = useRef<HTMLDivElement>(null)
  const inputRef                = useRef<HTMLTextAreaElement>(null)
  const launcherRef             = useRef<HTMLButtonElement>(null)
  const restoreFocus            = useRef(false)
  const sessionId               = useRef<string>("")
  const abortRef                = useRef<AbortController | null>(null)

  useEffect(() => {
    sessionId.current = getSessionId()
  }, [])

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [open, messages])

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      launcherRef.current?.focus()
    }
  }, [open])

  // Stop a running request when the widget unmounts
  useEffect(() => () => abortRef.current?.abort(), [])

  // Question chips (AiInsightsPanel, AiSectionQuestions, concern buttons):
  // take the question, clear it, then queue it. The send happens in the effect
  // below, so clearing the trigger can't cancel it.
  useEffect(() => {
    if (!triggerQuestion) return
    const q = triggerQuestion
    clearTriggerQuestion()
    setOpen(true)
    setQueued(q)
  }, [triggerQuestion, clearTriggerQuestion])

  // Send the queued chip question once the previous reply is done
  useEffect(() => {
    if (!queued || loading) return
    const q = queued
    setQueued("")
    void sendMessage(q)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, loading])

  async function sendMessage(text: string) {
    const question = text.trim()
    if (!question || loading) return

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: question }
    setMessages((prev) => [...prev, userMsg])
    setInput("")
    setLoading(true)

    const ctrl = new AbortController()
    abortRef.current = ctrl
    const noData = !pageContext

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: question,
          sessionId: sessionId.current,
          pageContext,
          pageLabel,
        }),
        signal: ctrl.signal,
      })

      const reply = (await res.text()).trim()
      if (ctrl.signal.aborted) return
      const answer: Message = !res.ok
        ? { id: crypto.randomUUID(), role: "assistant", content: aiErrorText(res.status, reply), error: true, retry: question }
        : !reply
          ? { id: crypto.randomUUID(), role: "assistant", content: "AI ไม่ได้ตอบกลับ ลองถามใหม่อีกครั้ง", error: true, retry: question }
          : { id: crypto.randomUUID(), role: "assistant", content: reply, noData }
      setMessages((prev) => [...prev, answer])
    } catch (e: unknown) {
      // reset() aborted this request: its answer belongs to the old conversation
      if (ctrl.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: aiErrorText(0), error: true, retry: question },
      ])
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null
        setLoading(false)
      }
    }
  }

  function send() { sendMessage(input) }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  function reset() {
    // Drop the reply still on its way: it answers a question from the old chat
    abortRef.current?.abort()
    abortRef.current = null
    setLoading(false)
    setQueued("")
    // New session ID clears server-side history too
    sessionId.current = crypto.randomUUID()
    sessionStorage.setItem("ai_session_id", sessionId.current)
    setMessages([{ id: "welcome", role: "assistant", content: WELCOME }])
    setInput("")
    inputRef.current?.focus()
  }

  function closeChat() {
    restoreFocus.current = true
    setOpen(false)
  }

  function handlePanelKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation()
      closeChat()
    }
  }

  const hasContext = Boolean(pageContext)

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          ref={launcherRef}
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 transition-all hover:scale-105 active:scale-95"
          aria-label={hasContext ? `เปิดแชต AI (มีข้อมูล ${pageLabel})` : "เปิดแชต AI"}
          title="ถาม AI"
        >
          <Bot size={22} />
          {hasContext && (
            <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#0a0a10]" />
          )}
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div
          role="dialog"
          aria-label="แชต AI"
          onKeyDown={handlePanelKeyDown}
          className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:right-5 sm:bottom-5 z-50 flex w-auto sm:w-[380px] h-[min(560px,calc(100dvh-1.5rem))] sm:h-[min(560px,calc(100dvh-2.5rem))] flex-col rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0f1117] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-emerald-600">
            <div className="flex items-center gap-2.5">
              <Bot size={18} className="text-white" />
              <div>
                <p className="text-[13px] font-semibold text-white leading-tight">ผู้ช่วย AI</p>
                <p className="text-[10px] text-emerald-200 leading-tight">ถามเรื่องรถและค่าใช้จ่าย</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={reset} title="เริ่มแชตใหม่" aria-label="เริ่มแชตใหม่" className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-100 hover:bg-emerald-500 transition-colors">
                <RotateCcw size={13} />
              </button>
              <button onClick={closeChat} title="ปิดแชต (Esc)" aria-label="ปิดแชต" className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-100 hover:bg-emerald-500 transition-colors">
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Context badge */}
          {hasContext && (
            <div className="flex items-center gap-1.5 border-b border-gray-100 dark:border-white/6 bg-blue-50 dark:bg-blue-950/30 px-4 py-2">
              <Database size={11} className="text-blue-500 shrink-0" />
              <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium truncate">
                ข้อมูลพร้อม: {pageLabel}
              </p>
              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0 animate-pulse" />
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4" aria-live="polite" aria-busy={loading}>
            {messages.map((msg) => (
              <div key={msg.id} className={`flex gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : ""}`}>
                {msg.role === "assistant" ? <BotAvatar /> : <UserAvatar />}
                <div className={`flex max-w-[80%] min-w-0 flex-col gap-1 ${msg.role === "user" ? "items-end" : "items-start"}`}>
                <div className={`
                  max-w-full rounded-2xl px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words
                  ${msg.role === "user"
                    ? "bg-emerald-600 text-white rounded-tr-sm"
                    : msg.error
                      ? "bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/40 rounded-tl-sm"
                      : "bg-gray-100 dark:bg-white/6 text-gray-800 dark:text-gray-100 rounded-tl-sm"
                  }
                `}>
                  {msg.content}
                </div>
                {msg.noData && (
                  <p className="px-1 text-[10px] text-amber-600 dark:text-amber-400">
                    ไม่มีข้อมูลจากหน้านี้ คำตอบอาจไม่ตรงกับตัวเลขจริง
                  </p>
                )}
                {msg.error && msg.retry && (
                  <button
                    onClick={() => sendMessage(msg.retry!)}
                    disabled={loading}
                    className="flex items-center gap-1 px-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline disabled:opacity-40 disabled:no-underline"
                  >
                    <RotateCcw size={11} />
                    ลองอีกครั้ง
                  </button>
                )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2.5" role="status" aria-label="AI กำลังตอบ">
                <BotAvatar />
                <div className="rounded-2xl rounded-tl-sm bg-gray-100 dark:bg-white/6 px-3 py-2">
                  <TypingDots />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="border-t border-gray-200 dark:border-white/8 p-3">
            {queued && (
              <p className="mb-2 truncate text-[11px] text-gray-500 dark:text-gray-400">
                ถามต่อเมื่อ AI ตอบเสร็จ: {queued}
              </p>
            )}
            {!hasContext && (
              <p className="mb-2 text-center text-[11px] leading-snug text-gray-400 dark:text-gray-500">
                {onDataPage
                  ? "ค้นหาข้อมูลบนหน้านี้ก่อน แล้วถามได้เลย"
                  : `หน้านี้ยังไม่ส่งข้อมูลให้ AI ใช้ได้ที่หน้า ${DATA_PAGES}`}
              </p>
            )}
            <div className="flex items-end gap-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/4 px-3 py-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="พิมพ์คำถามถึง AI"
                placeholder={hasContext ? `ถามเกี่ยวกับ ${pageLabel}...` : "ถามเกี่ยวกับข้อมูลฝูงรถ..."}
                disabled={loading}
                className="flex-1 resize-none bg-transparent text-[13px] text-gray-800 dark:text-gray-100 placeholder-gray-400 outline-none leading-relaxed max-h-[100px] disabled:opacity-50"
                style={{ fieldSizing: "content" } as React.CSSProperties}
              />
              <button
                onClick={send}
                disabled={!input.trim() || loading}
                aria-label="ส่งข้อความ"
                title="ส่ง"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              </button>
            </div>
            <p className="mt-1.5 text-center text-[10px] text-gray-400 dark:text-gray-600">
              Enter ส่ง · Shift+Enter ขึ้นบรรทัด
            </p>
          </div>
        </div>
      )}
    </>
  )
}
