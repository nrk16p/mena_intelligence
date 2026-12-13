import { describe, expect, it } from "vitest"
import { arrived, budgetGauge, dropMissingStatus, fleetOverview, lagOf, rangeTrucks, countsDay, settleRounds, type DailyDoc, type Meta } from "./lkb-delivery"
import { fleetSituation } from "./lkb-delivery-view"
import { buildTodo, dataNotes, stillOpen, type TodoDay } from "./lkb-todo"

const meta = { _id: "2026-12", built_at: "2026-12-13T08:10:00+07:00", ticket_until: "2026-12-04", data_until: "2026-12-04", day_until: "2026-12-05", status_until: "2026-12-05",
  fleet_ticket_until: { ASIA: "2026-12-03", SCCO: "2026-12-04" }, rounds: [{ round: "r4", end: "2026-12-31", ready: "2027-01-02" }], trucks: 3 } as Meta
const day = (plate: string, d: number, fleet: string, o: Partial<DailyDoc> = {}): DailyDoc => ({ plate, date: `2026-12-0${d}`, month: "2026-12", day_type: "work", work_frac: 1, fleet, truck_type: "MIXB",
  plant: "A", owner: "company", truck_no: plate, trips: 4, tickets: 4, q: 10, rev: 100, unpriced_trips: 0, tgt_rev_cal: 100, tgt_rev_work: 100, tgt_q_cal: 10, tgt_q_work: 10, tgt_rev_day: 100, tgt_q_day: 10, ...o })
const no = { trips: 0, tickets: 0, q: 0, rev: 0 }
const off = (t: DailyDoc["day_type"]) => ({ ...no, day_type: t, work_frac: 0 })
const lag = lagOf([meta])
const daily = [1, 2, 3, 4].flatMap((d) => [day("A1", d, "ASIA", d > 3 ? no : {}), day("S1", d, "SCCO"), day("K1", d, "KPAC", no)])

describe("each fleet to its own last ticket day", () => {
  it("only months still taking tickets lag", () => {
    expect(lagOf([{ ...meta, built_at: "2027-01-02T04:00:00+07:00" }])).toEqual({})
    expect([arrived(lag, "ASIA", "2026-12-03"), arrived(lag, "ASIA", "2026-12-04"), arrived(lag, "KPAC", "2026-12-01"), arrived(lag, "รถจอดซ่อม", "2026-12-04"), arrived(lag, "KPAC", "2026-11-30")])
      .toEqual([true, false, false, true, true])
  })
  it("range and round rows agree: late fleet stops early, no-ticket fleet has no target", () => {
    const settled = rangeTrucks(daily, "2026-12-01", "2026-12-04", "2026-12-04", countsDay(lag))
    const rounds = settleRounds(rangeTrucks(daily, "2026-12-01", "2026-12-04", "2026-12-04"), daily, lag)
    for (const rows of [settled, rounds]) {
      const t = Object.fromEntries(rows.map((r) => [r.plate, r]))
      expect([t.A1.target.rev_round, t.A1.target_days, t.A1.target_work, t.A1.pct.rev_cum]).toEqual([300, 3, 3, 1])
      expect(t.S1.target_days).toBe(4)
      expect([t.K1.no_ticket, t.K1.target.rev_round, t.K1.pct.rev_cum, t.K1.days.work]).toEqual([true, 0, null, 4])
    }
    const k = fleetSituation(fleetOverview(rounds)).find((x) => x.name === "KPAC")!
    expect([k.rev.wait, k.trips.wait, k.days.pct! > 0]).toEqual(["ตั๋วยังไม่เข้า", "ตั๋วยังไม่เข้า", true])
  })
  it("a ticket past the fleet's date still counts", () => expect(countsDay(lag)(day("K1", 4, "KPAC", { tickets: 1 }))).toBe(true))
  it("the budget target follows the same days", () => {
    const b = (fleet: string) => ({ month: "2026-12", row: fleet, fleet, truck_type: "MIXB" as const, rev_total: 310, trucks: 1, q_per_truck: 31 })
    const rows = rangeTrucks(daily, "2026-12-01", "2026-12-04")
    const f = { level: "truck" as const, owner: "all" as const, fleet: "", plant: "", tones: [], q: "" }
    const g = budgetGauge([b("ASIA"), b("SCCO"), b("KPAC")], rows, { from: "2026-12-01", to: "2026-12-04" }, f, lag)!
    expect(g.rev.target).toBeCloseTo(30 + 40)
    expect(g.q.target).toBeCloseTo(3 + 4)
  })
})

