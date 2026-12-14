// Full name of each ATMS truck day code (user 14/12/69: "แต่ละสถานะ ชื่อเต็มคืออะไร"). Same wording as TRUCK_CODES in
// mena-backend-services services/tms/modules/mena-plan/status-codes.ts, which follows the legend of ATMS's own report.
const NAME: Record<string, string> = {
  A: "ทำงานปกติ", A75: "ทำงาน 6 ชม.", A50: "ทำงาน 4 ชม.", A25: "ทำงาน 2 ชม.", AX: "ระหว่างเดินทาง",
  "Aท": "รถสำรองทำงานแทน", "Aอ": "รถโอน", "Aอส": "รถโอนสาย", "Aซ": "ขับแทนเพราะรถตัวเองซ่อม", BAQ: "รถซ่อมมีคิว",
  X: "ตกคิว/ไม่ได้งาน", "วA": "รถว่างรอดำเนินการ", "วฝ": "ว่างฝึกงาน", "ส": "รถสแปร์", S: "รหัสสำรอง ไม่ใช่รถจริง",
  B: "รถซ่อมไม่มีพจส.ประจำ", BA: "รถซ่อมมีพจส.ประจำ", PM: "เช็คระยะตามรอบ", BY: "รถเบรกแย๊กโม่", "อ": "รถจอด (อุบัติเหตุ)",
  "วซ": "รถว่างรอซ่อม", "วภ": "รถว่างรอต่อภาษี", "วล": "พจส.ประจำลาปกติ", "วก": "พจส.ประจำลากิจฉุกเฉิน", "วป": "พจส.ประจำลาป่วยฉุกเฉิน",
  "วส": "พจส.อบรม ต่อบัตร สอบ", "วพ": "พจส.ถูกพักงาน", "วข": "พจส.ขาดงาน",
  "วร": "รถว่างรอสรรหา", "วรฝ": "รถว่างรอ พจส.ฝึกงาน", "ว": "รถว่างรอสรรหา (รหัสเก่า)",
}
/** null = a code that is not in the table (a typing slip such as ABQ) */
export const statusName = (code: string | null | undefined): string | null => NAME[(code ?? "").trim()] ?? null
