/** an error the page can show as is: what happened and what to do; `login` = the session ran out */
export class LoadError extends Error {
  readonly login: boolean
  constructor(message: string, login = false) { super(message); this.login = login }
}

export const LOGIN_MSG = "หมดเวลาเข้าระบบ กรุณาเข้าระบบใหม่"
const DOWN_MSG = "ระบบข้อมูลขัดข้อง ลองใหม่อีกครั้ง"

/** reads a /api/lkb-delivery answer: the JSON body, or a LoadError with a message in Thai (never a code or a parser error) */
export async function readJson<T extends { success?: boolean; error?: string }>(r: Response): Promise<T> {
  if (r.status === 401 || r.status === 403) throw new LoadError(LOGIN_MSG, true)
  const json = r.headers.get("content-type")?.includes("json")
  const j = json ? ((await r.json().catch(() => null)) as T | null) : null
  if (!j || r.status >= 500) throw new LoadError(DOWN_MSG)
  // the route's own 400 messages are already in Thai (e.g. "เลือกได้ 1–62 วัน")
  if (!r.ok || j.success === false) throw new LoadError(j.error || DOWN_MSG)
  return j
}

/** message for a failed fetch: ours as is, a network drop in plain words */
export const errText = (e: unknown) => (e instanceof LoadError ? e.message : "ต่อเซิร์ฟเวอร์ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่")
export const isLogin = (e: unknown) => e instanceof LoadError && e.login
