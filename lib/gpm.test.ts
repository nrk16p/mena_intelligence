import { describe, expect, it } from "vitest"
import fs from "node:fs"
import {
  COSTS, EFFECTS, I_DEP, I_SGA, OFFS, ageBands, benchDrivers, byMonth, changeDrivers, dayBuckets, daysInMonth, deciles, ebitPct, fleetRows, fleetYtd, fmtBaht, fmtFull,
  fmtPct, fmtPts, fmtShort, lossByDept, lossClasses, pack, periodLabel, periodOptions, periodRows, plantRows, prevPeriod, scopeRows, share, statement, statementFull,
  sumRows, truckRows, unpack, yanOf, ytdPeriod, type Period, type Size, type TruckPlDoc,
} from "./gpm"

/** one truck-month; costs default to nothing so each test states only what it is about */
function doc(over: Partial<TruckPlDoc> & { plate: string; month: number }): TruckPlDoc {
  const revenue = over.revenue ?? 100_000
  const cost = { tripPay: 10_000, fuel: 25_000, parts: 5_000, tires: 2_000, pm: 1_000, accident: 0, jp: 500, salary: 12_000, other: 1_500, depreciation: 8_000, sga: 9_000, ...(over.cost ?? {}) }
  const cogs = COSTS.slice(0, 10).reduce((t, c) => t + (cost[c.k] ?? 0), 0)
  const gpm = revenue - cogs, ebit = gpm - (cost.sga ?? 0)
  const bench = over.bench ?? { ebit: 30_000, days: 25, n: 20 }
  return {
    year: 2026, fleet: "A", plant: "P1", size: "โม่ใหญ่", brand: "HINO", age: 5, unit: "คิว", truckNo: `N-${over.plate}`, days: 25, daysAtms: 25, qty: 600, trips: 100, km: 3000,
    atmsDays: { repair: 2, nodriver: 0, noqueue: 4, accident: 0, pm: 0, leave: 0 }, lowCause: null, reason: null, causeDept: ebit < 0 ? "ยานยนต์" : null, causeSub: ebit < 0 ? "ค่าซ่อม: อะไหล่/PM" : null,
    effects: { days: ebit - (bench.ebit ?? 0), prod: 0, price: 0, pay: 0, fuel: 0, yan: 0, jp: 0, hr: 0, acct: 0 },
    ...over, revenue, cost, gpm, ebit, bench,
  }
}
const load = (docs: TruckPlDoc[]) => unpack(pack(docs, "2026-12-07T03:00:00.000Z"))

describe("pack / unpack", () => {
  const docs = [
    doc({ plate: "70-0002", month: 2, fleet: "B", size: "โม่เล็ก", unit: "เที่ยว", truckNo: "B2" }),
    doc({ plate: "70-0001", month: 1, truckNo: "old" }), doc({ plate: "70-0001", month: 2, truckNo: "new", fleet: "B" }),
  ]
  const d = load(docs)
  it("keeps every number of a row", () => {
    expect(d.rows).toHaveLength(3)
    const r = d.rows.find((x) => d.trucks[x.t].plate === "70-0002")!
    expect([r.m, r.fleet, r.plant, r.unit, r.rev, r.days, r.cal]).toEqual([2, "B", "P1", 1, 100_000, 25, 28])
    expect(r.cost).toEqual([10_000, 25_000, 5_000, 2_000, 1_000, 0, 500, 12_000, 1_500, 8_000, 9_000])
    expect(r.gpm).toBe(35_000); expect(r.ebit).toBe(26_000)
    expect(r.off).toEqual([2, 0, 0, 0, 0, 4]) // order of OFFS: repair, pm, accident, nodriver, leave, noqueue
    expect(OFFS.map((o) => o.k)).toEqual(["repair", "pm", "accident", "nodriver", "leave", "noqueue"])
  })
  it("a truck is one entry, named by its latest month", () => {
    expect(d.trucks).toHaveLength(2)
    expect(d.trucks.find((t) => t.plate === "70-0001")!.no).toBe("new")
    expect(d.trucks.find((t) => t.plate === "70-0002")!.small).toBe(true)
  })
  it("meta and fleet order (biggest revenue first)", () => {
    expect(d.meta).toMatchObject({ year: 2026, months: [1, 2], rows: 3, trucks: 2 })
    expect(d.fleets).toEqual(["B", "A"])
  })
  it("missing numbers become 0, missing trips and km stay empty", () => {
    const x = load([{ year: 2026, month: 3, plate: "x", fleet: "A" }])
    expect(x.rows[0]).toMatchObject({ rev: 0, ebit: 0, days: 0, trips: null, km: null, dept: null, plant: "ไม่ระบุแพล้นท์" })
  })
})

