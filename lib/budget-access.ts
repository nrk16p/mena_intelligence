/**
 * ควบคุมงบประมาณ: which branches a user may see.
 * `budget` = both branches (ผู้บริหาร / BI). The VS keys give one branch each to the ยานยนต์ VS team.
 */
export type Branch = "ศลบ" | "สสบ"

export const BRANCHES: Branch[] = ["ศลบ", "สสบ"]

/** VS team permission keys → the branch each one opens. */
export const VS_BUDGET_KEYS: Record<string, Branch> = {
  budget_vs_lb: "ศลบ",
  budget_vs_sb: "สสบ",
}

/** Branches this user may see, in display order; [] = no access to the page. */
export function budgetBranches(allowedGroups: readonly string[]): Branch[] {
  const groups = new Set(allowedGroups)
  // `budget` first: it wins over any VS key (admins get every key, `budget` included)
  if (groups.has("budget")) return [...BRANCHES]
  return BRANCHES.filter((b) => Object.entries(VS_BUDGET_KEYS).some(([k, v]) => v === b && groups.has(k)))
}

/** "all" = ผู้บริหาร / BI (`budget`), "vs" = ทีม VS ยานยนต์ (VS keys only). Picks the breadcrumb section. */
export function budgetScope(allowedGroups: readonly string[]): "all" | "vs" {
  return allowedGroups.includes("budget") ? "all" : "vs"
}

/**
 * เช็กงบจากเลข PR (ATMS PRs of ยานยนต์ ลาดกระบัง only): the BI team with ศลบ access, and the ศลบ VS team
 * (user 1/12/69). Other `budget` users don't get it yet.
 */
export function canCheckPr(allowedGroups: readonly string[], bi: boolean): boolean {
  return bi ? canSeeBranch(allowedGroups, "ศลบ") : allowedGroups.includes("budget_vs_lb")
}

/**
 * แก้รายชื่อผู้ดูแลฟลีท (ตาม VS, ศลบ only): the BI team with ศลบ access, and the ศลบ VS team themselves
 * (user 19/12/69, so คุณเค้ก and the others can keep their own list). Other `budget` users only read it.
 */
export function canEditOwners(allowedGroups: readonly string[], bi: boolean): boolean {
  return bi ? canSeeBranch(allowedGroups, "ศลบ") : allowedGroups.includes("budget_vs_lb")
}

export function canSeeBranch(allowedGroups: readonly string[], branch: string): boolean {
  return (budgetBranches(allowedGroups) as string[]).includes(branch)
}

/**
 * The branch to serve. No branch asked → the user's first allowed one. A branch asked that the user can't see
 * (or that doesn't exist) → null, and the route answers 403. Also null when the user has no budget access at all.
 */
export function resolveBranch(allowedGroups: readonly string[], requested: string | null | undefined): Branch | null {
  const allowed = budgetBranches(allowedGroups)
  if (!requested) return allowed[0] ?? null
  return allowed.find((b) => b === requested) ?? null
}

/** Snapshot fields the non-BI page reads (header, source times, the group × category rows, and the PR lists behind
 *  PR รออนุมัติ / PR อนุมัติ, open to everyone with page access since 3/12/69). Since 3/12/69 also the per-fleet cells
 *  and the WD / DD lines: each VS person checks their own fleets document by document on the ตาม VS view. */
const VIEWER_FIELDS = ["branch", "month", "cut", "computed_at", "pace", "sources", "rows", "pending_prs", "approved_prs", "by_fleet", "dd_open_lines", "wd_lines", "truck_nos"] as const

/**
 * What the main route sends. The BI team gets the whole snapshot (their preview views use by_fleet etc.).
 * Everyone else gets only VIEWER_FIELDS: no per-plate figures or plate switches.
 */
export function snapshotForViewer<T extends Record<string, unknown>>(doc: T | null, bi: boolean): Partial<T> | null {
  if (!doc || bi) return doc
  const out: Partial<T> = {}
  for (const k of VIEWER_FIELDS) if (k in doc) out[k as keyof T] = doc[k as keyof T]
  return out
}
