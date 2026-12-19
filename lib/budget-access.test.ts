import { describe, expect, it } from "vitest"
import { budgetBranches, budgetScope, canCheckPr, canEditOwners, canSeeBranch, resolveBranch, snapshotForViewer } from "./budget-access"

describe("budgetBranches", () => {
  it("budget sees both branches", () => {
    expect(budgetBranches(["budget"])).toEqual(["ศลบ", "สสบ"])
    expect(budgetBranches(["budget", "budget_vs_sb"])).toEqual(["ศลบ", "สสบ"])
  })
  it("VS keys open one branch each", () => {
    expect(budgetBranches(["budget_vs_lb"])).toEqual(["ศลบ"])
    expect(budgetBranches(["budget_vs_sb", "ops"])).toEqual(["สสบ"])
    expect(budgetBranches(["budget_vs_sb", "budget_vs_lb"])).toEqual(["ศลบ", "สสบ"])
  })
  it("nothing without a budget key", () => {
    expect(budgetBranches([])).toEqual([])
    expect(budgetBranches(["ops", "maintenance", "admin"])).toEqual([])
  })
})

describe("canSeeBranch", () => {
  it("checks one branch", () => {
    expect(canSeeBranch(["budget_vs_lb"], "ศลบ")).toBe(true)
    expect(canSeeBranch(["budget_vs_lb"], "สสบ")).toBe(false)
    expect(canSeeBranch(["budget"], "สสบ")).toBe(true)
    expect(canSeeBranch(["budget"], "xyz")).toBe(false)
  })
})

describe("resolveBranch", () => {
  it("keeps an allowed request", () => {
    expect(resolveBranch(["budget"], "สสบ")).toBe("สสบ")
    expect(resolveBranch(["budget_vs_sb"], "สสบ")).toBe("สสบ")
  })
  it("no branch asked: the user's first allowed one", () => {
    expect(resolveBranch(["budget_vs_sb"], null)).toBe("สสบ")
    expect(resolveBranch(["budget_vs_sb"], "")).toBe("สสบ")
    expect(resolveBranch(["budget_vs_lb"], undefined)).toBe("ศลบ")
    expect(resolveBranch(["budget"], undefined)).toBe("ศลบ")
  })
  it("never hands out another branch: a branch not allowed is null (403)", () => {
    expect(resolveBranch(["budget_vs_sb"], "ศลบ")).toBeNull()
    expect(resolveBranch(["budget_vs_lb"], "สสบ")).toBeNull()
    expect(resolveBranch(["budget"], "xyz")).toBeNull()
  })
  it("null without access", () => {
    expect(resolveBranch(["ops"], "ศลบ")).toBeNull()
    expect(resolveBranch(["ops"], null)).toBeNull()
  })
  it("admins (every key, budget included) see both", () => {
    expect(budgetBranches(["budget", "budget_vs_lb", "budget_vs_sb", "admin"])).toEqual(["ศลบ", "สสบ"])
  })
})

describe("snapshotForViewer", () => {
  const doc = {
    _id: "ศลบ|2026-12", branch: "ศลบ", month: "2026-12", cut: "2026-12-01", computed_at: "x", pace: 0.1,
    sources: { wd_at: null }, rows: [{ group: "ML|บริษัท" }],
    pending_prs: [{ code: "PR1" }], approved_prs: [{ code: "PR2" }], dd_open_lines: [{ dd: "DD1" }], by_plate: [{ plate: "1" }], by_fleet: [{ fleet: "A" }], owner_switched: [],
  }
  it("BI gets the whole snapshot", () => {
    expect(snapshotForViewer(doc, true)).toBe(doc)
  })
  it("non-BI gets only header, sources and rows", () => {
    expect(Object.keys(snapshotForViewer(doc, false) ?? {}).sort()).toEqual(["approved_prs", "branch", "by_fleet", "computed_at", "cut", "dd_open_lines", "month", "pace", "pending_prs", "rows", "sources"])
  })
  it("passes null through", () => {
    expect(snapshotForViewer(null, false)).toBeNull()
  })
})

describe("budgetScope", () => {
  it("budget (and admins) = all, VS keys only = vs", () => {
    expect(budgetScope(["budget"])).toBe("all")
    expect(budgetScope(["budget", "budget_vs_lb"])).toBe("all")
    expect(budgetScope(["budget_vs_sb"])).toBe("vs")
  })
})

describe("canCheckPr", () => {
  it("BI with ศลบ access, and the ศลบ VS team", () => {
    expect(canCheckPr(["budget"], true)).toBe(true)
    expect(canCheckPr(["budget_vs_lb"], false)).toBe(true)
  })
  it("not สสบ VS, not other budget users, not BI without ศลบ", () => {
    expect(canCheckPr(["budget_vs_sb"], false)).toBe(false)
    expect(canCheckPr(["budget"], false)).toBe(false)
    expect(canCheckPr(["budget_vs_sb"], true)).toBe(false)
  })
})

describe("canEditOwners", () => {
  it("lets the BI team with ศลบ and the ศลบ VS team edit the owner list", () => {
    expect(canEditOwners(["budget"], true)).toBe(true)
    expect(canEditOwners(["budget_vs_lb"], false)).toBe(true)
    expect(canEditOwners(["maintenance", "budget_vs_lb", "vehicle"], false)).toBe(true)
  })
  it("keeps everyone else read-only", () => {
    expect(canEditOwners(["budget"], false)).toBe(false)
    expect(canEditOwners(["budget_vs_sb"], false)).toBe(false)
    expect(canEditOwners(["budget_vs_sb"], true)).toBe(false)
    expect(canEditOwners(["maintenance"], false)).toBe(false)
  })
})
