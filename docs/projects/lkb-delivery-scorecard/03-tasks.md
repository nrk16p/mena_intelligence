# 03 Task list — LKB Delivery Scorecard

สถานะ: 🔵 รอตรวจ (6/12/2026) · อิง 01 ✅ และ 02 (ผู้ใช้สั่งไปขั้น tasks 6/12)

ทำตามลำดับ phase · งานที่มี 🔒 ต้องได้อนุมัติจากผู้ใช้ก่อนลงมือ (prod / push / ข้อมูลจริง) · หน้าแรกที่ทำคือ**ตารางแบบ Excel** ([table.html](table.html)) ตามที่ผู้ใช้สั่ง 6/12 ส่วน pivot กางได้ ปฏิทินรายวัน หลุมวันทำงาน และ chart ทำทีหลัง

สถานะงาน: ⚪ ยังไม่เริ่ม · 🟡 กำลังทำ · ✅ เสร็จ (มีหลักฐาน) · ⛔ ติด

## Phase 0 — เช็กก่อนเริ่ม

| # | งาน | ที่ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 0.1 🔒 | เช็ก prod อ่านอย่างเดียว (mongo-safe): `deliverResult` มีเดือนไหนของ LB · ค่า `_branch` = `LB ลาดกระบัง` · พ.ย. ได้ 46,023 แถวเท่าไฟล์ · `mena-bi` กับ `analytics` cluster เดียวกันไหม · `pipeline_runs` ของ deliver_result รันจริงทุกคืน | prod Mongo | ⚪ | ผล query + เวลา |
| 0.2 | เช็กว่า ATMS สร้างไฟล์ผลการจัดส่งใหม่ระหว่างวันได้ไหม หรือดึงรายงานสดได้ (ต้องรู้ก่อนทำรายชั่วโมง) · ดึงได้ไม่เกิน ~20 request/รอบ เว้น 3 วิ | ATMS | ⚪ | ผลทดลอง 1 ครั้ง |
| 0.3 | ผู้ใช้ส่งไฟล์ budget 2026 Most ที่ใช้ + ยืนยันชื่อ fleet ที่ตรงกับ ATMS | ผู้ใช้ | ⚪ | ตาราง fleet ATMS → budget |
| 0.4 | ผู้ใช้ตอบ: กลุ่มไลน์รับแจ้งเตือนตอน job พัง · ใครดูแล job | ผู้ใช้ | ⚪ | คำตอบในแชต |

## Phase 1 — api-ncac: build ข้อมูล

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 1.1 | กติกาเป็นฟังก์ชันล้วน: สถานะ → day_type/work_frac · LDT ที่นับได้ (ปกติเท่านั้น · ชดเชย/โอนย้ายไม่นับเที่ยว/Q · โอนย้ายนับรายได้ · ราคา 0 = รอคิดราคา · Q เมื่อ 0 < น้ำหนัก ≤ 12) · แปลงวันที่/ตัวเลขชัด ๆ ด้วยเวลาไทย | `scripts/lkb_delivery/rules.py` | ⚪ | เทสต์ 1.2 ผ่าน |
| 1.2 | เทสต์ rules: ทุกรหัสสถานะ · แถวเหมา · ชดเชย/โอนย้าย · ค่าจัดส่ง 0 · Q >12 · UMO · A50 · ตั๋ววันซ่อม · ไปช่วย 1 วัน · เป้า 31 วัน = budget เดือน | `tests/test_lkb_rules.py` | ⚪ | pytest ผ่านทั้งหมด |
| 1.3 | ทะเบียน/แพล้นท์/fleet: `plate_key` + `plant_map` + fleet ATMS → budget (ไม่มีเป้า = null) | `fleet_map.py` | ⚪ | เทสต์ + รายชื่อที่ map ไม่ได้ |
| 1.4 🔒 | โหลดเป้าจาก Excel เข้า `analytics.lkb_delivery_target` (ผู้ใช้รันเอง ไฟล์ไม่เข้า git · เพิ่ม `*.xlsx` ใน .gitignore) | `load_target.py` | ⚪ | จำนวน doc ต่อเดือน |
| 1.5 | build: daily → round → month → move · ระดับ truck/plant/fleet/team · คิดเป้าจากผลรวมรายวัน · เขียน `meta` เป็นอย่างสุดท้าย | `build_lkb_delivery.py` | ⚪ | รันกับไฟล์ พ.ย. ในเครื่องได้ JSON |
| 1.6 | ล็อกรอบ 9/17/24/2 · ครบเมื่อทุก fleet ตั๋วถึงวันสิ้นรอบ หรือพ้น 5 วัน · ราคายังไม่ขึ้นเกิน 2% ยังไม่ล็อก · เก็บค่าที่ล็อกแยกจากค่าสด · `revised_after_close` เมื่อต่าง >1% | `build_lkb_delivery.py` | ⚪ | เทสต์ล็อกทั้ง 3 ทาง |
| 1.7 | ด่านก่อน build: deliver_result คืนนี้ไม่ success หรือข้อมูลเก่าเกิน 26 ชม. → ไม่ทับของเดิม ขึ้นป้ายบน meta | `build_lkb_delivery.py` | ⚪ | เทสต์กรณีข้อมูลเก่า |
| 1.8 | กระทบยอด ก.ย./ต.ค. 2026: Q/รายได้รถบริษัทต่างจาก GPM ≤5% | สคริปต์ scratch | ⚪ | ตาราง % ต่าง |
| 1.9 | ลงทะเบียน pipeline + ตั้งเวลา (scheduler เป็น UTC): คืนละครั้งต่อจาก deliver_result สำเร็จ · รายชั่วโมง :15 (06:15–22:15) ตามผล 0.2 | `routes/pipeline/pipeline_routes.py` · `main.py` | ⚪ | `POST /pipeline/run/lkb_delivery` dry-run ผ่าน |

