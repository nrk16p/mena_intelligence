import { describe, expect, it } from "vitest"
import { statusName } from "./lkb-status-name"

describe("statusName", () => {
  it("names every code the day rules know", () => {
    const codes = "A AX Aท Aอ Aอส Aซ BAQ A75 A50 A25 B BA BY PM อ วล วก วป วข วพ วส วฝ X วภ S วซ วA ส วร วรฝ".split(" ")
    expect(codes.filter((c) => !statusName(c))).toEqual([])
    expect(statusName(" วA ")).toBe("รถว่างรอดำเนินการ")
  })
  it("leaves unknown and empty codes without a name", () => {
    expect(statusName("ABQ")).toBeNull()
    expect(statusName(null)).toBeNull()
  })
})
