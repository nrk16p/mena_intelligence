import { describe, expect, it } from "vitest"
import { ytdRows } from "./budget-ytd"

const row = (group: string, category: string, budget: number, wd: number, dd_open = 0, pr_open = 0, pr_carry = 0, pr_pending = 0) =>
  ({ group, category, budget, wd, dd_open, pr_open, pr_carry, pr_pending })
const closedBefore = (cur: string) => (m: string) => m < cur

describe("ytdRows", () => {
  const docs = [
    { month: "2026-01", rows: [row("ML|บริษัท", "ยาง", 100, 80, 5, 7, 3, 9)] },
    { month: "2026-02", rows: [row("ML|บริษัท", "ยาง", 100, 120, 1, 2, 4, 6), row("ML|ร่วม", "ยาง", 0, 30)] },
    { month: "2026-03", rows: [row("ML|บริษัท", "ยาง", 100, 10, 11, 12, 13, 14)] },
    { month: "2025-12", rows: [row("ML|บริษัท", "ยาง", 999, 999)] },
  ]

  it("adds budget and WD of every month from January to the picked month, same year only", () => {
    const y = ytdRows(docs, "2026-02", closedBefore("2026-03"))
    const ml = y.rows.find((r) => r.group === "ML|บริษัท")!
    expect([ml.budget, ml.wd]).toEqual([200, 200])
    expect(y.rows.find((r) => r.group === "ML|ร่วม")!.wd).toBe(30)
    expect(y.months).toEqual(["2026-01", "2026-02"])
  })

  it("counts open money (DD, PR, carry, pending) of the picked month only, and only while it is open", () => {
    const open = ytdRows(docs, "2026-03", closedBefore("2026-03")).rows.find((r) => r.group === "ML|บริษัท")!
    expect(open).toMatchObject({ budget: 300, wd: 210, dd_open: 11, pr_open: 12, pr_carry: 13, pr_pending: 14, out: 0 })
    const closed = ytdRows(docs, "2026-02", closedBefore("2026-03")).rows.find((r) => r.group === "ML|บริษัท")!
    // closed: what was still open at month end moves to `out`, like closeOut() on the month tables
    expect(closed).toMatchObject({ dd_open: 0, pr_open: 0, pr_carry: 0, pr_pending: 0, out: 7 })
  })

  it("lists the months that have no snapshot yet", () => {
    const y = ytdRows(docs.filter((d) => d.month !== "2026-02"), "2026-03", closedBefore("2026-03"))
    expect(y.missing).toEqual(["2026-02"])
    expect(y.months).toEqual(["2026-01", "2026-03"])
  })
})
