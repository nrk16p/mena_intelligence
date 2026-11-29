import { describe, expect, it } from "vitest"
import fleetBudget from "@/app/budget-control/fleet-budget-2569.json"
import { fleetOwner, googleNick, matchOwners } from "./fleet-owners"

describe("fleetOwner", () => {
  it("covers every ML / MS fleet in the budget file", () => {
    const names = fleetBudget.groups.filter((g) => g.id === "ML" || g.id === "MS").flatMap((g) => g.fleets.map((f) => f.fleet))
    expect(names.filter((n) => !fleetOwner(n))).toEqual([])
  })
  it("reads page labels too", () => {
    expect(fleetOwner("Asia ML")?.nick).toBe("กุ้ง")
    expect(fleetOwner("Asia MS")?.nick).toBe("กุ้ง")
    expect(fleetOwner("Fast ML")?.nick).toBe("เบญ")
    expect(fleetOwner("Cpac MS")?.nick).toBe("บัส")
    expect(fleetOwner("Kpac ML")?.nick).toBe("เค้ก")
    expect(fleetOwner("Somebody ML")).toBeNull()
  })
})

describe("matchOwners (made-up users)", () => {
  it("reads the bracket nickname of a Google name", () => {
    expect(googleNick("Test Person (Kung)")).toBe("kung")
    expect(googleNick("Test Person (ฺBird)")).toBe("bird")
    expect(googleNick("test.p")).toBeNull()
  })
  it("matches one user per nickname; duplicates and missing ones stay empty", () => {
    const out = matchOwners([
      { name: "Aaa Bbb (Kung)", email: "aaa.b@example.com" },
      { name: "Ccc Ddd (Ben)", email: "ccc.d@example.com" }, { name: "Eee Fff (Ben)", email: "eee.f@example.com" },
    ])
    expect(out.find((o) => o.en === "Kung")).toMatchObject({ name: "Aaa Bbb", email: "aaa.b@example.com" })
    expect(out.find((o) => o.en === "Ben")).toMatchObject({ name: null, email: null })
    expect(out.find((o) => o.en === "Khanomcake")).toMatchObject({ name: null, email: null })
  })
})
