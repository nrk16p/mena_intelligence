"use client"

/**
 * "วันนี้ต้องทำอะไร" (user 13/12/69: "OP จัดส่งรู้สถานการณ์ และได้ข้อสรุปว่าต้องทำอะไร"): a bar per thing to do, the trucks
 * waiting longest first. Rules in lib/lkb-todo. Follows the page's fleet / plant / owner / size filters, not its round.
 */
import { useContext, useState } from "react"
import { ddmm, fmtNum } from "@/lib/lkb-delivery"
import { TODO, TODO_DAYS, type Todo, type TodoItem, type TodoKind } from "@/lib/lkb-todo"
import { BigCtx, DashCard, Hot, Insight, NUMS } from "./dash"
import { STATUS_HEX } from "./ui"

const DOT: Record<string, string> = { idle: STATUS_HEX.I, leave: STATUS_HEX.L, recruit: STATUS_HEX.S, silent: STATUS_HEX.W, repairBA: "var(--s2)", repairB: "color-mix(in srgb, var(--s2) 58%, #3b0f00)", repairRO: "color-mix(in srgb, var(--s2) 45%, var(--dash-surface))" }
const short = (f: string) => f.replace(/^\(Mixer S\)\s*/, "")
/** idle, leave and recruit count days in a row; silent adds up the days worked this month */
const spanTxt = (x: TodoItem) => `${x.kind === "silent" ? "วิ่งรวม" : "ติดกัน"} ${daysTxt(x)}`
const daysTxt = (x: TodoItem) => `${fmtNum(x.days, x.days % 1 ? 1 : 0)}${x.more ? "+" : ""} วัน`

const OWN = "จัดส่ง"
type Props = { todo: Todo | null; items: TodoItem[]; moved: number; failed: boolean; onOpen: (plate: string) => void }
export function TodoTile({ todo, items, moved, failed, onOpen }: Props) {
  return (
    <DashCard no="2.2" tone="gap" title="วันนี้ต้องทำอะไร"
      table={todo ? { columns: [{ label: "เบอร์รถ" }, { label: "แพล้นท์" }, { label: "เรื่อง" }, { label: "กี่วัน" }], rows: items.map((x) => [x.truck_no || x.plate, x.plant, TODO.find((k) => k.k === x.kind)!.short, spanTxt(x)]) } : undefined}>
      {!todo ? <p role="status" className="py-4 text-center text-(--dash-mut)">{failed ? "โหลดรายการไม่ได้ ลองกดรีเฟรชอีกครั้ง" : "กำลังโหลดรายการ…"}</p>
        : <TodoBody todo={todo} items={items} moved={moved} onOpen={onOpen} />}
    </DashCard>
  )
}

