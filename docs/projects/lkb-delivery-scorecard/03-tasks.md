# 03 Task list — LKB Delivery Scorecard

สถานะ: 🔵 รอตรวจ (6/12/2026) · อิง 01 ✅ และ 02 (ผู้ใช้สั่งไปขั้น tasks 6/12)

ทำตามลำดับ phase · งานที่มี 🔒 ต้องได้อนุมัติจากผู้ใช้ก่อนลงมือ (prod / push / ข้อมูลจริง) · หน้าแรกที่ทำคือ**ตารางแบบ Excel** ([table.html](table.html)) ตามที่ผู้ใช้สั่ง 6/12 ส่วน pivot กางได้ ปฏิทินรายวัน หลุมวันทำงาน และ chart ทำทีหลัง

สถานะงาน: ⚪ ยังไม่เริ่ม · 🟡 กำลังทำ · ✅ เสร็จ (มีหลักฐาน) · ⛔ ติด

## Phase 0 — เช็กก่อนเริ่ม

| # | งาน | ที่ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 0.1 🔒 | เช็ก prod อ่านอย่างเดียว (mongo-safe): `deliverResult` มีเดือนไหนของ LB · ค่า `_branch` = `LB ลาดกระบัง` · พ.ย. ได้ 46,023 แถวเท่าไฟล์ · `mena-bi` กับ `analytics` cluster เดียวกันไหม · `pipeline_runs` ของ deliver_result รันจริงทุกคืน | prod Mongo | ✅ 6/12 | `_branch` = `LB ลาดกระบัง` (มี BPK บางปะกง · DIS DIST · SB สระบุรี ด้วย) · LB มีครบ ม.ค.–ธ.ค. 2026 (38,722–54,462 แถว/เดือน · พ.ย. 46,699 · ธ.ค. 2,454) · cluster เดียวกัน (api-ncac ใช้ `MONGODB_URI` ตัวเดียวเขียนทั้ง mena-bi และ analytics) · `pipeline_runs` success ทุกวัน 27/11–6/12 รันจริง **10:30 น. ไทย** (03:30 UTC) ใช้ ~55–120 วิ · ทุก query ≤ 70 ms |
| 0.2 | เช็กว่า ATMS สร้างไฟล์ผลการจัดส่งใหม่ระหว่างวันได้ไหม หรือดึงรายงานสดได้ (ต้องรู้ก่อนทำรายชั่วโมง) · ไฟล์ batch สร้างใหม่วันละครั้ง รอบระหว่างวันจึงต้องใช้รายงานสด · ดึงได้ไม่เกิน ~20 request/รอบ เว้น 3 วิ | ATMS | ✅ 6/12 | รายงานสด `/report/excel/index.excel/type/deliver.result` ใช้ได้ (POST `branch_id=2` ลาดกระบัง · `from_date`/`to_date` · `cancel=n`) · 1–6 ธ.ค. ใช้ 59 วิ 1 request ได้ 2,454 แถว **เท่าไฟล์ batch** ข้อมูลถึง 3/12 เหมือนกัน · ตัวเลขช้าเพราะตั๋วลงช้า ไม่ใช่เพราะไฟล์ · ทั้งเดือนน่าจะเกิน 5 นาที ต้องดึงทีละช่วง |
| 0.3 | ผู้ใช้ส่งไฟล์ budget 2026 Most ที่ใช้ + ยืนยันชื่อ fleet ที่ตรงกับ ATMS | ผู้ใช้ | ⚪ | ตาราง fleet ATMS → budget |
| 0.4 | ผู้ใช้ตอบ: กลุ่มไลน์รับแจ้งเตือนตอน job พัง · ใครดูแล job | ผู้ใช้ | ⚪ | คำตอบในแชต |

