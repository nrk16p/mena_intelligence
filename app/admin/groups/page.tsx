"use client"

import { useEffect, useState } from "react"
import { Plus, Pencil, Trash2, X, Check } from "lucide-react"

const SECTION_KEYS = [
  { key: "vehicle",      label: "Vehicle" },
  { key: "fuel",         label: "Fuel" },
  { key: "ops",          label: "Ops" },
  { key: "mixer",        label: "Mixer" },
  { key: "procurement",  label: "Procurement" },
  { key: "maintenance",  label: "Maintenance" },
  { key: "safety",       label: "Safety" },
  { key: "gps",          label: "GPS" },
  { key: "budget",       label: "ควบคุมงบประมาณ" },
  { key: "budget_vs_lb", label: "ควบคุมงบ · VS ลาดกระบัง (ศลบ)" },
  { key: "budget_vs_sb", label: "ควบคุมงบ · VS สระบุรี (สสบ)" },
  { key: "lkb_delivery", label: "ผลงานจัดส่งลาดกระบัง" },
]

type Group = {
  _id: string
  name: string
  is_admin: boolean
  access: string[]
}

type FormState = {
  name: string
  is_admin: boolean
  access: string[]
}

const EMPTY_FORM: FormState = { name: "", is_admin: false, access: [] }

const LAST_ADMIN_MSG = "ต้องมีกลุ่ม Admin อย่างน้อย 1 กลุ่ม ไม่งั้นจะไม่มีใครเข้าหน้าตั้งค่าได้"

function sectionLabel(key: string) {
  return SECTION_KEYS.find((s) => s.key === key)?.label ?? key
}

function errorText(status: number, action: string) {
  if (status === 403) return `ไม่มีสิทธิ์${action} ลองออกแล้วเข้าระบบใหม่`
  if (status === 400) return `${action}ไม่สำเร็จ ข้อมูลไม่ถูกต้อง รีเฟรชหน้าแล้วลองใหม่`
  return `${action}ไม่สำเร็จ ลองใหม่อีกครั้ง`
}

type RawUser = { group_ids?: unknown[]; group_id?: unknown }

