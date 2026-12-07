// สถานะรถตอนนี้จาก ATMS (user 7/12/69: "ดึงสถานะจาก atms ล่าสุดมา"): ATMS fleet API /fleet/current, ลาดกระบัง (branch 2).
// Pure parsing here, safe for the client; the fetch with the API key is in lkb-live-status-server.ts.
// Codes are grouped the same way as the build's rules.py, so "ตอนนี้" uses the same words as the day columns.

export type LiveStatus = {
  /** W วิ่งงาน · R ซ่อม · L ลา · I ว่าง OP · S รอสรรหา — same letters as the day status */
  k: "W" | "R" | "L" | "I" | "S"
  /** ATMS sub-status code, e.g. BA, วล, A */
  code: string
  /** ATMS status name, e.g. รถซ่อม */
  name: string
  /** YYYY-MM-DD the truck went into this status */
  since: string
  days: number
}
export type LiveStatusResult = { at: string; trucks: Record<string, LiveStatus> } | { at: null; reason: string; trucks: Record<string, never> }

const WORK = new Set(["A", "AX", "Aท", "Aอ", "Aอส", "Aซ", "BAQ", "A75", "A50", "A25"])
const REPAIR = new Set(["B", "BA", "BY", "PM", "อ"])
const LEAVE = new Set(["วล", "วก", "วป", "วข", "วพ", "วส", "วฝ", "วรฝ"])
const IDLE = new Set(["X", "วภ", "S", "วซ", "วA", "ส"])
const RECRUIT = new Set(["วร", "ว"])
// status_id when the sub-code is new to us: 1 ทำงาน · 2 ซ่อม · 3 ว่าง · 4 อุบัติเหตุ · 5 PM
const BY_STATUS: Record<number, LiveStatus["k"]> = { 1: "W", 2: "R", 3: "I", 4: "R", 5: "R" }

/** the group for an ATMS code; the first word only ("BA มีพจส.ประจำ" → BA) */
export function liveGroup(sub: string | null | undefined, statusId?: number | null): LiveStatus["k"] {
  const c = (sub ?? "").trim().split(/\s+/)[0]
  if (WORK.has(c)) return "W"
  if (REPAIR.has(c)) return "R"
  if (LEAVE.has(c)) return "L"
  if (IDLE.has(c)) return "I"
  if (RECRUIT.has(c)) return "S"
  return BY_STATUS[Number(statusId)] ?? "I"
}

/** plate key that ignores spaces and dots ("สบ. 70-6295" = "สบ.70-6295") */
export const plateKey = (s: string | null | undefined) => (s ?? "").toString().replace(/[\s.]/g, "").toUpperCase()

/* eslint-disable @typescript-eslint/no-explicit-any */
/** /fleet/current?minimal=true nests status → branches → customers → vehicle_types → owner_types → trucks */
export function parseFleetCurrent(raw: any): Record<string, LiveStatus> {
  const out: Record<string, LiveStatus> = {}
  for (const st of raw?.data ?? [])
    for (const b of st.branches ?? [])
      for (const c of b.customers ?? [])
        for (const vt of c.vehicle_types ?? [])
          for (const ot of vt.owner_types ?? [])
            for (const t of ot.trucks ?? []) {
              const key = plateKey(t.truckplate)
              if (!key) continue
              const code = String(t.sub_status_name ?? "").trim().split(/\s+/)[0]
              out[key] = {
                k: liveGroup(code, st.status_id), code, name: String(st.status_name ?? ""),
                since: String(t.status_since ?? "").slice(0, 10), days: Number(t.duration_days) || 0,
              }
            }
  return out
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** a truck's live status by plate; ATMS plates sometimes carry the province, so a key that starts with ours also counts */
export function liveOf(trucks: Record<string, LiveStatus>, plate: string | null | undefined): LiveStatus | null {
  const k = plateKey(plate)
  if (!k) return null
  if (trucks[k]) return trucks[k]
  const hit = Object.keys(trucks).find((x) => x.startsWith(k) && !/[0-9]/.test(x.charAt(k.length)))
  return hit ? trucks[hit] : null
}
