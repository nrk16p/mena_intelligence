import {
  BarChart3, Calculator, CircleDollarSign, ClipboardList, FileText, Fuel, History, MapPin, PackageSearch,
  Search, Settings2, Shield, TrendingDown, TrendingUp, Trophy, Truck, Users, Warehouse, Wrench,
  type LucideIcon,
} from "lucide-react"

/**
 * One menu config for the sidebar, the ⌘K palette and the home page.
 * Sections are departments; inside, pages are grouped by analysis type. A page's name starts
 * with a word that tells its type (ภาพรวม/ควบคุม = ติดตาม, KPI, วิเคราะห์, ค้นหา, บันทึก/ปันส่วน/คำนวณ/ตั้งค่า).
 * `perm` is the existing permission group the page's layout checks — unchanged, so access stays the same.
 * `perms` (optional) replaces `perm` for the menu: the page shows if the user has any one of them.
 * Type "VS" is not an analysis type: it holds the pages opened to the ยานยนต์ VS team.
 */
export type PageType = "ติดตาม" | "KPI" | "สาเหตุ" | "ค้นหา" | "เครื่องมือ" | "VS"

export type NavPage = {
  href: string
  label: string
  type: PageType
  perm: string
  /** any one of these groups shows the page in the menu (overrides `perm`) */
  perms?: string[]
  icon: LucideIcon
  /** old English name and other words people search with */
  aka?: string
}

export type NavSection = { key: string; label: string; icon: LucideIcon; pages: NavPage[] }

export const PAGE_TYPES: PageType[] = ["VS", "ติดตาม", "KPI", "สาเหตุ", "ค้นหา", "เครื่องมือ"]

export const TYPE_HINT: Record<PageType, string> = {
  ติดตาม: "ดูทุกวัน มีอะไรผิดปกติ",
  KPI: "เทียบเป้ารายเดือน",
  สาเหตุ: "เจาะหาสาเหตุ คันไหน อู่ไหน",
  ค้นหา: "หาเอกสาร หรือรถคันเดียว",
  เครื่องมือ: "คำนวณ บันทึก ตั้งค่า",
  VS: "งานของทีม VS",
}

/** Types shown open in the sidebar by default; the rest start folded. */
export const OPEN_TYPES: PageType[] = ["VS", "ติดตาม", "KPI"]

/**
 * ควบคุมงบประมาณ sits under ผู้บริหาร (`budget`, both branches) and again under ยานยนต์ › VS for the VS team
 * (user 1/12/69). Same page; the VS keys each open one branch (lib/budget-access.ts), the API enforces it.
 */
const BUDGET_PAGE: NavPage = { href: "/budget-control", label: "ควบคุมงบประมาณ", type: "ติดตาม", perm: "budget", icon: Calculator, aka: "Budget Control งบ PR WD DD" }
const BUDGET_VS_PAGE: NavPage = { ...BUDGET_PAGE, type: "VS", perms: ["budget_vs_lb", "budget_vs_sb"], aka: "Budget Control งบ VS ยานยนต์" }

/**
 * ภาพรวมกำไรรถโม่ (GPM) sits under ผู้บริหาร (`budget`) and again under จัดส่ง for fleet managers (`gpm`, user 24/12/69:
 * "เอาให้ผู้บริหารและผู้จัดการฟลีทดู"). Same page; its layout and API take either group (lib/gpm.ts canSeeGpm).
 */
const GPM_PAGE: NavPage = { href: "/gpm", label: "ภาพรวมกำไรรถโม่ (GPM)", type: "ติดตาม", perm: "budget", icon: CircleDollarSign, aka: "GPM EBIT กำไร ขาดทุน P&L รายฟลีท รายเดือน รายคัน คันปกติ executive profit" }
const GPM_FLEET_PAGE: NavPage = { ...GPM_PAGE, perms: ["gpm"] }

