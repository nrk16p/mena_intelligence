import { DEPTS, TH_MONTH, deptKey, type MonthRow, type Note, type Proposal } from "@/lib/loss-truck"

/** "2026-10" → "ต.ค. 69" */
export const monthLabel = (m: string) => `${TH_MONTH[Number(m.slice(5, 7)) - 1] ?? m} ${String(Number(m.slice(0, 4)) + 543).slice(2)}`

/** ค่ายานยนต์ of one month = parts + tires + PM + accident */
export const yanCost = (r: Pick<MonthRow, "parts" | "tires" | "pm" | "accident">) => (r.parts || 0) + (r.tires || 0) + (r.pm || 0) + (r.accident || 0)

/** The gaps (vs the normal truck) the snapshot stores per month. Negative = worse than normal. */
export const WHY_ITEMS: { key: keyof MonthRow; label: string; hint: string }[] = [
  { key: "e_days", label: "วันวิ่งงาน", hint: "วันที่รถได้วิ่งน้อยกว่าคันปกติ" },
  { key: "e_prod", label: "ปริมาณงานต่อวัน", hint: "คิวต่อวันน้อยกว่าคันปกติ" },
  { key: "e_price", label: "ราคาขาย", hint: "ราคาต่อคิวต่ำกว่าคันปกติ" },
  { key: "e_pay", label: "ค่าเที่ยวคนขับ", hint: "ค่าเที่ยวคนขับสูงกว่าคันปกติ" },
  { key: "e_fuel", label: "น้ำมัน", hint: "ค่าน้ำมันสูงกว่าคันปกติ" },
  { key: "e_yan", label: "ค่าซ่อมบำรุง", hint: "ซ่อม ยาง PM อุบัติเหตุ สูงกว่าคันปกติ" },
  { key: "e_jp", label: "จป.", hint: "ค่า จป. ต่างจากคันปกติ" },
  { key: "e_hr", label: "HR", hint: "ค่าคนต่างจากคันปกติ" },
  { key: "e_acct", label: "ค่าเสื่อม/อื่น ๆ", hint: "ค่าเสื่อม/อื่น ๆ ต่างจากคันปกติ" },
]

export const ATMS_LABEL: Record<string, string> = { A: "ทำงาน", B: "ซ่อม", "ว": "ว่าง", "อ": "อุบัติเหตุ", "-": "ไม่มีสถานะ" }
export const ATMS_CODES = ["A", "B", "ว", "อ", "-"]

/** note dept for a snapshot/proposal department name, falling back to ผู้บริหาร */
export function noteDept(d: string | null | undefined): (typeof DEPTS)[number] {
  const k = deptKey(d)
  return ((DEPTS as readonly string[]).includes(k) ? k : "ผู้บริหาร") as (typeof DEPTS)[number]
}

/** Prefill values for the note form from an agent proposal. */
export function proposalToDraft(p: Proposal) {
  return {
    dept: noteDept(p.dept),
    text: p.proposal,
    kpi: [p.kpi, p.target].filter(Boolean).join(" · "),
    src: `Agent ${p.agent}`.slice(0, 120),
  }
}

export function notesByTruck(notes: Note[]): Map<string, Note[]> {
  const m = new Map<string, Note[]>()
  for (const n of notes) { const a = m.get(n.k); if (a) a.push(n); else m.set(n.k, [n]) }
  return m
}

/** Meeting-note rows for the "all departments" summary sheet. */
export function summaryRows(notes: Note[]): (string | number | null)[][] {
  const rows: (string | number | null)[][] = [["แผนก", "เบอร์", "ทะเบียน", "ฟลีท", "EBIT เดือนล่าสุด", "ขาดทุนติดกัน (เดือน)", "มติ", "รายละเอียด", "ตัววัดผล / เป้า", "กำหนดเสร็จ", "สถานะ", "ที่มา", "ผู้บันทึก"]]
  for (const n of notes) rows.push([n.dept, n.no, n.plate, n.fleet, n.ebit, n.streak, n.decision, n.text, n.kpi, n.due, n.status, n.src, n.created_by])
  return rows
}

/** "2026-11" → "พ.ย." */
export const monthShort = (m: string) => TH_MONTH[Number(m.slice(5, 7)) - 1] ?? m
/** error band of the plant forecast, as shown on the page */
export const PLANT_ERR = 19

export const clsPanel = "rounded-2xl border border-gray-200 bg-white dark:border-white/8 dark:bg-[#0d0f18]"
export const clsMuted = "text-gray-500 dark:text-gray-400"

/** Biggest gaps vs the normal truck (negative only), worst first. */
export function topGaps(r: MonthRow, n = 3): { key: keyof MonthRow; label: string; hint: string; v: number }[] {
  return WHY_ITEMS.map((w) => ({ ...w, v: r[w.key] as number | null }))
    .filter((x): x is typeof x & { v: number } => x.v != null && x.v < 0)
    .sort((a, b) => a.v - b.v).slice(0, n)
}
