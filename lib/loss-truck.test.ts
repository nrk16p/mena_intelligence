import { describe, expect, it } from "vitest"
import { bahtText, bkkTime, isChronic, thDate, decidedKeys, expectState, gpmSga, groupSplit, isDecided, isoDatePlus, parseExpect, repairDays, resumeGroup, shortSigned, atmsCode, atmsMonth, truckListRows, deptKey, deptSheets, EMPTY_FILTER, filterTrucks, groupBy, historySummary, kpis, NoteInput, repairByType, reportText, short, sortNotes, type Note, type Truck } from "./loss-truck"

const T = (o: Partial<Truck>): Truck => ({
  k: "สบ.1", no: "X1", fleet: "Asia", size: "โม่ใหญ่", plant: "บางกรวย", brand: null, age: 10, unit: "คิว",
  ebit: 0, prev_ebit: 0, streak: 0, loss_n: 0, n_m: 10, ebit_ytd: 0, chronic: false, dept: null, cause: null, reason: null, why: null, action: null, tstatus: null,
  rep: { y67: 0, y68: 0, y69: 0, total: 0, per_m: 0, mr: 0, top: null },
  atms: { status: "A รถทำงาน", sub: null, cust: null, plant: "บางกรวย", moved: false, driver: null, garage: null, expect: null },
  plant_key: null, plant_src: null, plant_use: null, n_props: 0, ...o,
})
const trucks = [
  T({ k: "a", no: "ME074", ebit: -279000, prev_ebit: -100000, streak: 6, loss_n: 6, dept: "ยานยนต์", atms: { ...T({}).atms, status: "B รถซ่อม", plant: "จอดอู่ลาดกระบัง" } }),
  T({ k: "b", no: "6601", fleet: "Cpac", ebit: -50000, prev_ebit: 2000, streak: 1, loss_n: 3, dept: "HR (รอสรรหาคนขับ)" }),
  T({ k: "c", no: "TH335", fleet: "SCCO", ebit: 40000, prev_ebit: -1, streak: 0, loss_n: 2 }),
  T({ k: "d", no: "F017", ebit: -10000, prev_ebit: -5000, streak: 2, loss_n: 5, dept: "ค่าเสื่อม (รถใหม่)", atms: { ...T({}).atms, status: "ไม่มีใน ATMS" } }),
]
const note = (o: Partial<Note>): Note => ({ _id: "1", month: "2026-10", k: "a", no: "ME074", plate: "a", fleet: "Asia", ebit: -279000, streak: 6, cause_dept: "ยานยนต์", cause: "จอดซ่อม",
  dept: "ยานยนต์", decision: "ตัด/ขาย", text: "เสนอขาย", kpi: "", due: "", src: "พิมพ์ในประชุม", status: "เปิด", created_by: "x@menatransport.co.th", created_at: "2026-12-02T09:00", ...o })

