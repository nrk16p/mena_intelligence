/** Who looks after each fleet, by nickname (user list 29/11/2569). Fleet keys are raw ATMS ฟลีท names as in
 *  fleet-budget-2569.json. This is the starting list: once someone saves on the page, analytics.fleet_owners wins.
 *  Nicknames only for now: mapping to real names / emails comes later. */
export const OWNERS = [
  { nick: "กุ้ง", fleets: ["Asia", "Asia MS", "Acon"] },
  { nick: "เบญ", fleets: ["Scco ML", "Scco MS", "Fast", "UMO"] },
  { nick: "บัส", fleets: ["Cpac ML", "Cpac MS"] },
  { nick: "เค้ก", fleets: ["ที.เอ็น.ซีเมนต์บล็อค", "Kpac ML"] },
] as const

export type Owner = { nick: string; fleets: readonly string[] }

const byFleet = new Map<string, Owner>(OWNERS.flatMap((o) => o.fleets.map((f) => [f, o] as const)))

/** Owner of a fleet in the starting list; accepts the raw ATMS name or the page label ("Asia ML", "Fast ML"). */
export function fleetOwner(name: string): Owner | null {
  const n = name.trim()
  const bare = n.replace(/\s(ML|MS)$/, "")
  return byFleet.get(n) ?? (/\sMS$/.test(n) ? byFleet.get(`${bare} MS`) : undefined) ?? byFleet.get(bare) ?? byFleet.get(`${bare} ML`) ?? null
}

/** Owner of a raw ATMS fleet in a saved list. */
export const ownerOf = (list: readonly Owner[], atmsFleet: string): Owner | null =>
  (atmsFleet && list.find((o) => o.fleets.includes(atmsFleet))) || null

const MAX_OWNERS = 30, MAX_NICK = 30, MAX_FLEET = 60

/** Check a list sent from the page before it is saved. Names are trimmed; blank and repeated fleets dropped. */
export function validateOwners(input: unknown): { ok: true; owners: { nick: string; fleets: string[] }[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "รูปแบบรายชื่อไม่ถูกต้อง" }
  if (input.length > MAX_OWNERS) return { ok: false, error: `ผู้ดูแลได้ไม่เกิน ${MAX_OWNERS} คน` }
  const owners: { nick: string; fleets: string[] }[] = []
  const nicks = new Set<string>(), taken = new Set<string>()
  for (const o of input) {
    if (!o || typeof o !== "object" || typeof o.nick !== "string" || !Array.isArray(o.fleets)) return { ok: false, error: "รูปแบบรายชื่อไม่ถูกต้อง" }
    const nick = o.nick.trim()
    if (!nick) return { ok: false, error: "ชื่อผู้ดูแลห้ามว่าง" }
    if (nick.length > MAX_NICK) return { ok: false, error: `ชื่อ ${nick.slice(0, 10)}… ยาวเกิน ${MAX_NICK} ตัวอักษร` }
    if (nicks.has(nick)) return { ok: false, error: `ชื่อ ${nick} ซ้ำกัน` }
    nicks.add(nick)
    const fleets: string[] = []
    for (const f of o.fleets) {
      if (typeof f !== "string" || f.length > MAX_FLEET) return { ok: false, error: "ชื่อฟลีทไม่ถูกต้อง" }
      const name = f.trim()
      if (!name || fleets.includes(name)) continue
      if (taken.has(name)) return { ok: false, error: `ฟลีท ${name} อยู่กับสองคน` }
      taken.add(name)
      fleets.push(name)
    }
    owners.push({ nick, fleets })
  }
  return { ok: true, owners }
}