describe("periods", () => {
  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  it("options: the year, full quarters only, then months newest first", () => {
    const o = periodOptions(months, 2026)
    expect(o.map((x) => x.id)).toEqual(["y", "q3", "q2", "q1", "m10", "m9", "m8", "m7", "m6", "m5", "m4", "m3", "m2", "m1"])
    expect(o[0].label).toBe("ทั้งปี (ม.ค.–ต.ค. 69)"); expect(o[1].label).toBe("ไตรมาส 3 (ก.ค.–ก.ย.)"); expect(o[4].label).toBe("ต.ค. 69")
  })
  it("previous period = the same length right before, or none", () => {
    expect(prevPeriod({ from: 10, to: 10 }, months)).toEqual({ from: 9, to: 9 })
    expect(prevPeriod({ from: 7, to: 9 }, months)).toEqual({ from: 4, to: 6 })
    expect(prevPeriod({ from: 1, to: 1 }, months)).toBeNull()
    expect(prevPeriod({ from: 1, to: 10 }, months)).toBeNull()
  })
  it("year to date = the first month with data up to the end of the period picked", () => {
    expect(ytdPeriod({ from: 10, to: 10 }, months)).toEqual({ from: 1, to: 10 })
    expect(ytdPeriod({ from: 4, to: 6 }, months)).toEqual({ from: 1, to: 6 })
    expect(ytdPeriod({ from: 1, to: 1 }, months)).toEqual({ from: 1, to: 1 })
    expect(ytdPeriod({ from: 5, to: 5 }, [3, 4, 5])).toEqual({ from: 3, to: 5 })
    expect(ytdPeriod({ from: 2, to: 2 }, [])).toEqual({ from: 2, to: 2 })
  })
  it("labels and month lengths", () => {
    expect(periodLabel({ from: 7, to: 9 }, 2026)).toBe("ก.ค.–ก.ย. 69")
    expect([daysInMonth(2026, 2), daysInMonth(2024, 2), daysInMonth(2026, 10)]).toEqual([28, 29, 31])
  })
})

describe("sums", () => {
  const d = load([
    doc({ plate: "a", month: 1 }), doc({ plate: "a", month: 2, revenue: 20_000, days: 0 }), // month 2: parked, a loss
    doc({ plate: "b", month: 1, fleet: "B", size: "โม่เล็ก" }),
  ])
  it("adds rows, counts trucks once, loss and parked truck-months", () => {
    const s = sumRows(d.rows)
    expect([s.n, s.trucks, s.rev, s.days, s.cal]).toEqual([3, 2, 220_000, 50, 31 + 28 + 31])
    expect([s.lossN, s.lossEbit, s.parked, s.parkedEbit]).toEqual([1, -54_000, 1, -54_000])
    expect(s.gpm - s.cost[I_SGA]).toBe(s.ebit)
    expect(yanOf(s)).toBe(3 * 8_000)
  })
  it("scope by fleet and size, then by period", () => {
    expect(scopeRows(d, "B", "all")).toHaveLength(1)
    expect(scopeRows(d, "", "S")).toHaveLength(1)
    expect(scopeRows(d, "", "L")).toHaveLength(2)
    expect(periodRows(scopeRows(d, "", "all"), { from: 2, to: 2 })).toHaveLength(1)
    expect(periodRows(d.rows, null)).toEqual([])
  })
  it("a share needs a base: under 100,000 baht of revenue there is no margin", () => {
    expect(share(5_000, 99_999)).toBeNull()
    expect(share(5_000, 100_000)).toBe(0.05)
    expect(ebitPct(sumRows(d.rows.filter((r) => r.rev === 20_000)))).toBeNull()
  })
  it("one Sum a month, zero where there is no row", () => {
    const s = byMonth(d.rows.filter((r) => r.fleet === "B"), [1, 2])
    expect(s.map((x) => x.n)).toEqual([1, 0])
  })
})

