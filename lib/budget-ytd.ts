// สะสมทั้งปี (user 10/12/69): January up to the picked month, from the monthly snapshots the job writes.
// Budget and WD add up over every month. Open money (DD, approved PR, carry, pending PR) is taken from the picked
// month only: an earlier month's open money already sits in a later month as WD, DD or carry, so adding it again
// would count it twice. When the picked month is closed that open money moves to `out`, as closeOut() does.

export type YtdIn = { group: string; category: string; budget: number; wd: number; dd_open: number; pr_open: number; pr_pending: number; pr_carry?: number }
export type YtdRow = Required<YtdIn> & { out: number }
export type Ytd = { from: string; to: string; months: string[]; missing: string[]; rows: YtdRow[] }

export function ytdRows(docs: { month: string; rows?: YtdIn[] }[], upTo: string, closed: (month: string) => boolean): Ytd {
  const year = upTo.slice(0, 4)
  const from = `${year}-01`
  const mine = docs.filter((d) => d.month >= from && d.month <= upTo).sort((a, b) => a.month.localeCompare(b.month))
  const have = new Set(mine.map((d) => d.month))
  const want = Array.from({ length: Number(upTo.slice(5, 7)) }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`)
  const acc = new Map<string, YtdRow>()
  for (const d of mine) {
    for (const r of d.rows ?? []) {
      const k = `${r.group}\u0000${r.category}`
      const a = acc.get(k) ?? { group: r.group, category: r.category, budget: 0, wd: 0, dd_open: 0, pr_open: 0, pr_pending: 0, pr_carry: 0, out: 0 }
      a.budget += r.budget
      a.wd += r.wd
      if (d.month === upTo) {
        const open = r.dd_open + r.pr_open + (r.pr_carry ?? 0)
        if (closed(upTo)) a.out = open
        else { a.dd_open = r.dd_open; a.pr_open = r.pr_open; a.pr_carry = r.pr_carry ?? 0; a.pr_pending = r.pr_pending }
      }
      acc.set(k, a)
    }
  }
  return { from, to: upTo, months: [...have], missing: want.filter((m) => !have.has(m)), rows: [...acc.values()] }
}