## Phase 1 — api-ncac: build ข้อมูล

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 1.1 | กติกาเป็นฟังก์ชันล้วน: สถานะ → day_type/work_frac · LDT ที่นับได้ (ปกติเท่านั้น · ชดเชย/โอนย้ายไม่นับเที่ยว/Q · โอนย้ายนับรายได้ · ราคา 0 = รอคิดราคา · Q เมื่อ 0 < น้ำหนัก ≤ 12) · แปลงวันที่/ตัวเลขชัด ๆ ด้วยเวลาไทย | `scripts/lkb_delivery/rules.py` | ✅ 6/12 | rules.py เขียนแล้ว |
| 1.2 | เทสต์ rules: ทุกรหัสสถานะ · แถวเหมา · ชดเชย/โอนย้าย · ค่าจัดส่ง 0 · Q >12 · UMO · A50 · ตั๋ววันซ่อม · ไปช่วย 1 วัน · เป้า 31 วัน = budget เดือน | `tests/test_lkb_rules.py` | ✅ 6/12 | pytest 44 ข้อผ่าน (mbs `lkb_delivery/tests`) |
| 1.3 | ทะเบียน/แพล้นท์/fleet: `plate_key` + `plant_map` + fleet ATMS → budget (ไม่มีเป้า = null) | `fleet_map.py` | ✅ 6/12 | อยู่ใน rules.py (service → fleet · PLANT_MAP · plate_key) · fleet รายวันเอาจากตั๋ว ไม่ใช้ customer ใน MySQL |
| 1.4 🔒 | โหลดเป้าจาก Excel เข้า `analytics.lkb_delivery_target` (ผู้ใช้รันเอง ไฟล์ไม่เข้า git · เพิ่ม `*.xlsx` ใน .gitignore) | `load_target.py` | ⚪ | จำนวน doc ต่อเดือน |
| 1.5 | build: daily → round → month → move · ระดับ truck/plant/fleet/team · คิดเป้าจากผลรวมรายวัน · เขียน `meta` เป็นอย่างสุดท้าย | `build_lkb_delivery.py` | ✅ 6/12 | ไฟล์ พ.ย. ในเครื่อง 18 วิ ได้ 538 คัน · รายได้รวมตรงไฟล์ ATMS ทุกบาท |
| 1.6 | ล็อกรอบ 9/17/24/2 · ครบเมื่อทุก fleet ตั๋วถึงวันสิ้นรอบ หรือพ้น 5 วัน · ราคายังไม่ขึ้นเกิน 2% ยังไม่ล็อก · เก็บค่าที่ล็อกแยกจากค่าสด · `revised_after_close` เมื่อต่าง >1% | `build_lkb_delivery.py` | ✅ 6/12 | เทสต์ล็อก complete/timeout/revised ผ่าน |
| 1.7 | ด่านก่อน build: deliver_result คืนนี้ไม่ success หรือข้อมูลเก่าเกิน 26 ชม. → ไม่ทับของเดิม ขึ้นป้ายบน meta | `build_lkb_delivery.py` | ✅ 6/12 | ด่าน 26 ชม. จาก pipeline_runs |
| 1.8 | กระทบยอด ก.ย./ต.ค. 2026: Q/รายได้รถบริษัทต่างจาก GPM ≤5% | สคริปต์ scratch | ⚪ | ตาราง % ต่าง |
| 1.9 | ตั้ง job ใน mena-backend-services (ตารางเวลาย้ายมาจาก api-ncac แล้ว เวลาไทย): build ต่อจาก deliver_result 03:00 สำเร็จ · รอบสดทุก 2 ชม. 08:40–18:40 ตามผล 0.2 · resource `atms` | `services/jobs/jobs/ncac.ts` | 🟡 | job `lkb_delivery` 03:40 ใส่แล้วแต่อยู่ใน HELD (รอโหลดเป้า) · รอบสดทุก 2 ชม. รอผลเทียบ 15:00 |

## Phase 2 — mena-intelligence: API

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 2.1 | types · ชื่อคอลัมน์ (Target / Actual / % Target / Key Drivers) · อ่าน Mongo + สิทธิ์ + โหมด dev file (`LKB_DEV_NOAUTH`, `LKB_DEV_FILE` ใช้ไม่ได้บน production) | `lib/lkb-delivery/{types,labels,server}.ts` | ✅ 6/12 | typecheck + lint ผ่าน |
| 2.2 | `rounds` · `scorecard` (คืนทุกชั้น Fleet › แพล้นท์ › คัน ในครั้งเดียว + last7) · `export` xlsx หน้าตาเดียวกับตาราง Excel | `app/api/lkb-delivery/...` | 🟡 | `/api/lkb-delivery` (scorecard) ✅ · Excel ทำฝั่งหน้าเว็บจากแถวเดียวกัน · rounds รวมใน scorecard |
| 2.3 | `truck/[plate]` · `truck/[plate]/year` · `daygrid` · `gpm` (เฉพาะกลุ่ม `budget`) | `app/api/lkb-delivery/...` | ⚪ | เหมือน 2.2 |
| 2.4 | สิทธิ์ `lkb-delivery` / `budget` ฝั่ง server · เพิ่ม `lkb-delivery` ใน rewrite exclusion ของ next.config.ts · `maxTimeMS` 10 วิ | `next.config.ts` · route ทุกตัว | ✅ 6/12 | rewrite exclusion + กลุ่ม `lkb_delivery` · ตัวช่วย maxTimeMS 10 วิ |
| 2.5 | เทสต์: staff เรียก `/gpm` ได้ 403 · scorecard/export ไม่มีคีย์ gpm/ebit/profit (allowlist) | tests | ✅ 6/12 | vitest ผ่าน (allowlist · สิทธิ์) |

## Phase 3 — mena-intelligence: หน้าจอ

