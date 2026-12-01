"use client"

import { useState } from "react"
import { Loader2, Plus, RotateCcw, Save, Trash2, Users, X } from "lucide-react"
import type { FleetPivotRow } from "@/lib/budget-check"
import { ownerOf } from "@/lib/fleet-owners"

// ผู้ดูแลฟลีท as an ERP master-data screen (user 30/11/69): header with record status, toolbar, a bordered grid
// (ลำดับ · ชื่อ · ฟลีทที่ดูแล · จำนวน · ลบ) and a status bar. Assigning fleets happens here only; the VS table
// under it stays a read-only report.
export type Owner = { nick: string; fleets: string[] }

const CELL = "border-b border-gray-200 px-3 py-2 align-middle dark:border-white/8"
const HEAD = "border-b border-gray-300 px-3 py-2 text-left text-[12px] font-semibold text-gray-600 dark:border-white/12 dark:text-gray-400"

export function OwnerEditor({ draft, saved, rows, source, warn, when, saving, msg, onRename, onRemove, onAdd, onMove, onReset, onSave }: {
  draft: Owner[]; saved: Owner[]; rows: FleetPivotRow[]; source: string; warn?: string; when: string | null
  saving: boolean; msg: { ok: boolean; text: string } | null
  onRename: (i: number, nick: string) => void; onRemove: (i: number) => void; onAdd: (nick: string) => boolean
  onMove: (atms: string, to: number | null) => void; onReset: () => void; onSave: () => void
}) {
  const [newNick, setNewNick] = useState("")
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft)
  const label = new Map(rows.filter((r) => r.atms).map((r) => [r.atms, r.fleet]))
  const fleets = [...label.keys()]
  const unassigned = fleets.filter((f) => !ownerOf(draft, f))
  const assigned = draft.reduce((n, o) => n + o.fleets.length, 0)
  const nameOf = (atms: string) => label.get(atms) ?? atms
  const add = () => { if (onAdd(newNick)) setNewNick("") }

  const badge = dirty
    ? { text: "แก้ไขอยู่ · ยังไม่บันทึก", cls: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300" }
    : source === "saved"
      ? { text: "บันทึกแล้ว", cls: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" }
      : { text: "ค่าตั้งต้น", cls: "border-gray-300 bg-gray-50 text-gray-700 dark:border-white/15 dark:bg-white/5 dark:text-gray-300" }

  return (
    <section aria-label="ผู้ดูแลฟลีท" className="overflow-hidden rounded-md border border-gray-300 bg-white dark:border-white/12 dark:bg-[#0d0f18]">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-300 bg-gray-50 px-4 py-2.5 dark:border-white/12 dark:bg-white/4">
        <span className="grid h-8 w-8 place-items-center rounded border border-gray-300 bg-white text-gray-600 dark:border-white/15 dark:bg-white/5 dark:text-gray-300">
          <Users size={16} aria-hidden="true" />
        </span>
        <div className="grid leading-tight">
          <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">ผู้ดูแลฟลีท</h2>
          <span className="text-[12px] text-gray-500 dark:text-gray-400">ทีม VS · รถบริษัท ML / MS ลาดกระบัง</span>
        </div>
        <span className={`rounded border px-2 py-0.5 text-[12px] font-medium ${badge.cls}`}>{badge.text}</span>
        <span className="ml-auto text-[12px] text-gray-500 tabular-nums dark:text-gray-400">
          {source === "saved" && when ? `บันทึกล่าสุด ${when}` : "ยังไม่เคยบันทึก"}
        </span>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2 dark:border-white/8">
        <input value={newNick} onChange={(e) => setNewNick(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add() }}
          placeholder="ชื่อเล่นผู้ดูแลคนใหม่" maxLength={30} aria-label="ชื่อเล่นผู้ดูแลคนใหม่"
          className="h-8 w-44 rounded border border-gray-300 bg-white px-2 text-[13px] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 dark:border-white/15 dark:bg-transparent" />
        <button type="button" onClick={add} disabled={!newNick.trim()}
          className="inline-flex h-8 items-center gap-1.5 rounded border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10">
          <Plus size={14} aria-hidden="true" /> เพิ่มผู้ดูแล
        </button>
        <span className="ml-auto inline-flex items-center gap-2">
          <button type="button" onClick={onReset} disabled={!dirty || saving}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10">
            <RotateCcw size={14} aria-hidden="true" /> ยกเลิกที่แก้
          </button>
          <button type="button" onClick={onSave} disabled={!dirty || saving || !!warn} title={warn ? "อ่านรายชื่อที่บันทึกไว้ไม่ได้ บันทึกตอนนี้จะทับของเดิม รีเฟรชก่อน" : undefined}
            className="inline-flex h-8 items-center gap-1.5 rounded bg-blue-700 px-3 text-[13px] font-semibold text-white hover:bg-blue-800 disabled:opacity-40 dark:bg-blue-600 dark:hover:bg-blue-500">
            {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
            บันทึก
          </button>
        </span>
      </div>

      {/* Grid */}
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse sm:min-w-[680px] sm:table-auto text-[13px]">
          <thead className="bg-gray-50 dark:bg-white/3">
            <tr>
              <th scope="col" className={`${HEAD} hidden w-12 text-center sm:table-cell`}>ลำดับ</th>
              <th scope="col" className={`${HEAD} w-28 sm:w-44`}>ชื่อผู้ดูแล</th>
              <th scope="col" className={HEAD}>ฟลีทที่ดูแล</th>
              <th scope="col" className={`${HEAD} hidden w-20 text-right sm:table-cell`}>จำนวน</th>
              <th scope="col" className={`${HEAD} w-12 text-center`}>ลบ</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((o, i) => {
              const changed = JSON.stringify(o) !== JSON.stringify(saved[i])
              const others = draft.map((x, j) => ({ x, j })).filter(({ x, j }) => j !== i && x.fleets.length)
              return (
                <tr key={i} className={changed ? "bg-amber-50/60 dark:bg-amber-950/15" : "hover:bg-gray-50 dark:hover:bg-white/3"}>
                  <td className={`${CELL} hidden text-center text-gray-500 tabular-nums sm:table-cell`}>
                    <span className={`inline-block border-l-2 pl-1.5 ${changed ? "border-amber-500" : "border-transparent"}`}>{i + 1}</span>
                  </td>
                  <td className={CELL}>
                    <label className="flex h-8 items-center rounded border border-gray-300 bg-white px-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 dark:border-white/15 dark:bg-transparent">
                      <span className="text-gray-500">คุณ</span>
                      <input value={o.nick} onChange={(e) => onRename(i, e.target.value)} maxLength={30} aria-label={`ชื่อผู้ดูแลลำดับ ${i + 1}`}
                        className="w-0 min-w-0 flex-1 bg-transparent pl-1 font-semibold text-gray-900 outline-none dark:text-white" />
                    </label>
                  </td>
                  <td className={CELL}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {o.fleets.map((f) => (
                        <span key={f} className="inline-flex h-7 items-center gap-1 rounded border border-gray-300 bg-gray-50 pl-2 text-[12px] text-gray-800 dark:border-white/15 dark:bg-white/5 dark:text-gray-200">
                          {nameOf(f)}
                          <button type="button" onClick={() => onMove(f, null)} aria-label={`เอา ${nameOf(f)} ออกจากคุณ${o.nick}`}
                            className="grid h-7 w-6 place-items-center rounded-r text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200">
                            <X size={12} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      <select value="" onChange={(e) => { if (e.target.value) onMove(e.target.value, i) }}
                        disabled={!unassigned.length && !others.length} aria-label={`เพิ่มฟลีทให้คุณ${o.nick}`}
                        className="h-7 rounded border border-dashed border-gray-300 bg-transparent px-1.5 text-[12px] text-blue-700 disabled:opacity-40 dark:border-white/15 dark:bg-[#0d0f18] dark:text-blue-300">
                        <option value="">+ เพิ่มฟลีท</option>
                        {unassigned.length > 0 && (
                          <optgroup label="ยังไม่มีคนดูแล">
                            {unassigned.map((f) => <option key={f} value={f}>{nameOf(f)}</option>)}
                          </optgroup>
                        )}
                        {others.map(({ x, j }) => (
                          <optgroup key={j} label={`ย้ายจากคุณ${x.nick}`}>
                            {x.fleets.map((f) => <option key={f} value={f}>{nameOf(f)}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className={`${CELL} hidden text-right tabular-nums sm:table-cell`}>{o.fleets.length}</td>
                  <td className={`${CELL} text-center`}>
                    <button type="button" onClick={() => onRemove(i)} aria-label={`ลบคุณ${o.nick} ฟลีทที่ดูแลจะกลับไปเป็นยังไม่มีคนดูแล`}
                      className="grid h-8 w-8 place-items-center rounded text-gray-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30 dark:hover:text-red-400">
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              )
            })}
            <tr className="bg-gray-50/70 dark:bg-white/2">
              <td className={`${CELL} hidden text-center text-gray-400 sm:table-cell`}>—</td>
              <th scope="row" className={`${CELL} text-left font-medium text-gray-600 dark:text-gray-300`}>ยังไม่มีคนดูแล</th>
              <td className={CELL}>
                {unassigned.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {unassigned.map((f) => (
                      <span key={f} className="inline-flex h-7 items-center rounded border border-amber-300 bg-amber-50 px-2 text-[12px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{nameOf(f)}</span>
                    ))}
                  </div>
                ) : <span className="text-gray-500 dark:text-gray-400">ครบทุกฟลีท</span>}
              </td>
              <td className={`${CELL} hidden text-right tabular-nums sm:table-cell ${unassigned.length ? "font-semibold text-amber-700 dark:text-amber-400" : ""}`}>{unassigned.length}</td>
              <td className={CELL} />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Status bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-gray-50 px-4 py-2 text-[12px] text-gray-600 tabular-nums dark:bg-white/3 dark:text-gray-400">
        <span>ผู้ดูแล {draft.length} คน</span>
        <span>ฟลีททั้งหมด {fleets.length}</span>
        <span>มีคนดูแล {assigned}</span>
        <span className={unassigned.length ? "font-semibold text-amber-700 dark:text-amber-400" : ""}>ไม่มีคนดูแล {unassigned.length}</span>
        {msg ? (
          <span role="status" className={`ml-auto font-medium ${msg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{msg.text}</span>
        ) : warn ? (
          <span className="ml-auto text-amber-700 dark:text-amber-400">อ่านรายชื่อที่บันทึกไว้ไม่ได้ ใช้รายชื่อตั้งต้นไปก่อน บันทึกไม่ได้จนกว่าจะรีเฟรชแล้วอ่านได้ ({warn})</span>
        ) : dirty ? (
          <span className="ml-auto text-amber-700 dark:text-amber-400">กดบันทึกแล้วทุกคนจะเห็นรายชื่อใหม่</span>
        ) : null}
      </div>
    </section>
  )
}
