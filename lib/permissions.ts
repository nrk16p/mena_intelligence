import { cache } from "react"
import { ObjectId } from "mongodb"
import clientPromise from "@/lib/mongo"

export type UserPermissions = {
  isAdmin: boolean
  allowedGroups: string[]
  /** true when the lookup itself failed (Mongo down / timeout), so "no groups" does not mean "no access" */
  error?: true
}

const ALL_GROUPS = ["vehicle", "fuel", "ops", "mixer", "procurement", "maintenance", "safety", "gps", "budget", "budget_vs_lb", "budget_vs_sb", "lkb_delivery", "admin"]

const NONE: UserPermissions = { isAdmin: false, allowedGroups: [] }

async function loadUserPermissions(
  email: string | null | undefined
): Promise<UserPermissions> {
  if (!email) return NONE

  try {
    const client = await clientPromise
    const db = client.db("atms")

    const user = await db.collection("app_users").findOne({ email })
    if (!user) return NONE

    // Support both group_ids (array) and legacy group_id (singular)
    const rawIds: unknown[] = Array.isArray(user.group_ids) && user.group_ids.length
      ? user.group_ids
      : user.group_id
        ? [user.group_id]
        : []
    // a malformed id would make new ObjectId() throw and hide the user's other, valid groups
    const objectIds = rawIds.map((id) => String(id)).filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id))
    if (!objectIds.length) return NONE

    const groups = await db
      .collection("permission_groups")
      .find({ _id: { $in: objectIds } })
      .toArray()

    if (!groups.length) return NONE

    if (groups.some((g) => g.is_admin)) {
      return { isAdmin: true, allowedGroups: ALL_GROUPS }
    }

    const merged = [...new Set(groups.flatMap((g) => (g.access as string[]) ?? []))]
    return { isAdmin: false, allowedGroups: merged }
  } catch (err) {
    console.error("[permissions] lookup failed", err)
    return { ...NONE, error: true }
  }
}

/** One lookup per request: the root layout, the route layout and the page share it (React cache). */
export const getUserPermissions = cache(loadUserPermissions)