function TruckList({ items, days, onOpen, className }: { items: TodoItem[]; days: string; onOpen: (plate: string) => void; className: string }) {
  if (!items.length) return <p className="px-3 py-3 text-[12px] text-(--dash-up)">ไม่มีคันค้าง</p>
  return (
    <ul className={`overflow-y-auto ${className}`} style={NUMS}>
      {items.map((x) => (
        <li key={x.plate} className="border-b border-(--dash-grid) last:border-0">
          <button type="button" onClick={() => onOpen(x.plate)} title={`${x.plate} · ดูตั๋วและวันทำงาน`} className="flex w-full cursor-pointer items-baseline gap-2 px-3 py-1.5 text-left hover:bg-(--dash-hover)">
            <span className="flex-none text-[12.5px] font-bold text-(--dash-ink)">{x.truck_no || x.plate}</span>
            <span className="min-w-0 flex-1 truncate text-[12px] text-(--dash-mut)">{x.plant} · {short(x.fleet)} {x.size}</span>
            <span className="flex-none text-[12px] text-(--dash-ink-2)" title={`${days} ${daysTxt(x)}`}>{spanTxt(x)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** in the grid: a bar per thing to do, and the trucks of the picked one; in the expanded box: all four lists side by side */
function TodoBody({ todo, items, moved, onOpen }: Omit<Props, "failed" | "todo"> & { todo: Todo }) {
  const big = useContext(BigCtx)
  const by = TODO.map((t) => ({ t, mine: items.filter((x) => x.kind === t.k) }))
  // opens on the biggest one delivery can act on itself; what it only chases comes after
  const own = by.filter((x) => x.t.who === OWN), mineAll = own.reduce((s, x) => s + x.mine.length, 0)
  const most = own.reduce((a, b) => (b.mine.length > a.mine.length ? b : a))
  const [pick, setPick] = useState<TodoKind | null>(null)
  const on = by.find((x) => x.t.k === pick) ?? most
  const max = Math.max(1, ...by.map((x) => x.mine.length))
  const note = `สถานะถึง ${ddmm(todo.asOf)} · เฉพาะ ${TODO_DAYS} วันขึ้นไป${moved ? ` · ตัดออก ${fmtNum(moved)} คันที่สถานะใน ATMS เปลี่ยนแล้ว` : ""}`
  const lead = <Insight>{items.length ? <>ค้าง <b>{fmtNum(items.length)}</b> คัน · จัดส่งทำเอง <Hot>{fmtNum(mineAll)}</Hot> · ตามแผนกอื่น <b>{fmtNum(items.length - mineAll)}</b>{most.mine.length > 0 && <> · เริ่มที่ <Hot>{most.t.short}</Hot> {fmtNum(most.mine.length)} คัน</>}</> : "ไม่มีรถค้างเกินกำหนด"}</Insight>
  if (big) return (
    <>
      {lead}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {by.map(({ t, mine }) => (
          <section key={t.k} aria-label={t.short} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-(--dash-ring)">
            <div className="border-b border-(--dash-grid) bg-(--dash-sunken) px-3 py-2">
              <p className="flex items-center gap-1.5 text-[12px] text-(--dash-ink-2)"><span aria-hidden className="size-2 flex-none rounded-full" style={{ background: DOT[t.k] }} />{t.short}<b className="text-[14px] text-(--dash-ink)" style={NUMS}>{fmtNum(mine.length)} คัน</b>
                <span className="ml-auto rounded bg-(--dash-mid) px-1.5 py-px text-[11px] font-semibold">{t.who}</span></p>
              <p className="mt-0.5 text-[13px] font-semibold text-(--dash-ink)">{t.act}</p>
            </div>
            <TruckList items={mine} days={t.days} onOpen={onOpen} className="max-h-[30vh]" />
          </section>
        ))}
      </div>
      <p className="text-[11.5px] text-(--dash-mut)">{note} · ไม่รวมรถจอดซ่อมที่ไม่มีฟลีท</p>
    </>
  )
  return (
    <>
      {lead}
      <div role="radiogroup" aria-label="เรื่องที่ต้องทำ" className="flex flex-col gap-1" style={NUMS}>
        {by.map(({ t, mine }) => (
          <button key={t.k} type="button" role="radio" aria-checked={on.t.k === t.k} onClick={() => setPick(t.k)}
            className={`grid cursor-pointer grid-cols-[132px_minmax(0,1fr)_26px] items-center gap-2 rounded-md px-1.5 py-[3px] text-left text-[12px] ${on.t.k === t.k ? "bg-(--dash-mid) font-semibold" : "hover:bg-(--dash-hover)"}`}>
            <span className="truncate text-(--dash-ink-2)">{t.short}</span>
            <span className="h-4 rounded bg-(--dash-sunken)"><span className="block h-4 rounded" style={{ width: `${(mine.length / max) * 100}%`, background: DOT[t.k] }} /></span>
            <span className="text-right text-[13px] font-bold">{fmtNum(mine.length)}</span>
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-(--dash-ring)">
        <p className="flex items-center gap-2 border-b border-(--dash-grid) bg-(--dash-sunken) px-3 py-1.5 text-[12.5px] font-semibold"><span className="min-w-0 flex-1">{on.t.act}</span><span className="flex-none rounded bg-(--dash-mid) px-1.5 py-px text-[11px] text-(--dash-ink-2)">{on.t.who}</span></p>
        <TruckList items={on.mine} days={on.t.days} onOpen={onOpen} className="min-h-[142px] flex-1 basis-0" />
      </div>
      <p className="text-[11.5px] text-(--dash-mut)">{note}</p>
    </>
  )
}

/** what is not in yet, said once above the tiles: which fleets the targets leave out or stop early for */
export function DataNote({ lines }: { lines: string[] }) {
  if (!lines.length) return null
  return (
    <div role="note" className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-(--dash-ring) bg-(--dash-warn-bg) px-3.5 py-2 text-[12.5px] text-(--dash-ink)">
      <b className="text-(--dash-warn)">ข้อมูลที่ยังไม่เข้า</b>
      {lines.map((l) => <span key={l}>{l}</span>)}
    </div>
  )
}