describe("statement and drivers add up", () => {
  const d = load([doc({ plate: "a", month: 1 }), doc({ plate: "b", month: 1, revenue: 60_000, cost: { parts: 40_000 } }), doc({ plate: "a", month: 2, revenue: 130_000, days: 27 }), doc({ plate: "c", month: 2 })])
  const s = sumRows(d.rows)
  it("รายได้ − cost groups = GPM, − SG&A = EBIT (short and full)", () => {
    for (const lines of [statement(s), statementFull(s)]) {
      const v = (k: string) => lines.find((l) => l.k === k)!.v
      const cogs = lines.filter((l) => l.kind === "cost" && l.k !== "sga").reduce((t, l) => t + l.v, 0)
      expect(v("rev") - cogs).toBeCloseTo(v("gpm"), 6)
      expect(v("gpm") - v("sga")).toBeCloseTo(v("ebit"), 6)
    }
    expect(statement(s).map((l) => l.k)).toEqual(["rev", "trip", "fuel", "yan", "salary", "dep", "other", "gpm", "sga", "ebit"])
    expect(statementFull(s)).toHaveLength(14)
  })
  it("คันปกติ: bench + the nine reasons = EBIT", () => {
    const b = benchDrivers(s)
    expect(b.items).toHaveLength(EFFECTS.length)
    expect(b.from + b.items.reduce((t, x) => t + x.v, 0)).toBeCloseTo(b.to, 6)
  })
  it("month to month: trucks × days × revenue a day, then costs, land exactly on the new EBIT", () => {
    const a = sumRows(d.rows.filter((r) => r.m === 1)), b = sumRows(d.rows.filter((r) => r.m === 2))
    const c = changeDrivers(a, b)
    expect(c.rev.map((x) => x.k)).toEqual(["n", "d", "y"])
    expect(c.rev.reduce((t, x) => t + x.v, 0)).toBeCloseTo(b.rev - a.rev, 6)
    expect(c.from + [...c.rev, ...c.cost].reduce((t, x) => t + x.v, 0)).toBeCloseTo(c.to, 6)
  })
  it("no working day on one side: revenue stays one step, still adds up", () => {
    const a = sumRows(load([doc({ plate: "a", month: 1, days: 0, revenue: 0 })]).rows), b = sumRows(d.rows.filter((r) => r.m === 2))
    const c = changeDrivers(a, b)
    expect(c.rev.map((x) => x.k)).toEqual(["rev"])
    expect(c.from + [...c.rev, ...c.cost].reduce((t, x) => t + x.v, 0)).toBeCloseTo(c.to, 6)
  })
})

