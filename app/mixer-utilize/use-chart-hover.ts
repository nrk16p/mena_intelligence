"use client"

import { useCallback, useState } from "react"

/**
 * One hover state for a card of stacked small charts (user 6/12/69: "card ทับกัน … ห้ามให้กันจนมองไม่เห็น").
 * Each recharts chart used to show its own tooltip through syncId, so five tooltips piled up and hid each other and the data.
 * Instead every chart reports the day under the pointer here; the card draws one cursor line in each chart and shows the
 * numbers in its own fixed column. Nothing floats over the charts, so nothing can cover anything.
 *
 * Usage: const h = useChartHover(points); <LineChart {...h.bind}> … {h.date && <ReferenceLine x={h.date} />}
 * and keep a <Tooltip content={() => null} cursor={false} /> in each chart so recharts still tracks the pointer.
 */
export function useChartHover<T extends { date: string }>(points: T[]) {
  const [i, setI] = useState<number | null>(null)
  const onMouseMove = useCallback((s: { activeTooltipIndex?: number | string | null } | null) => {
    const k = s?.activeTooltipIndex
    setI(k == null || k === "" ? null : Number(k))
  }, [])
  const onMouseLeave = useCallback(() => setI(null), [])
  const point = i == null ? null : points[i] ?? null
  return { point, date: point?.date ?? null, bind: { onMouseMove, onMouseLeave } }
}
