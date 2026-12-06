import { describe, expect, it } from "vitest"
import { allowlist, canSee, fmtCell, flatRows, matrixRows, totalsFor, plantsOf, isStale, pctTone, roundTabs, suggestions, tableRows, rangeTrucks, monthsBetween, rangeDays, type DailyDoc, type RoundDoc } from "@/lib/lkb-delivery"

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
    expect([pctTone(0.95), pctTone(0.8), pctTone(0.79), pctTone(null)]).toEqual(["good", "warn", "bad", "none"])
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
    tgt_rev_cal: 900, tgt_rev_work: 900, tgt_q_cal: 9, tgt_q_work: 9, ...o })
  const daily = [day("2026-11-29"), day("2026-11-30", { day_type: "repair", work_frac: 0, trips: 0, tickets: 0, q: 0, rev: 0, plant: "B", tgt_rev_work: 0, tgt_q_work: 0 }),
    day("2026-12-01", { plant: "B" }), day("2026-12-02", { plant: "B" }), day("2026-12-05", { plate: "P2", owner: "partner" })]

  it("adds up only the days inside the range, across months", () => {
    const [t] = rangeTrucks(daily, "2026-11-30", "2026-12-02")
    expect(rangeTrucks(daily, "2026-11-30", "2026-12-02")).toHaveLength(1)
    expect(t.actual.rev).toBe(2000)
    expect(t.target.rev_round).toBe(2700)
    expect(t.pct.rev_cum).toBeCloseTo(2000 / 2700)
    expect(t.days).toMatchObject({ work: 2, repair: 1, lost: 1 })
    expect(t.main_cause).toBe("ซ่อม")
    expect(t.plant).toBe("B") // worked most there
    expect(t.data_until).toBe("2026-12-02")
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
