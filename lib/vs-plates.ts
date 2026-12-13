// รายการเอกสารของ VS → รายทะเบียน: the same four money columns as the document tabs, summed per truck.
// Each column's total over all plates equals the matching tab's total (same lines, only grouped).
export type PlateRow = { plate: string; no: string; fleet: string; wd: number; dd: number; pr: number; pend: number; used: number; docs: number }

type In = { plate: string; fleet?: string; amount: number; doc: string }
const norm = (p: string) => (p ?? "").replace(/\s/gu, "") || "ไม่ระบุทะเบียน"

/** `used` = WD + DD + PR อนุมัติ (what comes off the budget); PR รออนุมัติ stays beside it. Biggest `used` first. */
/** `truckNos`: เบอร์รถ per plate without spaces (snapshot truck_nos); a plate not in it shows no number. */
export function plateRows(lines: { wd: In[]; dd: In[]; pr: In[]; pend: In[] }, truckNos: Record<string, string> = {}): PlateRow[] {
  const rows = new Map<string, PlateRow & { seen: Set<string> }>()
  for (const k of ["wd", "dd", "pr", "pend"] as const) {
    for (const x of lines[k]) {
      const plate = norm(x.plate)
      let r = rows.get(plate)
      if (!r) rows.set(plate, (r = { plate, no: truckNos[plate] ?? "", fleet: "", wd: 0, dd: 0, pr: 0, pend: 0, used: 0, docs: 0, seen: new Set() }))
      r[k] += x.amount
      if (!r.fleet && x.fleet) r.fleet = x.fleet
      r.seen.add(`${k}|${x.doc}`)
    }
  }
  return [...rows.values()]
    .map(({ seen, ...r }) => ({ ...r, used: r.wd + r.dd + r.pr, docs: seen.size }))
    .sort((a, b) => b.used - a.used || b.pend - a.pend || a.plate.localeCompare(b.plate))
}
