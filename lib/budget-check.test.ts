import { describe, expect, it } from "vitest"
import { checkPr, checkPrFleet, closeOut, docKind, expectedRunAt, isClosedMonth, isSnapshotStale, laggingSources, loadErrorText, fleetBudgetFor, fleetLabel, fleetPivot, hasFleetTotals, itemCategory, isStockPlate, normPlate, remarkLine, usageTier, type PrDoc, type Snapshot } from "./budget-check"

const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  month: "2026-11",
  cut: "2026-11-25",
  computed_at: "2026-11-25T03:25:00.000Z",
  sources: { pr_at: "2026-11-25T03:15:00.000Z" },
  rows: [
    // ใช้แล้ว = WD 550,000 + DD รอเบิก 50,000 + PR อนุมัติยังไม่รับของ 100,000 = 700,000
    { group: "ML|บริษัท", category: "ซ่อม", budget: 1_000_000, wd: 550_000, dd_open: 50_000, pr_open: 100_000, pr_approved: 999_999, pr_pending: 0 },
    { group: "ML|บริษัท", category: "ยาง", budget: 200_000, wd: 50_000, dd_open: 0, pr_open: 20_000, pr_approved: 20_000, pr_pending: 0 },
    { group: "ML|ร่วม", category: "ซ่อม", budget: 0, wd: 10_000, dd_open: 0, pr_open: 0, pr_approved: 0, pr_pending: 0 },
  ],
  pending_prs: [],
  by_plate: [{ plate: "สบ.71-2876", group: "ML|บริษัท" }],
  ...over,
})
const pr = (over: Partial<PrDoc> = {}): PrDoc => ({
  code: "LBPR26110482",
  date: "2026-11-25",
  department: "ลาดกระบัง : ยานยนต์ (ศลบ)",
  plate: "สบ.71-2876",
  total: 45_000,
  requester: "someone",
  note: "",
  approved: false,
  levelsDone: 1,
  items: [{ group: "ระบบเกียร์", total: 45_000 }],
  ...over,
})

describe("remarkLine", () => {
  it("matches the agreed format exactly", () => {
    expect(remarkLine("2026-11", "2026-11-25", "ML", "ซ่อม", 1_234_567, 45_000)).toBe(
      "งบ 11/69 ML ซ่อม (01/11/69–25/11/69) | คงเหลือ 1,234,567 | PR นี้ 45,000 | หลังอนุมัติเหลือ 1,189,567",
    )
  })
  it("adds the over-budget warning", () => {
    expect(remarkLine("2026-11", "2026-11-25", "ML", "ซ่อม", 300_000, 350_000)).toBe(
      "งบ 11/69 ML ซ่อม (01/11/69–25/11/69) | คงเหลือ 300,000 | PR นี้ 350,000 | หลังอนุมัติเหลือ -50,000 | เกินงบ 50,000 ต้องขออนุมัติเพิ่ม",
    )
  })
})

describe("docKind", () => {
  it("reads PR and WD codes, trimming and upper-casing", () => {
    expect(docKind(" lbpr26110482 ")).toEqual({ kind: "PR", code: "LBPR26110482" })
    expect(docKind("LBWD26111980")).toEqual({ kind: "WD", code: "LBWD26111980" })
    expect(docKind("SBPR26110517")).toEqual({ kind: "PR", code: "SBPR26110517" })
  })
  it("rejects anything else", () => {
    for (const bad of ["", "LBPR2611048", "LBPO26110482", "LBPR26110482;", "../x", "LBPR26110482 x"]) expect(docKind(bad)).toBeNull()
  })
})

describe("category and plate rules (same as the budget-control job)", () => {
  it("itemCategory", () => {
    expect(itemCategory("ยางรถยนต์")).toBe("ยาง")
    expect(itemCategory("งานบำรุงรักษา")).toBe("PM")
    expect(itemCategory("ระบบเกียร์")).toBe("ซ่อม")
    expect(itemCategory(null)).toBe("ซ่อม")
  })
  it("plates", () => {
    expect(normPlate(" สบ. 71-2876 ")).toBe("สบ.71-2876")
    expect(isStockPlate("")).toBe(true)
    expect(isStockPlate("None")).toBe(true)
    expect(isStockPlate("สบ.00000")).toBe(true)
    expect(isStockPlate("สบ.71-2876")).toBe(false)
  })
})

