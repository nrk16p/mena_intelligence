import type { Note, NoteInput } from "@/lib/loss-truck"

type Res<T> = { success: boolean; data?: T; error?: string }
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init })
  let j: Res<T> | null = null
  try { j = await r.json() } catch { /* not json */ }
  if (!r.ok || !j?.success) throw new Error(j?.error || (r.status === 403 ? "ไม่มีสิทธิ์ทำรายการนี้" : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง"))
  return j.data as T
}
export const createNote = (b: NoteInput) => call<Note>("/api/loss-truck/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })
export const patchNote = (id: string, status: string) => call<unknown>(`/api/loss-truck/notes?id=${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) })
export const deleteNote = (id: string) => call<unknown>(`/api/loss-truck/notes?id=${encodeURIComponent(id)}`, { method: "DELETE" })
