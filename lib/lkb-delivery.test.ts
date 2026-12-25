import { describe, expect, it } from "vitest"
import { truckDays, transferOf, transferSummary, allowlist, canSee, fmtCell, flatRows, matrixRows, totalsFor, plantsOf, isStale, pctTone, roundTabs, suggestions, tableRows, rangeTrucks, statusSeries, targetMix, statusStrip, gaugeTotals, budgetGauge, monthShares, tripTarget, tripPct, fillSeq, cutStatus, filteredTrucks, monthsBetween, rangeDays, cleanRows, isJunkPlate, targetBands, fleetOverview, workDayTarget, type DailyDoc, type RoundDoc } from "@/lib/lkb-delivery"

const base = {
  month: "2026-11", round: "r4", start: "2026-11-01", end: "2026-11-30", data_until: "2026-11-30", complete: true, cal_days: 30,
  days: { work: 25, lost: 5, repair: 3, leave: 2, idle: 0, recruit: 0, no_status: 0 }, main_cause: "ซ่อม",
} as const
function doc(p: Partial<RoundDoc> & Pick<RoundDoc, "level" | "key">, rev: number, tgt: number): RoundDoc {
  return {
    ...base, _id: `${p.level}|${p.key}`, owner_scope: "all", trucks: 1, ...p,
    actual: { rev, q: rev / 1000, trips: 10, tickets: 10, unpriced_trips: 0 },
    target: { rev_round: tgt, q_round: tgt / 1000, rev_work: tgt, q_work: tgt / 1000 },
    pct: { rev_cum: tgt ? rev / tgt : null, q_cum: null, rev_day: null, q_day: null },
  } as RoundDoc
}

const ROWS: RoundDoc[] = [
  doc({ level: "truck", key: "A1", plate: "A1", truck_no: "1", owner: "company", fleet: "ASIA", plant: "ลาดกระบัง", truck_type: "MIXB" }, 90, 100),
  doc({ level: "truck", key: "A2", plate: "A2", truck_no: "2", owner: "partner", fleet: "ASIA", plant: "ลาดกระบัง", truck_type: "MIXB" }, 70, 100),
  doc({ level: "truck", key: "S1", plate: "S1", truck_no: "3", owner: "company", fleet: "(Mixer S) SCCO", plant: "บางนา", truck_type: "MIXS" }, 50, 100),
  doc({ level: "plant", key: "ASIA|ลาดกระบัง", fleet: "ASIA", plant: "ลาดกระบัง" }, 160, 200),
  doc({ level: "fleet", key: "ASIA", fleet: "ASIA" }, 160, 200),
  doc({ level: "plant", key: "(Mixer S) SCCO|บางนา", fleet: "(Mixer S) SCCO", plant: "บางนา" }, 50, 100),
  doc({ level: "fleet", key: "(Mixer S) SCCO", fleet: "(Mixer S) SCCO" }, 50, 100),
  doc({ level: "team", key: "MIXB", truck_type: "MIXB" }, 160, 200),
  doc({ level: "team", key: "MIXS", truck_type: "MIXS" }, 50, 100),
]

describe("tableRows (Excel layout)", () => {
  it("Fleet › แพล้นท์ › คัน worst first, subtotals, then โม่ใหญ่/โม่เล็ก", () => {
    const r = tableRows(ROWS, "all")
    expect(r.map((x) => [x.kind, x.cells[0], x.cells[1], x.cells[2]])).toEqual([
      ["truck", "ASIA", "ลาดกระบัง", "2"], ["truck", "ASIA", "ลาดกระบัง", "1"], ["plant", "ASIA", "ลาดกระบัง รวม", ""], ["fleet", "ASIA รวม", "", ""],
      ["truck", "(Mixer S) SCCO", "บางนา", "3"], ["plant", "(Mixer S) SCCO", "บางนา รวม", ""], ["fleet", "(Mixer S) SCCO รวม", "", ""],
      ["team", "รวมโม่ใหญ่", "", ""], ["team", "รวมโม่เล็ก", "", ""],
    ])
  })
  it("Mixer S has no Q columns; % comes from the doc (sum ÷ sum)", () => {
    const r = tableRows(ROWS, "all")
    const s = r.find((x) => x.cells[2] === "3")!
    expect([s.cells[8], s.cells[9]]).toEqual([null, null])
    expect(r.find((x) => x.kind === "fleet" && x.cells[0] === "ASIA รวม")!.pct).toBeCloseTo(0.8)
  })
  it("owner filter and search drop the other rows; search hides subtotals", () => {
    expect(tableRows(ROWS, "partner").filter((x) => x.kind === "truck").map((x) => x.cells[2])).toEqual(["2"])
    expect(tableRows(ROWS, "all", "a1").map((x) => x.kind)).toEqual(["truck"])
  })
})

