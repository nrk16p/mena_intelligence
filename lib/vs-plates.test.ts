import { describe, expect, it } from "vitest"
import { plateRows } from "./vs-plates"

const none = { wd: [], dd: [], pr: [], pend: [] }
describe("plateRows", () => {
  it("sums the four columns per plate and counts each document once", () => {
    const rows = plateRows({
      wd: [{ plate: "สบ.71-0001", fleet: "Asia", amount: 1000, doc: "W1" }, { plate: "สบ.71-0001", fleet: "Asia", amount: 500, doc: "W1" }, { plate: "สบ.71-0002", fleet: "Acon", amount: 300, doc: "W2" }],
      dd: [{ plate: "สบ.71-0001", fleet: "Asia", amount: 200, doc: "D1" }],
      pr: [{ plate: "สบ.71-0002", fleet: "Acon", amount: 5000, doc: "P1" }],
      pend: [{ plate: "สบ.71-0001", fleet: "Asia", amount: 900, doc: "P2" }],
    }, { "สบ.71-0001": "A15" })
    expect(rows).toEqual([
      { plate: "สบ.71-0002", no: "", fleet: "Acon", wd: 300, dd: 0, pr: 5000, pend: 0, used: 5300, docs: 2 },
      { plate: "สบ.71-0001", no: "A15", fleet: "Asia", wd: 1500, dd: 200, pr: 0, pend: 900, used: 1700, docs: 3 },
    ])
  })
  it("treats the same plate typed with spaces as one truck", () => {
    const rows = plateRows({ ...none, wd: [{ plate: "สบ. 71-0001", amount: 1, doc: "W1" }], pr: [{ plate: "สบ.71-0001", fleet: "Asia", amount: 2, doc: "P1" }] })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ plate: "สบ.71-0001", fleet: "Asia", used: 3 })
  })
  it("keeps lines with no plate on their own row so the totals still match the tabs", () => {
    const rows = plateRows({ ...none, wd: [{ plate: "", amount: 70, doc: "W9" }] })
    expect(rows[0]).toMatchObject({ plate: "ไม่ระบุทะเบียน", wd: 70 })
  })
  it("a plate with only a pending PR is listed after the ones that used money", () => {
    const rows = plateRows({ ...none, wd: [{ plate: "A", amount: 1, doc: "W1" }], pend: [{ plate: "B", amount: 999, doc: "P1" }] })
    expect(rows.map((r) => r.plate)).toEqual(["A", "B"])
  })
})
