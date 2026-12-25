"use client"

/** รายคัน of /gpm: the truck table (search, chips, sort, pages) and the box a row opens. */
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, X } from "lucide-react"
import { NUMS, TONE } from "@/app/mixer-utilize/dash"
import { CARD, MUTED } from "@/app/mixer-utilize/ui"
import { CLASS_LABEL, EFFECTS, OFFS, TH_MONTH, fmtBaht, fmtFull, fmtNum, inPeriod, monthLabel, type TruckPlFull, type TruckRow } from "@/lib/gpm"
import { Strip, signColor } from "./parts"
import type { Ctx, TruckFilter } from "./tiles"

const KINDS: { k: TruckFilter["kind"]; label: string; test: (t: TruckRow) => boolean }[] = [
  { k: "all", label: "ทั้งหมด", test: () => true },
  { k: "loss", label: "ขาดทุน", test: (t) => t.ebit < 0 },
  { k: "chronic", label: "ขาดทุนซ้ำ 7 เดือน+", test: (t) => t.chronic },
  { k: "parked", label: "จอดทั้งเดือน", test: (t) => t.parkedN > 0 },
  { k: "profit", label: "กำไร", test: (t) => t.ebit >= 0 },
]
type SortKey = "no" | "fleet" | "age" | "days" | "rev" | "ebit" | "gap" | "yan" | "loss"
const SORT: Record<SortKey, (t: TruckRow) => number | string> = {
  no: (t) => t.no || "￿", fleet: (t) => t.fleet, age: (t) => t.age, days: (t) => t.days / Math.max(1, t.n), rev: (t) => t.rev, ebit: (t) => t.ebit, gap: (t) => t.ebit - t.bench, yan: (t) => t.yan, loss: (t) => t.yearLoss,
}

