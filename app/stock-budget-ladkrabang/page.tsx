"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import * as XLSX from "xlsx"
import { saveAs } from "file-saver"
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Loader2, RefreshCw } from "lucide-react"

// ================================
// CONFIG
// ================================
const YEAR = 2026
const WAREHOUSE = "ลาดกระบัง"
const PAGE_SIZE = 10
const NO_PRODUCT_GROUP = "ไม่ระบุกลุ่มสินค้า"

// ✅ เป้าประหยัด 9%
// Target Cost = Budget * 91%
// Target Saving = Budget * 9%
const TARGET_SAVING_RATE = 0.09
const TARGET_COST_RATE = 1 - TARGET_SAVING_RATE
const TARGET_PERCENT_LABEL = `${TARGET_SAVING_RATE * 100}%`

type ActualRow = {
  คลังสินค้า?: string
  จุดประสงค์ในการเบิก?: string
  กลุ่มสินค้า?: string
  month_year?: string
  ประเภทยานพาหนะ?: string
  ประเภทรถร่วม?: string
  total_cost?: number
}

type StockRawRow = {
  วันที่?: string
  WD?: string
  คลังสินค้า?: string
  จุดประสงค์ในการเบิก?: string
  รหัสสินค้า?: string
  ชื่อสินค้า?: string
  กลุ่มสินค้า?: string
  เลขรถ?: string
  ทะเบียน?: string
  ราคาทุน?: number
  sum_receive?: number
  sum_issue?: number
  actual_issue?: number
  total_cost?: number
  year?: number
  month?: number
  month_year?: string
  ประเภทรถร่วม?: string
  ประเภทยานพาหนะ?: string
  สาขา?: string
  ฟลีท?: string
}

type BudgetRow = {
  id: string
  คลังสินค้า: string
  จุดประสงค์การเบิก: string
  AccName: string
  ประเภทรถร่วม: string
  ประเภทยานพาหนะ: string
  monthlyBudget: number[]
}

type ControlStatus = "excellent" | "within_budget" | "over_budget"

// สถานะที่แสดงบนจอ: เพิ่ม "ยังไม่มีข้อมูล" (เดือนที่ยังไม่มียอดเบิกจริง) และ
// "ยังไม่จบเดือน" (เดือนปัจจุบัน ยอดยังเพิ่มได้) เพื่อไม่ให้ยอด 0 ขึ้นเป็น "ดีมาก"
type DisplayStatus = ControlStatus | "no_data" | "in_progress"

type ProductGroupBreakdown = {
  กลุ่มสินค้า: string
  total_cost: number
  percentage: number
}

type ProductItemDetail = {
  รหัสสินค้า: string
  ชื่อสินค้า: string
  actual_issue: number
  total_cost: number
  row_count: number
  ราคาทุน_sum: number
}

type ProductTransactionBreakdown = {
  วันที่: string
  ทะเบียน: string
  total_cost: number
  actual_issue: number
  row_count: number
  percentage: number
  items?: ProductItemDetail[]
}

type ProductCodeSummary = {
  รหัสสินค้า: string
  ชื่อสินค้า: string
  count_product_code: number
  total_cost: number
  actual_issue: number
  transaction_count: number
  percentage: number
  avg_ราคาทุน: number
}

type CompareRow = {
  id: string
  month: string
  monthLabel: string
  คลังสินค้า: string
  จุดประสงค์การเบิก: string
  AccName: string
  ประเภทรถร่วม: string
  ประเภทยานพาหนะ: string
  budget: number
  targetCost: number
  targetSaving: number
  actualCost: number
  savingFromBudget: number
  overBudgetAmount: number
  gapToSavingTarget: number
  savingAchievedPercent: number
  status: ControlStatus
  displayStatus: DisplayStatus
  hasData: boolean
  breakdownByProductGroup: ProductGroupBreakdown[]
}

type ParetoItem = {
  name: string
  total_cost: number
  percentage: number
  cumulative: number
  isTop80: boolean
}

type CategoryBudgetChartRow = {
  name: string
  budget: number
  targetCost: number
  actualCost: number
  savingFromBudget: number
  overBudgetAmount: number
  status: DisplayStatus
}

const MONTHS = [
  { key: "2026-01", label: "ม.ค.", fullLabel: "มกราคม 2569" },
  { key: "2026-02", label: "ก.พ.", fullLabel: "กุมภาพันธ์ 2569" },
  { key: "2026-03", label: "มี.ค.", fullLabel: "มีนาคม 2569" },
  { key: "2026-04", label: "เม.ย.", fullLabel: "เมษายน 2569" },
  { key: "2026-05", label: "พ.ค.", fullLabel: "พฤษภาคม 2569" },
  { key: "2026-06", label: "มิ.ย.", fullLabel: "มิถุนายน 2569" },
  { key: "2026-07", label: "ก.ค.", fullLabel: "กรกฎาคม 2569" },
  { key: "2026-08", label: "ส.ค.", fullLabel: "สิงหาคม 2569" },
  { key: "2026-09", label: "ก.ย.", fullLabel: "กันยายน 2569" },
  { key: "2026-10", label: "ต.ค.", fullLabel: "ตุลาคม 2569" },
  { key: "2026-11", label: "พ.ย.", fullLabel: "พฤศจิกายน 2569" },
  { key: "2026-12", label: "ธ.ค.", fullLabel: "ธันวาคม 2569" },
]

// เดือนปัจจุบันตามเวลาไทย เช่น "2026-12"
function getBangkokMonthKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).format(new Date())
}

// เปิดหน้ามาที่เดือนปัจจุบัน (ถ้าเลยปี YEAR ไปแล้วให้เป็นเดือนสุดท้ายของปี)
function getDefaultMonthKey() {
  const current = getBangkokMonthKey()
  if (current < MONTHS[0].key) return MONTHS[0].key
  if (current > MONTHS[MONTHS.length - 1].key) return MONTHS[MONTHS.length - 1].key
  return current
}

function getMonthLabel(monthKey: string) {
  return MONTHS.find((month) => month.key === monthKey)?.fullLabel || monthKey
}

const BUDGET_DATA: BudgetRow[] = [
  {
    id: "repair-ml",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "ซ่อม or อะไหล่/วัสดุสิ้นเปลือง",
    AccName: "ค่าซ่อมแซม/อะไหล่ - บริการ ML",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 10 ล้อ",
    monthlyBudget: [
      2531964.82, 2800001.52, 2859083.06, 2306553.54, 2633994.17,
      2881811.4, 2681682.02, 2627737.93, 2640990.94, 2700624.69,
      2856349.15, 2921000.67,
    ],
  },
  {
    id: "repair-ms",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "ซ่อม or อะไหล่/วัสดุสิ้นเปลือง",
    AccName: "ค่าซ่อมแซม/อะไหล่ - บริการ MS",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 6 ล้อ",
    monthlyBudget: [
      744510.6, 744510.6, 744510.6, 744510.6, 744510.6, 744510.6,
      744510.6, 744510.6, 744510.6, 744510.6, 744510.6, 744510.6,
    ],
  },
  {
    id: "tire-ml",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "ยาง",
    AccName: "ค่ายาง - บริการ ML",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 10 ล้อ",
    monthlyBudget: [
      1085581.81, 1198752.86, 1223698.4, 990408.16, 1128660.87,
      1233294.81, 1148795.74, 1126019.35, 1131615.06, 1156793.76,
      1222544.09, 1249841.39,
    ],
  },
  {
    id: "tire-ms",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "ยาง",
    AccName: "ค่ายาง - บริการ MS",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 6 ล้อ",
    monthlyBudget: [
      148902.12, 148902.12, 148902.12, 148902.12, 148902.12, 148902.12,
      148902.12, 148902.12, 148902.12, 148902.12, 148902.12, 148902.12,
    ],
  },
  {
    id: "pm-ml",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "PM น้ำมันเครื่อง or PM ช่วงล่าง or PM ความเย็น",
    AccName: "ค่า PM - บริการ ML",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 10 ล้อ",
    monthlyBudget: [
      196930.6, 217777.9, 222373.13, 179398.61, 204866.21, 224140.89,
      208575.27, 204379.62, 205410.41, 210048.59, 222160.49, 227188.94,
    ],
  },
  {
    id: "pm-ms",
    คลังสินค้า: "ลาดกระบัง",
    จุดประสงค์การเบิก: "PM น้ำมันเครื่อง or PM ช่วงล่าง or PM ความเย็น",
    AccName: "ค่า PM - บริการ MS",
    ประเภทรถร่วม: "รถมีนา",
    ประเภทยานพาหนะ: "Mixer 6 ล้อ",
    monthlyBudget: [
      49634.04, 49634.04, 49634.04, 49634.04, 49634.04, 49634.04,
      49634.04, 49634.04, 49634.04, 49634.04, 49634.04, 49634.04,
    ],
  },
]

