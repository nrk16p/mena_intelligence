import { describe, expect, it } from "vitest"
import { alerts, inFocus, latestStatus, statusStats } from "./lkb-delivery-view"
import type { RoundDoc, StatusPoint } from "./lkb-delivery"

const pt = (date: string, W: number, R = 0, L = 0, I = 0, S = 0, N = 0) => ({ date, W, R, L, I, S, N }) as unknown as StatusPoint
const truck = (o: Partial<RoundDoc> & { work: number; cal?: number }): RoundDoc => ({
  month: "2026-11", cal_days: o.cal ?? 30, truck_type: "MIXB", fleet: "ASIA",
  days: { work: o.work, lost: 0, repair: 0, leave: 0, idle: 0, recruit: 0, no_status: 0, ...(o.days ?? {}) },
  actual: { rev: 0, q: 0, trips: 0, tickets: 0, unpriced_trips: 0, ...(o.actual ?? {}) },
} as unknown as RoundDoc)

describe("statusStats", () => {
  it("gives average, low–high, last day and the day before", () => {
    const s = statusStats([pt("2026-11-01", 10, 2), pt("2026-11-02", 8, 4)])
    const R = s.find((x) => x.k === "R")!
    expect([R.avg, R.min, R.max, R.latest, R.prev]).toEqual([3, 2, 4, 4, 2])
  })
  it("has no previous day with one day", () => expect(statusStats([pt("2026-11-01", 1)])[0].prev).toBeNull())
})

describe("inFocus", () => {
  it("low work = under the 27-a-month day target", () => {
    expect(inFocus(truck({ work: 26 }), "lowwork")).toBe(true) // target 27 in a 30-day month
    expect(inFocus(truck({ work: 27 }), "lowwork")).toBe(false)
  })
  it("low trips = under 4 a working day", () => {
    expect(inFocus(truck({ work: 2, actual: { trips: 7 } as RoundDoc["actual"] }), "lowtrips")).toBe(true)
    expect(inFocus(truck({ work: 2, actual: { trips: 8 } as RoundDoc["actual"] }), "lowtrips")).toBe(false)
    expect(inFocus(truck({ work: 0 }), "lowtrips")).toBe(false)
  })
  it("driver and idle need at least one such day", () => {
    expect(inFocus(truck({ work: 1, days: { recruit: 1 } as RoundDoc["days"] }), "driver")).toBe(true)
    expect(inFocus(truck({ work: 1 }), "idle")).toBe(false)
  })
})

describe("alerts", () => {
  it("counts trucks under the day target and the driver share", () => {
    const ts = [truck({ work: 10 }), truck({ work: 27 }), truck({ work: 20 })]
    const stats = statusStats([pt("2026-11-01", 6, 0, 1, 2, 1), pt("2026-11-02", 6, 0, 1, 0, 1)])
    const a = alerts(ts, stats, [{ k: "trips", label: "", unit: "", value: 2.5, target: 4, days: 1, trucks: 1 }], [])
    expect(a.lowWork).toMatchObject({ trucks: 2, half: 1, days: 30 })
    expect(a.driver).toMatchObject({ perDay: 2, leave: 1, recruit: 1 })
    expect(a.driver.share).toBeCloseTo(2 / 9)
    expect(a.idle).toEqual({ perDay: 1, max: 2 })
    expect(a.trips.value).toBe(2.5)
  })
})

describe("latestStatus", () => {
  it("takes the last day with a letter and its date", () => {
    expect(latestStatus({ start: "2026-12-01", seq: "WWR-" })).toEqual({ k: "R", label: "ซ่อม", date: "2026-12-03" })
    expect(latestStatus({ start: "2026-12-01", seq: "--" })).toBeNull()
    expect(latestStatus({ start: "2026-12-01" })).toBeNull()
  })
})

describe("prevPeriod", () => {
  it("moves a period to the same days of the month before", async () => {
    const { prevPeriod } = await import("./lkb-delivery-view")
    expect(prevPeriod({ from: "2026-12-01", to: "2026-12-09" })).toEqual({ from: "2026-11-01", to: "2026-11-09" })
    expect(prevPeriod({ from: "2026-01-01", to: "2026-01-15" })).toEqual({ from: "2025-12-01", to: "2025-12-15" })
  })
  it("stops at the last day when the earlier month is shorter", async () => {
    const { prevPeriod } = await import("./lkb-delivery-view")
    expect(prevPeriod({ from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" })
  })
})
