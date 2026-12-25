"use client"

import { useEffect, useMemo, useState } from "react"
import { useSession } from "next-auth/react"
import { ChevronLeft, ChevronRight, Search } from "lucide-react"

type AppUser = {
  _id: string
  email: string
  name: string
  image: string
  group_ids: string[]
  last_seen: string
  /** Access comes only from the old single group_id field. */
  legacy: boolean
}

type Group = {
  _id: string
  name: string
  is_admin: boolean
  access: string[]
}

type RawUser = Omit<AppUser, "group_ids" | "legacy"> & { group_ids?: unknown[]; group_id?: unknown }

type RowStatus = { kind: "saved" | "error"; msg: string }

const ALLOWED_EMAIL = /^[^@\s]+@menatransport\.co\.th$/i
const PAGE_SIZE = 25

async function fetchJson(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

// lib/permissions.ts still honours the legacy single group_id when group_ids is empty,
// so show that too. Drop ids whose group was deleted — they give no access.
function normaliseUser(u: RawUser, validIds: Set<string>): AppUser {
  const hasList = Array.isArray(u.group_ids) && u.group_ids.length > 0
  const raw = hasList ? (u.group_ids as unknown[]) : u.group_id ? [u.group_id] : []
  const group_ids = [...new Set(raw.map(String))].filter((id) => validIds.has(id))
  return { ...u, group_ids, legacy: !hasList && group_ids.length > 0 }
}

function sameSet(a: string[], b: string[]) {
  if (a.length !== b.length) return false
  const s = new Set(a)
  return b.every((x) => s.has(x))
}

function saveErrorText(status: number) {
  if (status === 403) return "ไม่มีสิทธิ์แก้ไข ลองออกแล้วเข้าระบบใหม่"
  if (status === 400 || status === 404) return "ไม่พบกลุ่มที่เลือก รีเฟรชหน้าแล้วลองใหม่"
  return "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"
}

function addErrorText(status: number) {
  if (status === 409) return "อีเมลนี้มีในรายชื่อแล้ว"
  if (status === 400) return "อีเมลหรือกลุ่มไม่ถูกต้อง"
  if (status === 403) return "ไม่มีสิทธิ์เพิ่มผู้ใช้"
  return "เพิ่มไม่สำเร็จ ลองใหม่อีกครั้ง"
}

export default function AdminUsersPage() {
  const { data: session } = useSession()
  const myEmail = session?.user?.email?.toLowerCase() ?? null

  const [users, setUsers] = useState<AppUser[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [pendingGroups, setPendingGroups] = useState<Record<string, string[]>>({})
  const [rowStatus, setRowStatus] = useState<Record<string, RowStatus>>({})
  // Row order is fixed from the first load so a saved row doesn't jump away.
  const [order, setOrder] = useState<string[]>([])

  const [search, setSearch] = useState("")
  const [onlyUnassigned, setOnlyUnassigned] = useState(false)
  const [page, setPage] = useState(0)

  const [addEmail, setAddEmail] = useState("")
  const [addGroupIds, setAddGroupIds] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  async function loadUsers() {
    setLoading(true)
    setLoadError(false)
    try {
      const [u, g] = await Promise.all([fetchJson("/api/admin/users"), fetchJson("/api/admin/groups")])
      const fetchedGroups: Group[] = (g.data ?? []).map((gr: Group) => ({
        ...gr,
        _id: String(gr._id),
        access: Array.isArray(gr.access) ? gr.access : [],
      }))
      const validIds = new Set(fetchedGroups.map((gr) => gr._id))
      const fetchedUsers: AppUser[] = (u.data ?? []).map((user: RawUser) => normaliseUser(user, validIds))
      setUsers(fetchedUsers)
      setGroups(fetchedGroups)
      // Keep unsaved edits on other rows when we reload (e.g. after adding a user).
      setPendingGroups((prev) => {
        const next: Record<string, string[]> = {}
        for (const user of fetchedUsers) {
          next[user.email] = (prev[user.email] ?? user.group_ids).filter((id) => validIds.has(id))
        }
        return next
      })
      setOrder((prev) => {
        const emails = fetchedUsers.map((x) => x.email)
        // First load: unassigned users on top, same as before.
        if (!prev.length) {
          return [
            ...fetchedUsers.filter((x) => !x.group_ids.length),
            ...fetchedUsers.filter((x) => x.group_ids.length),
          ].map((x) => x.email)
        }
        const known = new Set(prev)
        const fresh = emails.filter((e) => !known.has(e))
        const present = new Set(emails)
        return [...fresh, ...prev.filter((e) => present.has(e))]
      })
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadUsers() }, [])

  const isDirty = (user: AppUser) => !sameSet(pendingGroups[user.email] ?? user.group_ids, user.group_ids)
  const dirtyCount = users.filter(isDirty).length

  useEffect(() => {
    if (!dirtyCount) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirtyCount])

  async function addUser(e?: React.FormEvent) {
    e?.preventDefault()
    const email = addEmail.trim().toLowerCase()
    if (adding || !email) return
    if (!ALLOWED_EMAIL.test(email)) {
      setAddError("ใช้อีเมล @menatransport.co.th เท่านั้น (อีเมลอื่นเข้าระบบไม่ได้)")
      return
    }
    setAdding(true)
    setAddError(null)
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, group_ids: addGroupIds }),
      })
      if (!res.ok) {
        setAddError(addErrorText(res.status))
        return
      }
      setAddEmail("")
      setAddGroupIds([])
      await loadUsers()
    } catch {
      setAddError("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง")
    } finally {
      setAdding(false)
    }
  }

  function toggleAddGroup(groupId: string) {
    setAddGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    )
  }

  function toggleGroup(email: string, groupId: string) {
    setRowStatus((prev) => {
      if (!prev[email]) return prev
      const next = { ...prev }
      delete next[email]
      return next
    })
    setPendingGroups((prev) => {
      const current = prev[email] ?? []
      const next = current.includes(groupId)
        ? current.filter((id) => id !== groupId)
        : [...current, groupId]
      return { ...prev, [email]: next }
    })
  }

  const adminGroupIds = useMemo(
    () => new Set(groups.filter((g) => g.is_admin).map((g) => g._id)),
    [groups]
  )
  const hasAdmin = (ids: string[]) => ids.some((id) => adminGroupIds.has(id))

  async function saveUser(email: string) {
    const user = users.find((u) => u.email === email)
    if (!user) return
    const group_ids = pendingGroups[email] ?? []

    if (hasAdmin(user.group_ids) && !hasAdmin(group_ids)) {
      const adminsLeft = users.filter((u) => u.email !== email && hasAdmin(u.group_ids)).length
      if (adminsLeft === 0) {
        setRowStatus((prev) => ({
          ...prev,
          [email]: { kind: "error", msg: "ต้องมีผู้ใช้ในกลุ่ม Admin อย่างน้อย 1 คน" },
        }))
        return
      }
      if (
        email.toLowerCase() === myEmail &&
        !confirm("กำลังเอากลุ่ม Admin ออกจากบัญชีตัวเอง บันทึกแล้วจะเข้าหน้าตั้งค่านี้ไม่ได้อีก ยืนยันไหม?")
      ) return
    }

    setSaving(email)
    setRowStatus((prev) => {
      const next = { ...prev }
      delete next[email]
      return next
    })
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, group_ids }),
      })
      if (!res.ok) {
        setRowStatus((prev) => ({ ...prev, [email]: { kind: "error", msg: saveErrorText(res.status) } }))
        return
      }
      setUsers((prev) => prev.map((u) => (u.email === email ? { ...u, group_ids: [...group_ids], legacy: false } : u)))
      if (user.legacy && !group_ids.length) {
        // Backend PATCH only clears group_ids; the old group_id field still grants access.
        setRowStatus((prev) => ({
          ...prev,
          [email]: { kind: "error", msg: "บันทึกแล้ว แต่บัญชีนี้ยังมีสิทธิ์จากกลุ่มแบบเก่าค้างอยู่ แจ้งทีม IT ให้ล้างให้" },
        }))
        return
      }
      setRowStatus((prev) => ({ ...prev, [email]: { kind: "saved", msg: "บันทึกแล้ว" } }))
      setTimeout(() => {
        setRowStatus((prev) => {
          if (prev[email]?.kind !== "saved") return prev
          const next = { ...prev }
          delete next[email]
          return next
        })
      }, 2500)
    } catch {
      setRowStatus((prev) => ({ ...prev, [email]: { kind: "error", msg: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง" } }))
    } finally {
      setSaving(null)
    }
  }

  const byEmail = useMemo(() => new Map(users.map((u) => [u.email, u])), [users])
  const ordered = order.map((e) => byEmail.get(e)).filter((u): u is AppUser => !!u)
  const unassignedCount = users.filter((u) => !u.group_ids.length).length

  const q = search.trim().toLowerCase()
  const filtered = ordered.filter((u) => {
    if (onlyUnassigned && u.group_ids.length) return false
    if (!q) return true
    return u.email.toLowerCase().includes(q) || (u.name ?? "").toLowerCase().includes(q)
  })
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)

  function saveButton(user: AppUser, dirty: boolean) {
    return (
      <button
        type="button"
        onClick={() => saveUser(user.email)}
        disabled={saving === user.email || !dirty}
        className="rounded-lg bg-gray-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-gray-900 hover:opacity-80 disabled:opacity-40 transition-opacity whitespace-nowrap"
      >
        {saving === user.email ? "กำลังบันทึก..." : "บันทึก"}
      </button>
    )
  }

  function statusText(user: AppUser, dirty: boolean) {
    const st = rowStatus[user.email]
    if (st) {
      return (
        <p role="status" className={`mt-1 text-xs ${st.kind === "error" ? "text-red-500" : "text-emerald-600 dark:text-emerald-400"}`}>
          {st.msg}
        </p>
      )
    }
    if (dirty) return <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">ยังไม่บันทึก</p>
    return null
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">จัดการผู้ใช้งาน</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          กำหนดกลุ่มสิทธิ์ให้กับแต่ละผู้ใช้ (เลือกได้หลายกลุ่ม) ติ๊กแล้วกดบันทึกทีละแถว
        </p>
      </div>

      {/* Add user form */}
      <form
        onSubmit={addUser}
        noValidate
        className="mb-6 rounded-xl border border-gray-200 dark:border-white/8 bg-white dark:bg-[#0f1117] p-4"
      >
        <label htmlFor="add-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
          เพิ่มผู้ใช้ใหม่
        </label>
        <div className="flex flex-wrap gap-3 items-start">
          <input
            id="add-email"
            type="email"
            placeholder="อีเมล @menatransport.co.th"
            value={addEmail}
            onChange={(e) => { setAddEmail(e.target.value); setAddError(null) }}
            className="flex-1 min-w-48 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-sm text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1 items-center pt-1.5">
            {groups.map((g) => (
              <label key={g._id} className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={addGroupIds.includes(g._id)}
                  onChange={() => toggleAddGroup(g._id)}
                  className="h-3.5 w-3.5 rounded border-gray-300 dark:border-white/20 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 bg-white dark:bg-white/10"
                />
                <span className="text-xs text-gray-700 dark:text-gray-300">{g.name}</span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={adding || !addEmail.trim()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {adding ? "กำลังเพิ่ม..." : "+ เพิ่มผู้ใช้"}
          </button>
        </div>
        {addError && <p role="alert" className="mt-2 text-xs text-red-500">{addError}</p>}
      </form>

      {/* Search + filter */}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            aria-label="ค้นหาผู้ใช้"
            placeholder="ค้นหาชื่อหรืออีเมล"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0) }}
            className="block w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 pl-8 pr-3 py-2 text-sm text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            checked={onlyUnassigned}
            onChange={(e) => { setOnlyUnassigned(e.target.checked); setPage(0) }}
            className="h-3.5 w-3.5 rounded border-gray-300 dark:border-white/20 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 bg-white dark:bg-white/10"
          />
          เฉพาะที่ยังไม่ได้กำหนด ({unassignedCount.toLocaleString("th-TH")})
        </label>
        {dirtyCount > 0 && (
          <span className="text-xs text-amber-600 dark:text-amber-400">ยังไม่บันทึก {dirtyCount} คน</span>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-white/8 bg-white dark:bg-[#0f1117] overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-white/6">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">ผู้ใช้</th>
              <th className="hidden sm:table-cell text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">เข้าใช้ล่าสุด</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">กลุ่มสิทธิ์</th>
              <th className="hidden sm:table-cell px-4 py-3"><span className="sr-only">บันทึก</span></th>
            </tr>
          </thead>
          <tbody>
            {!loadError && pageRows.map((user) => {
              const dirty = isDirty(user)
              return (
                <tr
                  key={user.email}
                  className={`border-b border-gray-50 dark:border-white/4 last:border-0 ${dirty ? "bg-amber-50/60 dark:bg-amber-900/10" : ""}`}
                >
                  <td className={`px-4 py-3 align-top border-l-2 ${dirty ? "border-l-amber-400" : "border-l-transparent"}`}>
                    <div className="flex items-center gap-3">
                      {user.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.image} alt="" className="h-8 w-8 rounded-full flex-shrink-0" />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 text-white text-xs font-bold flex-shrink-0">
                          {user.name?.[0] ?? "?"}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white break-words">{user.name}</p>
                        <p className="text-xs text-gray-400 break-all">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden sm:table-cell px-4 py-3 text-gray-500 dark:text-gray-400 text-xs align-top pt-4">
                    {user.last_seen ? new Date(user.last_seen).toLocaleDateString("th-TH") : "-"}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {!user.group_ids.length && (
                      <span className="inline-block mb-2 rounded-full bg-yellow-100 dark:bg-yellow-900/30 px-2 py-0.5 text-xs font-medium text-yellow-700 dark:text-yellow-400">
                        ยังไม่ได้กำหนด
                      </span>
                    )}
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {groups.map((g) => {
                        const checked = (pendingGroups[user.email] ?? []).includes(g._id)
                        return (
                          <label
                            key={g._id}
                            className="flex items-center gap-1.5 cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleGroup(user.email, g._id)}
                              className="h-3.5 w-3.5 rounded border-gray-300 dark:border-white/20 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 bg-white dark:bg-white/10"
                            />
                            <span className="text-xs text-gray-700 dark:text-gray-300">{g.name}</span>
                          </label>
                        )
                      })}
                    </div>
                    {/* Phone: save sits under the checkboxes */}
                    <div className="sm:hidden mt-2">
                      {saveButton(user, dirty)}
                      {statusText(user, dirty)}
                    </div>
                  </td>
                  <td className="hidden sm:table-cell px-4 py-3 align-top pt-4 text-right">
                    {saveButton(user, dirty)}
                    {statusText(user, dirty)}
                  </td>
                </tr>
              )
            })}
            {loading && users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">กำลังโหลด...</td>
              </tr>
            )}
            {!loading && loadError && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm">
                  <p className="text-red-500">โหลดรายชื่อไม่สำเร็จ</p>
                  <button
                    type="button"
                    onClick={loadUsers}
                    className="mt-2 rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/6"
                  >
                    ลองใหม่
                  </button>
                </td>
              </tr>
            )}
            {!loading && !loadError && users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">
                  ยังไม่มีผู้ใช้ลงทะเบียน
                </td>
              </tr>
            )}
            {!loading && !loadError && users.length > 0 && filtered.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">
                  ไม่พบผู้ใช้ที่ค้นหา
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!loadError && filtered.length > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
          <span>
            แสดง {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} จาก {filtered.length.toLocaleString("th-TH")} คน
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="หน้าก่อน"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/6 disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="px-2">{safePage + 1} / {pageCount}</span>
            <button
              type="button"
              aria-label="หน้าถัดไป"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/6 disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
