import { describe, expect, it } from "vitest"
import { OFF_GROUPS, offIn, gapPareto, offByFleet, alerts, inFocus, latestStatus, fleetSituation, lookAt, plantRows, statusStats } from "./lkb-delivery-view"
import { NO_TARGET, withRepair } from "./lkb-delivery"
import type { FleetGroup, FleetRow } from "./lkb-delivery"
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

describe("plant view and situation", () => {
  const row = (fleet: string, o: Partial<FleetRow>): FleetRow => ({ fleet, trucks: 10, rev: 0, revT: 1000, q: 0, qT: 100, qTrucks: 10, workDays: 0, moneyDays: 0, trips: 0, tripT: 280, workT: 60, unpriced: 0,
    pass: { rev: [0, 0], q: [0, 0], days: [0, 0], trips: [0, 0] }, ...o })
  const asia = row("ASIA", { rev: 600, q: 60, trips: 120, moneyDays: 60, workDays: 60 })     // 2.0 trips a day, days at target
  const scco = row("SCCO", { rev: 0, q: 90, trips: 200, unpriced: 200, moneyDays: 55, workDays: 55 }) // priced nothing
  const kpac = row("KPAC", { workDays: 58 })                                                  // ran, no ticket
  const cpac = row("CPAC", { rev: 1100, q: 110, trips: 290, moneyDays: 70, workDays: 61 })   // at target
  const groups: FleetGroup[] = [{ size: "ML", label: "ML", total: row("รวม ML", {}), rows: [asia, scco, kpac, cpac].map((r) => ({ ...r, plants: [{ ...r, fleet: `${r.fleet} แพล้นท์ 1` }] })) }]
  it("lookAt names what holds a row back", () => {
    expect(lookAt(asia)).toBe("เที่ยว 2.0/คัน/วัน")
    expect(lookAt(kpac)).toBe("ตั๋วยังไม่เข้า (รถวิ่ง 58 คัน·วัน)")
    expect(lookAt(scco)).toContain("รอคิดราคา")
    expect(lookAt(cpac)).toBeNull()
  })
  it("plantRows: trips per truck per working day, worst first, no-ticket plants last", () => {
    const p = plantRows(groups)
    expect(p.map((x) => x.fleet)).toEqual(["ASIA", "SCCO", "CPAC", "KPAC"])
    expect(p[0].tripsDay).toBe(2)
    expect(p[0].rev).toBe(60)
    expect(p[3].tripsDay).toBeNull()
    expect(p[1].pRev).toBeNull() // not priced: no % to judge
  })
  it("fleetSituation: each fleet's four targets, why not, and what to do", () => {
    const withLost = groups.map((g) => ({ ...g, rows: g.rows.map((r) => (r.fleet === "SCCO" ? { ...r, lost: { repair: 21, leave: 7, idle: 7, recruit: 14, no_status: 0 } } : r)) }))
    const f = Object.fromEntries(fleetSituation(withLost).map((x) => [x.name, x]))
    expect(f.CPAC.why).toEqual([])
    expect([f.CPAC.rev.reached, f.CPAC.q.reached, f.CPAC.trips.reached, f.CPAC.days.reached]).toEqual([true, true, true, true])
    expect(f.KPAC.rev).toEqual({ pct: null, wait: "ตั๋วยังไม่เข้า", reached: false })
    expect(f.KPAC.why[0]).toBe("ตั๋วยังไม่เข้า ทั้งที่รถวิ่ง 58 คัน·วัน")
    expect(f.KPAC.own).toEqual(["ตามตั๋วให้ลง ATMS"])
    expect(f.KPAC.follow).toEqual([])
    expect(f.ASIA.why).toEqual(["เที่ยว 2.0/คัน/วันวิ่ง เป้า 4", "แพล้นท์ที่ดึงลงมากสุด: ASIA แพล้นท์ 1 2.0 (10 คัน)"])
    expect(f.ASIA.days.reached).toBe(true)
    expect(f.SCCO.rev.wait).toBe("รอคิดราคา")
    expect(f.SCCO.q.pct).toBeCloseTo(0.9)
    expect(f.SCCO.why.at(-1)).toBe("วันทำงานขาดเป้า 5 คัน·วัน · ไม่ได้วิ่งเฉลี่ย คัน/วัน: ซ่อม 3 · ลา 1 · รอสรรหา 2 · ว่าง OP 1")
    // what delivery does itself, apart from what it chases with ยานยนต์, HR and whoever prices tickets
    expect(f.SCCO.own).toEqual(["จ่ายงานให้รถว่าง OP เฉลี่ย 1 คัน/วัน", "จัดคนขับแทนคันที่ลา เฉลี่ย 1 คัน/วัน"])
    expect(f.SCCO.follow).toEqual([{ dept: "ผู้ลงราคาใน ATMS", text: "ตามให้ลงราคาตั๋ว 200 เที่ยว" }, { dept: "ยานยนต์", text: "ตามรถซ่อม เฉลี่ย 3 คัน/วัน" }, { dept: "HR", text: "ตามสรรหาคนขับ เฉลี่ย 2 คัน/วัน" }])
    // each fleet opens to its plants, read the same way
    expect(f.ASIA.plants.map((p) => p.name)).toEqual(["ASIA แพล้นท์ 1"])
    expect(f.ASIA.plants[0].why).toEqual(["เที่ยว 2.0/คัน/วันวิ่ง เป้า 4"])
    expect(f.ASIA.plants[0].own).toEqual(["จ่ายงานเพิ่ม หรือย้ายรถไปแพล้นท์ที่งานแน่น"])
  })
  it("averages a truck: trips, Q and working days over target, and trips and Q a working day", () => {
    const a = fleetSituation([{ ...groups[0], rows: [{ ...asia, qDays: 60 }, kpac] }])
    expect(a[0].avg).toEqual({ trips: [12, 28], q: [6, 10], qDay: 1, days: [6, 6] })
    expect(a[0].tripsDay).toBe(2)
    expect(a[1].avg).toEqual({ trips: null, q: null, qDay: null, days: [5.8, 6] }) // no ticket yet: only the days are known
  })
  it("trucks that ran with no ticket are named, and do not drag trips a day down", () => {
    // บางหญ้าแพรก 1–11/12/69: ME209 + ME226 did 45 trips in 22 days, ME202 + ME207 ran 22 days with no ticket
    const pl = row("บางหญ้าแพรก", { trucks: 4, trips: 45, moneyDays: 44, workDays: 44, workT: 38, tripT: 176, rev: 1000, silent: { days: 22, names: ["ME202", "ME207"] } })
    const f = fleetSituation([{ ...groups[0], rows: [{ ...pl, fleet: "ASIA", plants: [pl] }] }])[0].plants[0]
    expect(f.tripsDay).toBeCloseTo(45 / 22)
    expect(f.why[0]).toBe("2 คันวิ่ง 22 คัน·วัน แต่ไม่มีตั๋วส่งของเลย: ME202, ME207 · % เป้าอาจต่ำกว่าจริง")
    expect(f.own[0]).toBe("เช็กตั๋วของ ME202, ME207 ใน ATMS")
    expect(lookAt(pl)).toBe("ไม่มีตั๋ว ME202, ME207 · เที่ยว 2.0/คัน/วัน")
  })
  it("trucks parked for repair come last and are ยานยนต์'s", () => {
    const parked = row("รถจอดซ่อม", { trucks: 3, revT: 500 })
    const f = fleetSituation([{ ...groups[0], rows: [parked, ...groups[0].rows] }])
    expect(f.at(-1)!.parked).toBe(true)
    expect(f.at(-1)!.own).toEqual([])
    expect(f.at(-1)!.follow[0].dept).toBe("ยานยนต์")
    expect(lookAt(parked)).toBe("จอดซ่อม (ยานยนต์)")
  })
})