describe("checkPr", () => {
  it("fits: budget − WD − DD − PR approved not yet received = 300,000 left, PR 45,000 leaves 255,000", () => {
    const r = checkPr(pr(), snap(), null)
    expect(r.notice).toBeNull()
    expect(r.group).toBe("ML|บริษัท")
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0]).toMatchObject({ category: "ซ่อม", amount: 45_000, budget: 1_000_000, wd: 550_000, dd: 50_000, pr: 100_000, used: 700_000, before: 300_000, after: 255_000, othersPending: 0, state: "ok" })
    expect(r.lines[0].remark).toBe("งบ 11/69 ML ซ่อม (01/11/69–25/11/69) | คงเหลือ 300,000 | PR นี้ 45,000 | หลังอนุมัติเหลือ 255,000")
  })
  it("pr_approved (the old buy leg) no longer counts: goods already in WD/DD are not counted twice", () => {
    const r = checkPr(pr(), snap(), null)
    expect(r.lines[0].used).toBe(700_000)
  })
  it("PR approved in the 3 months before, goods not in yet, comes off this month's balance", () => {
    const s = snap()
    s.rows[0] = { ...s.rows[0], pr_carry: 80_000 }
    const r = checkPr(pr(), s, null)
    expect(r.lines[0]).toMatchObject({ pr: 180_000, used: 780_000, before: 220_000, after: 175_000 })
  })
  it("over: PR 350,000 goes over by 50,000", () => {
    const r = checkPr(pr({ total: 350_000, items: [{ group: "ระบบเกียร์", total: 350_000 }] }), snap(), null)
    expect(r.lines[0]).toMatchObject({ after: -50_000, state: "over" })
    expect(r.lines[0].remark).toContain("| เกินงบ 50,000 ต้องขออนุมัติเพิ่ม")
  })
  it("other pending PRs come off the balance before this PR", () => {
    const s = snap({ rows: [{ group: "ML|บริษัท", category: "ซ่อม", budget: 1_000_000, wd: 600_000, dd_open: 0, pr_open: 100_000, pr_approved: 0, pr_pending: 200_000 }] })
    const r = checkPr(pr(), s, null)
    expect(r.lines[0]).toMatchObject({ used: 700_000, othersPending: 200_000, before: 100_000, after: 55_000, state: "ok" })
    expect(r.lines[0].remark).toContain("| คงเหลือ 100,000 |")
  })
  it("over only because of other pending PRs: state ok_pending_over, remark still says over", () => {
    const s = snap({ rows: [{ group: "ML|บริษัท", category: "ซ่อม", budget: 1_000_000, wd: 600_000, dd_open: 0, pr_open: 100_000, pr_approved: 0, pr_pending: 300_000 }] })
    const r = checkPr(pr(), s, null)
    expect(r.lines[0]).toMatchObject({ before: 0, after: -45_000, othersPending: 300_000, state: "ok_pending_over" })
    expect(r.lines[0].remark).toContain("| เกินงบ 45,000 ต้องขออนุมัติเพิ่ม")
  })
  it("does not count this PR as one of the others when the snapshot already lists it", () => {
    const s = snap({
      rows: [{ group: "ML|บริษัท", category: "ซ่อม", budget: 1_000_000, wd: 700_000, dd_open: 0, pr_open: 0, pr_approved: 0, pr_pending: 45_000 }],
      pending_prs: [{ code: "LBPR26110482", split: { ซ่อม: 45_000 } }],
    })
    expect(checkPr(pr(), s, null).lines[0]).toMatchObject({ othersPending: 0, before: 300_000, state: "ok" })
  })
  it("old snapshot rows without dd_open / pr_open count them as 0", () => {
    const s = snap({ rows: [{ group: "ML|บริษัท", category: "ซ่อม", budget: 1_000_000, wd: 400_000, pr_approved: 0, pr_pending: 0 } as never] })
    expect(checkPr(pr(), s, null).lines[0]).toMatchObject({ dd: 0, pr: 0, used: 400_000, before: 600_000 })
  })
  it("the range runs to the day the balance was counted (snapshot cut), not the PR date", () => {
    const r = checkPr(pr({ date: "2026-11-20" }), snap({ cut: "2026-11-27" }), null)
    expect(r.lines[0].remark).toContain("(01/11/69–27/11/69)")
  })
  it("one line per category, fuel left out", () => {
    const r = checkPr(pr({ total: 70_000, items: [{ group: "ระบบเกียร์", total: 40_000 }, { group: "ยางรถยนต์", total: 20_000 }, { group: "น้ำมันเชื้อเพลิง", total: 10_000 }] }), snap(), null)
    expect(r.lines.map((l) => [l.category, l.amount])).toEqual([["ซ่อม", 40_000], ["ยาง", 20_000]])
  })
  it("no item table: whole PR counts as ซ่อม, like the job", () => {
    expect(checkPr(pr({ items: [] }), snap(), null).lines[0]).toMatchObject({ category: "ซ่อม", amount: 45_000 })
  })
  it("falls back to fleet_plate_map when the plate has no activity this month", () => {
    const r = checkPr(pr({ plate: "สบ.72-0001" }), snap(), { fleet: "ML", owner: "บริษัท" })
    expect(r.group).toBe("ML|บริษัท")
    expect(r.lines).toHaveLength(1)
  })
  it("notices instead of numbers", () => {
    expect(checkPr(pr({ approved: true }), snap(), null).notice?.code).toBe("approved")
    expect(checkPr(pr({ department: "สระบุรี : ยานยนต์ (สสบ)" }), snap(), null).notice?.code).toBe("other_dept")
    expect(checkPr(pr({ plate: "" }), snap(), null).notice?.code).toBe("no_plate")
    expect(checkPr(pr({ plate: "สบ.00000" }), snap(), null).notice?.code).toBe("no_plate")
    expect(checkPr(pr({ items: [{ group: "น้ำมันเชื้อเพลิง", total: 45_000 }] }), snap(), null).notice?.code).toBe("not_budget")
    expect(checkPr(pr(), null, null).notice?.code).toBe("no_snapshot")
    expect(checkPr(pr({ plate: "สบ.72-0001" }), snap(), null).notice?.code).toBe("unknown_plate")
    expect(checkPr(pr({ plate: "สบ.72-0002" }), snap({ by_plate: [{ plate: "สบ.72-0002", group: "อื่น" }] }), null).notice?.code).toBe("unknown_plate")
    expect(checkPr(pr({ plate: "สบ.72-0001" }), snap(), { fleet: "ML", owner: "ร่วม" }).notice?.code).toBe("partner")
    const noRow = checkPr(pr({ items: [{ group: "งานบำรุงรักษา", total: 45_000 }] }), snap(), null)
    expect(noRow.notice?.code).toBe("no_budget_row")
    expect(noRow.lines).toHaveLength(0)
  })
  it("every notice and line stays empty of numbers it cannot back", () => {
    const r = checkPr(pr({ approved: true }), snap(), null)
    expect(r.lines).toEqual([])
  })
})