export const NAV_SECTIONS: NavSection[] = [
  {
    key: "exec", label: "ผู้บริหาร", icon: BarChart3, pages: [
      GPM_PAGE,
      BUDGET_PAGE,
      { href: "/loss-making-truck", label: "วิเคราะห์รถขาดทุนรายคัน", type: "สาเหตุ", perm: "budget", icon: TrendingDown, aka: "Loss-Making Truck รถขาดทุน GPM EBIT ค่าซ่อม ATMS แพล้นท์ ประชุม" },
      { href: "/fleet-report", label: "ภาพรวมฟลีท", type: "ติดตาม", perm: "vehicle", icon: FileText, aka: "Fleet Report" },
      { href: "/cost-report", label: "รายงานประจำเดือน (MM)", type: "สาเหตุ", perm: "ops", icon: BarChart3, aka: "MM Report cost group" },
    ],
  },
  {
    key: "repair", label: "ยานยนต์ / ซ่อมบำรุง", icon: Wrench, pages: [
      BUDGET_VS_PAGE,
      { href: "/cost", label: "ภาพรวมค่าซ่อมบำรุง", type: "ติดตาม", perm: "ops", icon: Warehouse, aka: "Cost Monitor ต้นทุนซ่อม" },
      { href: "/repeat-repair", label: "KPI งานซ่อมซ้ำ", type: "KPI", perm: "ops", icon: History, aka: "repeat repair ซ่อมซ้ำ" },
      { href: "/breakdown-rate", label: "KPI รถเสียระหว่างงาน", type: "KPI", perm: "vehicle", icon: Wrench, aka: "Breakdown Rate" },
      { href: "/truck-repair-cost", label: "วิเคราะห์ค่าซ่อมรายคัน", type: "สาเหตุ", perm: "vehicle", icon: Truck, aka: "Repair Cost per truck ค่าซ่อมต่อคัน" },
      { href: "/truck-year-cost", label: "วิเคราะห์ค่าซ่อมรายปี", type: "สาเหตุ", perm: "vehicle", icon: BarChart3, aka: "Truck Year Cost" },
      { href: "/repair-analysis", label: "วิเคราะห์ใบแจ้งซ่อม (MR)", type: "สาเหตุ", perm: "ops", icon: BarChart3, aka: "Repair Analysis" },
      { href: "/pm-cost", label: "วิเคราะห์ต้นทุน PM", type: "สาเหตุ", perm: "ops", icon: Wrench, aka: "PM Cost" },
      { href: "/pm-cost-main", label: "วิเคราะห์ต้นทุน PM ตามใบ MR", type: "สาเหตุ", perm: "ops", icon: History, aka: "PM Cost MR" },
      { href: "/pm-mixer", label: "วิเคราะห์ PM มิกเซอร์ ลาดกระบัง", type: "สาเหตุ", perm: "ops", icon: Truck, aka: "PM mixer LB" },
      { href: "/pc-cost", label: "วิเคราะห์ราคาต่อหน่วยอะไหล่", type: "สาเหตุ", perm: "ops", icon: ClipboardList, aka: "PC Cost" },
      { href: "/workshop-summary", label: "วิเคราะห์อู่ใน / อู่นอก", type: "สาเหตุ", perm: "ops", icon: Wrench, aka: "workshop garage" },
      { href: "/transaction-detail", label: "ค้นหารายการเบิก", type: "ค้นหา", perm: "ops", icon: FileText, aka: "Transactions transaction detail WD" },
      { href: "/repair-daily/history", label: "ค้นหาประวัติซ่อม", type: "ค้นหา", perm: "maintenance", icon: History, aka: "Repair daily history" },
      { href: "/repair-daily/vs", label: "บันทึกงานซ่อม VS", type: "เครื่องมือ", perm: "maintenance", icon: Wrench, aka: "Daily Log VS" },
      { href: "/repair-daily/garage", label: "บันทึกงานซ่อมอู่", type: "เครื่องมือ", perm: "maintenance", icon: Wrench, aka: "Daily Log Garage" },
      { href: "/repair-daily/settings", label: "ตั้งค่าเทมเพลตบันทึกซ่อม", type: "เครื่องมือ", perm: "maintenance", icon: Settings2, aka: "Templates" },
      { href: "/repair-cost", label: "ปันส่วนค่าซ่อมตามฟลีท", type: "เครื่องมือ", perm: "ops", icon: Calculator, aka: "Repair Cost allocate upload" },
      { href: "/pm-mapping", label: "ตั้งค่ารหัสงาน PM", type: "เครื่องมือ", perm: "ops", icon: Settings2, aka: "PM Mapping" },
    ],
  },
  {
    key: "delivery", label: "จัดส่ง", icon: Truck, pages: [
      GPM_FLEET_PAGE,
      { href: "/truck_utilize_analysis", label: "ภาพรวมการใช้งานรถ", type: "ติดตาม", perm: "vehicle", icon: TrendingUp, aka: "Utilization" },
      { href: "/mixer-utilize", label: "KPI ผลงานจัดส่งลาดกระบัง", type: "KPI", perm: "lkb_delivery", icon: Trophy, aka: "LKB Delivery Scorecard ลาดกระบัง Target Actual % เป้า รายได้ Q วันทำงาน" },
      { href: "/truck-distance", label: "วิเคราะห์ระยะทางวิ่ง (ตั๋ว)", type: "สาเหตุ", perm: "vehicle", icon: Truck, aka: "Truck Distance ticket" },
      { href: "/gps/distance", label: "วิเคราะห์ระยะทางวิ่ง (GPS)", type: "สาเหตุ", perm: "gps", icon: MapPin, aka: "GPS Distance" },
      { href: "/asia-plant-analysis", label: "วิเคราะห์ผลงานรายแพลนท์", type: "สาเหตุ", perm: "mixer", icon: BarChart3, aka: "Plant Analysis Asia SCCO" },
      { href: "/asia-incentive", label: "คำนวณ Incentive พขร. (Asia)", type: "เครื่องมือ", perm: "mixer", icon: Trophy, aka: "Asia Incentive driver" },
    ],
  },
  {
    key: "fuel", label: "เชื้อเพลิง", icon: Fuel, pages: [
      { href: "/fuel", label: "ภาพรวมการใช้เชื้อเพลิง", type: "ติดตาม", perm: "fuel", icon: Fuel, aka: "Fuel Management น้ำมัน" },
    ],
  },
  {
    key: "purchasing", label: "จัดซื้อ", icon: PackageSearch, pages: [
      { href: "/price-benchmark", label: "วิเคราะห์ราคาเทียบราคากลาง", type: "สาเหตุ", perm: "procurement", icon: TrendingUp, aka: "Price Benchmark ราคากลาง" },
      { href: "/supplier-analysis", label: "วิเคราะห์ผู้ขาย", type: "สาเหตุ", perm: "procurement", icon: Users, aka: "Suppliers supplier" },
      { href: "/procurement-search", label: "ค้นหาเอกสารจัดซื้อ (PR / PO)", type: "ค้นหา", perm: "procurement", icon: Search, aka: "Procurement Search PR PO" },
    ],
  },
  {
    key: "store", label: "สโตร์ / คลัง", icon: Warehouse, pages: [
      { href: "/stock-budget-ladkrabang", label: "ควบคุมงบเบิกสโตร์", type: "ติดตาม", perm: "procurement", icon: PackageSearch, aka: "Stock Budget ลาดกระบัง" },
      { href: "/stock-onhand-kpi", label: "KPI สต๊อกคงเหลือ", type: "KPI", perm: "procurement", icon: Warehouse, aka: "stock onhand" },
      { href: "/deadstock-kpi", label: "KPI Dead Stock", type: "KPI", perm: "procurement", icon: Warehouse, aka: "dead stock" },
    ],
  },
  {
    key: "admin", label: "ตั้งค่าระบบ", icon: Shield, pages: [
      { href: "/admin/users", label: "ตั้งค่าผู้ใช้", type: "เครื่องมือ", perm: "admin", icon: Users, aka: "Users" },
      { href: "/admin/groups", label: "ตั้งค่ากลุ่มสิทธิ์", type: "เครื่องมือ", perm: "admin", icon: Shield, aka: "Groups permission" },
    ],
  },
]

