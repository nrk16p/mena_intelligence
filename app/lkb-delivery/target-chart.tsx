"use client"

import { fmtNum, type Band, type BandsResult } from "@/lib/lkb-delivery"

/**
 * จำนวนรถ เทียบเป้า — รายได้ / คิว / วันทำงาน (user 6/12/69, third pass: "ทำเทียบรายวัน ขึ้นอยู่กับวันปัจจุบัน และรอบ …
 * แสดงเป็นช่วงคันที่ ผ่านและไม่ผ่าน"). One card, three blocks, same shape each:
 * ผ่าน / ไม่ผ่าน counts → trucks per range in บาท / คิว / วัน (no %, user 6/12/69) as columns (count on every bar), ranges grouped under ไม่ผ่าน | ผ่าน.
 * Target = the round's target counted day by day up to the data day. No cause breakdown (user: "ต่ำกว่าเป้า เพราะ เอาออก").
 */
export type TargetBlock = BandsResult & { k: string; title: string; noTargetLabel?: string }

export function TargetBoard({ blocks, until }: { blocks: TargetBlock[]; until?: string }) {
  return (
    <div className="@container rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/8 dark:bg-[#0d0f18]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[14px] font-medium">จำนวนรถ เทียบเป้า</h2>
        {until && <span className="text-[12px] text-gray-500">เป้าสะสมรายวันถึง {until}</span>}
      </div>
      <div className="mt-3 grid gap-6 @3xl:-mx-4 @3xl:grid-cols-3 @3xl:gap-0 @3xl:divide-x @3xl:divide-gray-100 dark:@3xl:divide-white/6">
        {blocks.map((b) => <Block key={b.k} b={b} />)}
      </div>
    </div>
  )
}

const FAIL = "#e5484d"
const PASS = "#3e63dd"

function Block({ b }: { b: TargetBlock }) {
  const total = b.pass + b.fail
  const max = Math.max(1, ...b.bands.map((x) => x.count))
  const nFail = b.bands.filter((x) => !x.pass).length
  const tip = (x: Band) => `${x.label} ${b.unit} · ${fmtNum(x.count)} คัน`
  const n = (v: number) => (b.k === "rev" ? fmtNum(Math.round(v / 100) * 100) : fmtNum(v))
  const sq = b.exact ? "" : "~"
  const basis = b.target == null ? "" : `เป้า ${sq}${b.k === "days" ? String(Math.round(b.target * 10) / 10) : n(b.target)} ${b.unit} · ผ่าน ≥ ${sq}${n(b.passAt ?? 0)}`
  return (
    <section className="min-w-0 @3xl:px-4" style={{ fontVariantNumeric: "tabular-nums" }}>
      {/* fixed two-line header so the three blocks line up row for row whatever the text length (user: "ต้องเท่ากันเสมอ") */}
      <div className="flex h-5 items-baseline justify-between gap-2">
        <h3 className="truncate text-[13px] font-medium text-gray-800 dark:text-gray-100">{b.title}</h3>
        <span className="shrink-0 text-[11px] text-gray-500" title={b.noTarget ? `${b.noTargetLabel ?? "ไม่มีเป้า"} ${fmtNum(b.noTarget)} คัน` : undefined}>
          {fmtNum(total)} คัน{b.noTarget ? ` · ไม่มีเป้า ${fmtNum(b.noTarget)}` : ""}
        </span>
      </div>
      <div className="h-4 truncate text-[11px] leading-4 text-gray-500" title={b.exact ? basis : `${basis} · เป้าแต่ละคันไม่เท่ากัน ตัวเลขช่วงคิดจากเป้าเฉลี่ย ตัดสินผ่าน/ไม่ผ่านจากเป้าของแต่ละคัน`}>{basis}</div>

      {total ? (
        <>
          <div className="mt-2 grid h-[66px] grid-cols-2 gap-2">
            <div className="rounded-xl bg-blue-50/70 px-3 py-2 dark:bg-blue-500/10">
              <div className="text-[11px] text-gray-500">ผ่าน</div>
              <div className="text-[26px] font-semibold leading-tight" style={{ color: PASS }}>{fmtNum(b.pass)}<span className="ml-1 text-[13px] font-normal text-gray-500">คัน</span></div>
            </div>
            <div className="rounded-xl bg-red-50/70 px-3 py-2 dark:bg-red-500/10">
              <div className="text-[11px] text-gray-500">ไม่ผ่าน</div>
              <div className="text-[26px] font-semibold leading-tight" style={{ color: FAIL }}>{fmtNum(b.fail)}<span className="ml-1 text-[13px] font-normal text-gray-500">คัน</span></div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-5 gap-2">
            {b.bands.map((x) => (
              <div key={x.k} className="flex h-[118px] flex-col justify-end" title={tip(x)}>
                <div className="mb-1 text-center text-[13px] font-semibold leading-none">{fmtNum(x.count)}</div>
                <div className="rounded-t-md" style={{ height: `${Math.max(x.count ? 3 : 0, (x.count / max) * 84)}px`, background: x.color }} />
              </div>
            ))}
            {b.bands.map((x) => (
              <div key={x.k} className="-mt-1 h-5 truncate border-t border-gray-200 pt-1 text-center text-[11px] text-gray-600 dark:border-white/10 dark:text-gray-300">{x.label}</div>
            ))}
            <div className="-mt-1 border-t-2 pt-0.5 text-center text-[11px] font-medium" style={{ gridColumn: `span ${nFail}`, borderColor: FAIL, color: FAIL }}>ไม่ผ่าน</div>
            <div className="-mt-1 border-t-2 pt-0.5 text-center text-[11px] font-medium" style={{ gridColumn: `span ${b.bands.length - nFail}`, borderColor: PASS, color: PASS }}>ผ่าน</div>
          </div>
        </>
      ) : (
        <div className="mt-2 flex h-[230px] items-center justify-center text-[12px] text-gray-500">ไม่มีรถที่มีเป้าในตัวกรองนี้</div>
      )}
    </section>
  )
}