## Phase 2 — mena-intelligence: API

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 2.1 | types · ชื่อคอลัมน์ (Target / Actual / % Target / Key Drivers) · อ่าน Mongo + สิทธิ์ + โหมด dev file (`LKB_DEV_NOAUTH`, `LKB_DEV_FILE` ใช้ไม่ได้บน production) | `lib/lkb-delivery/{types,labels,server}.ts` | ⚪ | typecheck ผ่าน |
| 2.2 | `rounds` · `scorecard` (คืนทุกชั้น Fleet › แพล้นท์ › คัน ในครั้งเดียว + last7) · `export` xlsx หน้าตาเดียวกับตาราง Excel | `app/api/lkb-delivery/...` | ⚪ | เรียกด้วย dev file ได้ตัวเลขตรง JSON |
| 2.3 | `truck/[plate]` · `truck/[plate]/year` · `daygrid` · `gpm` (เฉพาะกลุ่ม `budget`) | `app/api/lkb-delivery/...` | ⚪ | เหมือน 2.2 |
| 2.4 | สิทธิ์ `lkb-delivery` / `budget` ฝั่ง server · เพิ่ม `lkb-delivery` ใน rewrite exclusion ของ next.config.ts · `maxTimeMS` 10 วิ | `next.config.ts` · route ทุกตัว | ⚪ | เทสต์ 2.5 |
| 2.5 | เทสต์: staff เรียก `/gpm` ได้ 403 · scorecard/export ไม่มีคีย์ gpm/ebit/profit (allowlist) | tests | ⚪ | เทสต์ผ่าน |

## Phase 3 — mena-intelligence: หน้าจอ

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 3.1 | **ตารางแบบ Excel** เป็นหน้าแรก: เรียง Fleet › แพล้นท์ › คัน มีแถวรวมแพล้นท์/fleet/โม่ใหญ่/โม่เล็ก · คอลัมน์ตาม [table.html](table.html) · เลือกเดือน/รอบ/บริษัท-ร่วม · ค้นเลขรถ/ทะเบียน · ปุ่ม Excel | `app/lkb-delivery/{layout,page}.tsx` | ⚪ | ภาพจาก preview ในเครื่อง |
| 3.2 | เมนู **จัดส่ง** › "ผลงานจัดส่งลาดกระบัง" + redirect ไม่มีสิทธิ์ | `lib/nav.ts` · `layout.tsx` | ⚪ | staff เห็น · คนอื่นไม่เห็น |
| 3.3 | หน้ารายคัน (revenue-first): หัว Target · Actual · % Target ตามด้วย Key Drivers + สาเหตุหลัก · ตารางรายวัน · แท็บทั้งปี | `app/lkb-delivery/truck/[plate]/page.tsx` | ⚪ | ภาพ preview |
| 3.4 | หลัง 3.1 ผ่าน: pivot กางได้ · รายวัน คัน × วัน · หลุมวันทำงาน · chart (ไม่ใช้ bar) ตาม 02 §8b–8e | `app/lkb-delivery/...` | ⚪ | ผู้ใช้ OK ทีละหน้า |
| 3.5 | ทุกหน้า: ป้าย "ข้อมูลถึง / อัปเดตล่าสุด" · ข้อมูลเก่าเกิน 2 ชม. ขึ้นเทา · รอบยังไม่ครบไม่ขึ้น 0% | ทุกหน้า | ⚪ | ภาพแต่ละสถานะ |

## Phase 4 — ขึ้นจริง

| # | งาน | ที่ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 4.1 | preview ในเครื่องด้วย dev file · ส่งภาพให้ผู้ใช้ดูก่อน | เครื่อง | ⚪ | ภาพ + OK จากผู้ใช้ |
| 4.2 🔒 | push api-ncac แล้วรัน build เดือน พ.ย./ธ.ค. บน prod | api-ncac | ⚪ | `pipeline_runs` success + จำนวน doc |
| 4.3 🔒 | backfill ม.ค.–ต.ค. 2026 (`deliver_result --full` ถ้าเดือนเก่าไม่มี) ทีละเดือน | prod | ⚪ | จำนวน doc ต่อเดือน |
| 4.4 🔒 | push mena-intelligence ขึ้น main · ดู deploy · เปิดหน้าจริงอ่านอย่างเดียว | Vercel | ⚪ | สถานะ Ready + ภาพหน้าจริง |
| 4.5 | เช็กเกณฑ์รับงานใน 01 ครบทุกข้อ แล้วแจ้งทีม | — | ⚪ | ตารางเกณฑ์ ✅ |

## ยังไม่อยู่ในรอบนี้

- แจ้งเตือนไลน์รายวัน (รอคำตอบ 0.4)
- เทียบ GPM ในหน้า staff (ห้าม · มีเฉพาะผู้จัดการ)
- แก้ pipeline `deliver_result` เดิมที่ใช้ร่วมกับงานอื่น (กันฝั่ง build อย่างเดียว)

## บันทึกการเปลี่ยนแปลง

- 6/12/2026 ร่าง task list จาก 02 · ผู้ใช้สั่ง: ทำตารางแบบ Excel ก่อน (3.1) ที่เหลือทำทีหลัง · ไม่ใช้ bar chart