describe("per fleet", () => {
  it("fleetLabel: Asia → Asia ML, keeps names that already say ML/MS", () => {
    expect(fleetLabel("Asia", "ML")).toBe("Asia ML")
    expect(fleetLabel("Fast", "ML")).toBe("Fast ML")
    expect(fleetLabel("อื่น ๆ", "ML")).toBe("อื่น ๆ ML")
    expect(fleetLabel("Scco ML", "ML")).toBe("Scco ML")
    expect(fleetLabel("Asia MS", "MS")).toBe("Asia MS")
  })
  const file = {
    year: 2026,
    groups: [{ id: "ML", trucks: 200, repair: Array(12).fill(1_000_000), pm: Array(12).fill(100_000), tyre: Array(12).fill(400_000),
      fleets: [{ fleet: "Asia", trucks: 100, repair_share: 0.3 }, { fleet: "Scco ML", trucks: 97, repair_share: 0.68 }, { fleet: "Acon", trucks: 3, repair_share: 0.02 }] }],
  }
  it("fleetBudgetFor: repair by age share, PM and tyre by truck count; each ATMS fleet on its own", () => {
    expect(fleetBudgetFor(file, "ML", "Asia", "2026-11")).toEqual({ ซ่อม: 300_000, PM: 50_000, ยาง: 200_000 })
    expect(fleetBudgetFor(file, "ML", "Acon", "2026-11")?.ซ่อม).toBeCloseTo(20_000)
    expect(fleetBudgetFor(file, "ML", "Fast", "2026-11")).toBeNull()
    expect(fleetBudgetFor(file, "ML", "Asia", "2027-01")).toBeNull()
  })
  it("checkPrFleet: same formula on the fleet's by_fleet cells (company only), this PR left out of pending", () => {
    const byFleet = [
      { group: "ML|บริษัท", fleet: "Asia", category: "ซ่อม" as const, wd: 150_000, dd_open: 20_000, pr_open: 30_000, pr_pending: 85_000 },
      { group: "ML|บริษัท", fleet: "Asia", category: "ซ่อม" as const, wd: 50_000, dd_open: 0, pr_open: 0, pr_pending: 0 },
      { group: "ML|ร่วม", fleet: "Asia", category: "ซ่อม" as const, wd: 999_000, dd_open: 0, pr_open: 0, pr_pending: 0 },
      { group: "ML|บริษัท", fleet: "Scco ML", category: "ซ่อม" as const, wd: 999_000, dd_open: 0, pr_open: 0, pr_pending: 0 },
    ]
    const s = { by_fleet: byFleet, pending_prs: [{ code: "LBPR26110482", split: { ซ่อม: 45_000 } }], cut: "2026-11-25" }
    const lines = checkPrFleet(pr(), { label: "Asia ML", atms: "Asia", group: "ML|บริษัท" }, { ซ่อม: 300_000 }, s)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ budget: 300_000, wd: 200_000, dd: 20_000, pr: 30_000, used: 250_000, othersPending: 40_000, before: 10_000, after: -35_000, state: "ok_pending_over" })
    expect(lines[0].remark).toBe("งบ 11/69 Asia ML ซ่อม (01/11/69–25/11/69) | คงเหลือ 10,000 | PR นี้ 45,000 | หลังอนุมัติเหลือ -35,000 | เกินงบ 35,000 ต้องขออนุมัติเพิ่ม")
  })
})

