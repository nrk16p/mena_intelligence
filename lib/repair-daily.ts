export interface GarageOutStatus {
  waiting_assessment: number
  waiting_approval: number
  waiting_parts: number
  in_progress: number
  completed: number
}

export interface GarageStatus {
  waiting_queue: number
  in_repair: number
  waiting_parts: number
  waiting_qc: number
  on_hold: number
}

export interface NextDayPlan {
  target_complete: number
  urgent_close: number
  urgent_parts: number
  team_reallocation: number
  support_needed: string
}

export interface VSRecord {
  date: string
  opening_backlog: number
  new_repairs: number
  completed_today: number
  closing_backlog: number
  backlog_change: number
  completed_in: number
  completed_out: number
  garage_in_count: number
  garage_out_count: number
  garage_out_status: GarageOutStatus
  vs_followup_count: number
  notes: string
  created_at?: Date
  updated_at?: Date
}

export interface GarageRecord {
  date: string
  opening_backlog: number
  received_today: number
  completed_today: number
  closing_backlog: number
  backlog_change: number
  status: GarageStatus
  overdue_count: number
  next_day: NextDayPlan
  created_at?: Date
  updated_at?: Date
}

export interface DailyTemplate {
  type: "vs" | "garage"
  template_text: string
  updated_at?: Date
}

export function toThaiDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-")
  return `${parseInt(d)}/${parseInt(m)}/${parseInt(y) + 543}`
}

/** "2026-06-05" → "5/6" (chart axis label) */
export function toThaiDayMonth(dateStr: string): string {
  const [, m, d] = dateStr.split("-")
  return `${parseInt(d)}/${parseInt(m)}`
}

const THAI_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

/** (2026, 12) → "ธ.ค. 2569" */
export function toThaiMonthLabel(year: number, month: number): string {
  return `${THAI_MONTHS_SHORT[month - 1]} ${year + 543}`
}

/** whole, non-negative car count from an input value */
export function toCount(v: unknown): number {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? n : 0
}

// missing field → "0" (old or partial records), anything else as saved
function num(v: unknown): string {
  if (v == null || v === "" || (typeof v === "number" && !Number.isFinite(v))) return "0"
  return String(v)
}

export function todayISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" })
}

export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "")
}

export function vsToTemplateVars(r: VSRecord): Record<string, string> {
  const change = Number.isFinite(Number(r.backlog_change)) ? Number(r.backlog_change) : 0
  const out = r.garage_out_status ?? ({} as Partial<GarageOutStatus>)
  return {
    date_thai: toThaiDate(r.date),
    opening_backlog: num(r.opening_backlog),
    new_repairs: num(r.new_repairs),
    completed_today: num(r.completed_today),
    closing_backlog: num(r.closing_backlog),
    backlog_change: change >= 0 ? `+${change}` : String(change),
    backlog_change_abs: String(Math.abs(change)),
    backlog_change_word: change > 0 ? "เพิ่ม" : change < 0 ? "ลด" : "คงที่",
    completed_in: num(r.completed_in),
    completed_out: num(r.completed_out),
    garage_in_count: num(r.garage_in_count),
    garage_out_count: num(r.garage_out_count),
    waiting_assessment: num(out.waiting_assessment),
    waiting_approval: num(out.waiting_approval),
    waiting_parts: num(out.waiting_parts),
    in_progress: num(out.in_progress),
    out_completed: num(out.completed),
    vs_followup_count: num(r.vs_followup_count),
    notes: r.notes ?? "",
  }
}

