import { describe, expect, it } from "vitest"
import {
  DEFAULT_VS_TEMPLATE, garageToTemplateVars, renderTemplate, toCount, toThaiDate, toThaiDayMonth,
  toThaiMonthLabel, upgradeVsTemplate, vsToTemplateVars, type GarageRecord, type VSRecord,
} from "./repair-daily"

const vs = (over: Partial<VSRecord> = {}): VSRecord => ({
  date: "2026-12-05", opening_backlog: 10, new_repairs: 4, completed_today: 2, closing_backlog: 12, backlog_change: 2,
  completed_in: 1, completed_out: 1, garage_in_count: 7, garage_out_count: 5,
  garage_out_status: { waiting_assessment: 1, waiting_approval: 1, waiting_parts: 1, in_progress: 1, completed: 1 },
  vs_followup_count: 3, notes: "", ...over,
})

describe("date labels", () => {
  it("formats day/month and Thai month labels", () => {
    expect(toThaiDayMonth("2026-06-05")).toBe("5/6")
    expect(toThaiMonthLabel(2026, 12)).toBe("ธ.ค. 2569")
    expect(toThaiMonthLabel(2027, 1)).toBe("ม.ค. 2570")
    expect(toThaiDate("2026-12-05")).toBe("5/12/2569")
  })
})

describe("toCount", () => {
  it("keeps whole, non-negative counts", () => {
    expect(toCount("-3")).toBe(0)
    expect(toCount("2.7")).toBe(2)
    expect(toCount("")).toBe(0)
    expect(toCount("abc")).toBe(0)
    expect(toCount(8)).toBe(8)
  })
})

describe("vsToTemplateVars", () => {
  it("says เพิ่ม / ลด / คงที่ from the backlog change", () => {
    expect(vsToTemplateVars(vs({ backlog_change: 5 })).backlog_change_word).toBe("เพิ่ม")
    expect(vsToTemplateVars(vs({ backlog_change: -5 })).backlog_change_word).toBe("ลด")
    expect(vsToTemplateVars(vs({ backlog_change: 0 })).backlog_change_word).toBe("คงที่")
    const down = vsToTemplateVars(vs({ backlog_change: -5 }))
    expect(down.backlog_change).toBe("-5")
    expect(down.backlog_change_abs).toBe("5")
    expect(vsToTemplateVars(vs({ backlog_change: 5 })).backlog_change).toBe("+5")
  })

  it("does not throw on old records without garage_out_status", () => {
    const old = { ...vs(), garage_out_status: undefined } as unknown as VSRecord
    const vars = vsToTemplateVars(old)
    expect(vars.waiting_parts).toBe("0")
    expect(vars.out_completed).toBe("0")
  })
})

describe("garageToTemplateVars", () => {
  it("does not throw on records without status / next_day", () => {
    const r = {
      date: "2026-12-05", opening_backlog: 3, received_today: 1, completed_today: 1, closing_backlog: 3, backlog_change: 0,
      overdue_count: 0,
    } as unknown as GarageRecord
    const vars = garageToTemplateVars(r)
    expect(vars.in_repair).toBe("0")
    expect(vars.target_complete).toBe("0")
    expect(vars.backlog_change).toBe("+0")
  })
})

describe("upgradeVsTemplate", () => {
  it("replaces the old always-ลด backlog line with the word variable", () => {
    const old = "Backlog ลด : {{backlog_change_abs}} คัน"
    expect(upgradeVsTemplate(old)).toBe("Backlog {{backlog_change_word}} : {{backlog_change_abs}} คัน")
    expect(upgradeVsTemplate(DEFAULT_VS_TEMPLATE)).toBe(DEFAULT_VS_TEMPLATE)
  })

  it("renders เพิ่ม when the backlog went up", () => {
    const out = renderTemplate(upgradeVsTemplate("Backlog ลด : {{backlog_change_abs}}"), vsToTemplateVars(vs({ backlog_change: 4 })))
    expect(out).toBe("Backlog เพิ่ม : 4")
  })
})