describe("usageTier (ใช้ไป colour: <80 green, 80–89 yellow, 90–100 red, >100 fire)", () => {
  it("rounds first, then picks the tier", () => {
    expect(usageTier(79.4)).toBe("ok")
    expect(usageTier(79.5)).toBe("warn")
    expect(usageTier(80)).toBe("warn")
    expect(usageTier(89)).toBe("warn")
    expect(usageTier(90)).toBe("risk")
    expect(usageTier(100)).toBe("risk")
    expect(usageTier(100.4)).toBe("risk")
    expect(usageTier(101)).toBe("over")
    expect(usageTier(0)).toBe("ok")
  })
})

describe("review fixes", () => {
  it("rounds satang before comparing, so a tiny overrun never reads -0", () => {
    const r = checkPr(pr({ total: 300_000.4, items: [{ group: "ระบบเกียร์", total: 300_000.4 }] }), snap(), null)
    expect(r.lines[0]).toMatchObject({ amount: 300_000, after: 0, state: "ok" })
    expect(r.lines[0].remark).not.toContain("-0")
  })
  it("hasFleetTotals is false for a snapshot written before per-fleet cells existed", () => {
    expect(hasFleetTotals({})).toBe(false)
    expect(hasFleetTotals({ by_fleet: [] })).toBe(false)
    expect(hasFleetTotals({ by_fleet: [{ group: "ML|บริษัท", fleet: "Asia", category: "ซ่อม", wd: 1, dd_open: 0, pr_open: 0, pr_pending: 0 }] })).toBe(true)
  })
})

