"use client"

/**
 * "วันนี้ต้องทำอะไร" (user 13/12/69: "OP จัดส่งรู้สถานการณ์ และได้ข้อสรุปว่าต้องทำอะไร"): one column per thing to do, the trucks
 * waiting longest on top. Rules in lib/lkb-todo. Follows the page's fleet / plant / owner / size filters, not its round.
 */
import { ddmm, fmtNum } from "@/lib/lkb-delivery"
import { TODO, TODO_DAYS, type Todo, type TodoItem } from "@/lib/lkb-todo"
import { DashCard, NUMS } from "./dash"
import { STATUS_HEX } from "./ui"

const DOT: Record<string, string> = { idle: STATUS_HEX.I, leave: STATUS_HEX.L, recruit: STATUS_HEX.S, silent: STATUS_HEX.W }
const short = (f: string) => f.replace(/^\(Mixer S\)\s*/, "")
const daysTxt = (x: TodoItem) => `${fmtNum(x.days, x.days % 1 ? 1 : 0)}${x.more ? "+" : ""} วัน`

export function TodoTile({ todo, items, moved, failed, onOpen }: { todo: Todo | null; items: TodoItem[]; moved: number; failed: boolean; onOpen: (plate: string) => void }) {
  const ready = !!todo
  return (
    <DashCard no="1.0" tone="head" full title={`วันนี้ต้องทำอะไร${ready ? ` · ${fmtNum(items.length)} เรื่อง` : ""}`}
      sub={ready ? `สถานะถึง ${ddmm(todo.asOf)} · นับรถที่ค้างติดกัน ${TODO_DAYS} วันขึ้นไป เรียงจากนานสุด · กดเบอร์รถเพื่อดูตั๋วและวันทำงาน${moved ? ` · ตัดออก ${fmtNum(moved)} คัน เพราะสถานะใน ATMS ตอนนี้เปลี่ยนแล้ว` : ""} · รถซ่อมเป็นงานของยานยนต์ ไม่อยู่ในช่องนี้` : undefined}
      table={ready ? {
        columns: [{ label: "เบอร์รถ" }, { label: "ทะเบียน" }, { label: "ฟลีท · แพล้นท์" }, { label: "เรื่อง" }, { label: "กี่วัน" }, { label: "ต้องทำ" }, { label: "ใคร" }],
        rows: items.map((x) => { const t = TODO.find((k) => k.k === x.kind)!; return [x.truck_no || "ไม่มีเบอร์รถ", x.plate, `${short(x.fleet)} ${x.size} · ${x.plant}`, t.short, daysTxt(x), t.act, t.who] }),
      } : undefined}>
      {!ready ? <p role="status" className="py-4 text-center text-(--dash-mut)">{failed ? "โหลดรายการไม่ได้ ลองกดรีเฟรชอีกครั้ง" : "กำลังโหลดรายการ…"}</p> : (
        <div className="grid gap-2.5 @[640px]:grid-cols-2 @[1100px]:grid-cols-4">
          {TODO.map((t) => {
            const mine = items.filter((x) => x.kind === t.k)
            return (
              <section key={t.k} aria-label={t.short} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-(--dash-ring)">
                <div className="border-b border-(--dash-grid) bg-(--dash-sunken) px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[12px] text-(--dash-ink-2)">
                    <span aria-hidden className="size-2 flex-none rounded-full" style={{ background: DOT[t.k] }} />{t.short}
                    <b className="text-[14px] text-(--dash-ink)" style={NUMS}>{fmtNum(mine.length)} คัน</b>
                    <span className="ml-auto rounded bg-(--dash-mid) px-1.5 py-px text-[11px] font-semibold text-(--dash-ink-2)">{t.who}</span>
                  </p>
                  <p className="mt-0.5 text-[13px] font-semibold text-(--dash-ink)">{t.act}</p>
                </div>
                {mine.length ? (
                  <ul className="max-h-[232px] overflow-y-auto" style={NUMS}>
                    {mine.map((x) => (
                      <li key={x.plate} className="border-b border-(--dash-grid) last:border-0">
                        <button type="button" onClick={() => onOpen(x.plate)} title={`${x.plate} · ดูตั๋วและวันทำงาน`} className="flex w-full cursor-pointer items-baseline gap-2 px-3 py-1.5 text-left hover:bg-(--dash-hover)">
                          <span className="flex-none text-[13px] font-bold text-(--dash-ink)">{x.truck_no || x.plate}</span>
                          <span className="min-w-0 flex-1 truncate text-[12px] text-(--dash-mut)">{x.plant} · {short(x.fleet)} {x.size}</span>
                          <span className="flex-none text-[12px] text-(--dash-ink-2)" title={`${t.days} ${daysTxt(x)}`}>{daysTxt(x)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-3 py-3 text-[12px] text-(--dash-up)">ไม่มีคันค้าง</p>}
              </section>
            )
          })}
        </div>
      )}
    </DashCard>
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