describe("loss-truck", () => {
  it("dept names fold into the meeting's departments", () => {
    expect(deptKey("HR (รอสรรหาคนขับ)")).toBe("HR")
    expect(deptKey("ค่าเสื่อม (รถใหม่)")).toBe("SG&A")
    expect(deptKey(null)).toBe("ไม่ระบุ")
    expect(deptKey("ยานยนต์")).toBe("ยานยนต์")
  })
  it("ATMS code is the status letter, '-' when the truck is not in ATMS", () => {
    expect(atmsCode("B รถซ่อม")).toBe("B")
    expect(atmsCode("ว รถว่าง")).toBe("ว")
    expect(atmsCode("ไม่มีใน ATMS")).toBe("-")
    expect(atmsCode(null)).toBe("-")
  })
  it("scope two = streak ≥ 2, worst EBIT first; filters combine", () => {
    expect(filterTrucks(trucks, EMPTY_FILTER).map((t) => t.no)).toEqual(["ME074", "F017"])
    expect(filterTrucks(trucks, { ...EMPTY_FILTER, scope: "loss" }).map((t) => t.no)).toEqual(["ME074", "6601", "F017"])
    expect(filterTrucks(trucks, { ...EMPTY_FILTER, scope: "all", dept: "SG&A" }).map((t) => t.no)).toEqual(["F017"])
    expect(filterTrucks(trucks, { ...EMPTY_FILTER, scope: "all", atms: "B" }).map((t) => t.no)).toEqual(["ME074"])
    expect(filterTrucks(trucks, { ...EMPTY_FILTER, scope: "all", q: "จอดอู่" }).map((t) => t.no)).toEqual(["ME074"])
  })
  it("kpis add up", () => {
    const k = kpis(trucks)
    expect(k).toMatchObject({ n: 4, n_loss: 3, ebit_loss: -339000, n_two: 2, ebit_two: -289000, ebit_two2: -394000, n_chronic: 2, ebit_all: -299000 })
  })
  it("groupBy sorts worst first", () => {
    expect(groupBy(trucks.filter((t) => t.ebit < 0), (t) => deptKey(t.dept))).toEqual([
      { key: "ยานยนต์", n: 1, ebit: -279000 }, { key: "HR", n: 1, ebit: -50000 }, { key: "SG&A", n: 1, ebit: -10000 }])
  })
  it("repair by type sums years, drops zero, biggest first", () => {
    expect(repairByType([[2567, "ยาง", 10], [2568, "ยาง", 5], [2569, "ระบบโม่", 20], [2569, "อื่นๆ", 0]])).toEqual([{ type: "ระบบโม่", amount: 20 }, { type: "ยาง", amount: 15 }])
  })
  it("note input is checked", () => {
    expect(NoteInput.safeParse({ month: "2026-10", k: "a", dept: "ยานยนต์", decision: "ตัด/ขาย", text: " ขาย " }).data?.text).toBe("ขาย")
    expect(NoteInput.safeParse({ month: "2026-10", k: "a", dept: "บัญชี", decision: "ตัด/ขาย", text: "x" }).success).toBe(false)
    expect(NoteInput.safeParse({ month: "2026-10", k: "a", dept: "HR", decision: "ติดตามต่อ", text: "" }).success).toBe(false)
    expect(NoteInput.safeParse({ month: "2026-10", k: "a", dept: "HR", decision: "ติดตามต่อ", text: "x", due: "15/12" }).success).toBe(false)
  })
  it("notes sort by department order then time; report text has no markdown", () => {
    const ns = [note({ _id: "2", dept: "HR", created_at: "2026-12-02T08:00" }), note({ _id: "1" }), note({ _id: "3", created_at: "2026-12-02T10:00" })]
    expect(sortNotes(ns).map((n) => n._id)).toEqual(["1", "3", "2"])
    const txt = reportText("ต.ค. 69", kpis(trucks), ns)
    expect(txt).toContain("ยานยนต์ (2 รายการ)")
    expect(txt).not.toMatch(/[#*|]/)
  })
  it("text money, dates and note times read the way office staff write them", () => {
    expect(bahtText(-1234567)).toBe("−1.23 ล้านบาท")
    expect(bahtText(-450000)).toBe("−450,000 บาท")
    expect(thDate("2027-01-07")).toBe("7/1/70")
    expect(thDate("")).toBe("")
    expect(bkkTime("2026-12-02T02:30:00.000Z")).toBe("2026-12-02 09:30")
    expect(bkkTime("2026-12-01T20:00:00.000Z")).toBe("2026-12-02 03:00")
    expect(bkkTime("bad")).toBe("bad")
    const txt = reportText("ต.ค. 69", kpis(trucks), [note({ due: "2027-01-07" })])
    expect(txt).toContain("ภายใน 7/1/70")
    expect(txt).not.toMatch(/\dM /)
  })
  it("chronic = losing now and lost 5+ months", () => {
    expect(isChronic({ ebit: -1, loss_n: 5 })).toBe(true)
    expect(isChronic({ ebit: 10, loss_n: 8 })).toBe(false)
    expect(isChronic({ ebit: -1, loss_n: 4 })).toBe(false)
  })
  it("a department's Excel has its decisions and its loss trucks", () => {
    const [a, b] = deptSheets("ยานยนต์", trucks, [note({})])
    expect(a.rows).toHaveLength(2)
    expect(b.rows.slice(1).map((r) => r[0])).toEqual(["ME074"])
    expect(deptSheets("SG&A", trucks, [])[1].rows.slice(1).map((r) => r[0])).toEqual(["F017"])
    expect(deptSheets("SG&A", trucks, [])[0].name).toBe("SG&A มติประชุม")
  })
  it("history: averages over months with data, queue/day from totals", () => {
    const r = (m: number, qty: number, days: number, revenue: number) => ({ m, qty, days, revenue, ebit: 0, unit: "คิว" }) as unknown as import("./loss-truck").MonthRow
    const h = historySummary([r(1, 300, 20, 90000), r(2, 0, 0, 0), r(3, 150, 10, 45000)])
    expect(h).toMatchObject({ months: 3, qty: 450, days: 30, revenue: 135000, rev_per_month: 45000, days_per_month: 10, qty_per_day: 15, rev_per_day: 4500, unit: "คิว" })
    expect(historySummary([])).toMatchObject({ months: 0, qty_per_day: null, rev_per_month: null, unit: null })
  })
  it("ATMS month: days by group and share of days running", () => {
    const t = T({ atms_m: { "2026-11": { work: 27, repair: 1, nodriver: 1, leave: 1 } } })
    expect(atmsMonth(t, "2026-11")).toMatchObject({ total: 30, work: 27, share: 0.9 })
    expect(atmsMonth(t, "2026-10")).toBeNull()
    expect(atmsMonth(T({ atms_m: { "2026-11": {} } }), "2026-11")).toBeNull()
  })
  it("truck list sheet keeps the given order and fills ATMS/estimate columns", () => {
    const ts = [T({ k: "x", no: "6656", ebit: -59591, streak: 2, dept: "ยานยนต์", atms_m: { "2026-11": { nodriver: 30 } }, est: null }), T({ k: "y", no: "6544", ebit: -58408, streak: 6, atms_m: { "2026-11": { work: 18, repair: 12 } }, est: { month: "2026-11", work_days: 18, rev_per_day: 3000, rev: 54000, var_cost: 1, fixed: 1, repair: 1, ebit: -5000 } })]
    const rows = truckListRows(ts, { month_th: "ต.ค. 69", prev_th: "ก.ย. 69" }, "2026-11", "พ.ย. 69", new Map([["y", 1]]))
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain("วิ่ง พ.ย. 69 (วัน)")
    const h = rows[0]; const col = (r: (string | number | null)[], name: string) => r[h.indexOf(name)]
    expect(rows.slice(1).map((r) => r[0])).toEqual(["6656", "6544"])
    expect(col(rows[1], "วิ่ง พ.ย. 69 (วัน)")).toBe(0)
    expect(col(rows[1], "มติ")).toBe("ยังไม่มีมติ")
    expect(col(rows[2], "EBIT ประมาณการ พ.ย. 69")).toBe(-5000)
    expect(col(rows[2], "มติ")).toBe("มติ 1")
  })
  it("short numbers", () => {
    expect(short(-3440771)).toBe("−3.44M")
    expect(short(52000)).toBe("52k")
  })
  it("a note is a decision only with owner, decision and due (or follow-up)", () => {
    expect(isDecided({ dept: "ยานยนต์", decision: "ตัด/ขาย", due: "2026-12-20" })).toBe(true)
    expect(isDecided({ dept: "ยานยนต์", decision: "ตัด/ขาย", due: "" })).toBe(false)
    expect(isDecided({ dept: "ยานยนต์", decision: "ติดตามต่อ", due: "" })).toBe(true)
    expect(decidedKeys([note({ k: "a", due: "2026-12-20" }), note({ k: "b", due: "" })])).toEqual(new Set(["a"]))
  })
  it("default due = today + 14 days across month end", () => {
    expect(isoDatePlus(new Date(2026, 11, 2), 14)).toBe("2026-12-16")
    expect(isoDatePlus(new Date(2026, 11, 25), 14)).toBe("2027-01-08")
  })
  it("GPM and SG&A split: EBIT = GPM − SG&A, missing GPM backed out", () => {
    expect(gpmSga({ ebit: -12325, gpm: -3704, sga: 8620 })).toEqual({ gpm: -3704, sga: 8620 })
    expect(gpmSga({ ebit: -100, gpm: null, sga: 30 })).toEqual({ gpm: -70, sga: 30 })
    const g = groupSplit([T({ ebit: -10, gpm: -4, sga: 6, dept: "ยานยนต์" }), T({ ebit: -20, gpm: -15, sga: 5, dept: "ยานยนต์" })], (t) => deptKey(t.dept))
    expect(g).toEqual([{ key: "ยานยนต์", n: 2, ebit: -30, gpm: -19, sga: 11 }])
  })
  it("back to work vs still stuck, by ATMS working days", () => {
    const m = (a: number, b: number) => T({ atms_m: { "2026-10": { work: a, repair: 30 - a }, "2026-11": { work: b, repair: 30 - b } } })
    expect(resumeGroup(m(8, 24), "2026-10", "2026-11")).toBe("back")
    expect(resumeGroup(m(8, 12), "2026-10", "2026-11")).toBe("stuck")
    expect(resumeGroup(m(25, 12), "2026-10", "2026-11")).toBeNull()
    expect(resumeGroup(T({}), "2026-10", "2026-11")).toBeNull()
    expect(repairDays(T({ atms_m: { "2026-11": { repair: 10, pm: 2, work: 18 } } }), "2026-11")).toBe(12)
  })
  it("expected finish: late, missing date in a garage, fine", () => {
    const today = new Date(2026, 11, 2)
    expect(parseExpect("15/07/26")).toEqual(new Date(2026, 6, 15))
    expect(parseExpect("เร็ว ๆ นี้")).toBeNull()
    const a = (garage: string | null, expect: string | null) => T({ atms: { ...T({}).atms, garage, expect } })
    expect(expectState(a("อู่ A", "15/07/26"), today)).toBe("late")
    expect(expectState(a("อู่ A", "20/12/26"), today)).toBe("ok")
    expect(expectState(a("อู่ A", null), today)).toBe("missing")
    expect(expectState(a(null, null), today)).toBe("none")
  })
  it("signed short money", () => {
    expect(shortSigned(531237)).toBe("+531k")
    expect(shortSigned(2338118)).toBe("+2.34M")
    expect(shortSigned(-4570756)).toBe("−4.57M")
  })
})
