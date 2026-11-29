import { describe, expect, it } from "vitest"
import fleetBudget from "@/app/budget-control/fleet-budget-2569.json"
import { fleetOwner } from "./fleet-owners"

describe("fleetOwner", () => {
  it("covers every ML / MS fleet in the budget file", () => {
    const names = fleetBudget.groups.filter((g) => g.id === "ML" || g.id === "MS").flatMap((g) => g.fleets.map((f) => f.fleet))
    expect(names.filter((n) => !fleetOwner(n))).toEqual([])
  })
  it("reads page labels too", () => {
    expect(fleetOwner("Asia ML")).toBe("กุ้ง")
    expect(fleetOwner("Asia MS")).toBe("กุ้ง")
    expect(fleetOwner("Fast ML")).toBe("เบญ")
    expect(fleetOwner("Cpac MS")).toBe("บัส")
    expect(fleetOwner("Kpac ML")).toBe("เค้ก")
    expect(fleetOwner("Somebody ML")).toBeNull()
  })
})
