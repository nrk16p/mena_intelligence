import { describe, expect, it } from "vitest"
import { knownCode, liveGroup, liveOf, parseFleetCurrent, plateKey } from "@/lib/lkb-live-status"

describe("live status from ATMS", () => {
  it("groups codes like the build (BAQ still works, วซ is ว่าง OP, วรฝ is รอสรรหา)", () => {
    expect([liveGroup("A"), liveGroup("BAQ"), liveGroup("BA มีพจส.ประจำ"), liveGroup("วล"), liveGroup("วซ"), liveGroup("วร"), liveGroup("วรฝ"), liveGroup("PM")])
      .toEqual(["W", "W", "R", "L", "I", "S", "S", "R"])
  })
  it("puts a code not in the table in ว่าง OP and flags it", () => {
    expect([liveGroup("Zใหม่"), liveGroup("ว"), liveGroup("")]).toEqual(["I", "I", "I"])
    expect([knownCode("ว"), knownCode("Zใหม่"), knownCode("วรฝ"), knownCode("A75")]).toEqual([false, false, true, true])
  })
  const raw = { data: [
    { status_id: 2, status_name: "รถซ่อม", branches: [{ customers: [{ vehicle_types: [{ owner_types: [{ trucks: [
      { truckplate: "สบ. 70-6303", trucknum: "ME1", sub_status_name: "BA", status_since: "2026-12-05T08:00:00", duration_days: 2 }] }] }] }] }] },
    { status_id: 1, status_name: "รถทำงาน", branches: [{ customers: [{ vehicle_types: [{ owner_types: [{ trucks: [
      { truckplate: "สบ.70-6295 สระบุรี", sub_status_name: "A", status_since: "2026-12-07", duration_days: 0 }] }] }] }] }] },
  ] }
  it("reads the nested /fleet/current answer by plate", () => {
    const t = parseFleetCurrent(raw)
    expect(t[plateKey("สบ.70-6303")]).toEqual({ k: "R", code: "BA", name: "รถซ่อม", since: "2026-12-05", days: 2, known: true })
    expect(liveOf(t, "สบ.70-6303")?.k).toBe("R")
    expect(liveOf(t, "สบ.70-6295")?.code).toBe("A") // ATMS adds the province
    expect(liveOf(t, "สบ.70-629")).toBeNull() // a shorter plate is not a match
    expect(parseFleetCurrent(null)).toEqual({})
  })
})