export function garageToTemplateVars(r: GarageRecord): Record<string, string> {
  const change = Number.isFinite(Number(r.backlog_change)) ? Number(r.backlog_change) : 0
  const st = r.status ?? ({} as Partial<GarageStatus>)
  const nd = r.next_day ?? ({} as Partial<NextDayPlan>)
  return {
    date_thai: toThaiDate(r.date),
    opening_backlog: num(r.opening_backlog),
    received_today: num(r.received_today),
    completed_today: num(r.completed_today),
    closing_backlog: num(r.closing_backlog),
    backlog_change: change >= 0 ? `+${change}` : String(change),
    waiting_queue: num(st.waiting_queue),
    in_repair: num(st.in_repair),
    waiting_parts: num(st.waiting_parts),
    waiting_qc: num(st.waiting_qc),
    on_hold: num(st.on_hold),
    overdue_count: num(r.overdue_count),
    target_complete: num(nd.target_complete),
    urgent_close: num(nd.urgent_close),
    urgent_parts: num(nd.urgent_parts),
    team_reallocation: num(nd.team_reallocation),
    support_needed: nd.support_needed || "………………………………………",
  }
}

/** Variable names each template can use (shown on the settings page). */
export const VS_TEMPLATE_VARS: { key: string; label: string }[] = [
  { key: "date_thai", label: "วันที่" },
  { key: "opening_backlog", label: "คงค้างต้นวัน" },
  { key: "new_repairs", label: "รับแจ้งใหม่" },
  { key: "completed_today", label: "ซ่อมเสร็จ" },
  { key: "closing_backlog", label: "คงค้างสิ้นวัน" },
  { key: "backlog_change", label: "เพิ่ม/ลด (+/-)" },
  { key: "backlog_change_word", label: "คำว่า เพิ่ม/ลด/คงที่" },
  { key: "backlog_change_abs", label: "จำนวนที่เพิ่ม/ลด" },
  { key: "completed_in", label: "อู่ในเสร็จ" },
  { key: "completed_out", label: "อู่นอกเสร็จ" },
  { key: "garage_in_count", label: "คงค้างอู่ใน" },
  { key: "garage_out_count", label: "คงค้างอู่นอก" },
  { key: "waiting_assessment", label: "รอประเมิน" },
  { key: "waiting_approval", label: "รออนุมัติซ่อม" },
  { key: "waiting_parts", label: "รออะไหล่" },
  { key: "in_progress", label: "อยู่ระหว่างซ่อม" },
  { key: "out_completed", label: "สถานะอู่นอก: เสร็จ" },
  { key: "vs_followup_count", label: "ต้องเร่งติดตาม" },
  { key: "notes", label: "หมายเหตุ" },
]

export const GARAGE_TEMPLATE_VARS: { key: string; label: string }[] = [
  { key: "date_thai", label: "วันที่" },
  { key: "opening_backlog", label: "คงค้างต้นวัน" },
  { key: "received_today", label: "รับเข้าวันนี้" },
  { key: "completed_today", label: "ซ่อมเสร็จ" },
  { key: "closing_backlog", label: "คงค้างสิ้นวัน" },
  { key: "backlog_change", label: "เพิ่ม/ลด (+/-)" },
  { key: "waiting_queue", label: "รอขึ้นซ่อม" },
  { key: "in_repair", label: "กำลังซ่อม" },
  { key: "waiting_parts", label: "รออะไหล่" },
  { key: "waiting_qc", label: "รอ QC / ส่งมอบ" },
  { key: "on_hold", label: "ชะลอซ่อม" },
  { key: "overdue_count", label: "เกินกำหนด" },
  { key: "target_complete", label: "เป้าซ่อมเสร็จ" },
  { key: "urgent_close", label: "ต้องเร่งปิด" },
  { key: "urgent_parts", label: "ต้องเร่งอะไหล่" },
  { key: "team_reallocation", label: "ต้องโยกทีม" },
  { key: "support_needed", label: "ขอ Support" },
]

/**
 * The first default VS template always said "Backlog ลด" even when the backlog
 * went up. Templates saved from that default keep the old line, so swap it for
 * the word variable when the template is loaded.
 */