export default function AdminGroupsPage() {
  const [groups, setGroups] = useState<Group[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  // Member count per group id; null when the users list could not be read.
  const [memberCount, setMemberCount] = useState<Record<string, number> | null>(null)

  async function load() {
    setLoading(true)
    setLoadError(false)
    try {
      const r = await fetch("/api/admin/groups")
      if (!r.ok) throw new Error(String(r.status))
      const res = await r.json()
      setGroups(
        (res.data ?? []).map((g: Group) => ({
          ...g,
          _id: String(g._id),
          access: Array.isArray(g.access) ? g.access : [],
        }))
      )
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
    // Member counts are extra info — the page still works without them.
    try {
      const r = await fetch("/api/admin/users")
      if (!r.ok) throw new Error(String(r.status))
      const res = await r.json()
      const counts: Record<string, number> = {}
      for (const u of (res.data ?? []) as RawUser[]) {
        const ids = Array.isArray(u.group_ids) && u.group_ids.length ? u.group_ids : u.group_id ? [u.group_id] : []
        for (const id of new Set(ids.map(String))) counts[id] = (counts[id] ?? 0) + 1
      }
      setMemberCount(counts)
    } catch {
      setMemberCount(null)
    }
  }

  const adminCount = groups.filter((g) => g.is_admin).length
  const isLastAdmin = (id: string | null) =>
    !!id && adminCount <= 1 && !!groups.find((g) => g._id === id)?.is_admin

  useEffect(() => { load() }, [])

  function toggleAccess(key: string) {
    setForm((f) => ({
      ...f,
      access: f.access.includes(key) ? f.access.filter((k) => k !== key) : [...f.access, key],
    }))
  }

  async function handleSave() {
    if (saving || !form.name.trim()) return
    if (!form.is_admin && isLastAdmin(editingId)) {
      setFormError(LAST_ADMIN_MSG)
      return
    }
    setSaving(true)
    setFormError(null)
    const body = { ...form, name: form.name.trim() }
    try {
      const res = await fetch("/api/admin/groups", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId ? { id: editingId, ...body } : body),
      })
      if (!res.ok) {
        // Keep the form open so the admin doesn't lose what they typed.
        setFormError(errorText(res.status, "บันทึกกลุ่ม"))
        return
      }
      setShowForm(false)
      setEditingId(null)
      setForm(EMPTY_FORM)
      await load()
    } catch {
      setFormError("เชื่อมต่อไม่ได้ ลองกดบันทึกอีกครั้ง")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(group: Group) {
    const id = group._id
    if (isLastAdmin(id)) {
      setListError(LAST_ADMIN_MSG)
      return
    }
    const n = memberCount?.[id]
    const who = n == null ? "ผู้ใช้ในกลุ่มนี้" : n > 0 ? `ผู้ใช้ ${n} คนในกลุ่มนี้` : ""
    const msg = who
      ? `ลบกลุ่ม "${group.name}"? ${who}จะเสียสิทธิ์ของกลุ่มนี้`
      : `ลบกลุ่ม "${group.name}"? (ไม่มีผู้ใช้ในกลุ่มนี้)`
    if (!confirm(msg)) return
    setDeleting(id)
    setListError(null)
    try {
      const res = await fetch("/api/admin/groups", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      })
      if (!res.ok) {
        setListError(errorText(res.status, "ลบกลุ่ม"))
        return
      }
      if (editingId === id) {
        setShowForm(false)
        setEditingId(null)
        setForm(EMPTY_FORM)
      }
      await load()
    } catch {
      setListError("เชื่อมต่อไม่ได้ ลองลบอีกครั้ง")
    } finally {
      setDeleting(null)
    }
  }

  function startEdit(group: Group) {
    setEditingId(group._id)
    setForm({ name: group.name, is_admin: group.is_admin, access: [...(group.access ?? [])] })
    setFormError(null)
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormError(null)
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">กลุ่มสิทธิ์</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            กำหนดว่าแต่ละกลุ่มเข้าถึงส่วนใดของระบบได้บ้าง
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => { setEditingId(null); setForm(EMPTY_FORM); setFormError(null); setShowForm(true) }}
            className="flex shrink-0 items-center gap-2 rounded-lg bg-gray-900 dark:bg-white px-3 py-2 text-sm font-medium text-white dark:text-gray-900 hover:opacity-80 transition-opacity"
          >
            <Plus size={14} />
            สร้างกลุ่มใหม่
          </button>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div className="mb-6 rounded-xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/20 p-4">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-white mb-3">
            {editingId ? "แก้ไขกลุ่ม" : "สร้างกลุ่มใหม่"}
          </h2>
          <div className="space-y-3">
            <div>
              <label htmlFor="group-name" className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">ชื่อกลุ่ม</label>
              <input
                id="group-name"
                type="text"
                value={form.name}
                onChange={(e) => { setForm((f) => ({ ...f, name: e.target.value })); setFormError(null) }}
                onKeyDown={(e) => { if (e.key === "Enter") handleSave() }}
                placeholder="เช่น Fuel Team, OPS Team"
                className="block w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_admin"
                checked={form.is_admin}
                disabled={form.is_admin && isLastAdmin(editingId)}
                onChange={(e) => setForm((f) => ({ ...f, is_admin: e.target.checked }))}
                className="rounded disabled:opacity-50"
              />
              <label htmlFor="is_admin" className="text-sm text-gray-700 dark:text-gray-300">
                Admin (เข้าถึงได้ทุกส่วน)
              </label>
            </div>
            {form.is_admin && isLastAdmin(editingId) && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{LAST_ADMIN_MSG}</p>
            )}

            {!form.is_admin && (
              <div>
                <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">ส่วนที่เข้าถึงได้</p>
                <div className="flex flex-wrap gap-2">
                  {SECTION_KEYS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={form.access.includes(key)}
                      onClick={() => toggleAccess(key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                        form.access.includes(key)
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "bg-white dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {formError && <p role="alert" className="text-xs text-red-500">{formError}</p>}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !form.name.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-gray-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-gray-900 hover:opacity-80 disabled:opacity-40 transition-opacity"
              >
                <Check size={13} />
                {saving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              <button
                type="button"
                onClick={closeForm}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-white/10 px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/6 transition-colors"
              >
                <X size={13} />
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Groups list */}
      {listError && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/20 px-3 py-2 text-xs text-red-600 dark:text-red-400">
          {listError}
        </p>
      )}
      <div className="space-y-3">
        {!loadError && groups.map((group) => (
          <div
            key={group._id}
            className="rounded-xl border border-gray-200 dark:border-white/8 bg-white dark:bg-[#0f1117] px-4 py-3 flex items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="font-semibold text-gray-900 dark:text-white break-words">{group.name}</span>
                {group.is_admin && (
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/30 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Admin
                  </span>
                )}
                {memberCount && (
                  <span className="text-xs text-gray-400">{(memberCount[group._id] ?? 0).toLocaleString("th-TH")} คน</span>
                )}
              </div>
              {!group.is_admin && (
                <div className="flex flex-wrap gap-1">
                  {group.access.length === 0 ? (
                    <span className="text-xs text-gray-400">ยังไม่ได้เลือกส่วนที่เข้าได้</span>
                  ) : (
                    group.access.map((key) => (
                      <span
                        key={key}
                        className="rounded-full bg-gray-100 dark:bg-white/8 px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300"
                      >
                        {sectionLabel(key)}
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => startEdit(group)}
                aria-label={`แก้ไขกลุ่ม ${group.name}`}
                title={`แก้ไขกลุ่ม ${group.name}`}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/8 hover:text-gray-700 dark:hover:text-white transition-colors"
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(group)}
                disabled={deleting === group._id || isLastAdmin(group._id)}
                aria-label={`ลบกลุ่ม ${group.name}`}
                title={isLastAdmin(group._id) ? LAST_ADMIN_MSG : `ลบกลุ่ม ${group.name}`}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-500 transition-colors disabled:opacity-40"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
        {loading && groups.length === 0 && <p className="text-center text-sm text-gray-400 py-8">กำลังโหลด...</p>}
        {!loading && loadError && (
          <div className="text-center py-8">
            <p className="text-sm text-red-500">โหลดกลุ่มสิทธิ์ไม่สำเร็จ</p>
            <button
              type="button"
              onClick={load}
              className="mt-2 rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/6"
            >
              ลองใหม่
            </button>
          </div>
        )}
        {!loading && !loadError && groups.length === 0 && (
          <p className="text-center text-sm text-gray-400 py-8">ยังไม่มีกลุ่มสิทธิ์</p>
        )}
      </div>
    </div>
  )
}