describe("one-page tiles", () => {
  const row = (fleet: string, rev: number, revT: number, extra = {}) => ({ fleet, trucks: 2, rev, revT, trips: 10, unpriced: 0, ...extra })
  const groups = [{ size: "ML", label: "", total: row("รวม", 0, 0), rows: [
    { ...row("A", 100, 400), plants: [row("p1", 90, 100), row("p2", 10, 300)] },
    { ...row("B", 120, 100), plants: [row("p3", 120, 100)] },
    { ...row("C", 0, 500, { trips: 0 }), plants: [row("p4", 0, 500, { trips: 0 })] },
  ] }] as unknown as Parameters<typeof gapPareto>[0]
  it("ranks the revenue gap and leaves out rows at target or with no ticket", () => {
    const g = gapPareto(groups, "plant")
    expect(g.rows.map((r) => [r.name, r.gap])).toEqual([["p2", 290], ["p1", 10]])
    expect(g.total).toBe(300)
    expect(g.rows[1].cum).toBeCloseTo(1)
    expect(gapPareto(groups, "fleet").rows.map((r) => r.gap)).toEqual([300])
    expect(gapPareto(groups, "plant", 1)).toMatchObject({ of: 2, rest: 1 })
  })
  it("splits trucks not running by cause, B and BA apart, and counts what delivery fixes itself", () => {
    const r = offByFleet([{ seq: "WRLI" }, { seq: "SNWW" }, { seq: "RRWR", rep: "BA-A" }], 4, () => "A")[0]
    expect(r).toMatchObject({ trucks: 3, total: 2, own: 0.75, by: { BA: 0.5, B: 0.25, RO: 0.25, S: 0.25, L: 0.25, I: 0.25, N: 0.25 } })
    expect(OFF_GROUPS.map((g) => offIn(r, g.k))).toEqual([1, 0.5, 0.5])
    expect(offByFleet([{ seq: "IINN", fleet: NO_TARGET }], 4, () => "P")[0]).toMatchObject({ own: 0, total: 1 })
  })
  it("lines the repair code up with the day letters", () => {
    const t = { level: "truck", plate: "1", start: "2026-12-01", seq: "WRRRR" } as RoundDoc
    expect(withRepair([t], [{ plate: "1", date: "2026-12-02", status: "B" }, { plate: "1", date: "2026-12-03", status: "BA มีพจส." }, { plate: "1", date: "2026-12-04", status: "BY" }])[0].rep).toBe("-BAOO")
  })
})