describe("plant filter", () => {
  it("lists plants and keeps only the picked one, no fleet subtotal, totals from that plant", () => {
    expect(plantsOf(ROWS)).toEqual(["บางนา", "ลาดกระบัง"])
    const r = tableRows(ROWS, "all", "", "ลาดกระบัง")
    expect(r.map((x) => [x.kind, x.cells[0], x.cells[1]])).toEqual([
      ["truck", "ASIA", "ลาดกระบัง"], ["truck", "ASIA", "ลาดกระบัง"], ["plant", "ASIA", "ลาดกระบัง รวม"], ["team", "รวมโม่ใหญ่", ""],
    ])
    const t = r.at(-1)!
    expect([t.cells[5], t.cells[6], t.pct]).toEqual([200, 160, 0.8])
    expect(t.cells[18]).toBe("ซ่อม")
  })
})

describe("guards", () => {
  it("allowlist strips GPM / profit keys", () => {
    const d = allowlist({ ...ROWS[0], gpm: 1, ebit: 2, profit: 3 } as unknown as RoundDoc)
    expect(Object.keys(d).some((k) => ["gpm", "ebit", "profit"].includes(k))).toBe(false)
  })
  it("staff group or budget can see; others cannot", () => {
    expect(canSee(["lkb_delivery"])).toBe(true)
    expect(canSee(["budget"])).toBe(true)
    expect(canSee(["vehicle", "budget_vs_lb"])).toBe(false)
  })
  it("formats and tones", () => {
    expect(fmtCell(7, 0.9234)).toBe("92.3%")
    expect(fmtCell(10, 25.5)).toBe("25.5")
    expect(fmtCell(6, 1234567)).toBe("1,234,567")
    expect([pctTone(1), pctTone(0.9996), pctTone(0.95), pctTone(0.8), pctTone(0.79), pctTone(null)]).toEqual(["good", "good", "warn", "warn", "bad", "none"])
    expect(isStale(new Date(Date.now() - 27 * 3600_000).toISOString(), Date.now())).toBe(true)
  })
})

describe("roundTabs", () => {
  const rounds = [["r1", "2026-12-07"], ["r2", "2026-12-15"], ["r3", "2026-12-22"], ["r4", "2026-12-31"]].map(([round, end]) => ({ round, end, ready: end })) as never
  it("current month: month tab reads ถึงล่าสุด and rounds not reached are off", () => {
    const t = roundTabs({ _id: "2026-12", built_at: "", ticket_until: "2026-12-03", data_until: "2026-12-03", status_until: null, trucks: 1, rounds })
    expect(t.map((x) => x.disabled)).toEqual([true, true, true, false])
    expect(t[3].label).toBe("ถึงล่าสุด (1–3/12)")
  })
  it("round already over stays on", () => {
    const t = roundTabs({ _id: "2026-12", built_at: "", ticket_until: "2026-12-10", data_until: "2026-12-09", status_until: null, trucks: 1, rounds })
    expect(t.map((x) => x.disabled)).toEqual([false, true, true, false])
    expect(t[3].label).toBe("ถึงล่าสุด (1–9/12)")
  })
  it("status a day ahead of tickets: the tab runs to the status day and names the ticket day", () => {
    const t = roundTabs({ _id: "2026-12", built_at: "", ticket_until: "2026-12-11", data_until: "2026-12-11", status_until: "2026-12-12", day_until: "2026-12-12", trucks: 1, rounds })
    expect(t[3].label).toBe("ถึงล่าสุด (1–12/12) · ตั๋วถึง 11/12")
    expect(t.map((x) => x.disabled)).toEqual([false, true, true, false])
  })
  it("past month: plain labels", () => {
    const t = roundTabs({ _id: "2026-12", built_at: "", ticket_until: "2026-12-31", status_until: null, trucks: 1, rounds })
    expect(t.every((x) => !x.disabled)).toBe(true)
    expect(t[3].label).toBe("ทั้งเดือน")
  })
})