function formatNumber(value: number) {
  return Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

// ตัวเลขย่อสำหรับป้ายบนกราฟ เช่น 2.53M / 745K
function formatCompact(value: number) {
  const n = Number(value || 0)
  const abs = Math.abs(n)
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (abs >= 1_000) return `${(n / 1_000).toFixed(0)}K`
  return n.toFixed(0)
}

function compactLabel(value: unknown) {
  if (value === null || value === undefined || value === "") return ""
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return ""
  return formatCompact(n)
}

function toCost(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

async function readJson(response: Response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

function isAbortError(err: unknown) {
  return err instanceof DOMException && err.name === "AbortError"
}

// รวมแถวดิบจาก /api/stock-result ให้เป็นรูปแบบเดียวกับ stock-result-summary เดิม
// (group by คลัง + จุดประสงค์ + กลุ่มสินค้า + เดือน + ประเภทยานพาหนะ + ประเภทรถร่วม)
function groupStockRows(rows: StockRawRow[]): ActualRow[] {
  const map = new Map<string, ActualRow>()

  rows.forEach((row) => {
    const monthYear =
      row.month_year ||
      (row.year && row.month
        ? `${row.year}-${String(row.month).padStart(2, "0")}`
        : undefined)

    const key = [
      row.คลังสินค้า,
      row.จุดประสงค์ในการเบิก,
      row.กลุ่มสินค้า,
      monthYear,
      row.ประเภทยานพาหนะ,
      row.ประเภทรถร่วม,
    ]
      .map((value) => value ?? "")
      .join("||")

    const existing = map.get(key)
    const cost = toCost(row.total_cost)

    if (existing) {
      existing.total_cost = Number(existing.total_cost || 0) + cost
    } else {
      map.set(key, {
        คลังสินค้า: row.คลังสินค้า,
        จุดประสงค์ในการเบิก: row.จุดประสงค์ในการเบิก,
        กลุ่มสินค้า: row.กลุ่มสินค้า,
        month_year: monthYear,
        ประเภทยานพาหนะ: row.ประเภทยานพาหนะ,
        ประเภทรถร่วม: row.ประเภทรถร่วม,
        total_cost: cost,
      })
    }
  })

  return Array.from(map.values())
}

function formatDateOnly(value?: string) {
  if (!value) return "ไม่ระบุวันที่"
  const text = String(value)
  if (text.includes("T")) return text.split("T")[0]
  if (text.includes(" ")) return text.split(" ")[0]
  return text
}

function getMonthIndex(monthKey: string) {
  return MONTHS.findIndex((month) => month.key === monthKey)
}

function normalizeText(value?: string) {
  return String(value || "")
    .replace(/\s+/g, "")
    .replace(/\u00a0/g, "")
    .toLowerCase()
}

function getControlStatus(
  actualCost: number,
  budget: number,
  targetCost: number
): ControlStatus {
  if (actualCost <= targetCost) return "excellent"
  if (actualCost <= budget) return "within_budget"
  return "over_budget"
}

// แปลงสถานะคำนวณเป็นสถานะที่แสดง:
// - ไม่มียอดเบิกจริงของเดือนนั้นเลย → ยังไม่มีข้อมูล (ไม่ใช่ "ดีมาก")
// - เดือนปัจจุบัน: ถ้าเกินงบแล้วให้ขึ้นเกินงบ ไม่งั้นขึ้น "ยังไม่จบเดือน"
function resolveDisplayStatus(
  status: ControlStatus,
  hasData: boolean,
  isCurrentMonth: boolean
): DisplayStatus {
  if (!hasData) return "no_data"
  if (status === "over_budget") return status
  if (isCurrentMonth) return "in_progress"
  return status
}

function getStatusLabel(status: DisplayStatus) {
  if (status === "excellent") return `ดีมาก ลดได้ตามเป้า ${TARGET_PERCENT_LABEL}`
  if (status === "within_budget") return `อยู่ในงบ แต่ยังลดไม่ถึง ${TARGET_PERCENT_LABEL}`
  if (status === "no_data") return "ยังไม่มียอดเบิกจริงของเดือนนี้"
  if (status === "in_progress") return "เดือนนี้ยังไม่จบ ยอดเบิกยังเพิ่มได้"
  return "เกินงบ ต้องคุมค่าใช้จ่าย"
}

function getStatusShortLabel(status: DisplayStatus) {
  if (status === "excellent") return "ดีมาก"
  if (status === "within_budget") return "อยู่ในงบ"
  if (status === "no_data") return "ยังไม่มีข้อมูล"
  if (status === "in_progress") return "ยังไม่จบเดือน"
  return "เกินงบ"
}

function getStatusClass(status: DisplayStatus) {
  if (status === "excellent")
    return "border-green-200 bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300"
  if (status === "within_budget")
    return "border-yellow-200 bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-300"
  if (status === "no_data" || status === "in_progress")
    return "border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
  return "border-red-200 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
}

function getBadgeClass(status: DisplayStatus) {
  if (status === "excellent")
    return "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
  if (status === "within_budget")
    return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300"
  if (status === "no_data" || status === "in_progress")
    return "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
  return "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
}

function getCardBorderClass(status: DisplayStatus) {
  if (status === "excellent") return "border-green-200"
  if (status === "within_budget") return "border-yellow-200"
  if (status === "over_budget") return "border-red-200"
  return ""
}

function getActualCategory(row: ActualRow | StockRawRow) {
  const issue = normalizeText(row.จุดประสงค์ในการเบิก)
  const group = normalizeText(row.กลุ่มสินค้า)
  const combined = `${issue}${group}`

  if (combined.includes("ยาง") || combined.includes("tire")) return "tire"

  if (
    combined.includes("pm") ||
    combined.includes("น้ำมันเครื่อง") ||
    combined.includes("ช่วงล่าง") ||
    combined.includes("ความเย็น") ||
    combined.includes("ความเเย็น")
  ) {
    return "pm"
  }

  if (
    combined.includes("ซ่อม") ||
    combined.includes("อะไหล่") ||
    combined.includes("วัสดุสิ้นเปลือง")
  ) {
    return "repair"
  }

  return "other"
}

function getBudgetCategory(row: BudgetRow) {
  const text = normalizeText(row.จุดประสงค์การเบิก)

  if (text.includes("ยาง")) return "tire"
  if (text.includes("pm")) return "pm"
  if (text.includes("ซ่อม") || text.includes("อะไหล่")) return "repair"

  return "other"
}

function getVehicleBucket(value?: string) {
  const text = normalizeText(value)

  if (text.includes("10") || text.includes("ml") || text.includes("mixer10")) {
    return "ml"
  }

  if (text.includes("6") || text.includes("ms") || text.includes("mixer6")) {
    return "ms"
  }

  return "other"
}

function matchActualToBudget(actual: ActualRow | StockRawRow, budget: BudgetRow) {
  const actualCategory = getActualCategory(actual)
  const budgetCategory = getBudgetCategory(budget)

  const actualVehicle = getVehicleBucket(actual.ประเภทยานพาหนะ)
  const budgetVehicle = getVehicleBucket(budget.ประเภทยานพาหนะ)

  return actualCategory === budgetCategory && actualVehicle === budgetVehicle
}

function buildProductGroupBreakdown(
  actualRows: ActualRow[]
): ProductGroupBreakdown[] {
  const map = new Map<string, number>()

  actualRows.forEach((row) => {
    const productGroup = row.กลุ่มสินค้า || NO_PRODUCT_GROUP
    const cost = Number(row.total_cost || 0)
    map.set(productGroup, (map.get(productGroup) || 0) + cost)
  })

  const totalCost = Array.from(map.values()).reduce(
    (sum, value) => sum + value,
    0
  )

  return Array.from(map.entries())
    .map(([กลุ่มสินค้า, total_cost]) => ({
      กลุ่มสินค้า,
      total_cost,
      percentage: totalCost > 0 ? (total_cost / totalCost) * 100 : 0,
    }))
    .sort((a, b) => b.total_cost - a.total_cost)
}

function buildProductTransactionBreakdown(
  rows: StockRawRow[]
): ProductTransactionBreakdown[] {
  const transactionMap = new Map<
    string,
    {
      วันที่: string
      ทะเบียน: string
      total_cost: number
      actual_issue: number
      row_count: number
      itemMap: Map<
        string,
        {
          รหัสสินค้า: string
          ชื่อสินค้า: string
          actual_issue: number
          total_cost: number
          row_count: number
          ราคาทุน_sum: number
        }
      >
    }
  >()

  rows.forEach((row) => {
    const date = formatDateOnly(row.วันที่)
    const plate = String(row.ทะเบียน || "ไม่ระบุทะเบียน")
    const productCode = String(row.รหัสสินค้า || "ไม่ระบุรหัสสินค้า")
    const productName = String(row.ชื่อสินค้า || "ไม่ระบุชื่อสินค้า")
    const actualIssue = Number(row.actual_issue || 0)
    const totalCost = Number(row.total_cost || 0)
    const ราคาทุน = Number(row.ราคาทุน || 0)

    const transactionKey = `${date}__${plate}`

    if (!transactionMap.has(transactionKey)) {
      transactionMap.set(transactionKey, {
        วันที่: date,
        ทะเบียน: plate,
        total_cost: 0,
        actual_issue: 0,
        row_count: 0,
        itemMap: new Map(),
      })
    }

    const transaction = transactionMap.get(transactionKey)!

    transaction.total_cost += totalCost
    transaction.actual_issue += actualIssue
    transaction.row_count += 1

    const itemKey = `${productCode}__${productName}`

    if (!transaction.itemMap.has(itemKey)) {
      transaction.itemMap.set(itemKey, {
        รหัสสินค้า: productCode,
        ชื่อสินค้า: productName,
        actual_issue: 0,
        total_cost: 0,
        row_count: 0,
        ราคาทุน_sum: 0,
      })
    }

    const item = transaction.itemMap.get(itemKey)!

    item.actual_issue += actualIssue
    item.total_cost += totalCost
    item.row_count += 1
    item.ราคาทุน_sum += ราคาทุน
  })

  const grandTotalCost = Array.from(transactionMap.values()).reduce(
    (sum, transaction) => sum + transaction.total_cost,
    0
  )

  return Array.from(transactionMap.values())
    .map((transaction) => ({
      วันที่: transaction.วันที่,
      ทะเบียน: transaction.ทะเบียน,
      total_cost: transaction.total_cost,
      actual_issue: transaction.actual_issue,
      row_count: transaction.row_count,
      percentage:
        grandTotalCost > 0
          ? (transaction.total_cost / grandTotalCost) * 100
          : 0,
      items: Array.from(transaction.itemMap.values()).sort(
        (a, b) => b.total_cost - a.total_cost
      ),
    }))
    .sort((a, b) => b.total_cost - a.total_cost)
}

function buildProductCodeSummary(
  transactions: ProductTransactionBreakdown[]
): ProductCodeSummary[] {
  const map = new Map<
    string,
    {
      รหัสสินค้า: string
      ชื่อสินค้า: string
      count_product_code: number
      total_cost: number
      actual_issue: number
      ราคาทุน_sum: number
      transactionKeys: Set<string>
    }
  >()

  transactions.forEach((transaction) => {
    const transactionKey = `${transaction.วันที่}__${transaction.ทะเบียน}`
    const items = transaction.items || []

    items.forEach((item) => {
      const productCode = item.รหัสสินค้า || "ไม่ระบุรหัสสินค้า"
      const productName = item.ชื่อสินค้า || "ไม่ระบุชื่อสินค้า"
      const key = `${productCode}__${productName}`

      if (!map.has(key)) {
        map.set(key, {
          รหัสสินค้า: productCode,
          ชื่อสินค้า: productName,
          count_product_code: 0,
          total_cost: 0,
          actual_issue: 0,
          ราคาทุน_sum: 0,
          transactionKeys: new Set(),
        })
      }

      const summary = map.get(key)!

      summary.count_product_code += Number(item.row_count || 0)
      summary.total_cost += Number(item.total_cost || 0)
      summary.actual_issue += Number(item.actual_issue || 0)
      summary.ราคาทุน_sum += Number(item.ราคาทุน_sum || 0)
      summary.transactionKeys.add(transactionKey)
    })
  })

  const totalCost = Array.from(map.values()).reduce(
    (sum, item) => sum + item.total_cost,
    0
  )

  return Array.from(map.values())
    .map((item) => ({
      รหัสสินค้า: item.รหัสสินค้า,
      ชื่อสินค้า: item.ชื่อสินค้า,
      count_product_code: item.count_product_code,
      total_cost: item.total_cost,
      actual_issue: item.actual_issue,
      transaction_count: item.transactionKeys.size,
      percentage: totalCost > 0 ? (item.total_cost / totalCost) * 100 : 0,
      avg_ราคาทุน: item.count_product_code > 0 ? item.ราคาทุน_sum / item.count_product_code : 0,
    }))
    .sort((a, b) => b.total_cost - a.total_cost)
}

function buildPareto(rows: CompareRow[], key: keyof CompareRow): ParetoItem[] {
  const map = new Map<string, number>()

  rows.forEach((row) => {
    const name = String(row[key] || "ไม่ระบุ")
    const total = Number(row.actualCost || 0)
    map.set(name, (map.get(name) || 0) + total)
  })

  const totalCost = Array.from(map.values()).reduce(
    (sum, value) => sum + value,
    0
  )

  let cumulative = 0

  return Array.from(map.entries())
    .map(([name, total_cost]) => ({ name, total_cost }))
    .sort((a, b) => b.total_cost - a.total_cost)
    .map((item) => {
      const percentage = totalCost > 0 ? (item.total_cost / totalCost) * 100 : 0
      const previousCumulative = cumulative
      cumulative += percentage

      return {
        ...item,
        percentage,
        cumulative,
        isTop80: previousCumulative < 80,
      }
    })
}

function ColHeader({ label, tip }: { label: string; tip: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  function showTip(el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    setPos({ x: rect.left + rect.width / 2, y: rect.top })
  }

  return (
    <span className="inline-flex items-center justify-end gap-1">
      {label}
      <span
        className="relative inline-flex"
        onMouseEnter={(e) => showTip(e.currentTarget)}
        onMouseLeave={() => setPos(null)}
      >
        <button
          type="button"
          aria-label={`${label}: ${tip}`}
          onFocus={(e) => showTip(e.currentTarget)}
          onBlur={() => setPos(null)}
          onClick={(e) =>
            pos ? setPos(null) : showTip(e.currentTarget)
          }
          className="flex h-4 w-4 cursor-help items-center justify-center rounded-full bg-gray-300 text-[10px] font-bold text-gray-700 hover:bg-gray-400 dark:bg-gray-600 dark:hover:bg-gray-500"
        >
          i
        </button>
        {pos && (
          <span
            role="tooltip"
            className="pointer-events-none fixed z-[9999] w-60 -translate-x-1/2 -translate-y-full rounded-xl bg-gray-900 px-4 py-3 text-xs font-normal normal-case leading-relaxed text-white shadow-xl"
            style={{ left: pos.x, top: pos.y - 8 }}
          >
            {tip}
            <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
          </span>
        )}
      </span>
    </span>
  )
}

function PaginationControl({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (page: number) => void
}) {
  return (
    <div className="flex flex-col gap-3 border-t bg-gray-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-center text-xs text-muted-foreground sm:text-left">
        หน้า {page} จาก {totalPages}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button
          onClick={() => onChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="rounded-md border bg-white px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          ก่อนหน้า
        </button>

        <button
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="rounded-md border bg-white px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          ถัดไป
        </button>
      </div>
    </div>
  )
}

function ChartScrollContainer({
  children,
  minWidth = 720,
  height = 360,
}: {
  children: React.ReactNode
  minWidth?: number
  height?: number
}) {
  return (
    <div className="w-full overflow-x-auto pb-2">
      <div style={{ minWidth, height }}>{children}</div>
    </div>
  )
}

function ParetoChart({ data, title }: { data: ParetoItem[]; title: string }) {
  return (
    <div className="rounded-xl border bg-white p-3 md:p-4">
      <div className="mb-4">
        <h2 className="text-base font-semibold md:text-lg">{title}</h2>
        <p className="text-sm text-muted-foreground">
          ใช้ดูว่า Cost หลักมาจากหมวดไหน เพื่อโฟกัสการคุมงบก่อน
        </p>
      </div>

      {data.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground">
          ไม่มีข้อมูล
        </div>
      ) : (
        <ChartScrollContainer minWidth={760} height={360}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 20, right: 20, bottom: 90, left: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" />

              <XAxis
                dataKey="name"
                angle={-45}
                textAnchor="end"
                interval={0}
                height={100}
                tick={{ fontSize: 11 }}
              />

              <YAxis
                yAxisId="left"
                tickFormatter={(v) => Number(v).toLocaleString()}
                tick={{ fontSize: 11 }}
              />

              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11 }}
              />

              <Tooltip
                formatter={(value: unknown, name: unknown) => {
                  if (name === "total_cost") {
                    return [formatNumber(Number(value)), "Actual Cost"]
                  }

                  if (name === "cumulative") {
                    return [`${Number(value).toFixed(1)}%`, "% สะสม"]
                  }

                  return [String(value ?? ""), String(name ?? "")]
                }}
              />

              <Bar yAxisId="left" dataKey="total_cost" radius={[6, 6, 0, 0]}>
                {data.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={entry.isTop80 ? "#64748B" : "#D1D5DB"}
                  />
                ))}
                <LabelList
                  dataKey="total_cost"
                  position="top"
                  fontSize={10}
                  fill="#64748B"
                  formatter={compactLabel}
                />
              </Bar>

              <Line
                yAxisId="right"
                type="monotone"
                dataKey="cumulative"
                stroke="#DC2626"
                strokeWidth={3}
                dot={{ r: 4 }}
              >
                <LabelList
                  dataKey="cumulative"
                  position="top"
                  fontSize={10}
                  fill="#DC2626"
                  formatter={(v) => `${Number(v).toFixed(0)}%`}
                />
              </Line>

              <ReferenceLine
                yAxisId="right"
                y={80}
                stroke="#F59E0B"
                strokeDasharray="5 5"
                label={{ value: "80%", position: "insideTopRight", fill: "#F59E0B", fontSize: 11 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartScrollContainer>
      )}
    </div>
  )
}

export default function LadkrabangBudgetDashboardPage() {
  const detailSectionRef = useRef<HTMLDivElement | null>(null)

  const actualAbortRef = useRef<AbortController | null>(null)
  const detailAbortRef = useRef<AbortController | null>(null)
  const detailRequestIdRef = useRef(0)

  const [actualData, setActualData] = useState<ActualRow[]>([])
  // เริ่มที่ loading=true และ loaded=false เพื่อไม่ให้ยอด 0 ก่อนโหลดเสร็จขึ้นเป็น "ดีมาก"
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState("")
  const [showGuide, setShowGuide] = useState(false)

  const [currentMonthKey] = useState(getBangkokMonthKey)
  const [selectedMonth, setSelectedMonth] = useState(getDefaultMonthKey)
  const [selectedVehicle, setSelectedVehicle] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("")

  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState("")
  const [selectedDetailTitle, setSelectedDetailTitle] = useState("")
  const [selectedDetailMonth, setSelectedDetailMonth] = useState("")
  const [selectedDetailGroup, setSelectedDetailGroup] = useState("")
  const [selectedDetailRows, setSelectedDetailRows] = useState<
    ProductTransactionBreakdown[]
  >([])

  const [openBreakdownCards, setOpenBreakdownCards] = useState<
    Record<string, boolean>
  >({})

  const [summaryPage, setSummaryPage] = useState(1)
  const [transactionPage, setTransactionPage] = useState(1)
  const [openTransactions, setOpenTransactions] = useState<Record<string, boolean>>(
    {}
  )

  function toggleBreakdown(cardId: string) {
    setOpenBreakdownCards((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }))
  }

  function toggleTransaction(transactionKey: string) {
    setOpenTransactions((prev) => ({
      ...prev,
      [transactionKey]: !prev[transactionKey],
    }))
  }

  function scrollToDetailSection() {
    setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      })
    }, 150)
  }

  // /api/stock-result-summary ถูกลบไปแล้ว (d0ec8c9) และยังไม่มีใน backend
  // ถ้าได้ 404 ให้ดึงแถวดิบจาก /api/stock-result ทีละเดือน แล้วรวมเองที่หน้าเว็บ
  async function fetchActualRowsFromStockResult(signal: AbortSignal) {
    const months = MONTHS.filter((month) => month.key <= currentMonthKey)

    const results = await Promise.all(
      months.map(async (month) => {
        const params = new URLSearchParams()
        params.append("year", String(YEAR))
        params.append("month", String(Number(month.key.split("-")[1])))
        params.append("warehouse", WAREHOUSE)

        const response = await fetch(`/api/stock-result?${params.toString()}`, {
          cache: "no-store",
          signal,
        })
        const result = await readJson(response)

        if (!response.ok || !result || result.success === false) {
          throw new Error(
            `โหลดยอดเบิกจริงเดือน ${month.fullLabel} ไม่ได้ (รหัส ${response.status})`
          )
        }

        return groupStockRows((result.data || []) as StockRawRow[])
      })
    )

    return results.flat()
  }

  async function fetchActualData() {
    actualAbortRef.current?.abort()
    const controller = new AbortController()
    actualAbortRef.current = controller

    try {
      setLoading(true)
      setError("")

      const params = new URLSearchParams()
      params.append("year", String(YEAR))
      params.append("warehouse", WAREHOUSE)

      const response = await fetch(
        `/api/stock-result-summary?${params.toString()}`,
        { cache: "no-store", signal: controller.signal }
      )

      let rows: ActualRow[]

      if (response.status === 404) {
        rows = await fetchActualRowsFromStockResult(controller.signal)
      } else {
        const result = await readJson(response)

        if (!response.ok || !result || result.success === false) {
          throw new Error(`โหลดยอดเบิกจริงไม่ได้ (รหัส ${response.status})`)
        }

        rows = result.data || []
      }

      if (controller.signal.aborted) return
      setActualData(rows)
      setLoaded(true)
    } catch (err: unknown) {
      if (isAbortError(err) || controller.signal.aborted) return
      const reason =
        err instanceof Error && err.message.startsWith("โหลดยอดเบิกจริง")
          ? err.message
          : "โหลดยอดเบิกจริงไม่ได้ เน็ตหรือเซิร์ฟเวอร์อาจมีปัญหา"
      setError(`${reason} กด รีเฟรช อีกครั้ง ถ้ายังไม่ได้ให้แจ้งทีม IT`)
      setActualData([])
      setLoaded(false)
    } finally {
      if (actualAbortRef.current === controller) {
        actualAbortRef.current = null
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    fetchActualData()

    return () => {
      actualAbortRef.current?.abort()
      detailAbortRef.current?.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // เดือนที่มียอดเบิกจริงอย่างน้อย 1 แถว
  const monthsWithData = useMemo(() => {
    return new Set(
      actualData
        .map((row) => row.month_year)
        .filter((value): value is string => Boolean(value))
    )
  }, [actualData])

  const compareRows = useMemo<CompareRow[]>(() => {
    const rows: CompareRow[] = []

    BUDGET_DATA.forEach((budget) => {
      MONTHS.forEach((month, monthIndex) => {
        const budgetValue = Number(budget.monthlyBudget[monthIndex] || 0)
        const targetCost = budgetValue * TARGET_COST_RATE
        const targetSaving = budgetValue * TARGET_SAVING_RATE

        const matchedActualRows = actualData
          .filter((actual) => actual.month_year === month.key)
          .filter((actual) => matchActualToBudget(actual, budget))

        const actualCost = matchedActualRows.reduce(
          (sum, actual) => sum + Number(actual.total_cost || 0),
          0
        )

        const breakdownByProductGroup =
          buildProductGroupBreakdown(matchedActualRows)

        const savingFromBudget = budgetValue - actualCost
        const overBudgetAmount = Math.max(actualCost - budgetValue, 0)
        const gapToSavingTarget = Math.max(actualCost - targetCost, 0)
        const savingAchievedPercent =
          targetSaving > 0 ? (savingFromBudget / targetSaving) * 100 : 0

        const status = getControlStatus(actualCost, budgetValue, targetCost)
        const hasData = monthsWithData.has(month.key)

        rows.push({
          id: `${budget.id}-${month.key}`,
          month: month.key,
          monthLabel: month.label,
          คลังสินค้า: budget.คลังสินค้า,
          จุดประสงค์การเบิก: budget.จุดประสงค์การเบิก,
          AccName: budget.AccName,
          ประเภทรถร่วม: budget.ประเภทรถร่วม,
          ประเภทยานพาหนะ: budget.ประเภทยานพาหนะ,
          budget: budgetValue,
          targetCost,
          targetSaving,
          actualCost,
          savingFromBudget,
          overBudgetAmount,
          gapToSavingTarget,
          savingAchievedPercent,
          status,
          displayStatus: resolveDisplayStatus(
            status,
            hasData,
            month.key === currentMonthKey
          ),
          hasData,
          breakdownByProductGroup,
        })
      })
    })

    return rows
  }, [actualData, monthsWithData, currentMonthKey])

  const filteredRows = useMemo(() => {
    return compareRows
      .filter((row) => row.month === selectedMonth)
      .filter((row) => !selectedVehicle || row.ประเภทยานพาหนะ === selectedVehicle)
      .filter((row) => !selectedCategory || row.จุดประสงค์การเบิก === selectedCategory)
  }, [compareRows, selectedMonth, selectedVehicle, selectedCategory])

  const monthlySummary = useMemo(() => {
    return MONTHS.map((month) => {
      const rows = compareRows.filter((row) => row.month === month.key)

      const budget = rows.reduce((sum, row) => sum + row.budget, 0)
      const targetCost = rows.reduce((sum, row) => sum + row.targetCost, 0)
      const actualCost = rows.reduce((sum, row) => sum + row.actualCost, 0)
      const savingFromBudget = budget - actualCost
      const targetSaving = budget * TARGET_SAVING_RATE
      const overBudgetAmount = Math.max(actualCost - budget, 0)
      const gapToSavingTarget = Math.max(actualCost - targetCost, 0)
      const savingAchievedPercent =
        targetSaving > 0 ? (savingFromBudget / targetSaving) * 100 : 0

      return {
        month: month.key,
        monthLabel: month.label,
        budget,
        targetCost,
        actualCost,
        savingFromBudget,
        targetSaving,
        overBudgetAmount,
        gapToSavingTarget,
        savingAchievedPercent,
        status: getControlStatus(actualCost, budget, targetCost),
        hasData: monthsWithData.has(month.key),
      }
    })
  }, [compareRows, monthsWithData])

  const selectedMonthSummary = useMemo(() => {
    const budget = filteredRows.reduce((sum, row) => sum + row.budget, 0)
    const targetCost = filteredRows.reduce((sum, row) => sum + row.targetCost, 0)
    const actualCost = filteredRows.reduce((sum, row) => sum + row.actualCost, 0)

    const targetSaving = budget * TARGET_SAVING_RATE
    const savingFromBudget = budget - actualCost
    const overBudgetAmount = Math.max(actualCost - budget, 0)
    const gapToSavingTarget = Math.max(actualCost - targetCost, 0)
    const savingAchievedPercent =
      targetSaving > 0 ? (savingFromBudget / targetSaving) * 100 : 0

    const status = getControlStatus(actualCost, budget, targetCost)

    return {
      budget,
      targetCost,
      actualCost,
      savingFromBudget,
      targetSaving,
      overBudgetAmount,
      gapToSavingTarget,
      savingAchievedPercent,
      status,
      displayStatus: resolveDisplayStatus(
        status,
        monthsWithData.has(selectedMonth),
        selectedMonth === currentMonthKey
      ),
    }
  }, [filteredRows, monthsWithData, selectedMonth, currentMonthKey])

  const yearToMonthSummary = useMemo(() => {
    const selectedIndex = getMonthIndex(selectedMonth)
    const ytmRows = monthlySummary.filter((_, index) => index <= selectedIndex)

    const budget = ytmRows.reduce((sum, row) => sum + row.budget, 0)
    const targetCost = ytmRows.reduce((sum, row) => sum + row.targetCost, 0)
    const actualCost = ytmRows.reduce((sum, row) => sum + row.actualCost, 0)

    const targetSaving = budget * TARGET_SAVING_RATE
    const savingFromBudget = budget - actualCost
    const overBudgetAmount = Math.max(actualCost - budget, 0)
    const gapToSavingTarget = Math.max(actualCost - targetCost, 0)
    const savingAchievedPercent =
      targetSaving > 0 ? (savingFromBudget / targetSaving) * 100 : 0

    const status = getControlStatus(actualCost, budget, targetCost)

    return {
      budget,
      targetCost,
      actualCost,
      targetSaving,
      savingFromBudget,
      overBudgetAmount,
      gapToSavingTarget,
      savingAchievedPercent,
      status,
      // สะสม: มีข้อมูลถ้ามียอดเบิกเดือนใดก็ได้ตั้งแต่ ม.ค. ถึงเดือนที่เลือก
      displayStatus: resolveDisplayStatus(
        status,
        ytmRows.some((row) => row.hasData),
        selectedMonth === currentMonthKey
      ),
      period: `${MONTHS[0].label} - ${MONTHS[selectedIndex]?.fullLabel || ""}`,
    }
  }, [monthlySummary, selectedMonth, currentMonthKey])

  const cardAnalysis = useMemo(() => {
    // นับเฉพาะเดือนที่มียอดเบิกจริงแล้ว เดือนที่ยังไม่มีข้อมูลไม่นับเป็น "ผ่าน"
    const rowsWithData = filteredRows.filter((row) => row.hasData)
    const excellentRows = rowsWithData.filter((row) => row.status === "excellent")
    const withinBudgetRows = rowsWithData.filter((row) => row.status === "within_budget")
    const overBudgetRows = rowsWithData.filter((row) => row.status === "over_budget")

    const passRows = rowsWithData.filter((row) => row.status !== "over_budget")
    const totalCards = rowsWithData.length
    const passRate = totalCards > 0 ? (passRows.length / totalCards) * 100 : 0

    const overBudgetAmount = overBudgetRows.reduce(
      (sum, row) => sum + row.overBudgetAmount,
      0
    )

    const needMoreSaving = withinBudgetRows.reduce(
      (sum, row) => sum + row.gapToSavingTarget,
      0
    )

    return {
      totalCards,
      excellentRows,
      withinBudgetRows,
      overBudgetRows,
      passRows,
      notPassRows: overBudgetRows,
      passRate,
      overBudgetAmount,
      needMoreSaving,
    }
  }, [filteredRows])

  // กราฟรายเดือน ม.ค.–ธ.ค. ตามตัวกรองประเภทรถ/จุดประสงค์ (เหมือนการ์ดด้านบน)
  const overallBudgetChartData = useMemo(() => {
    return MONTHS.map((month) => {
      const rows = compareRows
        .filter((row) => row.month === month.key)
        .filter((row) => !selectedVehicle || row.ประเภทยานพาหนะ === selectedVehicle)
        .filter((row) => !selectedCategory || row.จุดประสงค์การเบิก === selectedCategory)

      const budget = rows.reduce((sum, row) => sum + row.budget, 0)
      const targetCost = rows.reduce((sum, row) => sum + row.targetCost, 0)
      const actualCost = rows.reduce((sum, row) => sum + row.actualCost, 0)
      const hasData = monthsWithData.has(month.key)

      return {
        monthKey: month.key,
        name: month.label,
        Budget: budget,
        "Target Cost": targetCost,
        "Actual Cost": hasData ? actualCost : null,
        isOver: hasData && actualCost > budget,
      }
    })
  }, [compareRows, selectedVehicle, selectedCategory, monthsWithData])

  const categoryBudgetChartData = useMemo<CategoryBudgetChartRow[]>(() => {
    return filteredRows
      .map((row) => ({
        name: row.AccName,
        budget: row.budget,
        targetCost: row.targetCost,
        actualCost: row.actualCost,
        savingFromBudget: row.savingFromBudget,
        overBudgetAmount: row.overBudgetAmount,
        status: row.displayStatus,
      }))
      .sort((a, b) => {
        if (b.overBudgetAmount !== a.overBudgetAmount) {
          return b.overBudgetAmount - a.overBudgetAmount
        }
        return b.actualCost - a.actualCost
      })
  }, [filteredRows])

  const overBudgetRanking = useMemo(() => {
    return categoryBudgetChartData.filter((row) => row.overBudgetAmount > 0)
  }, [categoryBudgetChartData])

  const detailStats = useMemo(() => {
    const uniquePlates = new Set<string>()
    const uniqueProductCodes = new Set<string>()

    let totalCost = 0
    let totalRows = 0

    selectedDetailRows.forEach((transaction) => {
      uniquePlates.add(transaction.ทะเบียน)
      totalCost += Number(transaction.total_cost || 0)
      totalRows += Number(transaction.row_count || 0)

      const items = transaction.items || []
      items.forEach((item) => {
        uniqueProductCodes.add(item.รหัสสินค้า)
      })
    })

    return {
      uniquePlateCount: uniquePlates.size,
      uniqueProductCodeCount: uniqueProductCodes.size,
      productCodeCount: totalRows,
      totalCost,
    }
  }, [selectedDetailRows])

  const productCodeSummary = useMemo(() => {
    return buildProductCodeSummary(selectedDetailRows)
  }, [selectedDetailRows])

  const summaryTotalPages = Math.max(
    1,
    Math.ceil(productCodeSummary.length / PAGE_SIZE)
  )

  const paginatedProductCodeSummary = useMemo(() => {
    const start = (summaryPage - 1) * PAGE_SIZE
    return productCodeSummary.slice(start, start + PAGE_SIZE)
  }, [productCodeSummary, summaryPage])

  const transactionTotalPages = Math.max(
    1,
    Math.ceil(selectedDetailRows.length / PAGE_SIZE)
  )

  const paginatedTransactions = useMemo(() => {
    const start = (transactionPage - 1) * PAGE_SIZE
    return selectedDetailRows.slice(start, start + PAGE_SIZE)
  }, [selectedDetailRows, transactionPage])

  const vehicleOptions = useMemo(() => {
    return Array.from(
      new Set(BUDGET_DATA.map((row) => row.ประเภทยานพาหนะ))
    ).sort()
  }, [])

  const categoryOptions = useMemo(() => {
    return Array.from(
      new Set(BUDGET_DATA.map((row) => row.จุดประสงค์การเบิก))
    ).sort()
  }, [])

  const paretoByCategory = useMemo(() => {
    return buildPareto(filteredRows, "จุดประสงค์การเบิก")
  }, [filteredRows])

  function clearDetail() {
    detailAbortRef.current?.abort()
    detailAbortRef.current = null
    detailRequestIdRef.current += 1
    setSelectedDetailTitle("")
    setSelectedDetailMonth("")
    setSelectedDetailGroup("")
    setSelectedDetailRows([])
    setDetailError("")
    setDetailLoading(false)
  }

  async function openProductGroupDetail(
    row: CompareRow,
    item: ProductGroupBreakdown
  ) {
    // ยกเลิกคำขอเก่า และจำ id ไว้ ถ้าคำตอบเก่ามาทีหลังจะไม่ทับของใหม่
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller
    const requestId = ++detailRequestIdRef.current

    try {
      setDetailLoading(true)
      setDetailError("")
      setSelectedDetailTitle(
        `${row.AccName} / ${item.กลุ่มสินค้า} (${getMonthLabel(row.month)})`
      )
      setSelectedDetailMonth(row.month)
      setSelectedDetailGroup(item.กลุ่มสินค้า)
      setSelectedDetailRows([])
      setSummaryPage(1)
      setTransactionPage(1)
      setOpenTransactions({})

      scrollToDetailSection()

      const monthNumber = Number(row.month.split("-")[1])

      // ไม่ส่ง vehicle_type และไม่ส่ง product_group ที่เป็นค่าแทน "ไม่ระบุกลุ่มสินค้า"
      // แล้วกรองที่หน้าเว็บด้วยกฎเดียวกับการ์ด ยอดรวมจะตรงกับปุ่มที่กด
      const params = new URLSearchParams()
      params.append("year", String(YEAR))
      params.append("month", String(monthNumber))
      params.append("warehouse", WAREHOUSE)
      if (item.กลุ่มสินค้า !== NO_PRODUCT_GROUP) {
        params.append("product_group", item.กลุ่มสินค้า)
      }

      const response = await fetch(`/api/stock-result?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      })

      const result = await readJson(response)

      if (!response.ok || !result || result.success === false) {
        throw new Error(`HTTP ${response.status}`)
      }

      if (requestId !== detailRequestIdRef.current) return

      const rawRows: StockRawRow[] = result.data || []

      const budgetRow: BudgetRow = {
        id: row.id,
        คลังสินค้า: row.คลังสินค้า,
        จุดประสงค์การเบิก: row.จุดประสงค์การเบิก,
        AccName: row.AccName,
        ประเภทรถร่วม: row.ประเภทรถร่วม,
        ประเภทยานพาหนะ: row.ประเภทยานพาหนะ,
        monthlyBudget: [],
      }

      const matchedRows = rawRows.filter(
        (actual) =>
          (actual.กลุ่มสินค้า || NO_PRODUCT_GROUP) === item.กลุ่มสินค้า &&
          matchActualToBudget(actual, budgetRow)
      )

      setSelectedDetailRows(buildProductTransactionBreakdown(matchedRows))
      scrollToDetailSection()
    } catch (err: unknown) {
      if (isAbortError(err) || requestId !== detailRequestIdRef.current) return
      setDetailError(
        "โหลดรายการเบิกไม่ได้ ลองกดกลุ่มสินค้าอีกครั้ง ถ้ายังไม่ได้ให้แจ้งทีม IT"
      )
      setSelectedDetailRows([])
      scrollToDetailSection()
    } finally {
      if (requestId === detailRequestIdRef.current) {
        setDetailLoading(false)
        detailAbortRef.current = null
      }
    }
  }

  function downloadExcel() {
    const summaryData = filteredRows.map((row) => ({
      month: row.month,
      คลังสินค้า: row.คลังสินค้า,
      จุดประสงค์การเบิก: row.จุดประสงค์การเบิก,
      AccName: row.AccName,
      ประเภทรถร่วม: row.ประเภทรถร่วม,
      ประเภทยานพาหนะ: row.ประเภทยานพาหนะ,
      budget: row.budget,
      target_cost_after_9_percent_reduce: row.targetCost,
      target_saving_9_percent: row.targetSaving,
      actual_cost: row.actualCost,
      saving_from_budget: row.savingFromBudget,
      over_budget_amount: row.overBudgetAmount,
      gap_to_saving_target: row.gapToSavingTarget,
      saving_achieved_percent: row.savingAchievedPercent,
      status: getStatusLabel(row.displayStatus),
    }))

    const breakdownData = filteredRows.flatMap((row) =>
      row.breakdownByProductGroup.map((item) => ({
        month: row.month,
        คลังสินค้า: row.คลังสินค้า,
        จุดประสงค์การเบิก: row.จุดประสงค์การเบิก,
        AccName: row.AccName,
        ประเภทรถร่วม: row.ประเภทรถร่วม,
        ประเภทยานพาหนะ: row.ประเภทยานพาหนะ,
        กลุ่มสินค้า: item.กลุ่มสินค้า,
        total_cost: item.total_cost,
        percentage_of_card_actual_cost: item.percentage,
      }))
    )

    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(summaryData),
      "Budget VS Actual"
    )

    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(breakdownData),
      "Product Breakdown"
    )

    const excelBuffer = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
    })

    const blob = new Blob([excelBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })

    saveAs(blob, `ladkrabang_budget_vs_actual_${selectedMonth}.xlsx`)
  }

  function downloadProductDetailExcel() {
    if (!selectedDetailRows.length) return

    const transactionData = selectedDetailRows.flatMap((transaction) => {
      const items = transaction.items || []

      return items.map((item) => ({
        วันที่: transaction.วันที่,
        ทะเบียน: transaction.ทะเบียน,
        transaction_total_cost: transaction.total_cost,
        transaction_actual_issue: transaction.actual_issue,
        transaction_row_count: transaction.row_count,
        รหัสสินค้า: item.รหัสสินค้า,
        ชื่อสินค้า: item.ชื่อสินค้า,
        item_actual_issue: item.actual_issue,
        item_total_cost: item.total_cost,
        item_row_count: item.row_count,
        percentage_of_group: transaction.percentage,
      }))
    })

    const productSummaryData = productCodeSummary.map((item) => ({
      รหัสสินค้า: item.รหัสสินค้า,
      ชื่อสินค้า: item.ชื่อสินค้า,
      count_product_code: item.count_product_code,
      transaction_count: item.transaction_count,
      actual_issue: item.actual_issue,
      avg_ราคาทุน: item.avg_ราคาทุน,
      total_cost: item.total_cost,
      percentage: item.percentage,
    }))

    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(productSummaryData),
      "Product Code Summary"
    )

    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(transactionData),
      "Transaction Detail"
    )

    const excelBuffer = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
    })

    const blob = new Blob([excelBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })

    const groupSlug = selectedDetailGroup.replace(/[\\/:*?"<>|\s]+/g, "_")
    saveAs(
      blob,
      `product_detail_${selectedDetailMonth || selectedMonth}${groupSlug ? `_${groupSlug}` : ""}.xlsx`
    )
  }

  return (
    <div className="space-y-4 pb-8 md:space-y-6">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">
            คุมงบเบิกคลัง ลาดกระบัง ปี 2569
          </h1>
          <p className="text-sm text-muted-foreground">
            คลังสินค้า: {WAREHOUSE} | ยิ่งใช้ต่ำกว่า Budget ยิ่งดี และเป้าหมายสูงสุดคือประหยัดให้ได้ {TARGET_PERCENT_LABEL}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchActualData}
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-black px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 md:w-auto"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden />
          )}
          {loading ? "กำลังโหลด…" : "รีเฟรช"}
        </button>
      </div>

      <div className="rounded-xl border bg-white p-3 md:p-4">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          aria-expanded={showGuide}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="font-semibold">วิธีอ่าน Dashboard</span>
          <span className="text-xs text-gray-400">{showGuide ? "ซ่อน ▲" : "ดูวิธีอ่าน ▼"}</span>
        </button>

        {showGuide && (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-green-200 bg-green-50 p-3 dark:bg-green-950/40">
              <p className="font-bold text-green-700 dark:text-green-300">ดีมาก</p>
              <p className="text-sm text-muted-foreground">
                Actual ต่ำกว่า Target Cost หลังลด {TARGET_PERCENT_LABEL} แปลว่าคุมงบและลด Cost ได้ตามเป้า
              </p>
            </div>

            <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 dark:bg-yellow-950/40">
              <p className="font-bold text-yellow-700 dark:text-yellow-300">อยู่ในงบ</p>
              <p className="text-sm text-muted-foreground">
                Actual ยังไม่เกิน Budget แต่ยังลด Cost ไม่ถึงเป้า {TARGET_PERCENT_LABEL}
              </p>
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:bg-red-950/40">
              <p className="font-bold text-red-700 dark:text-red-300">เกินงบ</p>
              <p className="text-sm text-muted-foreground">
                Actual มากกว่า Budget ต้องรีบคุมค่าใช้จ่าย เพราะยิ่งเกินงบยิ่งแย่
              </p>
            </div>

            <p className="text-xs text-muted-foreground md:col-span-3">
              เดือนที่ยังไม่มียอดเบิกจริงจะขึ้น “ยังไม่มีข้อมูล” ส่วนเดือนปัจจุบันขึ้น “ยังไม่จบเดือน”
              จนกว่าจะเกินงบหรือจบเดือน
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border bg-white p-3 md:grid-cols-4 md:gap-4 md:p-4">
        <div className="space-y-1">
          <label htmlFor="sbl-month" className="text-sm font-medium">เดือน</label>
          <select
            id="sbl-month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full rounded-md border px-3 py-2.5 text-sm"
          >
            {MONTHS.map((month) => (
              <option key={month.key} value={month.key}>
                {month.fullLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="sbl-vehicle" className="text-sm font-medium">ประเภทยานพาหนะ</label>
          <select
            id="sbl-vehicle"
            value={selectedVehicle}
            onChange={(e) => setSelectedVehicle(e.target.value)}
            className="w-full rounded-md border px-3 py-2.5 text-sm"
          >
            <option value="">ทั้งหมด</option>
            {vehicleOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="sbl-category" className="text-sm font-medium">จุดประสงค์การเบิก</label>
          <select
            id="sbl-category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full rounded-md border px-3 py-2.5 text-sm"
          >
            <option value="">ทั้งหมด</option>
            {categoryOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={downloadExcel}
            disabled={!loaded || loading}
            title={!loaded ? "รอโหลดยอดเบิกจริงให้เสร็จก่อน" : undefined}
            className="w-full rounded-md bg-green-600 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            ดาวน์โหลด Excel
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchActualData}
            disabled={loading}
            className="w-full shrink-0 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 disabled:opacity-50 sm:w-auto"
          >
            ลองอีกครั้ง
          </button>
        </div>
      )}

      {!loaded && (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-xl border bg-white p-10 text-center text-sm text-muted-foreground"
          aria-live="polite"
        >
          {loading ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
              <p>กำลังโหลดยอดเบิกจริงทั้งปี อาจใช้เวลาสักครู่…</p>
            </>
          ) : (
            <p>โหลดยอดเบิกจริงไม่สำเร็จ เลยยังไม่แสดงสถานะงบ</p>
          )}
        </div>
      )}

      {loaded && (
      <>
      {selectedMonth === currentMonthKey && monthsWithData.has(selectedMonth) && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {getMonthLabel(selectedMonth)} ยังไม่จบเดือน ยอดเบิกจริงยังเพิ่มได้ เทียบกับ Budget เต็มเดือน
        </div>
      )}

      {!monthsWithData.has(selectedMonth) && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {getMonthLabel(selectedMonth)} ยังไม่มียอดเบิกจริง ตัวเลข Actual เลยเป็น 0 และยังไม่ให้สถานะ
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
        <div className="rounded-xl border bg-white p-3 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">Budget</p>
          <p className="text-xl font-bold md:text-2xl">
            {formatNumber(selectedMonthSummary.budget)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">
            Target Cost หลังลด {TARGET_PERCENT_LABEL}
          </p>
          <p className="text-xl font-bold md:text-2xl">
            {formatNumber(selectedMonthSummary.targetCost)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">Actual Cost</p>
          <p className="text-xl font-bold md:text-2xl">
            {formatNumber(selectedMonthSummary.actualCost)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">
            {selectedMonthSummary.savingFromBudget >= 0 ? "ประหยัดจาก Budget" : "เกินงบ"}
          </p>
          <p
            className={`text-xl font-bold md:text-2xl ${
              selectedMonthSummary.savingFromBudget >= 0
                ? "text-green-700 dark:text-green-400"
                : "text-red-700 dark:text-red-400"
            }`}
          >
            {formatNumber(Math.abs(selectedMonthSummary.savingFromBudget))}
          </p>

          {selectedMonthSummary.overBudgetAmount > 0 ? (
            <p className="text-xs text-red-700 dark:text-red-400">
              เกินงบ {formatNumber(selectedMonthSummary.overBudgetAmount)}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              เป้าประหยัด {TARGET_PERCENT_LABEL}: {formatNumber(selectedMonthSummary.targetSaving)}
            </p>
          )}
        </div>

        <div
          className={`col-span-2 rounded-xl border p-3 md:col-span-1 md:p-4 ${getStatusClass(
            selectedMonthSummary.displayStatus
          )}`}
        >
          <p className="text-xs text-muted-foreground md:text-sm">
            สถานะคุมงบ
          </p>
          <p className="text-xl font-bold md:text-2xl">
            {getStatusShortLabel(selectedMonthSummary.displayStatus)}
          </p>
          <p className="text-xs">{getStatusLabel(selectedMonthSummary.displayStatus)}</p>
          {selectedMonthSummary.displayStatus === "in_progress" &&
            selectedMonthSummary.budget > 0 && (
              <p className="mt-1 text-xs">
                ใช้ไปแล้ว{" "}
                {((selectedMonthSummary.actualCost / selectedMonthSummary.budget) * 100).toFixed(1)}%
                ของ Budget
              </p>
            )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
        <div className="col-span-2 rounded-xl border bg-white p-3 md:col-span-2 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">
            Budget สะสมถึงเดือนที่เลือก
          </p>
          <p className="text-xl font-bold md:text-2xl">
            {formatNumber(yearToMonthSummary.budget)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            ช่วง: {yearToMonthSummary.period}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            เป้าประหยัดสะสม {TARGET_PERCENT_LABEL}: {formatNumber(yearToMonthSummary.targetSaving)}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border bg-white p-3 md:col-span-2 md:p-4">
          <p className="text-xs text-muted-foreground md:text-sm">
            Actual สะสมถึงเดือนที่เลือก
          </p>
          <p className="text-xl font-bold md:text-2xl">
            {formatNumber(yearToMonthSummary.actualCost)}
          </p>
          <p
            className={`mt-1 text-xs ${
              yearToMonthSummary.savingFromBudget >= 0
                ? "text-green-700 dark:text-green-400"
                : "text-red-700 dark:text-red-400"
            }`}
          >
            ประหยัดจาก Budget สะสม: {formatNumber(yearToMonthSummary.savingFromBudget)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Target Cost สะสมหลังลด {TARGET_PERCENT_LABEL}: {formatNumber(yearToMonthSummary.targetCost)}
          </p>
        </div>

        <div
          className={`col-span-2 rounded-xl border p-3 md:col-span-1 md:p-4 ${getStatusClass(
            yearToMonthSummary.displayStatus
          )}`}
        >
          <p className="text-xs text-muted-foreground md:text-sm">
            สถานะคุมงบสะสม
          </p>
          <p className="text-xl font-bold md:text-2xl">
            {getStatusShortLabel(yearToMonthSummary.displayStatus)}
          </p>
          <p className="mt-1 text-xs">{getStatusLabel(yearToMonthSummary.displayStatus)}</p>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-3 md:p-4">
        <div className="mb-4">
          <h2 className="text-base font-semibold md:text-lg">
            Budget เทียบ Actual รายเดือน ปี 2569
          </h2>
          <p className="text-sm text-muted-foreground">
            แท่งเทา = Budget · เส้นประ = Target Cost (Budget × {Math.round(TARGET_COST_RATE * 100)}%) ·
            แท่งสี = Actual (เขียว = ไม่เกินงบ, แดง = เกินงบ) · เดือนที่เลือกสีเข้ม
          </p>
        </div>

        <ChartScrollContainer minWidth={640} height={340}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={overallBudgetChartData}
              margin={{ top: 24, right: 20, left: 10, bottom: 10 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 12 }} />
              <YAxis
                tickFormatter={(value) => formatCompact(Number(value))}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  value === null || value === undefined
                    ? "ยังไม่มีข้อมูล"
                    : formatNumber(Number(value)),
                  String(name ?? ""),
                ]}
              />

              <Bar dataKey="Budget" fill="#D1D5DB" radius={[6, 6, 0, 0]}>
                <LabelList
                  dataKey="Budget"
                  position="top"
                  fontSize={10}
                  fill="#6B7280"
                  formatter={compactLabel}
                />
              </Bar>
              <Bar dataKey="Actual Cost" radius={[6, 6, 0, 0]}>
                {overallBudgetChartData.map((entry) => (
                  <Cell
                    key={`overall-${entry.monthKey}`}
                    fill={entry.isOver ? "#DC2626" : "#16A34A"}
                    fillOpacity={entry.monthKey === selectedMonth ? 1 : 0.55}
                  />
                ))}
                <LabelList
                  dataKey="Actual Cost"
                  position="top"
                  fontSize={10}
                  fill="#64748B"
                  formatter={compactLabel}
                />
              </Bar>
              <Line
                type="monotone"
                dataKey="Target Cost"
                stroke="#64748B"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartScrollContainer>
      </div>

      <div>
        <div className="rounded-xl border bg-white p-3 md:p-4">
          <div className="mb-4">
            <h2 className="text-base font-semibold md:text-lg">
              หมวดที่เกินงบ เดือน {getMonthLabel(selectedMonth)}
            </h2>
            <p className="text-sm text-muted-foreground">
              เรียงจากหมวดที่เกินงบมากที่สุด เพื่อเห็นสาเหตุที่ทำให้บริษัท Over Budget
            </p>
          </div>

          {!monthsWithData.has(selectedMonth) ? (
            <div className="flex h-[120px] items-center justify-center rounded-lg border bg-gray-50 text-sm text-muted-foreground">
              ยังไม่มียอดเบิกจริงของเดือนนี้
            </div>
          ) : overBudgetRanking.length === 0 ? (
            <div className="flex h-[120px] items-center justify-center rounded-lg border bg-green-50 text-sm text-green-700 dark:bg-green-950/40 dark:text-green-300">
              ไม่มีหมวดที่เกิน Budget ในเดือนนี้
            </div>
          ) : (
            <div className="space-y-3">
              {overBudgetRanking.map((row, index) => (
                <div
                  key={`${row.name}-${index}`}
                  className="rounded-lg border border-red-200 bg-red-50 p-3 dark:bg-red-950/40"
                >
                  <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                        #{index + 1} {row.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Actual เกิน Budget อยู่ {formatNumber(row.overBudgetAmount)}
                      </p>
                    </div>

                    <p className="shrink-0 text-sm font-bold text-red-700 dark:text-red-400">
                      {formatNumber(row.overBudgetAmount)}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-md bg-white p-2">
                      <p className="text-muted-foreground">Budget</p>
                      <p className="font-bold">{formatNumber(row.budget)}</p>
                    </div>

                    <div className="rounded-md bg-white p-2">
                      <p className="text-muted-foreground">Actual</p>
                      <p className="font-bold">{formatNumber(row.actualCost)}</p>
                    </div>

                    <div className="rounded-md bg-white p-2">
                      <p className="text-muted-foreground">เกิน</p>
                      <p className="font-bold text-red-700 dark:text-red-400">
                        {formatNumber(row.overBudgetAmount)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-white p-3 md:p-4">
        <div className="mb-4">
          <h2 className="text-base font-semibold md:text-lg">
            Budget เทียบ Actual รายหมวด
          </h2>
          <p className="text-sm text-muted-foreground">
            เปรียบเทียบ Budget, Target Cost และ Actual Cost ของแต่ละหมวด
          </p>
        </div>

        <ChartScrollContainer minWidth={900} height={520}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={categoryBudgetChartData}
              margin={{ top: 20, right: 30, left: 20, bottom: 120 }}
            >
              <CartesianGrid strokeDasharray="3 3" />

              <XAxis
                dataKey="name"
                angle={-35}
                textAnchor="end"
                interval={0}
                height={130}
                tick={{ fontSize: 11 }}
              />

              <YAxis tickFormatter={(value) => Number(value).toLocaleString()} />

              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  formatNumber(Number(value)),
                  String(name ?? ""),
                ]}
              />

              <Bar dataKey="budget" name="Budget" fill="#D1D5DB" radius={[6, 6, 0, 0]}>
                <LabelList
                  dataKey="budget"
                  position="top"
                  fontSize={10}
                  fill="#6B7280"
                  formatter={compactLabel}
                />
              </Bar>
              <Bar
                dataKey="targetCost"
                name={`Target Cost หลังลด ${TARGET_PERCENT_LABEL}`}
                fill="#64748B"
                radius={[6, 6, 0, 0]}
              >
                <LabelList
                  dataKey="targetCost"
                  position="top"
                  fontSize={10}
                  fill="#64748B"
                  formatter={compactLabel}
                />
              </Bar>
              <Line
                type="monotone"
                dataKey="actualCost"
                name="Actual Cost"
                stroke="#DC2626"
                strokeWidth={3}
                dot={{ r: 4 }}
              >
                <LabelList
                  dataKey="actualCost"
                  position="right"
                  offset={8}
                  fontSize={11}
                  fontWeight={700}
                  fill="#DC2626"
                  formatter={compactLabel}
                />
              </Line>
            </ComposedChart>
          </ResponsiveContainer>
        </ChartScrollContainer>
      </div>

      <div className="rounded-xl border bg-white p-3 md:p-4">
        <div className="mb-4">
          <h2 className="text-base font-semibold md:text-lg">
            ยอดเกินงบ รายหมวด
          </h2>
          <p className="text-sm text-muted-foreground">
            ยิ่งแท่งสูง แปลว่าหมวดนั้นเป็นตัวทำให้บริษัทเกินงบมากที่สุด
          </p>
        </div>

        <ChartScrollContainer minWidth={900} height={420}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={categoryBudgetChartData}
              margin={{ top: 20, right: 30, left: 20, bottom: 120 }}
            >
              <CartesianGrid strokeDasharray="3 3" />

              <XAxis
                dataKey="name"
                angle={-35}
                textAnchor="end"
                interval={0}
                height={130}
                tick={{ fontSize: 11 }}
              />

              <YAxis tickFormatter={(value) => Number(value).toLocaleString()} />

              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  formatNumber(Number(value)),
                  String(name ?? ""),
                ]}
              />

              <Bar
                dataKey="overBudgetAmount"
                name="ยอดเกินงบ"
                radius={[6, 6, 0, 0]}
              >
                {categoryBudgetChartData.map((entry, index) => (
                  <Cell
                    key={`over-budget-${index}`}
                    fill={entry.overBudgetAmount > 0 ? "#DC2626" : "#D1D5DB"}
                  />
                ))}
                <LabelList
                  dataKey="overBudgetAmount"
                  position="top"
                  fontSize={11}
                  fill="#DC2626"
                  formatter={(v) => (Number(v) > 0 ? formatCompact(Number(v)) : "0")}
                />
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </ChartScrollContainer>
      </div>

      <ParetoChart data={paretoByCategory} title="Pareto ตามจุดประสงค์การเบิก" />

      <div className="rounded-xl border bg-white p-3 md:p-4">
        <div className="mb-4">
          <h2 className="text-base font-semibold md:text-lg">
            สรุปผ่าน / ไม่ผ่าน รายหมวด
          </h2>
          <p className="text-sm text-muted-foreground">
            ดูจากการ์ดรายหมวดว่าอันไหนคุมงบได้ และอันไหนต้องรีบแก้
            {selectedMonth === currentMonthKey && " (เดือนนี้ยังไม่จบ ตัวเลขยังเปลี่ยนได้)"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <div className="rounded-lg border bg-gray-50 p-3 md:p-4">
            <p className="text-sm text-muted-foreground">หมวดที่มียอดเบิก</p>
            <p className="text-xl font-bold md:text-2xl">
              {cardAnalysis.totalCards}
            </p>
          </div>

          <div className="rounded-lg border border-green-200 bg-green-50 p-3 dark:bg-green-950/40 md:p-4">
            <p className="text-sm text-green-700 dark:text-green-400">ดีมาก</p>
            <p className="text-xl font-bold text-green-700 dark:text-green-400 md:text-2xl">
              {cardAnalysis.excellentRows.length}
            </p>
            <p className="text-xs text-green-700 dark:text-green-400">ลดได้ตามเป้า {TARGET_PERCENT_LABEL}</p>
          </div>

          <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 dark:bg-yellow-950/40 md:p-4">
            <p className="text-sm text-yellow-700 dark:text-yellow-400">อยู่ในงบ</p>
            <p className="text-xl font-bold text-yellow-700 dark:text-yellow-400 md:text-2xl">
              {cardAnalysis.withinBudgetRows.length}
            </p>
            <p className="text-xs text-yellow-700 dark:text-yellow-400">
              ยังต้องลดเพิ่ม {formatNumber(cardAnalysis.needMoreSaving)}
            </p>
          </div>

          <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:bg-red-950/40 md:p-4">
            <p className="text-sm text-red-700 dark:text-red-400">เกินงบ</p>
            <p className="text-xl font-bold text-red-700 dark:text-red-400 md:text-2xl">
              {cardAnalysis.overBudgetRows.length}
            </p>
            <p className="text-xs text-red-700 dark:text-red-400">
              เกินงบรวม {formatNumber(cardAnalysis.overBudgetAmount)}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-lg border bg-white p-3 md:p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">อัตราผ่าน</p>
            <p className="text-sm font-bold">
              {cardAnalysis.totalCards > 0
                ? `${cardAnalysis.passRate.toFixed(1)}%`
                : "—"}
            </p>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full bg-green-700"
              style={{
                width: `${Math.min(cardAnalysis.passRate, 100)}%`,
              }}
            />
          </div>

          <p className="mt-2 text-xs text-muted-foreground">
            ผ่าน = หมวดที่ไม่เกิน Budget รวมทั้ง “ดีมาก” และ “อยู่ในงบ” (ไม่นับเดือนที่ยังไม่มียอดเบิก)
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {filteredRows.map((row) => (
          <div
            key={row.id}
            className={`rounded-xl border bg-white p-3 md:p-4 ${getCardBorderClass(
              row.displayStatus
            )}`}
          >
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  {row.จุดประสงค์การเบิก}
                </p>
                <h3 className="text-base font-bold md:text-lg">{row.AccName}</h3>
                <p className="text-sm text-muted-foreground">
                  {row.ประเภทรถร่วม} | {row.ประเภทยานพาหนะ}
                </p>
              </div>

              <span
                className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${getBadgeClass(
                  row.displayStatus
                )}`}
              >
                {getStatusShortLabel(row.displayStatus)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-muted-foreground">Budget</p>
                <p className="text-sm font-bold md:text-base">
                  {formatNumber(row.budget)}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-muted-foreground">Target Cost</p>
                <p className="text-sm font-bold md:text-base">
                  {formatNumber(row.targetCost)}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-muted-foreground">Actual</p>
                <p className="text-sm font-bold md:text-base">
                  {formatNumber(row.actualCost)}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs text-muted-foreground">ประหยัด / เกิน</p>
                <p
                  className={`text-sm font-bold md:text-base ${
                    row.savingFromBudget >= 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"
                  }`}
                >
                  {formatNumber(row.savingFromBudget)}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border bg-gray-50 p-3">
              <p className="text-sm font-semibold">สรุปหมวดนี้</p>

              {row.displayStatus === "no_data" && (
                <p className="mt-1 text-sm text-muted-foreground">
                  ยังไม่มียอดเบิกจริงของเดือนนี้
                </p>
              )}

              {row.displayStatus === "in_progress" && (
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  เดือนนี้ยังไม่จบ ตอนนี้ใช้ไป {formatNumber(row.actualCost)} จาก Budget{" "}
                  {formatNumber(row.budget)} ยังเหลือ {formatNumber(Math.max(row.targetCost - row.actualCost, 0))}{" "}
                  ก่อนถึง Target Cost
                </p>
              )}

              {row.displayStatus === "excellent" && (
                <p className="mt-1 text-sm text-green-700 dark:text-green-400">
                  ผ่านดีมาก: Actual ต่ำกว่า Target Cost แล้ว ประหยัดได้ตามเป้า {TARGET_PERCENT_LABEL}
                </p>
              )}

              {row.displayStatus === "within_budget" && (
                <p className="mt-1 text-sm text-yellow-700 dark:text-yellow-400">
                  ผ่านงบ แต่ยังไม่ถึงเป้าลด {TARGET_PERCENT_LABEL}: ต้องลดเพิ่มอีก {formatNumber(row.gapToSavingTarget)}
                </p>
              )}

              {row.displayStatus === "over_budget" && (
                <p className="mt-1 text-sm text-red-700 dark:text-red-400">
                  ไม่ผ่าน: Actual เกิน Budget อยู่ {formatNumber(row.overBudgetAmount)} ต้องรีบคุมค่าใช้จ่าย
                </p>
              )}
            </div>

            <div className="mt-5 rounded-lg border bg-gray-50 p-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">แยกตามกลุ่มสินค้า</p>
                  <p className="text-xs text-muted-foreground">
                    กดดูยอดแยกกลุ่มสินค้า แล้วกดกลุ่มเพื่อดูรายการเบิกตามวันที่ + ทะเบียน
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toggleBreakdown(row.id)}
                  aria-expanded={!!openBreakdownCards[row.id]}
                  className="w-full rounded-md border bg-white px-3 py-2 text-xs font-medium hover:bg-gray-100 dark:hover:bg-gray-800 sm:w-auto"
                >
                  {openBreakdownCards[row.id] ? "ซ่อน" : "ดูแยกกลุ่มสินค้า"}
                </button>
              </div>

              {openBreakdownCards[row.id] && (
                <div className="mt-3">
                  {row.breakdownByProductGroup.length === 0 ? (
                    <div className="rounded-md border bg-white p-3 text-center text-sm text-muted-foreground">
                      ยังไม่มียอดเบิกในหมวดนี้
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {row.breakdownByProductGroup.map((item) => (
                        <button
                          type="button"
                          key={item.กลุ่มสินค้า}
                          onClick={() => openProductGroupDetail(row, item)}
                          className="w-full rounded-md border bg-white p-3 text-left transition hover:border-black hover:shadow-sm dark:hover:border-gray-400"
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <p className="line-clamp-2 text-sm font-medium">
                                {item.กลุ่มสินค้า}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {item.percentage.toFixed(1)}% ของยอดเบิกหมวดนี้
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                กดดูรายการ
                              </p>
                            </div>

                            <p className="shrink-0 text-sm font-bold">
                              {formatNumber(item.total_cost)}
                            </p>
                          </div>

                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
                            <div
                              className="h-full rounded-full bg-black dark:bg-slate-300"
                              style={{
                                width: `${Math.min(item.percentage, 100)}%`,
                              }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {(selectedDetailTitle || detailLoading || detailError) && (
        <div
          ref={detailSectionRef}
          className="scroll-mt-4 rounded-xl border bg-white p-3 md:scroll-mt-6 md:p-4"
        >
          <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-start">
            <div>
              <h2 className="text-base font-semibold md:text-lg">
                รายการเบิกของกลุ่มสินค้า
              </h2>
              <p className="text-sm text-muted-foreground">
                {selectedDetailTitle || "เลือกกลุ่มสินค้าจากการ์ดด้านบน"}
              </p>
              <p className="text-xs text-muted-foreground">
                รวมตาม วันที่ + ทะเบียน
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {selectedDetailRows.length > 0 && (
                <button
                  type="button"
                  onClick={downloadProductDetailExcel}
                  className="w-full rounded-md bg-green-600 px-3 py-2 text-sm text-white sm:w-auto"
                >
                  ดาวน์โหลดรายการ
                </button>
              )}

              <button
                type="button"
                onClick={clearDetail}
                className="w-full rounded-md border px-3 py-2 text-sm sm:w-auto"
              >
                ปิดรายการ
              </button>
            </div>
          </div>

          {detailLoading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              กำลังโหลดรายการเบิก…
            </p>
          )}

          {detailError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
            >
              {detailError}
            </div>
          )}

          {!detailLoading && !detailError && selectedDetailRows.length === 0 && (
            <div className="rounded-md border bg-gray-50 p-6 text-center text-sm text-muted-foreground">
              ไม่พบรายการเบิกของกลุ่มนี้
            </div>
          )}

          {!detailLoading && selectedDetailRows.length > 0 && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
                <div className="rounded-lg border bg-gray-50 p-3 md:p-4">
                  <p className="text-sm text-muted-foreground">จำนวนทะเบียน</p>
                  <p className="text-xl font-bold md:text-2xl">
                    {detailStats.uniquePlateCount.toLocaleString()}
                  </p>
                </div>

                <div className="rounded-lg border bg-gray-50 p-3 md:p-4">
                  <p className="text-sm text-muted-foreground">
                    จำนวนรหัสสินค้า
                  </p>
                  <p className="text-xl font-bold md:text-2xl">
                    {detailStats.uniqueProductCodeCount.toLocaleString()}
                  </p>
                </div>

                <div className="rounded-lg border bg-gray-50 p-3 md:p-4">
                  <p className="text-sm text-muted-foreground">
                    จำนวนบรรทัดเบิก
                  </p>
                  <p className="text-xl font-bold md:text-2xl">
                    {detailStats.productCodeCount.toLocaleString()}
                  </p>
                </div>

                <div className="rounded-lg border bg-gray-50 p-3 md:p-4">
                  <p className="text-sm text-muted-foreground">ยอดรวม</p>
                  <p className="text-xl font-bold md:text-2xl">
                    {formatNumber(detailStats.totalCost)}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border bg-white">
                <div className="border-b bg-gray-50 p-4">
                  <h3 className="font-semibold">สรุปตามรหัสสินค้า</h3>
                  <p className="text-sm text-muted-foreground">
                    แสดงหน้า ละ 10 รายการ เรียงจาก Cost สูงสุด
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-[900px] w-full text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 text-left">รหัสสินค้า</th>
                        <th className="px-4 py-3 text-left">ชื่อสินค้า</th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="จำนวนบรรทัด" tip="จำนวนครั้งที่เบิกสินค้านี้ (นับตาม row ใน stock)" />
                        </th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="จำนวนครั้ง" tip="จำนวน transaction ที่มีสินค้านี้ (นับตาม วันที่ + ทะเบียน)" />
                        </th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="จำนวนจ่าย" tip="จำนวนที่จ่ายออกจริง (หน่วยตามสินค้า เช่น เส้น / ชิ้น)" />
                        </th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="ราคาทุน (เฉลี่ย)" tip="ราคาทุนต่อหน่วย เฉลี่ยจากทุก row ของสินค้านี้" />
                        </th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="ยอดรวม" tip="ยอดรวมค่าใช้จ่ายจริงของสินค้านี้ทั้งหมด" />
                        </th>
                        <th className="px-4 py-3 text-right">
                          <ColHeader label="%" tip="สัดส่วน Total Cost ของสินค้านี้ เทียบกับยอดรวมทั้งกลุ่ม" />
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {paginatedProductCodeSummary.map((item) => (
                        <tr key={`${item.รหัสสินค้า}-${item.ชื่อสินค้า}`}>
                          <td className="whitespace-nowrap px-4 py-3 font-medium">
                            {item.รหัสสินค้า}
                          </td>
                          <td className="px-4 py-3">{item.ชื่อสินค้า}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {item.count_product_code.toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {item.transaction_count.toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {formatNumber(item.actual_issue)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {formatNumber(item.avg_ราคาทุน)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-bold">
                            {formatNumber(item.total_cost)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {item.percentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <PaginationControl
                  page={summaryPage}
                  totalPages={summaryTotalPages}
                  onChange={setSummaryPage}
                />
              </div>

              <div className="overflow-hidden rounded-lg border bg-white">
                <div className="flex items-center justify-between border-b bg-gray-50 p-4">
                  <div>
                    <h3 className="font-semibold">รายการตามวันที่ + ทะเบียน</h3>
                    <p className="text-sm text-muted-foreground">
                      แสดงหน้าละ 10 รายการ เรียงจากยอดสูงสุด กดเพื่อดูสินค้า
                    </p>
                  </div>
                </div>

                <div className="space-y-3 p-3 md:p-4">
                  {paginatedTransactions.map((transaction, transactionIndex) => {
                    const items = transaction.items || []
                    const transactionKey = `${transaction.วันที่}-${transaction.ทะเบียน}-${transactionPage}-${transactionIndex}`
                    const isOpen = !!openTransactions[transactionKey]

                    return (
                      <div
                        key={transactionKey}
                        className="overflow-hidden rounded-lg border bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => toggleTransaction(transactionKey)}
                          aria-expanded={isOpen}
                          className="w-full border-b bg-gray-50 p-4 text-left transition hover:bg-gray-100"
                        >
                          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                            <div>
                              <p className="text-sm text-muted-foreground">
                                วันที่ | ทะเบียน
                              </p>
                              <p className="font-semibold">
                                {transaction.วันที่} | {transaction.ทะเบียน}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {items.length.toLocaleString()} รายการ
                              </p>
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-xs lg:min-w-[420px]">
                              <div className="rounded-md bg-white p-2">
                                <p className="text-muted-foreground">จำนวนจ่าย</p>
                                <p className="font-bold">
                                  {formatNumber(transaction.actual_issue)}
                                </p>
                              </div>

                              <div className="rounded-md bg-white p-2">
                                <p className="text-muted-foreground">ยอดรวม</p>
                                <p className="font-bold">
                                  {formatNumber(transaction.total_cost)}
                                </p>
                              </div>

                              <div className="rounded-md bg-white p-2">
                                <p className="text-muted-foreground">%</p>
                                <p className="font-bold">
                                  {transaction.percentage.toFixed(1)}%
                                </p>
                              </div>
                            </div>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="overflow-x-auto">
                            <table className="min-w-[760px] w-full text-sm">
                              <thead className="bg-white text-xs uppercase text-muted-foreground">
                                <tr>
                                  <th className="px-4 py-3 text-left">รหัสสินค้า</th>
                                  <th className="px-4 py-3 text-left">ชื่อสินค้า</th>
                                  <th className="px-4 py-3 text-right">จำนวนจ่าย</th>
                                  <th className="px-4 py-3 text-right">ยอดรวม</th>
                                  <th className="px-4 py-3 text-right">บรรทัด</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y">
                                {items.map((item) => (
                                  <tr key={`${transactionKey}-${item.รหัสสินค้า}-${item.ชื่อสินค้า}`}>
                                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                                      {item.รหัสสินค้า}
                                    </td>
                                    <td className="px-4 py-3">{item.ชื่อสินค้า}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right">
                                      {formatNumber(item.actual_issue)}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right font-bold">
                                      {formatNumber(item.total_cost)}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right">
                                      {item.row_count.toLocaleString()}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                <PaginationControl
                  page={transactionPage}
                  totalPages={transactionTotalPages}
                  onChange={setTransactionPage}
                />
              </div>
            </div>
          )}
        </div>
      )}
      </>
      )}
    </div>
  )
}
