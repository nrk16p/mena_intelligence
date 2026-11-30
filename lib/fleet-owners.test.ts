import { describe, expect, it } from "vitest"
import fleetBudget from "@/app/budget-control/fleet-budget-2569.json"
import { OWNERS, fleetOwner, ownerOf, validateOwners } from "./fleet-owners"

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

describe("ownerOf (saved list, raw ATMS fleet names)", () => {
  const list = [{ nick: "กุ้ง", fleets: ["Asia", "Asia MS"] }, { nick: "เบญ", fleets: ["Fast"] }]
  it("finds the owner by raw name, null when nobody has it", () => {
    expect(ownerOf(list, "Asia")?.nick).toBe("กุ้ง")
    expect(ownerOf(list, "Asia MS")?.nick).toBe("กุ้ง")
    expect(ownerOf(list, "Fast")?.nick).toBe("เบญ")
    expect(ownerOf(list, "Cpac ML")).toBeNull()
    expect(ownerOf(list, "")).toBeNull()
  })
})

describe("validateOwners (what PUT accepts)", () => {
  it("accepts the default list as is", () => {
    const r = validateOwners(OWNERS)
    expect(r.ok).toBe(true)
  })
  it("trims names, drops blank and repeated fleets", () => {
    const r = validateOwners([{ nick: "  กุ้ง ", fleets: [" Asia ", "", "Asia"] }])
    expect(r).toEqual({ ok: true, owners: [{ nick: "กุ้ง", fleets: ["Asia"] }] })
  })
  it("rejects bad input with a message a person can act on", () => {
    expect(validateOwners("x")).toMatchObject({ ok: false })
    expect(validateOwners([{ nick: "", fleets: [] }])).toMatchObject({ ok: false, error: "ชื่อผู้ดูแลห้ามว่าง" })
    expect(validateOwners([{ nick: "กุ้ง", fleets: [] }, { nick: "กุ้ง", fleets: [] }])).toMatchObject({ ok: false, error: "ชื่อ กุ้ง ซ้ำกัน" })
    expect(validateOwners([{ nick: "กุ้ง", fleets: ["Asia"] }, { nick: "เบญ", fleets: ["Asia"] }])).toMatchObject({ ok: false, error: "ฟลีท Asia อยู่กับสองคน" })
    expect(validateOwners([{ nick: "ก".repeat(31), fleets: [] }])).toMatchObject({ ok: false })
    expect(validateOwners(Array.from({ length: 31 }, (_, i) => ({ nick: `n${i}`, fleets: [] })))).toMatchObject({ ok: false })
    expect(validateOwners([{ nick: "กุ้ง", fleets: [1] }])).toMatchObject({ ok: false })
  })
})