| # | งาน | ไฟล์ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 3.1 | **ตารางแบบ Excel** เป็นหน้าแรก: เรียง Fleet › แพล้นท์ › คัน มีแถวรวมแพล้นท์/fleet/โม่ใหญ่/โม่เล็ก · คอลัมน์ตาม [table.html](table.html) · เลือกเดือน/รอบ/บริษัท-ร่วม · ค้นเลขรถ/ทะเบียน · ปุ่ม Excel | `app/lkb-delivery/{layout,page}.tsx` | ✅ 6/12 | preview ในเครื่องด้วยไฟล์ พ.ย. |
| 3.2 | เมนู **จัดส่ง** › "ผลงานจัดส่งลาดกระบัง" + redirect ไม่มีสิทธิ์ | `lib/nav.ts` · `layout.tsx` | ✅ 6/12 | เมนู จัดส่ง › KPI ผลงานจัดส่งลาดกระบัง · layout เช็กกลุ่ม |
| 3.3 | หน้ารายคัน (revenue-first): หัว Target · Actual · % Target ตามด้วย Key Drivers + สาเหตุหลัก · ตารางรายวัน · แท็บทั้งปี | `app/lkb-delivery/truck/[plate]/page.tsx` | ⚪ | ภาพ preview |
| 3.4 | หลัง 3.1 ผ่าน: pivot กางได้ · รายวัน คัน × วัน · หลุมวันทำงาน · chart (ไม่ใช้ bar) ตาม 02 §8b–8e | `app/lkb-delivery/...` | ⚪ | ผู้ใช้ OK ทีละหน้า |
| 3.5 | ทุกหน้า: ป้าย "ข้อมูลถึง / อัปเดตล่าสุด" · ข้อมูลเก่าเกิน 2 ชม. ขึ้นเทา · รอบยังไม่ครบไม่ขึ้น 0% | ทุกหน้า | ⚪ | ภาพแต่ละสถานะ |

## Phase 4 — ขึ้นจริง

| # | งาน | ที่ | สถานะ | หลักฐานที่ต้องมี |
|---|---|---|---|---|
| 4.1 | preview ในเครื่องด้วย dev file · ส่งภาพให้ผู้ใช้ดูก่อน | เครื่อง | ⚪ | ภาพ + OK จากผู้ใช้ |
| 4.2 🔒 | push api-ncac แล้วรัน build เดือน พ.ย./ธ.ค. บน prod | api-ncac | ⚪ | `pipeline_runs` success + จำนวน doc |
| 4.3 🔒 | backfill ม.ค.–ต.ค. 2026: `deliverResult` มีครบแล้ว (0.1) ไม่ต้องดึง ATMS เพิ่ม รันแค่ build ทีละเดือน | prod | ⚪ | จำนวน doc ต่อเดือน |
| 4.4 🔒 | push mena-intelligence ขึ้น main · ดู deploy · เปิดหน้าจริงอ่านอย่างเดียว | Vercel | ⚪ | สถานะ Ready + ภาพหน้าจริง |
| 4.5 | เช็กเกณฑ์รับงานใน 01 ครบทุกข้อ แล้วแจ้งทีม | — | ⚪ | ตารางเกณฑ์ ✅ |

## ยังไม่อยู่ในรอบนี้

- แจ้งเตือนไลน์รายวัน (รอคำตอบ 0.4)
- เทียบ GPM ในหน้า staff (ห้าม · มีเฉพาะผู้จัดการ)
- แก้ pipeline `deliver_result` เดิมที่ใช้ร่วมกับงานอื่น (กันฝั่ง build อย่างเดียว)

## บันทึกการเปลี่ยนแปลง

- 6/12/2026 ร่าง task list จาก 02 · ผู้ใช้สั่ง: ทำตารางแบบ Excel ก่อน (3.1) ที่เหลือทำทีหลัง · ไม่ใช้ bar chart
- 6/12/2026 0.1 เช็ก prod เสร็จ: ชื่อสาขา `LB ลาดกระบัง` · มีข้อมูลครบทั้งปี 2026 · deliver_result รันจริง 10:30 น. ไทย ไม่ใช่ 03:30 (เวลาใน scheduler เป็น UTC) · พ.ย. ใน Mongo 46,699 แถว มากกว่าไฟล์ที่ดาวน์โหลดไว้ 676 แถว เพราะ ATMS เพิ่มแถวหลังวันที่ดาวน์โหลด
- 6/12/2026 ย้าย deliver_result เป็น 03:00 ใน mena-backend-services (commit รอ push) · รอบสดทุก 2 ชม. 08:40–18:40
- 6/12/2026 0.2 ทดลองรายงานสด: ได้ข้อมูลเท่าไฟล์ batch (ถึง 3/12) · รอบทุก 2 ชม. จะได้แค่ตั๋วที่ลงเพิ่มระหว่างวัน · ยังไม่ทำ job จนกว่าจะเทียบยอดช่วงบ่ายกับตอนเช้า
- 6/12/2026 ทำ Phase 1–3.2 ขึ้น intel: build ใน mbs (job ปิดไว้) · API + หน้าตาราง Excel `/lkb-delivery` · preview ด้วยไฟล์ พ.ย. (สถานะในไฟล์ทดสอบเป็นยอดรวมรายเดือน แพล้นท์มาจากตั๋ว) · ยังเหลือ 1.4 โหลดเป้า (ผู้ใช้รัน) 1.8 กระทบยอด 2.3 3.3–3.5
