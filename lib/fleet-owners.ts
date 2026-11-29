/** Who looks after each fleet (user list 29/11/2569). Keys are ATMS ฟลีท names as they appear in fleet-budget-2569.json. */
export const FLEET_OWNERS: Record<string, string> = {
  Asia: "กุ้ง", "Asia MS": "กุ้ง", Acon: "กุ้ง",
  "Scco ML": "เบญ", "Scco MS": "เบญ", Fast: "เบญ", UMO: "เบญ",
  "Cpac ML": "บัส", "Cpac MS": "บัส",
  "ที.เอ็น.ซีเมนต์บล็อค": "เค้ก", "Kpac ML": "เค้ก",
}

/** Owner of a fleet; accepts the raw ATMS name or the page label ("Asia ML", "TN …"). null when nobody is listed. */
export function fleetOwner(name: string): string | null {
  const n = name.trim()
  if (FLEET_OWNERS[n]) return FLEET_OWNERS[n]
  const bare = n.replace(/\s(ML|MS)$/, "")
  if (/MS$/.test(n) && FLEET_OWNERS[`${bare} MS`]) return FLEET_OWNERS[`${bare} MS`]
  return FLEET_OWNERS[bare] ?? FLEET_OWNERS[`${bare} ML`] ?? null
}
