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
  /** false = a code not in the table; it sits in ว่าง OP and is flagged (code table 7/12/69) */
  known: boolean
}
export type LiveStatusResult = { at: string; trucks: Record<string, LiveStatus> } | { at: null; reason: string; trucks: Record<string, never> }

const WORK = new Set(["A", "AX", "Aท", "Aอ", "Aอส", "Aซ", "BAQ", "A75", "A50", "A25"])
const REPAIR = new Set(["B", "BA", "BY", "PM", "อ"])
// code table 7/12/69 (user): วรฝ รอพจส.ฝึกงาน is รอสรรหา, not ลา; "ว" is not a code any more
const LEAVE = new Set(["วล", "วก", "วป", "วข", "วพ", "วส", "วฝ"])
const IDLE = new Set(["X", "วภ", "S", "วซ", "วA", "ส"])
const RECRUIT = new Set(["วร", "วรฝ"])

/** true when the code is in the table; the first word only ("BA มีพจส.ประจำ" → BA) */
export const knownCode = (sub: string | null | undefined) => {
  const c = (sub ?? "").trim().split(/\s+/)[0]
  return WORK.has(c) || REPAIR.has(c) || LEAVE.has(c) || IDLE.has(c) || RECRUIT.has(c)
}
/** the group for an ATMS code; any other code sits in ว่าง OP and is flagged, same as the build */
export function liveGroup(sub: string | null | undefined): LiveStatus["k"] {
  const c = (sub ?? "").trim().split(/\s+/)[0]
  if (WORK.has(c)) return "W"
  if (REPAIR.has(c)) return "R"
  if (LEAVE.has(c)) return "L"
  if (RECRUIT.has(c)) return "S"
  return "I"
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
                k: liveGroup(code), code, name: String(st.status_name ?? ""),
                since: String(t.status_since ?? "").slice(0, 10), days: Number(t.duration_days) || 0, known: knownCode(code),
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