describe("trucks", () => {
  const months = [1, 2, 3, 4, 5, 6, 7, 8]
  const loss = { parts: 90_000 } // ebit = 100,000 − 150,000 − 9,000
  const docs = [
    ...months.map((m) => doc({ plate: "bad", month: m, cost: m <= 7 ? loss : {}, fleet: m <= 4 ? "A" : "B" })), // 7 loss months, moved fleet
    ...months.slice(0, 3).map((m) => doc({ plate: "good", month: m })),
    doc({ plate: "dep", month: 1, revenue: 60_000 }),                       // gpm −5,000, before depreciation +3,000
    doc({ plate: "sga", month: 1, revenue: 70_000 }),                       // gpm +5,000, after SG&A −4,000
    doc({ plate: "park", month: 1, revenue: 0, days: 0 }),
  ]
  const d = load(docs)
  const t = truckRows(periodRows(d.rows, { from: 1, to: 1 }), d.rows, d.trucks, months)
  const by = (p: string) => t.find((x) => x.plate === p)!
  it("one row a truck, worst first", () => {
    expect(t).toHaveLength(5)
    expect(t[0].plate).toBe("park"); expect(t[t.length - 1].plate).toBe("good")
  })
  it("where the loss starts: running costs, depreciation, or only SG&A", () => {
    expect([by("bad").cls, by("dep").cls, by("sga").cls, by("good").cls, by("park").cls]).toEqual(["cash", "dep", "sga", "profit", "cash"])
    const c = lossClasses(t)
    expect(c.map((x) => [x.k, x.n])).toEqual([["cash", 2], ["dep", 1], ["sga", 1], ["profit", 1]])
    expect(c.reduce((s, x) => s + x.ebit, 0)).toBeCloseTo(t.reduce((s, x) => s + x.ebit, 0), 6)
  })
  it("the year's record does not move with the period: loss months, chronic at 7, the month strip, fleet moves", () => {
    const b = by("bad")
    expect([b.yearN, b.yearLoss, b.chronic, b.moved]).toEqual([8, 7, true, true])
    expect(b.strip.map((v) => (v == null ? null : v < 0))).toEqual([true, true, true, true, true, true, true, false])
    expect(by("good").strip.slice(3)).toEqual([null, null, null, null, null])
    expect([by("good").chronic, by("good").moved]).toEqual([false, false])
  })
  it("fleet and plant are the latest month of the period; the cause is the costliest one", () => {
    const all = truckRows(d.rows, d.rows, d.trucks, months)
    const b = all.find((x) => x.plate === "bad")!
    expect([b.fleet, b.n, b.lossN]).toEqual(["B", 8, 7])
    expect([b.dept, b.sub]).toEqual(["ยานยนต์", "ค่าซ่อม: อะไหล่/PM"])
    expect(by("good").dept).toBeNull()
    expect(by("park").parkedN).toBe(1)
  })
  it("ten groups from the best truck down add up to the total; too few trucks = no groups", () => {
    expect(deciles(t)).toEqual([])
    const many = load(Array.from({ length: 43 }, (_, i) => doc({ plate: `p${String(i).padStart(2, "0")}`, month: 1, revenue: 40_000 + i * 5_000 })))
    const rows = truckRows(many.rows, many.rows, many.trucks, [1])
    const dec = deciles(rows)
    expect(dec).toHaveLength(10)
    expect(dec.reduce((s, x) => s + x.n, 0)).toBe(43)
    expect(dec[9].cum).toBeCloseTo(rows.reduce((s, x) => s + x.ebit, 0), 6)
    expect(dec[0].ebit).toBeGreaterThan(dec[9].ebit)
    expect(dec[0].best).toBeGreaterThanOrEqual(dec[0].worst)
  })
})

