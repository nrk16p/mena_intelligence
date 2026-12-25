/**
 * fetch + JSON for the GPS pages, with errors people can act on.
 *
 * A gateway timeout or a crashed backend answers with an HTML page, and
 * `r.json()` then throws "Unexpected token '<'…" — that is what staff used to
 * see. This checks the status and content type first and turns every failure
 * into short Thai text that says what happened and what to try. A `message`
 * the backend sent is kept, since it is usually the most specific reason.
 */

export type ApiBody = { success?: boolean; message?: string }

export class ApiError extends Error {
  /** Parsed body when the server did answer with JSON, e.g. etl-retry's runsUrl. */
  body: Record<string, unknown> | null
  status: number
  constructor(message: string, status: number, body: Record<string, unknown> | null) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.body = body
  }
}

export async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  /** What to try when the server is slow or down — differs per screen. */
  slowHint = "ลองใหม่อีกครั้ง",
): Promise<T & ApiBody> {
  let r: Response
  try {
    r = await fetch(url, { cache: "no-store", ...init })
  } catch (e) {
    // An abort is the caller's own doing, not a network fault — let it through.
    if (e instanceof DOMException && e.name === "AbortError") throw e
    throw new ApiError("เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่", 0, null)
  }

  const isJson = (r.headers.get("content-type") ?? "").includes("json")
  const body = isJson ? ((await r.json().catch(() => null)) as (T & ApiBody) | null) : null

  if (r.ok && body && body.success !== false) return body

  const record = body as Record<string, unknown> | null
  if (body?.message) throw new ApiError(body.message, r.status, record)
  if (r.status === 401 || r.status === 403)
    throw new ApiError("หมดเวลาเข้าระบบหรือไม่มีสิทธิ์ ลองรีเฟรชหน้า", r.status, record)
  if (r.status >= 500 || !body)
    throw new ApiError(`เซิร์ฟเวอร์ตอบช้าหรือขัดข้อง (${r.status || "ไม่มีคำตอบ"}) ${slowHint}`, r.status, record)
  throw new ApiError(`ข้อมูลที่ได้กลับมาไม่ถูกต้อง (${r.status}) ${slowHint}`, r.status, record)
}

/** The message to show for anything fetchJson (or code after it) threw. Only
 *  ApiError text is ours; a stray TypeError's English message is not shown. */
export function errorText(e: unknown, fallback: string) {
  return e instanceof ApiError && e.message ? e.message : fallback
}