/** Every page once (a page may sit in more than one section). */
export const ALL_PAGES: NavPage[] = uniquePages(NAV_SECTIONS.flatMap((s) => s.pages))

export function uniquePages(pages: NavPage[]): NavPage[] {
  const seen = new Set<string>()
  return pages.filter((p) => !seen.has(p.href) && !!seen.add(p.href))
}

export function canSeePage(p: NavPage, allowedGroups: Iterable<string>): boolean {
  const allowed = new Set(allowedGroups)
  return p.perms ? p.perms.some((g) => allowed.has(g)) : allowed.has(p.perm)
}

/** Sections with only the pages this user may open; empty sections dropped. */
export function visibleSections(allowedGroups: string[]): NavSection[] {
  const allowed = new Set(allowedGroups)
  return NAV_SECTIONS
    .map((s) => ({ ...s, pages: s.pages.filter((p) => canSeePage(p, allowed)) }))
    .filter((s) => s.pages.length > 0)
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/")
}

/**
 * The page and section the user is on, if any. Pass the sections the user sees (visibleSections) so a page that
 * sits in two sections opens the one they can see; default is every section.
 */
export function findActive(pathname: string, sections: NavSection[] = NAV_SECTIONS): { section: NavSection; page: NavPage } | null {
  for (const section of sections) {
    const page = section.pages.find((p) => isActivePath(pathname, p.href))
    if (page) return { section, page }
  }
  return null
}

const norm = (s: string) => s.toLowerCase().replace(/[\s()/_-]+/g, "")

/** Pages matching every word of the query (Thai name, old English name or path), best first. */
export function searchPages(query: string, pages: NavPage[]): NavPage[] {
  const words = query.trim().split(/\s+/).map(norm).filter(Boolean)
  if (!words.length) return pages
  const scored: { p: NavPage; score: number }[] = []
  for (const p of pages) {
    const label = norm(p.label)
    const hay = label + " " + norm(p.aka ?? "") + " " + norm(p.href)
    if (!words.every((w) => hay.includes(w))) continue
    const score = label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2
    scored.push({ p, score })
  }
  return scored.sort((a, b) => a.score - b.score).map((x) => x.p)
}

export function sectionOf(href: string, sections: NavSection[] = NAV_SECTIONS): NavSection | undefined {
  return sections.find((s) => s.pages.some((p) => p.href === href))
}