export function upgradeVsTemplate(template: string): string {
  return template.replace("Backlog ลด : {{backlog_change_abs}}", "Backlog {{backlog_change_word}} : {{backlog_change_abs}}")
}

export const DEFAULT_VS_TEMPLATE = `📌 รายงานสรุปการแจ้งซ่อมทั้งหมด โดย VS
ประจำวันที่ {{date_thai}}

🔷 สรุปภาพรวมงานแจ้งซ่อม

🚗 คงค้างต้นวัน : {{opening_backlog}}  คัน
📥 รับแจ้งซ่อมใหม่วันนี้ : {{new_repairs}} คัน
✅ ซ่อมเสร็จส่งมอบวันนี้ : {{completed_today}} คัน
📌 คงค้างสิ้นวันรวม: {{closing_backlog}} คัน

📊 Backlog {{backlog_change_word}} : {{backlog_change_abs}} คัน
สาเหตุภาพรวม : อู่ในเสร็จ {{completed_in}} คัน อู่นอกเสร็จ {{completed_out}} คัน

🔧 แยกคงค้างสิ้นวัน

🏭 อู่ใน : {{garage_in_count}} คัน
↗️ อู่นอก : {{garage_out_count}} คัน
รวมคงค้างสิ้นวัน : {{closing_backlog}} คัน


↗️ สถานะอู่นอก

* รอประเมิน : {{waiting_assessment}} คัน
* รออนุมัติซ่อม : {{waiting_approval}} คัน
* รออะไหล่ : {{waiting_parts}} คัน
* อยู่ระหว่างซ่อม : {{in_progress}} คัน
* เสร็จ : {{out_completed}} คัน

🎯 แผนติดตามของ VS วันถัดไป

* งานอู่นอกที่ต้องเร่งติดตามซ่อมในวันถัดไป : {{vs_followup_count}} คัน

📌 ตรวจยอด
คงค้างต้นวัน + รับแจ้งใหม่ - ซ่อมเสร็จ = คงค้างสิ้นวันรวม
คงค้างอู่ใน + คงค้างอู่นอก = คงค้างสิ้นวันรวม`

export const DEFAULT_GARAGE_TEMPLATE = `ประจำวันที่ {{date_thai}}

🔷 สรุปงานอู่ใน

🏭 คงค้างอู่ในต้นวัน: {{opening_backlog}} คัน
📥 รับเข้าอู่ในวันนี้: {{received_today}} คัน
✅ ซ่อมเสร็จส่งมอบวันนี้: {{completed_today}} คัน
📌 คงค้างอู่ในสิ้นวัน: {{closing_backlog}} คัน

📊 งานอู่ในเพิ่ม/ลด: {{backlog_change}} คัน
สาเหตุภาพรวม: ………………………………………

🔧 สถานะรถคงค้างอู่ใน

* รอขึ้นซ่อม: {{waiting_queue}} คัน
* กำลังซ่อม: {{in_repair}} คัน
* รออะไหล่: {{waiting_parts}} คัน
* รอ QC / รอส่งมอบ: {{waiting_qc}} คัน
* ชะลอซ่อม: {{on_hold}} คัน

⏰ งานเกินกำหนดอู่ใน: {{overdue_count}} คัน

🎯 แผนอู่ในวันถัดไป

* เป้าซ่อมเสร็จส่งมอบ: {{target_complete}} คัน
* งานที่ต้องเร่งปิด: {{urgent_close}} คัน
* งานที่ต้องเร่งอะไหล่: {{urgent_parts}} คัน
* งานที่ต้องจัดช่าง/โยกทีมเพิ่ม: {{team_reallocation}} คัน
* เรื่องที่ต้องขอ Support: {{support_needed}}

📌 ตรวจยอด
รอขึ้นซ่อม + กำลังซ่อม + รออะไหล่ + รอ QC/รอส่งมอบ + ชะลอซ่อม = คงค้างอู่ในสิ้นวัน`