export function TruckTable({ c, filter, setFilter }: { c: Ctx; filter: TruckFilter; setFilter: (f: TruckFilter) => void }) {
  const [q, setQ] = useState("")
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "ebit", dir: 1 })
  const [size, setSize] = useState(15)
  const [pg, setPg] = useState({ key: "", n: 0 })
  const [open, setOpen] = useState<TruckRow | null>(null)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase(), kind = KINDS.find((x) => x.k === filter.kind) ?? KINDS[0]
    const list = c.trucks.filter((t) => kind.test(t) && (!filter.dept || t.dept === filter.dept) && (!s || `${t.no} ${t.plate} ${t.plant} ${t.fleet}`.toLowerCase().includes(s)))
    const f = SORT[sort.k]
    return list.sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
  }, [c.trucks, filter, q, sort])
  const key = JSON.stringify([c.label, c.fleet, filter, q, sort, size, c.trucks.length])
  const pages = Math.max(1, Math.ceil(rows.length / size)), page = pg.key === key ? Math.min(pg.n, pages - 1) : 0
  const go = (n: number) => setPg({ key, n: Math.max(0, Math.min(pages - 1, n)) })
  const shown = rows.slice(page * size, (page + 1) * size)
  const nums = Array.from(new Set([0, page - 1, page, page + 1, pages - 1].filter((n) => n >= 0 && n < pages))).sort((a, b) => a - b)
  // alignment is kept out of the base class: two text-align utilities on one cell do not override by order
  const thB = "whitespace-nowrap border-b border-(--dash-ring) bg-(--dash-surface) px-2 py-2 align-bottom text-[12px] font-medium text-(--dash-mut)", th = `${thB} text-right`, thL = `${thB} text-left`
  const tdB = "whitespace-nowrap border-b border-(--dash-grid) px-2 py-2 align-middle", td = `${tdB} text-right`, tdL = `${tdB} text-left`
  const head = (k: SortKey, label: string) => (
    <button type="button" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === "no" || k === "fleet" ? 1 : -1 }))} className="inline-flex cursor-pointer items-center gap-0.5 hover:text-(--dash-ink)">
      {label}{sort.k === k ? (sort.dir === 1 ? <ArrowUp className="inline size-3" /> : <ArrowDown className="inline size-3" />) : null}
    </button>
  )
  const chip = (on: boolean) => `h-8 cursor-pointer rounded-full border px-3 text-[13px] ${on ? "border-(--dash-ink) bg-(--dash-ink) text-(--dash-page)" : "border-(--dash-ring) hover:bg-(--dash-hover)"}`
  const oneMonth = c.period.from === c.period.to
  return (
    <section id="trucks" aria-labelledby="t-trucks" className={`${CARD} flex scroll-mt-4 flex-col overflow-hidden`}>
      <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-white" style={{ background: TONE.head }}>
        <h2 id="t-trucks" className="text-[12.5px] font-bold"><span className="opacity-80">4.5</span> รายคัน · {c.label}</h2>
        <span className="text-[11.5px] text-white/70" style={NUMS}>{fmtNum(rows.length)} คัน · EBIT รวม {fmtBaht(rows.reduce((a, t) => a + t.ebit, 0))}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--dash-mut)" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเบอร์รถ ทะเบียน แพล้นท์" aria-label="ค้นหารถ" className="h-8 w-56 rounded-full border border-(--dash-ring) bg-(--dash-surface) pl-8 pr-3 text-[13px] outline-none focus:border-(--dash-ink-2)" />
        </label>
        {KINDS.map((k) => <button key={k.k} type="button" aria-pressed={filter.kind === k.k} onClick={() => setFilter({ ...filter, kind: k.k })} className={chip(filter.kind === k.k)}>{k.label} <span className="opacity-70" style={NUMS}>{fmtNum(c.trucks.filter(k.test).length)}</span></button>)}
        {filter.dept && <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-(--dash-hover) pl-3 pr-1.5 text-[13px] font-medium text-(--s1)">ฝ่ายที่ต้องแก้: {filter.dept}<button type="button" aria-label="เลิกกรองฝ่าย" onClick={() => setFilter({ kind: filter.kind })} className="cursor-pointer rounded-full p-0.5 hover:bg-(--dash-hover)"><X className="size-3.5" /></button></span>}
        {(filter.kind !== "all" || filter.dept || q) && <button type="button" onClick={() => { setFilter({ kind: "all" }); setQ("") }} className="h-8 cursor-pointer px-2 text-[13px] font-semibold text-(--s1) hover:underline">ล้าง</button>}
      </div>
      <div className="@container overflow-x-auto border-t border-(--dash-ring)">
        <table className="w-full border-collapse text-[13px]" style={NUMS}>
          <thead><tr>
            <th scope="col" className={thL}>{head("no", "เบอร์รถ")}<span className="block text-[11px] font-normal">ทะเบียน · แพล้นท์</span></th>
            <th scope="col" className={`${thL} hidden @xl:table-cell`}>{head("fleet", "ฟลีท")}</th>
            <th scope="col" className={`${th} hidden @4xl:table-cell`}>{head("age", "อายุ (ปี)")}</th>
            <th scope="col" className={`${th} hidden @2xl:table-cell`}>{head("days", "วัน/เดือน")}</th>
            <th scope="col" className={`${th} hidden @3xl:table-cell`}>{head("rev", "รายได้")}</th>
            <th scope="col" className={`${th} hidden @5xl:table-cell`}>{head("yan", "ค่ายานยนต์")}</th>
            <th scope="col" className={th}>{head("ebit", "EBIT")}</th>
            <th scope="col" className={`${th} hidden @3xl:table-cell`} title="EBIT จริง − EBIT ของคันปกติฟลีทเดียวกัน">{head("gap", "ต่างจากคันปกติ")}</th>
            <th scope="col" className={`${thL} hidden @2xl:table-cell`}>สาเหตุหลักที่ขาดทุน</th>
            <th scope="col" className={th} title="EBIT แต่ละเดือนของปี แท่งขึ้น = กำไร แท่งลง = ขาดทุน">{head("loss", "ขาดทุนกี่เดือน")}</th>
          </tr></thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.plate} onClick={() => setOpen(t)} aria-haspopup="dialog" className="cursor-pointer hover:bg-(--dash-hover)">
                <th scope="row" className="max-w-[46vw] border-b border-(--dash-grid) px-2 py-2 text-left font-normal @lg:max-w-[240px]">
                  <span className="flex items-center gap-1.5">
                    {t.no ? <span className="text-[14px] font-bold">{t.no}</span> : <span className={`text-[12px] ${MUTED}`}>ไม่มีเบอร์รถ</span>}
                    {t.chronic && <span className="rounded bg-(--dash-down-bg) px-1.5 py-px text-[11px] font-semibold text-(--dash-down)">ขาดทุนซ้ำ</span>}
                    {t.moved && <span className="rounded bg-(--dash-mid) px-1.5 py-px text-[11px] text-(--dash-ink-2)" title="ปีนี้รถคันนี้อยู่มากกว่า 1 ฟลีท · ที่โชว์คือฟลีทของเดือนล่าสุดในช่วง">ย้ายฟลีท</span>}
                  </span>
                  <span className={`block truncate text-[11.5px] ${MUTED}`}>{t.plate} · {t.plant}</span>
                </th>
                <td className={`${tdL} hidden @xl:table-cell`}>{t.fleet}<span className={`block text-[11px] ${MUTED}`}>{t.small ? "โม่เล็ก" : "โม่ใหญ่"}{t.brand ? ` · ${t.brand}` : ""}</span></td>
                <td className={`${td} hidden @4xl:table-cell`}>{fmtNum(t.age, 1)}</td>
                <td className={`${td} hidden @2xl:table-cell`}>{fmtNum(t.days / Math.max(1, t.n), 1)}{t.parkedN ? <span className="block text-[11px] text-(--dash-warn)">จอด {oneMonth ? "ทั้งเดือน" : `${t.parkedN} เดือน`}</span> : null}</td>
                <td className={`${td} hidden @3xl:table-cell`}>{fmtFull(t.rev)}</td>
                <td className={`${td} hidden @5xl:table-cell`}>{fmtFull(t.yan)}</td>
                <td className={`${td} font-bold`} style={{ color: signColor(t.ebit) }}>{fmtFull(t.ebit)}</td>
                <td className={`${td} hidden @3xl:table-cell`} style={{ color: signColor(t.ebit - t.bench) }}>{fmtFull(t.ebit - t.bench)}</td>
                <td className={`${tdL} hidden max-w-[220px] @2xl:table-cell`}>{t.dept ? <><span className="font-medium">{t.dept}</span><span className={`block truncate text-[11.5px] ${MUTED}`} title={t.sub ?? ""}>{t.sub ?? ""}</span></> : <span className={MUTED}>—</span>}</td>
                <td className={td}><span className="inline-flex items-center gap-2"><Strip values={t.strip} months={c.months} /><span className={t.yearLoss >= 7 ? "font-bold text-(--dash-down)" : ""}>{t.yearLoss}/{t.yearN}</span></span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10} className={`p-10 text-center ${MUTED}`}>ไม่พบรถที่ตรงกับเงื่อนไข</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && (
        <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-(--dash-ring) px-4 py-3 text-[13px] ${MUTED}`} style={NUMS}>
          <label className="inline-flex items-center gap-2">แถวต่อหน้า
            <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-8 rounded-lg border border-(--dash-ring) bg-(--dash-surface) px-2 text-(--dash-ink)"><option value={15}>15</option><option value={25}>25</option><option value={50}>50</option></select>
          </label>
          <span>{fmtNum(page * size + 1)}–{fmtNum(page * size + shown.length)} จาก {fmtNum(rows.length)} คัน</span>
          <nav aria-label="หน้า" className="flex items-center gap-1">
            <button type="button" aria-label="หน้าก่อน" disabled={page === 0} onClick={() => go(page - 1)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-(--dash-ring) bg-(--dash-surface) disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            {nums.map((n, i) => (
              <span key={n} className="contents">
                {i > 0 && n - nums[i - 1] > 1 && <span className="px-1">…</span>}
                <button type="button" aria-current={n === page ? "page" : undefined} onClick={() => go(n)} className={`h-8 min-w-8 cursor-pointer rounded-lg px-2 ${n === page ? "bg-(--dash-ink) font-semibold text-(--dash-page)" : "border border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink-2) hover:bg-(--dash-hover)"}`}>{n + 1}</button>
              </span>
            ))}
            <button type="button" aria-label="หน้าถัดไป" disabled={page >= pages - 1} onClick={() => go(page + 1)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-(--dash-ring) bg-(--dash-surface) disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </nav>
        </div>
      )}
      <p className={`border-t border-(--dash-ring) px-4 py-2.5 text-[12px] ${MUTED}`}>ตัวเลขเป็นยอดรวมของช่วงที่เลือก · ฟลีทและแพล้นท์ = ของเดือนล่าสุดในช่วง · ขาดทุนกี่เดือน นับทั้งปี · กดแถวเพื่อดูรายเดือนและเหตุผล</p>
      {open && <TruckBox t={open} c={c} onClose={() => setOpen(null)} />}
    </section>
  )
}

type TruckApi = { success: boolean; data?: { rows: TruckPlFull[] }; error?: string }
function TruckBox({ t, c, onClose }: { t: TruckRow; c: Ctx; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null)
  const [rows, setRows] = useState<TruckPlFull[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev }
  }, [onClose])
  useEffect(() => {
    const ac = new AbortController()
    fetch(`/api/gpm/truck?${new URLSearchParams({ plate: t.plate, year: String(c.year) })}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((j: TruckApi) => { if (!j.success || !j.data) throw new Error(j.error ?? "โหลดไม่ได้"); setRows(j.data.rows) })
      .catch((e: Error) => { if (!ac.signal.aborted) setErr(e.message) })
    return () => ac.abort()
  }, [t.plate, c.year])
  const yearEbit = t.strip.reduce((a: number, v) => a + (v ?? 0), 0)
  const notes = (rows ?? []).filter((r) => (r.ebit ?? 0) < 0 && (r.why || r.action)).sort((a, b) => Number(inPeriod(b.month, c.period)) - Number(inPeriod(a.month, c.period)) || b.month - a.month)
  const td = "whitespace-nowrap border-b border-(--dash-grid) px-2 py-1.5 text-right"
  const stats: [string, string, string?][] = [
    [`EBIT ${c.label}`, fmtFull(t.ebit), signColor(t.ebit)], ["EBIT ทั้งปี", fmtFull(yearEbit), signColor(yearEbit)],
    ["ขาดทุน", `${t.yearLoss} จาก ${t.yearN} เดือน`, t.chronic ? "var(--gp-loss)" : undefined], ["ต่างจากคันปกติ", fmtFull(t.ebit - t.bench), signColor(t.ebit - t.bench)],
    ["ขาดทุนชั้นไหน", t.cls === "profit" ? "กำไร" : CLASS_LABEL[t.cls].replace("ขาดทุน", "")],
  ]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={`กำไรขาดทุนรายเดือน ${t.no || t.plate}`} className="flex max-h-[90vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-[14px] border border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink) shadow-[0_12px_32px_rgba(15,23,42,0.14)]">
        <div className="flex items-start gap-3 border-b border-(--dash-ring) px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-[16px] font-semibold">{t.no || "ไม่มีเบอร์รถ"}</span><span className={`text-[12px] ${MUTED}`}>{t.plate}</span></div>
            <div className={`text-[12px] ${MUTED}`}>{t.fleet} · {t.plant} · {t.small ? "โม่เล็ก" : "โม่ใหญ่"}{t.brand ? ` · ${t.brand}` : ""} · อายุ {fmtNum(t.age, 1)} ปี</div>
          </div>
          <button ref={closeBtn} type="button" aria-label="ปิด" onClick={onClose} className="ml-auto cursor-pointer rounded-md p-1 text-(--dash-mut) hover:bg-(--dash-mid) hover:text-(--dash-ink-2)"><X className="size-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 border-b border-(--dash-ring) px-5 py-3 sm:grid-cols-5" style={NUMS}>
          {stats.map(([k, v, color]) => <div key={k} className="rounded-lg border border-(--dash-ring) px-3 py-2"><div className={`text-[12px] ${MUTED}`}>{k}</div><div className="text-[14px] font-semibold" style={color ? { color } : undefined}>{v}</div></div>)}
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
          {err ? <div className="px-2 py-3 text-[12.5px] text-(--dash-down)">โหลดรายเดือนไม่ได้ · {err}</div> : !rows ? <div className={`px-2 py-3 text-[12.5px] ${MUTED}`}>กำลังโหลดรายเดือน…</div> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-(--dash-ring)">
                <table className="w-full border-collapse text-[12px]" style={NUMS}>
                  <thead className="text-[11.5px] text-(--dash-mut)"><tr>
                    {["เดือน", "ฟลีท · แพล้นท์", "วันทำงาน", "จอดซ่อม", "รอคนขับ", "รายได้", "ค่ายานยนต์", "EBIT", "คันปกติ", "ฝ่ายที่ต้องแก้ · เรื่อง"].map((h, i) => <th key={h} className={`border-b border-(--dash-ring) px-2 py-1.5 font-medium ${i < 2 || i === 9 ? "text-left" : "text-right"}`}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {rows.map((r) => {
                      const yan = (r.cost?.parts ?? 0) + (r.cost?.tires ?? 0) + (r.cost?.pm ?? 0) + (r.cost?.accident ?? 0), ebit = r.ebit ?? 0
                      return (
                        <tr key={r.month} className={inPeriod(r.month, c.period) ? "bg-(--dash-hover)" : ""}>
                          <td className="whitespace-nowrap border-b border-(--dash-grid) px-2 py-1.5 font-semibold">{monthLabel(r.month)}</td>
                          <td className="border-b border-(--dash-grid) px-2 py-1.5">{r.fleet}<span className={MUTED}> · {r.plant ?? "—"}</span></td>
                          <td className={td}>{fmtNum(r.days ?? 0, (r.days ?? 0) % 1 ? 1 : 0)}</td>
                          <td className={td}>{fmtNum(r.atmsDays?.repair ?? 0)}</td>
                          <td className={td}>{fmtNum(r.atmsDays?.nodriver ?? 0)}</td>
                          <td className={td}>{fmtFull(r.revenue ?? 0)}</td>
                          <td className={td}>{fmtFull(yan)}</td>
                          <td className={`${td} font-bold`} style={{ color: signColor(ebit) }}>{fmtFull(ebit)}</td>
                          <td className={`${td} ${MUTED}`}>{r.bench?.ebit != null ? fmtFull(r.bench.ebit) : "—"}</td>
                          <td className="border-b border-(--dash-grid) px-2 py-1.5">{ebit < 0 ? <>{r.causeDept ?? "—"}<span className={MUTED}>{r.causeSub ? ` · ${r.causeSub}` : ""}</span></> : <span className={MUTED}>—</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {notes.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="px-1 text-[12.5px] font-bold">ทำไมขาดทุน และควรทำอะไร</p>
                  {notes.slice(0, 4).map((r) => {
                    const worst = EFFECTS.map((e) => ({ label: e.label, v: r.effects?.[e.k] ?? 0 })).sort((a, b) => a.v - b.v)[0]
                    const off = OFFS.map((o) => ({ label: o.label, n: r.atmsDays?.[o.k] ?? 0 })).filter((o) => o.n > 0)
                    return (
                      <div key={r.month} className="rounded-lg border border-(--dash-ring) px-3 py-2 text-[12.5px] leading-relaxed">
                        <p className="font-semibold">{TH_MONTH[r.month]} · EBIT <span style={{ color: signColor(r.ebit ?? 0) }}>{fmtFull(r.ebit ?? 0)}</span>{worst && worst.v < 0 ? <span className={`font-normal ${MUTED}`}> · ต่างจากคันปกติมากสุดที่ {worst.label} {fmtFull(worst.v)}</span> : null}</p>
                        {r.why && <p className="text-(--dash-ink-2)"><b>ทำไม</b> {r.why}</p>}
                        {r.action && <p className="text-(--dash-ink-2)"><b>ควรทำ</b> {r.action}</p>}
                        {off.length > 0 && <p className={MUTED}>วันที่ไม่ได้วิ่ง: {off.map((o) => `${o.label} ${fmtNum(o.n)}`).join(" · ")}</p>}
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