describe("search", () => {
  it("suggests fleet, plant and trucks", () => {
    expect(suggestions(ROWS, "asia").map((s) => s.kind)).toEqual(["fleet"])
    expect(suggestions(ROWS, "บางนา")[0]).toMatchObject({ kind: "plant", value: "บางนา" })
    expect(suggestions(ROWS, "A2")[0]).toMatchObject({ kind: "truck", value: "A2" })
    expect(suggestions(ROWS, " ")).toEqual([])
  })
  it("fleet filter keeps only that fleet and drops the โม่ใหญ่/โม่เล็ก totals", () => {
    const r = matrixRows(ROWS, "all", "", "", new Set(["ASIA"]), false, "ASIA")
    expect(r.every((x) => x.kind !== "team")).toBe(true)
    expect(r.filter((x) => x.kind === "truck").every((x) => x.doc.fleet === "ASIA")).toBe(true)
  })
})

describe("flat table", () => {
  const f = { level: "truck" as const, owner: "all" as const, fleet: "", plant: "", tones: [] as string[], q: "" }
  it("truck level lists every truck, filters narrow it", () => {
    expect(flatRows(ROWS, f)).toHaveLength(3)
    expect(flatRows(ROWS, { ...f, fleet: "ASIA" }).map((r) => r.plate)).toEqual(["A1", "A2"])
    expect(flatRows(ROWS, { ...f, tones: ["bad"] }).map((r) => r.plate)).toEqual(["A2", "S1"])
  })
  it("fleet level adds up only the trucks that pass a status filter", () => {
    const r = flatRows(ROWS, { ...f, level: "fleet", tones: ["bad"] })
    expect(r.find((x) => x.label === "ASIA")!.doc.actual.rev).toBe(70)
  })
  it("totals follow the filters", () => {
    const t = totalsFor(ROWS, { ...f, fleet: "ASIA" })
    expect(t.map((x) => x.ty)).toEqual(["MIXB"])
    expect(t[0].doc.actual.rev).toBe(160)
  })
})

describe("date range", () => {
  const day = (date: string, o: Partial<DailyDoc> = {}): DailyDoc => ({ plate: "P1", date, month: date.slice(0, 7), day_type: "work", work_frac: 1,
    fleet: "SCCO", truck_type: "MIXB", plant: "A", owner: "company", truck_no: "T1", trips: 2, tickets: 2, q: 10, rev: 1000, unpriced_trips: 0,
    tgt_rev_cal: 900, tgt_rev_work: 900, tgt_q_cal: 9, tgt_q_work: 9, tgt_rev_day: 900, tgt_q_day: 9, ...o })
  const daily = [day("2026-11-29"), day("2026-11-30", { day_type: "repair", work_frac: 0, trips: 0, tickets: 0, q: 0, rev: 0, plant: "B", tgt_rev_work: 0, tgt_q_work: 0 }),
    day("2026-12-01", { plant: "B" }), day("2026-12-02", { plant: "B" }), day("2026-12-05", { plate: "P2", owner: "partner" })]

  it("status runs past the last ticket day, money and target stop at it (user 7/12/69)", () => {
    const [t] = rangeTrucks(daily, "2026-11-29", "2026-12-02", "2026-11-30")
    expect(t.days).toMatchObject({ work: 3, repair: 1 })
    expect(t.cal_days).toBe(4)
    expect(t.target_days).toBe(2)
    expect(t.target_work).toBe(1)
    expect(t.actual.rev).toBe(1000)
    expect(t.target.rev_round).toBe(1800)
    expect(tripTarget(t)).toBe(8)
    expect([t.data_until, t.status_until, t.seq]).toEqual(["2026-11-30", "2026-12-02", "WRWW"])
  })

  it("adds up only the days inside the range, across months", () => {
    const [t] = rangeTrucks(daily, "2026-11-30", "2026-12-02")
    expect(rangeTrucks(daily, "2026-11-30", "2026-12-02")).toHaveLength(1)
    expect(t.actual.rev).toBe(2000)
    // target counts every day in the range, the repair day on 30/11 too (user 7/12/69: "วันซ่อมนับเป้าด้วย")
    expect(t.target.rev_round).toBe(2700)
    expect(t.target.rev_work).toBe(1800)
    expect(t.pct.rev_cum).toBeCloseTo(2000 / 2700)
    expect(tripTarget(t)).toBe(12)
    expect(t.days).toMatchObject({ work: 2, repair: 1, lost: 1 })
    expect(t.main_cause).toBe("ซ่อม")
    expect(t.plant).toBe("B") // worked most there
    expect(t.data_until).toBe("2026-12-02")
  })
  it("falls back to the work-day target on days built before 7/12", () => {
    const old = daily.map(({ tgt_rev_day, tgt_q_day, ...d }) => d as DailyDoc)
    expect(rangeTrucks(old, "2026-11-30", "2026-12-02")[0].target.rev_round).toBe(1800)
  })
  it("marks a range that runs past the data as not complete", () => {
    const [t] = rangeTrucks(daily.filter((d) => d.plate === "P1"), "2026-12-01", "2026-12-04")
    expect(t.data_until).toBe("2026-12-02")
    expect(t.complete).toBe(false)
  })
  it("months a range touches and its length", () => {
    expect(monthsBetween("2026-11-30", "2027-01-02")).toEqual(["2026-11", "2026-12", "2027-01"])
    expect(rangeDays("2026-11-30", "2026-12-02")).toBe(3)
  })
})

