/** Who looks after each fleet (user list 29/11/2569). Fleet keys are ATMS ฟลีท names as in fleet-budget-2569.json.
 *  `en` is the nickname as people write it in their Google name, e.g. "Firstname Lastname (Kung)": the real name and
 *  email are looked up from atms.app_users at request time, so no address lives in this (public) repository.
 *  Owners are Vehicle Services (VS) staff only: เค้ก is "Khanomcake" in VS, not the "Cake" in HR. */
export const OWNERS = [
  { nick: "กุ้ง", en: "Kung", fleets: ["Asia", "Asia MS", "Acon"] },
  { nick: "เบญ", en: "Ben", fleets: ["Scco ML", "Scco MS", "Fast", "UMO"] },
  { nick: "บัส", en: "Bas", fleets: ["Cpac ML", "Cpac MS"] },
  { nick: "เค้ก", en: "Khanomcake", fleets: ["ที.เอ็น.ซีเมนต์บล็อค", "Kpac ML"] },
] as const

export type Owner = { nick: string; en: string; fleets: readonly string[] }
export type OwnerUser = Owner & { name: string | null; email: string | null }

const byFleet = new Map<string, Owner>(OWNERS.flatMap((o) => o.fleets.map((f) => [f, o] as const)))

/** Owner of a fleet; accepts the raw ATMS name or the page label ("Asia ML", "Fast ML"). null when nobody is listed. */
export function fleetOwner(name: string): Owner | null {
  const n = name.trim()
  const bare = n.replace(/\s(ML|MS)$/, "")
  return byFleet.get(n) ?? (/\sMS$/.test(n) ? byFleet.get(`${bare} MS`) : undefined) ?? byFleet.get(bare) ?? byFleet.get(`${bare} ML`) ?? null
}

/** Nickname in brackets at the end of a Google display name: "Firstname Lastname (Kung)" → "kung". */
export const googleNick = (name: unknown) => /\(([^)]+)\)\s*$/.exec(String(name ?? ""))?.[1].replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() ?? null

/** Match each owner to exactly one signed-in user by nickname; two people with the same nickname match nobody. */
export function matchOwners(users: { name?: unknown; email?: unknown }[]): OwnerUser[] {
  return OWNERS.map((o) => {
    const hits = users.filter((u) => googleNick(u.name) === o.en.toLowerCase())
    const u = hits.length === 1 ? hits[0] : null
    return { ...o, name: u ? String(u.name).replace(/\s*\([^)]*\)\s*$/, "") : null, email: u ? String(u.email) : null }
  })
}