describe("fleets, plants, causes, days, age", () => {
  const docs = [
    ...["a1", "a2", "a3", "a4", "a5", "a6"].flatMap((p) => [1, 2].map((m) => doc({ plate: p, month: m, fleet: "A", plant: p < "a4" ? "P1" : "P2", cost: p === "a1" ? { parts: 90_000 } : {} }))),
    doc({ plate: "t1", month: 2, fleet: "Tiny", revenue: 30_000, days: 8, age: 16, causeDept: "HR", causeSub: "รอสรรหาคนขับ (วิ่งน้อย)" }),
    doc({ plate: "z0", month: 2, fleet: "A", plant: "P2", revenue: 0, days: 0, age: 2 }),
  ]
  const d = load(docs)
  const cur = periodRows(d.rows, { from: 2, to: 2 }), prev = periodRows(d.rows, { from: 1, to: 1 })
  it("fleet rows: in the page's order, with the previous period, tiny under five trucks a month", () => {
    const f = fleetRows(cur, prev, d.rows, [1, 2], d.fleets)
    expect(f.map((x) => x.fleet)).toEqual(["A", "Tiny"])
    expect([f[0].sum.n, f[0].perMonth, f[0].tiny, f[0].lossTrucks, f[0].prev!.n]).toEqual([7, 7, false, 2, 6])
    expect([f[1].perMonth, f[1].tiny, f[1].prev!.n]).toEqual([1, true, 0])
    expect(f[1].series.map((s) => s?.n ?? null)).toEqual([null, 1])
    expect(fleetRows(cur, null, d.rows, [1, 2], d.fleets)[0].prev).toBeNull()
  })
  it("a fleet's year to date: running totals, months that lost money, a month without trucks", () => {
    const five = ["b1", "b2", "b3", "b4", "b5"], months = [1, 2, 3, 4]
    const yd = load([
      ...five.map((p) => doc({ plate: p, month: 1, fleet: "B" })),                                             // 5 × 26,000 = 130,000
      ...five.map((p) => doc({ plate: p, month: 2, fleet: "B", cost: p === "b1" ? { parts: 90_000 } : {} })),  // 4 × 26,000 − 59,000 = 45,000
      ...five.map((p) => doc({ plate: p, month: 4, fleet: "B", cost: { parts: 90_000 } })),                    // month 3: no trucks · month 4: 5 × −59,000
    ])
    const of = (p: Period) => fleetYtd(fleetRows(periodRows(yd.rows, p), null, yd.rows, months, yd.fleets)[0], months, p)
    const y = of({ from: 1, to: 4 })
    expect(y.months.map((x) => x.ebit)).toEqual([130_000, 45_000, 0, -295_000])
    expect(y.months.map((x) => x.cumEbit)).toEqual([130_000, 175_000, 175_000, -120_000])
    expect(y.months.map((x) => x.cumRev)).toEqual([500_000, 1_000_000, 1_000_000, 1_500_000])
    expect(y.months.map((x) => [x.has, x.seen, x.n])).toEqual([[true, true, 5], [true, true, 5], [false, true, 0], [true, true, 5]])
    expect([y.ran, y.lossMonths, y.avg, y.last]).toEqual([3, 1, -40_000, -295_000])
    expect(y.months[3].cumEbit).toBeCloseTo(sumRows(yd.rows).ebit, 6) // the last running total is the year's total
    const h = of({ from: 1, to: 2 }) // the period stops early: later months stay in the run but are outside it
    expect([h.ran, h.lossMonths, h.avg, h.last]).toEqual([2, 0, 87_500, 45_000])
    expect(h.months.map((x) => x.inP)).toEqual([true, true, false, false])
    expect(of({ from: 1, to: 3 }).last).toBeNull() // no trucks in the period's last month
  })
  it("plants of a fleet, worst first", () => {
    const p = plantRows(cur.filter((r) => r.fleet === "A"))
    expect(p.map((x) => [x.plant, x.sum.n, x.lossTrucks])).toEqual([["P1", 3, 1], ["P2", 4, 1]]) // P1 −12,000 · P2 +4,000
  })
  it("loss truck-months by the department that fixes them", () => {
    const l = lossByDept(cur)
    expect(l.map((x) => [x.dept, x.n, x.trucks])).toEqual([["ยานยนต์", 2, 2], ["HR", 1, 1]])
    expect(l[0].subs[0].sub).toBe("ค่าซ่อม: อะไหล่/PM")
    expect(l.reduce((s, x) => s + x.ebit, 0)).toBeCloseTo(sumRows(cur).lossEbit, 6)
  })
  it("working-day buckets and age bands hold every row once", () => {
    const b = dayBuckets(cur)
    expect(b.map((x) => x.sum.n)).toEqual([6, 0, 0, 1, 1])
    expect(b.reduce((s, x) => s + x.sum.n, 0)).toBe(cur.length)
    const a = ageBands(cur)
    expect(a.map((x) => x.sum.n)).toEqual([1, 6, 0, 0, 0, 1])
    expect(a.reduce((s, x) => s + x.sum.ebit, 0)).toBeCloseTo(sumRows(cur).ebit, 6)
  })
})

describe("formatting", () => {
  it("baht: millions from 100,000 up, the whole number under it, a real minus sign", () => {
    expect([fmtBaht(36_044_189), fmtBaht(-4_570_756), fmtBaht(190_000), fmtBaht(99_999.4), fmtBaht(-5_272), fmtBaht(0)]).toEqual(["36.04M", "−4.57M", "0.19M", "99,999", "−5,272", "0"])
    expect(fmtFull(-4_570_756.27)).toBe("−4,570,756")
  })
  it("short: for a bar with little room, thousands as K under 100,000", () => {
    expect([fmtShort(1_729_283), fmtShort(-804_112), fmtShort(100_000), fmtShort(99_600), fmtShort(18_155), fmtShort(-30_537), fmtShort(-402), fmtShort(0), fmtShort(-0.3)]).toEqual(["1.73M", "−0.80M", "0.10M", "100K", "18K", "−31K", "−402", "0", "0"])
    expect([fmtShort(1_729_283, 1), fmtShort(-804_112, 1), fmtShort(72_454_009, 1), fmtShort(18_155, 1)]).toEqual(["1.7M", "−0.8M", "72.5M", "18K"])
  })
  it("percent and points", () => {
    expect([fmtPct(0.0649), fmtPct(-0.183), fmtPct(null), fmtPct(0.5, 0)]).toEqual(["6.5%", "−18.3%", "—", "50%"])
    expect([fmtPts(0.011), fmtPts(-0.0108), fmtPts(0)]).toEqual(["+1.1 จุด", "−1.1 จุด", "0.0 จุด"])
  })
})