describe("fleetPivot", () => {
  const file = {
    year: 2026,
    groups: [
      { id: "ML", trucks: 200, repair: Array(12).fill(1_000_000), pm: Array(12).fill(100_000), tyre: Array(12).fill(400_000),
        fleets: [{ fleet: "Asia", trucks: 100, repair_share: 0.3 }, { fleet: "Scco ML", trucks: 97, repair_share: 0.68 }, { fleet: "Acon", trucks: 3, repair_share: 0.02 }] },
      { id: "MS", trucks: 10, repair: Array(12).fill(100_000), pm: Array(12).fill(0), tyre: Array(12).fill(0), fleets: [{ fleet: "Cpac MS", trucks: 10, repair_share: 1 }] },
    ],
  }
  const cell = (group: string, fleet: string, category: "ซ่อม" | "PM" | "ยาง", wd: number, dd = 0, pr = 0, pend = 0) => ({ group, fleet, category, wd, dd_open: dd, pr_open: pr, pr_pending: pend })
  it("สสบ groups: trailer fleets keep their ATMS name and join the fleet budget", () => {
    const f2 = { year: 2026, groups: [{ id: "TR-SC", trucks: 42, repair: Array(12).fill(420_000), pm: Array(12).fill(0), tyre: Array(12).fill(0), fleets: [{ fleet: "งานทั่วไป", trucks: 42, repair_share: 1 }] }] }
    const rows = fleetPivot([cell("TR-SC|บริษัท", "งานทั่วไป(สระบุรี)", "ซ่อม", 1000), cell("ML|บริษัท", "Asia", "ซ่อม", 5)], f2, "2026-11", false, ["TR-SC"])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ groupId: "TR-SC", fleet: "งานทั่วไป" })
    expect(rows[0].cats.ซ่อม).toMatchObject({ budget: 420_000, wd: 1000 })
    expect(fleetLabel("SCCC", "TR-SCCC")).toBe("SCCC")
  })
  it("partners: separate ML ร่วม group with no budget, only when asked", () => {
    const cells = [cell("ML|บริษัท", "Asia", "ซ่อม", 10), { ...cell("ML|ร่วม", "Asia", "ซ่อม", 99), pr_approved: 5 }]
    expect(fleetPivot(cells, file, "2026-11").some((r) => r.groupId === "ML ร่วม")).toBe(false)
    const rows = fleetPivot(cells, file, "2026-11", true)
    const p = rows.find((r) => r.groupId === "ML ร่วม")!
    expect(p.fleet).toBe("Asia ML")
    expect(p.cats.ซ่อม).toMatchObject({ budget: 0, wd: 99, buy: 5 })
    expect(rows[rows.length - 1].groupId).toBe("ML ร่วม")
  })
  it("sold trucks (รถขาย) are left out of the per-fleet views", () => {
    const rows = fleetPivot([cell("ML|บริษัท", "รถขาย", "ซ่อม", 4728), cell("ML|บริษัท", "Asia", "ซ่อม", 1)], file, "2026-11", true)
    expect(rows.some((r) => r.fleet.startsWith("รถขาย"))).toBe(false)
  })
  it("carry = PR approved in the 3 months before, per fleet, counted inside PR อนุมัติ", () => {
    const rows = fleetPivot([{ ...cell("ML|บริษัท", "Asia", "ซ่อม", 0, 0, 20), pr_carry: 35 }, { ...cell("ML|บริษัท", "Asia", "ซ่อม", 0), pr_carry: 5 }], file, "2026-11")
    expect(rows.find((r) => r.fleet === "Asia ML")!.cats.ซ่อม).toMatchObject({ carry: 40, pr: 60 })
    expect(rows.find((r) => r.fleet === "Asia ML")!.cats.PM.carry).toBe(0)
  })
  it("buy leg = PR approved this month per fleet", () => {
    const rows = fleetPivot([{ ...cell("ML|บริษัท", "Asia", "ซ่อม", 0, 0, 20), pr_approved: 70 }], file, "2026-11")
    expect(rows.find((r) => r.fleet === "Asia ML")!.cats.ซ่อม).toMatchObject({ buy: 70, pr: 20 })
  })
  it("sums company cells by ATMS fleet and joins the fleet budget", () => {
    const rows = fleetPivot([
      cell("ML|บริษัท", "Asia", "ซ่อม", 150, 10, 20, 5),
      cell("ML|บริษัท", "Asia", "ยาง", 7),
      cell("ML|บริษัท", "Acon", "ซ่อม", 9),
      cell("ML|ร่วม", "Asia", "ซ่อม", 999),
      cell("ML|บริษัท", "", "ซ่อม", 3),
    ], file, "2026-11")
    const asia = rows.find((r) => r.fleet === "Asia ML")!
    expect(asia.atms).toBe("Asia")
    expect(rows.find((r) => r.fleet === "Scco ML")!.atms).toBe("Scco ML")
    expect(rows.find((r) => r.fleet === "ไม่ระบุฟลีท")!.atms).toBe("")
    expect(asia.cats.ซ่อม).toEqual({ budget: 300_000, wd: 150, dd: 10, pr: 20, pend: 5, buy: 0, carry: 0, out: 0 })
    expect(asia.cats.ยาง).toMatchObject({ budget: 200_000, wd: 7 })
    expect(rows.find((r) => r.fleet === "Acon ML")!.cats.ซ่อม).toMatchObject({ budget: 20_000, wd: 9 })
    expect(rows.some((r) => r.fleet.startsWith("อื่น"))).toBe(false)
    expect(rows.find((r) => r.fleet === "Scco ML")!.cats.ซ่อม).toMatchObject({ wd: 0 })
    expect(rows.find((r) => r.fleet === "ไม่ระบุฟลีท")!.cats.ซ่อม).toMatchObject({ budget: 0, wd: 3 })
    expect(rows.find((r) => r.fleet === "Cpac MS")!.cats.ซ่อม.budget).toBe(100_000)
    expect(rows.map((r) => r.groupId)).toEqual(["ML", "ML", "ML", "ML", "MS"])
  })
})