describe("missing status", () => {
  it("drops the newest blank day of a fleet, keeps one truck's own blank", () => {
    const d = [day("A1", 4, "ASIA"), day("A2", 4, "ASIA", off("none")), day("A1", 5, "ASIA", off("none")), day("A2", 5, "ASIA", off("none")), day("A3", 5, "ASIA")]
    const r = dropMissingStatus(d, lag)
    expect(r.missing).toEqual([{ fleet: "ASIA", date: "2026-12-05", trucks: 2 }])
    expect(r.daily).toHaveLength(3)
    expect(dropMissingStatus(d, {}).daily).toHaveLength(5)
  })
})

describe("buildTodo", () => {
  const days = (p: string, fleet: string, ts: DailyDoc["day_type"][]) => ts.map((t, i) => day(p, i + 1, fleet, t === "work" ? {} : off(t)))
  it("counts the run of days up to now, three or more, longest first; a late status does not break it", () => {
    const t = buildTodo([...days("S1", "SCCO", ["work", "work", "idle", "idle", "idle"]), ...days("S2", "SCCO", ["leave", "leave", "leave", "leave", "leave"]),
      ...days("S3", "SCCO", ["idle", "idle", "idle", "work", "idle"]), ...days("A1", "ASIA", ["work", "recruit", "recruit", "recruit", "none"]),
      ...days("P1", "ไม่มีเป้า", ["idle", "idle", "idle", "idle", "idle"])] as TodoDay[], meta)!
    expect(t.items.map((x) => [x.truck_no, x.kind, x.days, x.more])).toEqual([["S2", "leave", 5, true], ["A1", "recruit", 3, false], ["S1", "idle", 3, false]])
    expect(t.asOf).toBe("2026-12-05")
  })
  it("ran 3 days with no ticket = check the tickets, but not when the whole fleet's tickets are out", () => {
    const run = (p: string, f: string) => [1, 2, 3, 4].map((d) => day(p, d, f, no))
    expect(buildTodo([...run("S1", "SCCO"), ...run("K1", "KPAC")], meta)!.items.map((x) => [x.truck_no, x.kind, x.days])).toEqual([["S1", "silent", 4]])
  })
  it("no rows = not known, never an empty list", () => expect(buildTodo([], meta)).toBeNull())
  it("drops a truck ATMS says has moved on", () => {
    const item = buildTodo(days("S1", "SCCO", ["idle", "idle", "idle"]) as TodoDay[], meta)!.items[0]
    const live = (k: "W" | "I") => ({ k, code: "", name: "", since: "", days: 0, known: true })
    expect([stillOpen(item, live("W")), stillOpen(item, live("I")), stillOpen(item, null)]).toEqual([false, true, true])
  })
})

it("dataNotes names what is missing, and nothing once the month is settled", () => {
  const rows = settleRounds(rangeTrucks(daily, "2026-12-01", "2026-12-04"), daily, lag), p = { from: "2026-12-01", to: "2026-12-04" }
  const n = dataNotes(rows, lag, p, [], "2026-12-05")
  expect(n[0]).toContain("KPAC ML 1 คัน"); expect(n[1]).toContain("ASIA ML ถึง 3/12"); expect(n[2]).toContain("วันทำงานนับถึง 4/12")
  expect(dataNotes(rangeTrucks(daily, p.from, p.to), {}, p, [], "2026-12-05")).toEqual([])
  // a range past the last ticket day does not call the newest fleet late
  expect(dataNotes(rows, lag, { from: p.from, to: "2026-12-05" }, [])[1]).not.toContain("SCCO")
})