/**
 * The same functions on the full file, against numbers worked out separately with pandas (answers.py).
 * Runs only where both files are given: GPM_DEV_FILE (the fixture) and GPM_ANSWERS. They hold company figures, so neither is in git.
 */
const FILE = process.env.GPM_DEV_FILE, ANSWERS = process.env.GPM_ANSWERS
describe.skipIf(!FILE || !ANSWERS || !fs.existsSync(FILE) || !fs.existsSync(ANSWERS))("full file against the pandas answer sheet", () => {
  type S = { n: number; trucks: number; rev: number; gpm: number; ebit: number; days: number; cal: number; qty: number; bench: number; lossN: number; lossEbit: number; parked: number; parkedEbit: number; cost: number[]; off: number[]; eff: number[] }
  type Case = {
    sum: S; prev: S | null; series: S[]
    trucks: { n: number; lossN: number; lossEbit: number; classes: Record<string, { n: number; ebit: number }>; chronic: number; deciles: { n: number; ebit: number; cum: number }[]; worst: [string, number][] }
    dept: [string, number, number, number][]; buckets: { n: number; ebit: number; lossN: number }[]; ages: { n: number; ebit: number; rev: number }[]
    fleets: Record<string, { n: number; rev: number; ebit: number; lossTrucks: number; perMonth: number }>; plants: Record<string, { n: number; ebit: number }> | null
    change: { frm: number; to: number; rev: number[]; cost: number[] } | null
  }
  type Ytd = { months: { m: number; has: boolean; n: number; ebit: number; rev: number; cumEbit: number; cumRev: number }[]; ran: number; lossMonths: number; avg: number; last: number | null; n: number; trucks: number; rev: number; ebit: number; lossTrucks: number; perMonth: number }
  const ans = FILE && ANSWERS && fs.existsSync(ANSWERS) ? (JSON.parse(fs.readFileSync(ANSWERS, "utf8")) as { months: number[]; rows: number; trucks: number; cases: Record<string, Case>; ytd: Record<string, Record<string, Ytd>> }) : null
  const data = FILE && fs.existsSync(FILE) ? load((JSON.parse(fs.readFileSync(FILE, "utf8")) as { docs: TruckPlDoc[] }).docs) : null
  const P: Record<string, Period> = { m10: { from: 10, to: 10 }, m9: { from: 9, to: 9 }, m1: { from: 1, to: 1 }, q3: { from: 7, to: 9 }, q2: { from: 4, to: 6 }, y: { from: 1, to: 10 } }
  const near = (a: number, b: number, what: string, tol = 0.06) => expect(Math.abs(a - b), `${what}: ${a} vs ${b}`).toBeLessThan(tol)
  const sameSum = (s: ReturnType<typeof sumRows>, a: S, w: string) => {
    for (const k of ["n", "trucks", "lossN", "parked", "cal"] as const) expect(s[k], `${w} ${k}`).toBe(a[k])
    for (const k of ["rev", "gpm", "ebit", "days", "qty", "bench", "lossEbit", "parkedEbit"] as const) near(s[k], a[k], `${w} ${k}`)
    s.cost.forEach((v, i) => near(v, a.cost[i], `${w} cost ${COSTS[i].k}`)); s.off.forEach((v, i) => near(v, a.off[i], `${w} off ${OFFS[i].k}`)); s.eff.forEach((v, i) => near(v, a.eff[i], `${w} eff ${EFFECTS[i].k}`))
  }
  it("the file itself", () => {
    expect([data!.meta.rows, data!.meta.trucks, data!.meta.months]).toEqual([ans!.rows, ans!.trucks, ans!.months])
    for (const r of data!.rows) {
      const cogs = r.cost.slice(0, 10).reduce((a, b) => a + b, 0)
      near(r.rev - cogs, r.gpm, "gpm", 0.03); near(r.gpm - r.cost[I_SGA], r.ebit, "ebit", 0.03); near(r.bEbit + r.eff.reduce((a, b) => a + b, 0), r.ebit, "effects", 0.06)
    }
  })
  it("every case: sums, month series, trucks, causes, buckets, fleets, plants, change", () => {
    let n = 0
    for (const [key, c] of Object.entries(ans!.cases)) {
      const [pk, fleet, size] = key.split("|")
      const scope = scopeRows(data!, fleet, size as Size), p = P[pk], cur = periodRows(scope, p), before = prevPeriod(p, data!.meta.months)
      sameSum(sumRows(cur), c.sum, key)
      if (c.prev) sameSum(sumRows(periodRows(scope, before)), c.prev, `${key} prev`); else expect(before, key).toBeNull()
      byMonth(scope, data!.meta.months).forEach((s, i) => sameSum(s, c.series[i], `${key} month ${i + 1}`))
      const t = truckRows(cur, data!.rows, data!.trucks, data!.meta.months)
      expect([t.length, t.filter((x) => x.ebit < 0).length, t.filter((x) => x.chronic).length], `${key} trucks`).toEqual([c.trucks.n, c.trucks.lossN, c.trucks.chronic])
      near(t.filter((x) => x.ebit < 0).reduce((s, x) => s + x.ebit, 0), c.trucks.lossEbit, `${key} truck loss`)
      if (t.length) for (const k of lossClasses(t)) { expect(k.n, `${key} class ${k.k}`).toBe(c.trucks.classes[k.k].n); near(k.ebit, c.trucks.classes[k.k].ebit, `${key} class ${k.k}`) }
      const dec = deciles(t)
      expect(dec.length, `${key} deciles`).toBe(c.trucks.deciles.length)
      dec.forEach((x, i) => { expect(x.n).toBe(c.trucks.deciles[i].n); near(x.ebit, c.trucks.deciles[i].ebit, `${key} decile ${i}`); near(x.cum, c.trucks.deciles[i].cum, `${key} decile cum ${i}`, 0.12) })
      c.trucks.worst.forEach(([, e], i) => near(t[i].ebit, e, `${key} worst ${i}`))
      const dept = lossByDept(cur)
      expect(dept.map((x) => [x.dept, x.n, x.trucks]).sort(), `${key} dept`).toEqual(c.dept.map((x) => [x[0], x[1], x[2]]).sort())
      for (const x of dept) near(x.ebit, c.dept.find((y) => y[0] === x.dept)![3], `${key} dept ${x.dept}`)
      dayBuckets(cur).forEach((b, i) => { expect([b.sum.n, b.sum.lossN], `${key} bucket ${i}`).toEqual([c.buckets[i].n, c.buckets[i].lossN]); near(b.sum.ebit, c.buckets[i].ebit, `${key} bucket ${i}`) })
      ageBands(cur).forEach((b, i) => { expect(b.sum.n, `${key} age ${i}`).toBe(c.ages[i].n); near(b.sum.ebit, c.ages[i].ebit, `${key} age ${i}`); near(b.sum.rev, c.ages[i].rev, `${key} age rev ${i}`) })
      const fr = fleetRows(cur, null, scope, data!.meta.months, data!.fleets)
      expect(fr.map((x) => x.fleet).sort(), `${key} fleets`).toEqual(Object.keys(c.fleets).sort())
      for (const f of fr) { const a = c.fleets[f.fleet]; expect([f.sum.n, f.lossTrucks], `${key} fleet ${f.fleet}`).toEqual([a.n, a.lossTrucks]); near(f.sum.rev, a.rev, "fleet rev"); near(f.sum.ebit, a.ebit, "fleet ebit"); near(f.perMonth, a.perMonth, "fleet per month", 0.001) }
      if (c.plants) { const pr = plantRows(cur); expect(pr.length).toBe(Object.keys(c.plants).length); for (const x of pr) { expect(x.sum.n).toBe(c.plants[x.plant].n); near(x.sum.ebit, c.plants[x.plant].ebit, `${key} plant ${x.plant}`) } }
      if (c.change) {
        const ch = changeDrivers(sumRows(periodRows(scope, before)), sumRows(cur))
        near(ch.from, c.change.frm, `${key} change from`); near(ch.to, c.change.to, `${key} change to`)
        expect(ch.rev.length, `${key} change rev parts`).toBe(c.change.rev.length)
        ch.rev.forEach((x, i) => near(x.v, c.change!.rev[i], `${key} change ${x.k}`, 0.5))
        const cost = c.change.cost // eleven lines in the file's order; the page shows them in six groups + SG&A
        near(ch.cost.reduce((s, x) => s + x.v, 0), cost.reduce((a, b) => a + b, 0), `${key} change cost`, 0.2)
        near(ch.cost.find((x) => x.k === "yan")!.v, cost[2] + cost[3] + cost[4] + cost[5], `${key} change yan`, 0.1)
        near(ch.cost.find((x) => x.k === "dep")!.v, cost[I_DEP], `${key} change dep`, 0.1)
        // each row of the file is rounded to the satang, so a sum of rows can be a few baht off its own parts
        near(ch.from + [...ch.rev, ...ch.cost].reduce((s, x) => s + x.v, 0), ch.to, `${key} change adds up`, 0.03 * (cur.length + periodRows(scope, before).length) + 0.01)
      }
      n++
    }
    expect(n).toBeGreaterThan(100)
  })
  it("year to date, fleet by fleet: sums, running totals, months that lost money", () => {
    let n = 0
    for (const [key, fleets] of Object.entries(ans!.ytd)) {
      const [upto, size] = key.split("|"), months = data!.meta.months
      const scope = scopeRows(data!, "", size as Size), p = ytdPeriod({ from: Number(upto), to: Number(upto) }, months)
      const fr = fleetRows(periodRows(scope, p), null, scope, months, data!.fleets)
      expect(fr.map((x) => x.fleet).sort(), `${key} fleets`).toEqual(Object.keys(fleets).sort())
      for (const f of fr) {
        const a = fleets[f.fleet], y = fleetYtd(f, months, p), w = `${key} ${f.fleet}`
        expect([f.sum.n, f.sum.trucks, f.lossTrucks, y.ran, y.lossMonths], w).toEqual([a.n, a.trucks, a.lossTrucks, a.ran, a.lossMonths])
        near(f.sum.rev, a.rev, `${w} rev`); near(f.sum.ebit, a.ebit, `${w} ebit`); near(f.perMonth, a.perMonth, `${w} per month`, 0.001); near(y.avg, a.avg, `${w} avg`)
        if (a.last == null) expect(y.last, `${w} last`).toBeNull(); else near(y.last ?? NaN, a.last, `${w} last`)
        expect(y.months.map((x) => [x.m, x.has, x.n]), `${w} months`).toEqual(a.months.map((x) => [x.m, x.has, x.n]))
        y.months.forEach((x, i) => { near(x.ebit, a.months[i].ebit, `${w} m${x.m} ebit`); near(x.rev, a.months[i].rev, `${w} m${x.m} rev`); near(x.cumEbit, a.months[i].cumEbit, `${w} m${x.m} running ebit`, 0.12); near(x.cumRev, a.months[i].cumRev, `${w} m${x.m} running rev`, 0.12) })
        n++
      }
    }
    expect(n).toBeGreaterThan(60)
  })
  it("headline numbers of ต.ค. 69 and of the year", () => {
    const oct = sumRows(periodRows(data!.rows, P.m10)), y = sumRows(data!.rows)
    expect(fmtFull(oct.rev)).toBe("36,044,189"); expect(fmtFull(oct.ebit)).toBe("2,338,118"); expect(fmtPct(ebitPct(oct), 2)).toBe("6.49%")
    expect([oct.n, oct.lossN, oct.parked]).toEqual([445, 130, 30])
    expect(fmtFull(y.rev)).toBe("363,246,113"); expect(fmtFull(y.ebit)).toBe("28,132,430"); expect(fmtPct(ebitPct(y), 2)).toBe("7.74%")
    expect(fmtBaht(y.ebit - y.bench)).toBe("−58.77M")
  })
})