describe("laggingSources", () => {
  const at = (h: number) => new Date(Date.parse("2026-12-02T10:25:00Z") - h * 3600_000).toISOString()
  const d = (over: Record<string, string | null>, pace = 0.1) => ({ pace, computed_at: "2026-12-02T10:25:00Z", sources: { pr_at: at(0.2), po_at: at(0.2), dd_scraped_at: at(0.5), wd_at: at(1), ...over } })
  it("flags a source more than 2 hours behind the compute time", () => {
    expect(laggingSources(d({ wd_at: at(50) }))).toEqual([{ name: "ตัดจ่าย (WD)", hours: 50 }])
  })
  it("no stamp is not stale (old snapshots have no dd_scraped_at); closed months never warn", () => {
    expect(laggingSources(d({ dd_scraped_at: null }))).toEqual([])
    expect(laggingSources(d({ wd_at: at(50) }, 1))).toEqual([])
  })
})

describe("closed month (user 2/12/69: คงเหลือ = งบ − WD, what is still open moves to ยกไป)", () => {
  it("a month before this Bangkok month is closed; the 1st 00:30 BKK already counts as the new month", () => {
    const now = new Date("2026-11-30T17:30:00Z") // 1 ธ.ค. 00:30 BKK
    expect(isClosedMonth("2026-11", now)).toBe(true)
    expect(isClosedMonth("2026-12", now)).toBe(false)
    expect(isClosedMonth("2026-11", new Date("2026-11-30T16:30:00Z"))).toBe(false) // 30 พ.ย. 23:30 BKK
  })
  it("closeOut moves DD + PR อนุมัติ + PR ยกมา to out; pending drops; WD stays", () => {
    expect(closeOut({ group: "ML|บริษัท", wd: 500, dd_open: 20, pr_open: 30, pr_carry: 40, pr_pending: 9 }))
      .toEqual({ group: "ML|บริษัท", wd: 500, dd_open: 0, pr_open: 0, pr_carry: 0, pr_pending: 0, out: 90 })
  })
  it("fleetPivot carries out through to the cell, remaining is budget − WD", () => {
    const file = { year: 2026, groups: [{ id: "ML", trucks: 1, repair: Array(12).fill(1000), pm: Array(12).fill(0), tyre: Array(12).fill(0), fleets: [{ fleet: "Asia", trucks: 1, repair_share: 1 }] }] }
    const c = fleetPivot([closeOut({ group: "ML|บริษัท", fleet: "Asia", category: "ซ่อม" as const, wd: 600, dd_open: 100, pr_open: 50, pr_carry: 25, pr_pending: 5 })], file, "2026-11")[0].cats.ซ่อม
    expect(c).toMatchObject({ budget: 1000, wd: 600, dd: 0, pr: 0, pend: 0, carry: 0, out: 175 })
  })
})

