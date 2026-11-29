/** Who looks after each fleet, by nickname (user list 29/11/2569). Fleet keys are ATMS ฟลีท names as in
 *  fleet-budget-2569.json. Nicknames only for now: mapping to real names / emails comes later. */
export const OWNERS = [
  { nick: "กุ้ง", fleets: ["Asia", "Asia MS", "Acon"] },
  { nick: "เบญ", fleets: ["Scco ML", "Scco MS", "Fast", "UMO"] },
  { nick: "บัส", fleets: ["Cpac ML", "Cpac MS"] },
  { nick: "เค้ก", fleets: ["ที.เอ็น.ซีเมนต์บล็อค", "Kpac ML"] },
] as const

export type Owner = { nick: string; fleets: readonly string[] }

const byFleet = new Map<string, Owner>(OWNERS.flatMap((o) => o.fleets.map((f) => [f, o] as const)))

/** Owner of a fleet; accepts the raw ATMS name or the page label ("Asia ML", "Fast ML"). null when nobody is listed. */
export function fleetOwner(name: string): Owner | null {
  const n = name.trim()
  const bare = n.replace(/\s(ML|MS)$/, "")
  return byFleet.get(n) ?? (/\sMS$/.test(n) ? byFleet.get(`${bare} MS`) : undefined) ?? byFleet.get(bare) ?? byFleet.get(`${bare} ML`) ?? null
}
