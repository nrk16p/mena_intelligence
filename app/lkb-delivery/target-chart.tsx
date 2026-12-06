"use client"

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts"
import { MIX_CAUSES, TARGET_MIX, fmtNum, type MixKey } from "@/lib/lkb-delivery"

/**
 * จำนวนรถ เกิน / ถึง / ต่ำกว่าเป้า (user 6/12/69), split by the truck's main day status ("แยกสถานะ").
 * Donut for the three groups; beside it a count grid (group × status), cells tinted by size within the grid.
 * Counts the trucks the filters leave; trucks with no target are counted apart.
 */
export function TargetChart({ counts, byCause, noTarget }: { counts: Record<MixKey, number>; byCause: Record<MixKey, Record<string, number>>; noTarget: number }) {
  const total = TARGET_MIX.reduce((s, m) => s + counts[m.k], 0)
  const data = TARGET_MIX.map((m) => ({ name: m.label, k: m.k, value: counts[m.k], color: m.color }))
  const max = Math.max(1, ...TARGET_MIX.flatMap((m) => MIX_CAUSES.map((c) => byCause[m.k][c] ?? 0)))
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : "—")
  return (
    <div className="@container rounded-2xl border border-gray-200 bg-white p-3 dark:border-white/8 dark:bg-[#0d0f18]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[13px] font-medium">จำนวนรถ เทียบเป้ารายได้</h2>
        <span className="text-[12px] text-gray-500">{fmtNum(total)} คันที่มีเป้า{noTarget ? ` · ไม่มีเป้า ${fmtNum(noTarget)} คัน` : ""}</span>
      </div>
      {total ? (
        <div className="mt-2 flex flex-col gap-3 @lg:flex-row @lg:items-center">
          <div className="relative mx-auto size-[150px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={1.5} stroke="none" isAnimationActive={false}>
                  {data.map((d) => <Cell key={d.k} fill={d.color} />)}
                </Pie>
                <Tooltip formatter={(v, n) => [`${fmtNum(Number(v))} คัน · ${pct(Number(v))}`, String(n)]}
                  contentStyle={{ background: "#111318", border: "none", borderRadius: 8, fontSize: 12, color: "#fff" }} itemStyle={{ color: "#fff", padding: 0 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" style={{ fontVariantNumeric: "tabular-nums" }}>
              <span className="text-[20px] font-semibold leading-none" style={{ color: TARGET_MIX[2].color }}>{pct(counts.under)}</span>
              <span className="mt-1 text-[11px] text-gray-500">ต่ำกว่าเป้า</span>
            </div>
          </div>

          <table className="w-full min-w-0 border-collapse text-[12px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr className="text-[11px] text-gray-500">
                <th className="px-1 pb-1 text-left font-normal" />
                <th className="px-1 pb-1 text-right font-normal">คัน</th>
                {MIX_CAUSES.map((c) => <th key={c} className="px-1 pb-1 text-right font-normal leading-tight">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {TARGET_MIX.map((m) => (
                <tr key={m.k} className="border-t border-gray-100 dark:border-white/6">
                  <th scope="row" className="whitespace-nowrap px-1 py-1.5 text-left font-normal" title={m.hint}>
                    <span className="mr-1 inline-block size-2 rounded-sm" style={{ background: m.color }} />{m.label}
                  </th>
                  <td className="px-1 py-1.5 text-right font-semibold">{fmtNum(counts[m.k])}<span className="ml-1 font-normal text-gray-500">{pct(counts[m.k])}</span></td>
                  {MIX_CAUSES.map((c) => {
                    const n = byCause[m.k][c] ?? 0
                    return (
                      <td key={c} className="px-1 py-1.5 text-right" title={`${m.label} · ${c} ${fmtNum(n)} คัน`}
                        style={n ? { background: `color-mix(in srgb, ${m.color} ${Math.round(8 + (n / max) * 30)}%, transparent)` } : undefined}>
                        {n ? fmtNum(n) : <span className="text-gray-300 dark:text-gray-600">·</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex h-[200px] items-center justify-center text-[12px] text-gray-500">ไม่มีรถที่มีเป้าในตัวกรองนี้</div>
      )}
      <div className="mt-2 text-[11px] text-gray-500">เกินเป้า &gt; 105% · ถึงเป้า 95–105% · ต่ำกว่าเป้า &lt; 95% · สถานะ = สาเหตุหลักที่รถไม่ได้วิ่งในช่วงนี้</div>
    </div>
  )
}