describe("snapshot freshness (job runs HH:25, 07:25–20:25 Bangkok)", () => {
  const at = (bkk: string) => new Date(`${bkk}+07:00`)
  it("finds the last scheduled run", () => {
    expect(expectedRunAt(at("2026-12-25T10:00:00")).toISOString()).toBe(at("2026-12-25T09:25:00").toISOString())
    expect(expectedRunAt(at("2026-12-25T07:25:00")).toISOString()).toBe(at("2026-12-25T07:25:00").toISOString())
    expect(expectedRunAt(at("2026-12-25T07:24:00")).toISOString()).toBe(at("2026-12-24T20:25:00").toISOString())
    expect(expectedRunAt(at("2026-12-25T23:30:00")).toISOString()).toBe(at("2026-12-25T20:25:00").toISOString())
    expect(expectedRunAt(at("2027-01-01T03:00:00")).toISOString()).toBe(at("2026-12-31T20:25:00").toISOString())
  })
  it("the night gap is not stale", () => {
    const last = at("2026-12-24T20:27:00")
    expect(isSnapshotStale(last, 0.8, at("2026-12-24T23:59:00"))).toBe(false)
    expect(isSnapshotStale(last, 0.8, at("2026-12-25T07:00:00"))).toBe(false)
    expect(isSnapshotStale(last, 0.8, at("2026-12-25T08:00:00"))).toBe(false) // 07:25 run may still be late
    expect(isSnapshotStale(last, 0.8, at("2026-12-25T08:30:00"))).toBe(true) // 07:25 run never landed
  })
  it("daytime: one missed run is fine, two is stale; closed months never stale", () => {
    expect(isSnapshotStale(at("2026-12-25T08:27:00"), 0.8, at("2026-12-25T10:00:00"))).toBe(false)
    expect(isSnapshotStale(at("2026-12-25T07:27:00"), 0.8, at("2026-12-25T10:00:00"))).toBe(true)
    expect(isSnapshotStale(at("2026-12-20T07:27:00"), 1, at("2026-12-25T10:00:00"))).toBe(false)
    expect(isSnapshotStale(null, 0.8, at("2026-12-25T10:00:00"))).toBe(true)
  })
})

describe("loadErrorText", () => {
  it("never shows a raw parser error", () => {
    expect(loadErrorText(502, null)).toBe("เซิร์ฟเวอร์ไม่ตอบ ลองใหม่อีกครั้ง")
    expect(loadErrorText(200, null)).toBe("เซิร์ฟเวอร์ไม่ตอบ ลองใหม่อีกครั้ง")
    expect(loadErrorText(403, { error: "Forbidden" })).toBe("ไม่มีสิทธิ์ดูข้อมูลนี้ ติดต่อทีม BI")
    expect(loadErrorText(400, { error: "เดือนไม่ถูกต้อง" })).toBe("เดือนไม่ถูกต้อง")
  })
})