describe("status chart", () => {
  const t = (seq: string) => ({ seq } as RoundDoc)
  it("counts trucks per status per day and the daily average", () => {
    const { points, avg } = statusSeries([t("WWR"), t("WRR"), t("L-")], "2026-12-01")
    expect(points.map((p) => p.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"])
    expect(points.map((p) => p.W)).toEqual([2, 1, 0])
    expect(points.map((p) => p.R)).toEqual([0, 1, 2])
    expect(points[0].L).toBe(1)
    expect(avg.W).toBe(1)
  })
  it("range rows carry the same letters", () => {
    const d = (date: string, day_type: DailyDoc["day_type"]) => ({ plate: "P", date, month: "2026-12", day_type, work_frac: day_type === "work" ? 1 : 0,
      fleet: "F", plant: "A", trips: 0, tickets: 0, q: 0, rev: 0, unpriced_trips: 0, tgt_rev_cal: 0, tgt_rev_work: 0, tgt_q_cal: 0, tgt_q_work: 0 }) as DailyDoc
    expect(rangeTrucks([d("2026-12-01", "work"), d("2026-12-03", "repair")], "2026-12-01", "2026-12-05")[0].seq).toBe("W-R")
  })
})

describe("target mix", () => {
  const t = (pct: number | null, tgt = 100) => ({ pct: { rev_cum: pct }, target: { rev_round: tgt } } as RoundDoc)
  it("splits trucks into above / at / below target, no-target apart", () => {
    const m = targetMix([t(1.2), t(1.05), t(1), t(0.9996), t(0.95), t(0.5), t(null, 0)])
    expect(m.counts).toEqual({ over: 1, at: 3, under: 2 }) // 99.96% shows as 100.0% → ถึงเป้า; 95% no longer passes (user 7/12/69)
    expect(m.noTarget).toBe(1)
    expect(m.byCause.under["วิ่งครบ"]).toBe(2)
  })
})

describe("status strip", () => {
  const t = (seq: string) => ({ seq } as RoundDoc)
  it("averages trucks a day per status and shares of the total", () => {
    const s = statusStrip([t("WWWW"), t("WWRR"), t("LI-N")])!
    const by = Object.fromEntries(s.cells.map((c) => [c.k, c]))
    expect(by.run.trucks).toBe(1.5) // 6 W over 4 days
    expect(by.repair.trucks).toBe(0.5)
    expect(by.other.trucks).toBe(0.5) // I + N
    expect(s.total).toBe(2.75) // 11 letters with a status over 4 days ("-" not counted)
    expect(by.run.share).toBeCloseTo(6 / 11)
  })
  it("no letters → nothing to show", () => {
    expect(statusStrip([t("")])).toBeNull()
  })
})

describe("gaugeTotals", () => {
  const g = (fleet: string, truck_type: string, rt: number, ra: number, qt: number, qa: number) =>
    ({ fleet, truck_type, target: { rev_round: rt, q_round: qt, rev_work: 0, q_work: 0 }, actual: { rev: ra, q: qa, trips: 0, tickets: 0, unpriced_trips: 0 } }) as unknown as RoundDoc
  it("sums trucks with a target; Q skips โม่เล็ก and UMO", () => {
    const r = gaugeTotals([g("ASIA", "MIXB", 100, 90, 10, 8), g("UMO", "MIXB", 50, 60, 5, 5), g("(Mixer S) ASIA", "MIXS", 40, 20, 4, 1), g("ไม่มีเป้า", "MIXB", 0, 30, 0, 3)])
    expect(r.rev).toEqual({ target: 190, actual: 170, trucks: 3 })
    expect(r.q).toEqual({ target: 10, actual: 8, trucks: 1 })
  })
})

describe("size filter", () => {
  const d = (truck_type: string, fleet: string) => ({ level: "truck", owner: "บริษัท", truck_type, fleet, plant: "P", target: { rev_round: 1 }, actual: { rev: 1 }, pct: { rev_cum: 1 } }) as unknown as RoundDoc
  const rows = [d("MIXB", "ASIA"), d("MIXS", "(Mixer S) ASIA"), d("MIXB", "(Mixer S) KPAC")]
  const base = { level: "truck" as const, owner: "all" as const, fleet: "", plant: "", tones: [], q: "" }
  it("ML = โม่ใหญ่, MS = โม่เล็ก (by type or (Mixer S) fleet)", () => {
    expect(filteredTrucks(rows, { ...base, size: "ML" })).toHaveLength(1)
    expect(filteredTrucks(rows, { ...base, size: "MS" })).toHaveLength(2)
    expect(filteredTrucks(rows, base)).toHaveLength(3)
  })
})

describe("fillSeq", () => {
  const t = (plate: string, seq?: string) => ({ level: "truck", plate, start: "2026-12-01", end: "2026-12-07", data_until: "2026-12-03", seq }) as unknown as RoundDoc
  it("builds letters start → data_until from daily docs, keeps an existing seq, '-' for a missing day", () => {
    const daily = [{ plate: "A", date: "2026-12-01", day_type: "work" }, { plate: "A", date: "2026-12-03", day_type: "repair" }] as DailyDoc[]
    const [a, b] = fillSeq([t("A"), t("B", "WWW")], daily)
    expect(a.seq).toBe("W-R")
    expect(b.seq).toBe("WWW")
  })
})

describe("cutStatus", () => {
  const base = { month: "2026-12", round: "r1", start: "2026-12-01", end: "2026-12-07", data_until: "2026-12-03", status_until: "2026-12-06" }
  const truck = (plate: string, o: Partial<RoundDoc> = {}) => ({ ...base, level: "truck", owner_scope: "all", key: plate, plate, owner: "company", fleet: "ASIA", plant: "A",
    truck_type: "MIXB", trucks: 1, cal_days: 6, days: { work: 3, lost: 3, repair: 3, leave: 0, idle: 0, recruit: 0, no_status: 0 }, seq: "WWWRRR", ...o }) as unknown as RoundDoc
  const fleet = { ...base, level: "fleet", owner_scope: "all", key: "ASIA", fleet: "ASIA", trucks: 2, cal_days: 12,
    days: { work: 9, lost: 3, repair: 3, leave: 0, idle: 0, recruit: 0, no_status: 0 } } as unknown as RoundDoc
  const day = (plate: string, date: string, day_type: DailyDoc["day_type"], work_frac = day_type === "work" ? 1 : 0) => ({ plate, date, day_type, work_frac })
  const daily = [day("A", "2026-12-01", "work"), day("A", "2026-12-02", "work"), day("A", "2026-12-03", "work"), ...["04", "05", "06"].map((x) => day("A", `2026-12-${x}`, "repair")),
    day("B", "2026-12-01", "work"), day("B", "2026-12-02", "leave"), day("B", "2026-12-03", "work", 0.5), ...["04", "05", "06"].map((x) => day("B", `2026-12-${x}`, "work")),
    day("C", "2026-12-05", "work")]
  it("cuts days, seq and fleet sums at the last ticket day (user 7/12/69: ถึงวันที่ 3 ทุกอย่างก็ถึงวันที่ 3)", () => {
    const out = cutStatus([truck("A"), truck("B", { seq: "WLWWWW" }), truck("C", { seq: "----W" }), fleet], daily)
    const [a, b] = out
    expect(out).toHaveLength(3) // C only ran after the 3rd
    expect([a.cal_days, a.days.work, a.days.repair, a.main_cause, a.seq, a.status_until]).toEqual([3, 3, 0, null, "WWW", "2026-12-03"])
    expect([b.days.work, b.days.leave, b.days.lost, b.seq]).toEqual([1.5, 1, 1.5, "WLW"])
    expect(out[2]).toMatchObject({ trucks: 2, cal_days: 6, days: { work: 4.5, leave: 1, repair: 0 } })
  })
  it("leaves rows already cut alone", () => {
    const done = [truck("A", { status_until: "2026-12-03" })]
    expect(cutStatus(done, daily)).toBe(done)
  })
})

describe("trip target", () => {
  it("4 trips a day × every day in the period, repair days too (user 7/12/69)", () => {
    const d = { cal_days: 7, days: { work: 5, repair: 2 }, actual: { trips: 14 } } as unknown as RoundDoc
    expect(tripTarget(d)).toBe(28)
    expect(tripPct(d)).toBeCloseTo(0.5)
    expect(tripPct({ cal_days: 0, days: { work: 0 }, actual: { trips: 3 } } as unknown as RoundDoc)).toBeNull()
  })
})

describe("budgetGauge", () => {
  const B = (month: string, row: string, fleet: string, truck_type: "MIXB" | "MIXS", rev_total: number, trucks: number, q_per_truck: number) =>
    ({ month, row, fleet, truck_type, rev_total, trucks, q_per_truck })
  const budget = [B("2026-10", "ASIA", "ASIA", "MIXB", 310, 10, 40), B("2026-10", "ASIA รถใหม่", "ASIA", "MIXB", 62, 2, 50),
    B("2026-10", "UMO", "UMO", "MIXB", 31, 1, 30), B("2026-10", "(Mixer S) SCCO", "(Mixer S) SCCO", "MIXS", 93, 3, 0)]
  const tr = (fleet: string, truck_type: string, rev: number, q: number) => ({ fleet, truck_type, actual: { rev, q } }) as unknown as RoundDoc
  const trucks = [tr("ASIA", "MIXB", 300, 400), tr("ไม่มีเป้า", "MIXB", 10, 0), tr("UMO", "MIXB", 40, 0), tr("(Mixer S) SCCO", "MIXS", 90, 0)]
  const f = { level: "truck" as const, owner: "all" as const, fleet: "", plant: "", tones: [], q: "" }
  it("whole month = the sheet's totals; รถใหม่ rows roll into their fleet; Q skips UMO and MS", () => {
    const g = budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-31" }, f)!
    expect(g.rev.target).toBeCloseTo(496)
    expect(g.rev.actual).toBe(440) // trucks without a target count too
    expect(g.q.target).toBeCloseTo(10 * 40 + 2 * 50)
    expect(g.rev.budgetTrucks).toBe(16)
  })
  it("a round takes its share of days; Fleet and MS filter the rows", () => {
    expect(budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-07" }, f)!.rev.target).toBeCloseTo(496 * 7 / 31)
    expect(budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-31" }, { ...f, fleet: "ASIA" })!.rev.target).toBeCloseTo(372)
    expect(budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-31" }, { ...f, size: "MS" })!.rev).toMatchObject({ target: 93, actual: 90 })
  })
  it("filters the sheet can't split → null (page falls back to per-truck targets)", () => {
    expect(budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-31" }, { ...f, owner: "company" })).toBeNull()
    expect(budgetGauge(budget, trucks, { from: "2026-10-01", to: "2026-10-31" }, { ...f, plant: "P" })).toBeNull()
  })
  it("monthShares spans months", () => {
    const s = monthShares("2026-10-30", "2026-11-02")
    expect(s["2026-10"]).toBeCloseTo(2 / 31)
    expect(s["2026-11"]).toBeCloseTo(2 / 30)
  })
})

describe("workDayTarget (27 days a month)", () => {
  it("one month: 27 × days ÷ days in the month, as before", () => {
    expect(workDayTarget({ cal_days: 15, month: "2026-11", start: "2026-11-01", end: "2026-11-30", data_until: "2026-11-15" })).toBeCloseTo(13.5)
    expect(workDayTarget({ cal_days: 30, month: "2026-11" })).toBeCloseTo(27)
  })
  it("a range over two months counts 27 for each month, not 27 in all", () => {
    expect(workDayTarget({ cal_days: 61, month: "2026-12", start: "2026-11-01", end: "2026-12-31", data_until: "2026-12-31" })).toBeCloseTo(54)
    // 16–30 Nov + 1–15 Dec = 27 × (15/30 + 15/31)
    expect(workDayTarget({ cal_days: 30, month: "2026-12", start: "2026-11-16", end: "2026-12-15", status_until: "2026-12-15", data_until: "2026-12-10" })).toBeCloseTo(27 * (15 / 30 + 15 / 31))
    // a truck with rows on half the days gets half the target
    expect(workDayTarget({ cal_days: 15, month: "2026-12", start: "2026-11-16", end: "2026-12-15", status_until: "2026-12-15" })).toBeCloseTo(27 * (15 / 30 + 15 / 31) / 2)
  })
})

describe("cleanRows (user 6/12/69: เอาทะเบียนหลอกออก, รถไม่มีฟลีท = รถจอดซ่อม)", () => {
  it("spots placeholder plates only", () => {
    expect(isJunkPlate("6441")).toBe(false)
    expect(isJunkPlate("สบ.00-1000")).toBe(true)
    expect(isJunkPlate("สบ.71-1953")).toBe(false)
    for (const p of ["C001-01-01", "F001-01-03", "KP001-01-02"]) expect(isJunkPlate(p)).toBe(true)
    for (const p of ["70-6295", "สบ. 70-6295", "3ฒฬ-5517"]) expect(isJunkPlate(p)).toBe(false)
    expect(isJunkPlate(null)).toBe(false)
  })
  it("drops junk trucks and the build's no-fleet group docs, renames the rest", () => {
    const t = (plate: string, fleet: string) => ({ level: "truck", plate, key: plate, fleet }) as unknown as RoundDoc
    const g = { level: "fleet", key: "ไม่มีเป้า", fleet: "ไม่มีเป้า" } as unknown as RoundDoc
    const out = cleanRows([t("สบ.00-1000", "ไม่มีเป้า"), t("สบ.00-1001", "ไม่มีเป้า"), t("สบ.71-1953", "ไม่มีเป้า"), t("สบ.70-6291", "ASIA"), g])
    expect(out.map((d) => [d.plate, d.fleet])).toEqual([["สบ.71-1953", "รถจอดซ่อม"], ["สบ.70-6291", "ASIA"]])
  })
})

describe("targetBands (days)", () => {
  it("early in a round ranges stay distinct (work days can be partial, so one decimal)", () => {
    const t = { ...doc({ level: "truck", key: "D1", plate: "D1", fleet: "ASIA", truck_type: "MIXB" }, 1, 1), month: "2026-12", cal_days: 3, days: { ...base.days, work: 3 } } as RoundDoc
    const r = targetBands([t], "days")
    expect(r.bands.map((b) => b.label)).toEqual(["< 1.3", "1.3–2.1", "2.1–2.6", "2.6–2.7", "> 2.7"])
    expect(r.bands[4].count).toBe(1)
  })
  it("full month keeps real ranges", () => {
    const t = { ...doc({ level: "truck", key: "D2", plate: "D2", fleet: "ASIA", truck_type: "MIXB" }, 1, 1), month: "2026-11", cal_days: 30, days: { ...base.days, work: 25 } } as RoundDoc
    expect(targetBands([t], "days").bands.map((b) => b.label)).toEqual(["< 13.5", "13.5–21.6", "21.6–27", "27–28.4", "> 28.4"])
  })
})

describe("fleetOverview plants (user 6/12/69: ดูรายแพล้นท์ได้)", () => {
  const t = (key: string, fleet: string, plant: string | undefined, rev: number) =>
    doc({ level: "truck", key, plate: key, fleet, plant, truck_type: "MIXB" } as Partial<RoundDoc> & Pick<RoundDoc, "level" | "key">, rev, 100)
  const g = fleetOverview([t("P1", "ASIA", "ลาดกระบัง", 90), t("P2", "ASIA", "ลาดกระบัง", 100), t("P3", "ASIA", "บางนา", 50), t("P4", "ASIA", undefined, 10)])
  const asia = g[0].rows[0]
  it("splits a fleet by plant, most trucks first, missing plant labelled", () => {
    expect(asia.plants?.map((p) => [p.fleet, p.trucks])).toEqual([["ลาดกระบัง", 2], ["บางนา", 1], ["ไม่ระบุแพล้นท์", 1]])
  })
  it("plant rows add up to the fleet row", () => {
    const sum = (k: "rev" | "revT" | "trucks") => asia.plants!.reduce((a, p) => a + p[k], 0)
    expect([sum("rev"), sum("revT"), sum("trucks")]).toEqual([asia.rev, asia.revT, asia.trucks])
  })
})


describe("truck detail", () => {
  it("puts each ticket line under its day, days in date order", () => {
    const day = (date: string, day_type: "work" | "repair" = "work") => ({ date, day_type, work_frac: day_type === "work" ? 1 : 0, plant: "A", trips: 0, tickets: 0, q: 0, rev: 0, unpriced_trips: 0 })
    const t = (date: string, amount: number) => ({ date, service: "S", plant: "A", weight: 5, amount, kind: "trip" as const, trip: 1, q: 5, rev: amount, unpriced: 0 })
    const out = truckDays({ plate: "P", from: "2026-11-01", to: "2026-11-03", days: [day("2026-11-03"), day("2026-11-01"), day("2026-11-02", "repair")], tickets: [t("2026-11-01", 100), t("2026-11-03", 200), t("2026-11-01", 50)] })
    expect(out.map((d) => [d.date, d.lines.length])).toEqual([["2026-11-01", 2], ["2026-11-02", 0], ["2026-11-03", 1]])
  })
})

describe("transferOf (วันโอนย้าย)", () => {
  const day = (o: Partial<{ status: string; plant: string; fleet: string; trips: number; lines: { plant: string | null }[] }>) =>
    ({ status: "A", plant: "หนองโดน 2", fleet: "SCCO", trips: 3, lines: [{ plant: "หนองโดน 2" }], ...o })
  it("is null on a normal day", () => expect(transferOf(day({}), "SCCO")).toBeNull())
  it("names the other fleet and plant (TH1242 4/11: tickets from เขาสวนกวาง 2 KPAC)", () =>
    expect(transferOf(day({ fleet: "KPAC", lines: [{ plant: "เขาสวนกวาง 2" }, { plant: "เขาสวนกวาง 2" }] }), "SCCO")).toBe("KPAC · เขาสวนกวาง 2"))
  it("flags another plant in the same fleet, but not when one line is from the home plant", () => {
    expect(transferOf(day({ lines: [{ plant: "ราชพฤกษ์" }] }), "SCCO")).toBe("ราชพฤกษ์")
    expect(transferOf(day({ lines: [{ plant: "ราชพฤกษ์" }, { plant: "หนองโดน 2" }] }), "SCCO")).toBeNull()
  })
  it("takes the ATMS code Aอ / Aอส alone, and ignores a fleet carried over on a day without tickets", () => {
    expect(transferOf(day({ status: "Aอส", lines: [] , trips: 0 }), "SCCO")).toBe("")
    expect(transferOf(day({ status: "BA", fleet: "KPAC", trips: 0, lines: [] }), "SCCO")).toBeNull()
  })
  it("transferSummary counts a transfer day as one time and lists where to", () => {
    const to = (plant: string) => day({ lines: [{ plant }] })
    expect(transferSummary([day({}), to("วงศ์สว่าง"), to("แจ้งวัฒนะ 3"), to("แจ้งวัฒนะ 3"), day({ status: "Aอ" })], "SCCO")).toEqual({ times: 4, to: ["แจ้งวัฒนะ 3 ×2", "วงศ์สว่าง"] })
    expect(transferSummary([day({})], "SCCO")).toEqual({ times: 0, to: [] })
  })
})
