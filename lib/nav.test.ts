import { describe, expect, it } from "vitest"
import fs from "node:fs"
import path from "node:path"
import { ALL_PAGES, NAV_SECTIONS, PAGE_TYPES, findActive, searchPages, sectionOf, visibleSections } from "./nav"
import { VS_BUDGET_KEYS } from "./budget-access"
import { GPM_PERMS } from "./gpm"

const APP = path.resolve(__dirname, "../app")

/** The nearest layout.tsx above a route, and the permission group it checks (if any). */
function layoutGroup(href: string): string | null {
  let dir = path.join(APP, href)
  while (dir.startsWith(APP) && dir !== APP) {
    const f = path.join(dir, "layout.tsx")
    if (fs.existsSync(f)) {
      const m = fs.readFileSync(f, "utf8").match(/includes\("([a-z_]+)"\)/)
      if (m) return m[1]
    }
    dir = path.dirname(dir)
  }
  return null
}

describe("nav config", () => {
  it("every page exists and appears once per section", () => {
    for (const s of NAV_SECTIONS) {
      const inSection = s.pages.map((p) => p.href)
      expect(new Set(inSection).size, s.key).toBe(inSection.length)
    }
    const hrefs = ALL_PAGES.map((p) => p.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
    for (const h of hrefs) expect(fs.existsSync(path.join(APP, h, "page.tsx")), h).toBe(true)
  })

  it("covers every page the old menu had (32 reports + 2 admin) plus ควบคุมงบประมาณ, รถขาดทุน, ผลงานจัดส่งลาดกระบัง and กำไรรถโม่", () => {
    expect(ALL_PAGES.length).toBe(38)
  })

  it("each page's perm matches the group its layout checks", () => {
    for (const p of ALL_PAGES) {
      const g = layoutGroup(p.href)
      if (g) expect(p.perm, p.href).toBe(g)
    }
  })

  it("ควบคุมงบประมาณ: layout checks budgetBranches, and the menu keys are ones it knows", () => {
    const layout = fs.readFileSync(path.join(APP, "budget-control", "layout.tsx"), "utf8")
    expect(layout).toMatch(/budgetBranches\(allowedGroups\)/)
    const pages = NAV_SECTIONS.flatMap((s) => s.pages).filter((p) => p.href === "/budget-control")
    for (const p of pages) {
      for (const k of p.perms ?? [p.perm]) expect(k === "budget" || k in VS_BUDGET_KEYS, k).toBe(true)
    }
  })

  it("names start with the word for their type", () => {
    const start: Record<string, RegExp> = {
      ติดตาม: /^(ภาพรวม|ควบคุม)/, KPI: /^KPI /, สาเหตุ: /^(วิเคราะห์|รายงาน)/, ค้นหา: /^ค้นหา/,
      เครื่องมือ: /^(บันทึก|ปันส่วน|คำนวณ|ตั้งค่า)/, VS: /^ควบคุม/,
    }
    for (const p of NAV_SECTIONS.flatMap((s) => s.pages)) {
      expect(PAGE_TYPES).toContain(p.type)
      expect(p.label, p.href).toMatch(start[p.type])
    }
  })
})

describe("ควบคุมงบประมาณ in two sections", () => {
  it("shows under ผู้บริหาร and ยานยนต์, counted once in ALL_PAGES", () => {
    const where = NAV_SECTIONS.filter((s) => s.pages.some((p) => p.href === "/budget-control")).map((s) => s.key)
    expect(where).toEqual(["exec", "repair"])
    expect(ALL_PAGES.filter((p) => p.href === "/budget-control")).toHaveLength(1)
  })
  it("a user with only the budget group sees it under ผู้บริหาร", () => {
    const s = visibleSections(["budget"])
    expect(s.map((x) => x.key)).toEqual(["exec"])
    expect(s[0].pages.map((p) => [p.href, p.type])).toEqual([["/gpm", "ติดตาม"], ["/budget-control", "ติดตาม"], ["/loss-making-truck", "สาเหตุ"]])
  })
  for (const key of ["budget_vs_lb", "budget_vs_sb"]) {
    it(`a VS user (${key}) sees only ยานยนต์ › VS › ควบคุมงบประมาณ`, () => {
      const s = visibleSections([key])
      expect(s.map((x) => x.key)).toEqual(["repair"])
      expect(s[0].pages.map((p) => [p.href, p.type, p.label])).toEqual([["/budget-control", "VS", "ควบคุมงบประมาณ"]])
    })
  }
  it("a VS user landing on the page gets the ยานยนต์ section, not ผู้บริหาร", () => {
    const s = visibleSections(["budget_vs_sb"])
    expect(findActive("/budget-control", s)?.section.key).toBe("repair")
    expect(findActive("/budget-control", s)?.page.type).toBe("VS")
    expect(sectionOf("/budget-control", s)?.key).toBe("repair")
    expect(findActive("/budget-control")?.section.key).toBe("exec")
  })
  it("an admin (every group) sees it in both", () => {
    const s = visibleSections(["budget", "budget_vs_lb", "budget_vs_sb", "ops"])
    expect(s.filter((x) => x.pages.some((p) => p.href === "/budget-control")).map((x) => x.key)).toEqual(["exec", "repair"])
  })
})

describe("ภาพรวมกำไรรถโม่ (GPM) in two sections", () => {
  it("shows under ผู้บริหาร and จัดส่ง, counted once in ALL_PAGES", () => {
    expect(NAV_SECTIONS.filter((s) => s.pages.some((p) => p.href === "/gpm")).map((s) => s.key)).toEqual(["exec", "delivery"])
    expect(ALL_PAGES.filter((p) => p.href === "/gpm")).toHaveLength(1)
  })
  it("layout checks canSeeGpm, and the menu keys are the ones it takes", () => {
    expect(fs.readFileSync(path.join(APP, "gpm", "layout.tsx"), "utf8")).toMatch(/canSeeGpm\(allowedGroups\)/)
    for (const p of NAV_SECTIONS.flatMap((s) => s.pages).filter((p) => p.href === "/gpm")) {
      for (const k of p.perms ?? [p.perm]) expect(GPM_PERMS, k).toContain(k)
    }
  })
  it("a fleet manager (gpm only) sees just จัดส่ง › ภาพรวมกำไรรถโม่, and lands in จัดส่ง", () => {
    const s = visibleSections(["gpm"])
    expect(s.map((x) => x.key)).toEqual(["delivery"])
    expect(s[0].pages.map((p) => p.href)).toEqual(["/gpm"])
    expect(findActive("/gpm", s)?.section.key).toBe("delivery")
  })
  it("ผู้บริหาร (budget only) sees it under ผู้บริหาร, not under จัดส่ง", () => {
    const s = visibleSections(["budget"])
    expect(s.filter((x) => x.pages.some((p) => p.href === "/gpm")).map((x) => x.key)).toEqual(["exec"])
  })
})

describe("รถขาดทุน", () => {
  it("sits under ผู้บริหาร only, with the budget group its layout checks", () => {
    expect(NAV_SECTIONS.filter((s) => s.pages.some((p) => p.href === "/loss-making-truck")).map((s) => s.key)).toEqual(["exec"])
    expect(layoutGroup("/loss-making-truck")).toBe("budget")
  })
  it("VS users do not see it", () => {
    for (const k of ["budget_vs_lb", "budget_vs_sb"]) expect(visibleSections([k]).flatMap((s) => s.pages).some((p) => p.href === "/loss-making-truck")).toBe(false)
  })
})

describe("visibleSections", () => {
  it("keeps only allowed pages and drops empty sections", () => {
    const s = visibleSections(["procurement"])
    expect(s.map((x) => x.key)).toEqual(["purchasing", "store"])
    expect(s.flatMap((x) => x.pages).every((p) => p.perm === "procurement")).toBe(true)
  })
  it("gives nothing without groups", () => {
    expect(visibleSections([])).toEqual([])
  })
  it("mixes pages from several groups inside one department", () => {
    const d = visibleSections(["gps"]).find((x) => x.key === "delivery")
    expect(d?.pages.map((p) => p.href)).toEqual(["/gps/distance"])
  })
})

describe("findActive", () => {
  it("matches sub-paths but not prefixes of other names", () => {
    expect(findActive("/pm-cost")?.page.href).toBe("/pm-cost")
    expect(findActive("/pm-cost-main")?.page.href).toBe("/pm-cost-main")
    expect(findActive("/repair-daily/vs/123")?.page.href).toBe("/repair-daily/vs")
    expect(findActive("/")).toBeNull()
  })
})

describe("searchPages", () => {
  it("finds by Thai name, old English name and path", () => {
    expect(searchPages("ซ่อมซ้ำ", ALL_PAGES)[0].href).toBe("/repeat-repair")
    expect(searchPages("cost monitor", ALL_PAGES)[0].href).toBe("/cost")
    expect(searchPages("gps", ALL_PAGES)[0].href).toBe("/gps/distance")
  })
  it("puts names that start with the word first", () => {
    expect(searchPages("KPI", ALL_PAGES).slice(0, 4).every((p) => p.label.startsWith("KPI"))).toBe(true)
  })
  it("empty query returns everything given", () => {
    expect(searchPages("  ", ALL_PAGES).length).toBe(ALL_PAGES.length)
  })
  it("sections are not empty", () => {
    for (const s of NAV_SECTIONS) expect(s.pages.length).toBeGreaterThan(0)
  })
})
