"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, BarChart3, Loader2, RotateCw, Table2, Truck } from "lucide-react";
import { PlateCombobox } from "@/components/PlateCombobox";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  LabelList,
} from "recharts";

// ─── TYPES ─────────────────────────────
interface TruckRecord {
  month_year: string;
  plate: string;
  type: string;
  vehicle_no: string;
  total_distance: number;
}

// ─── MONTH HELPERS ────────────────────
// truck_distance_summary starts at 2023-08
const MIN_MONTH = "2023-08";
const HIGH_KM = 1200;

/** Current month "YYYY-MM" in Bangkok time. */
function bangkokMonth(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

function monthsBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let m = start; m <= end && out.length < 240; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** "2026-01" → "ม.ค. 69" */
function thMonth(ym: string): string {
  const [y, m] = String(ym).split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return String(ym ?? "");
  return `${TH_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}

function normalise(r: Partial<TruckRecord>): TruckRecord {
  return {
    month_year: String(r.month_year ?? ""),
    plate: String(r.plate ?? ""),
    type: String(r.type ?? ""),
    vehicle_no: String(r.vehicle_no ?? ""),
    total_distance: Number(r.total_distance) || 0,
  };
}

function loadErrorText(status: number | null): string {
  if (status === 401 || status === 403) return "สิทธิ์เข้าใช้หมดอายุ ลองรีเฟรชหน้าหรือเข้าสู่ระบบใหม่";
  return "โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง";
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12,
};

// ─── KPI CARD ─────────────────────────
function KpiCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border p-4 bg-white shadow-sm hover:shadow-md transition">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl sm:text-2xl font-bold mt-1 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function ErrorBanner({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{text}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-900/40"
      >
        <RotateCw className="h-3.5 w-3.5" aria-hidden /> ลองใหม่
      </button>
    </div>
  );
}

type PlatesState = { status: "loading" | "ok" | "error"; list: string[]; error: string | null };
type DataResult = { key: string; rows: TruckRecord[]; error: string | null };

// ─── PAGE ─────────────────────────────
export default function TruckDistancePage() {
  const [maxMonth] = useState(bangkokMonth);
  const [plates, setPlates] = useState<PlatesState>({ status: "loading", list: [], error: null });
  const [platesTick, setPlatesTick] = useState(0);
  const [plate, setPlate] = useState("");
  // default: last 6 months up to the current month
  const [start, setStart] = useState(() => shiftMonth(bangkokMonth(), -5));
  const [end, setEnd] = useState(bangkokMonth);
  const [dataTick, setDataTick] = useState(0);
  const [result, setResult] = useState<DataResult | null>(null);

  // ✅ LOAD PLATES
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      let status: number | null = null;
      try {
        const res = await fetch("/api/truck-distance", { signal: ctrl.signal });
        status = res.status;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: unknown = await res.json();
        if (!Array.isArray(json)) throw new Error("unexpected response");
        const unique = [
          ...new Set((json as Partial<TruckRecord>[]).map((r) => String(r?.plate ?? "").trim()).filter(Boolean)),
        ].sort((a, b) => a.localeCompare(b, "th"));
        setPlates({ status: "ok", list: unique, error: null });
      } catch {
        if (ctrl.signal.aborted) return;
        setPlates({
          status: "error",
          list: [],
          error: status === 401 || status === 403 ? loadErrorText(status) : "โหลดรายการทะเบียนไม่ได้ ลองรีเฟรชหน้า",
        });
      }
    })();
    return () => ctrl.abort();
  }, [platesTick]);

  // ─── RANGE CHECK ────────────────────
  const rangeError = !start || !end
    ? "เลือกเดือนเริ่มและเดือนสิ้นสุดให้ครบ"
    : start > end
      ? "เดือนเริ่มต้องไม่เกินเดือนสิ้นสุด"
      : start < MIN_MONTH
        ? `ข้อมูลมีตั้งแต่ ${thMonth(MIN_MONTH)} เลือกเดือนเริ่มใหม่`
        : null;
  const queryKey = plate && !rangeError ? `${plate}|${start}|${end}|${dataTick}` : null;

  // ✅ LOAD DATA — short debounce (month inputs fire on every keystroke) + abort stale requests
  useEffect(() => {
    if (!queryKey) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      let status: number | null = null;
      try {
        const qs = new URLSearchParams({ plate, start, end });
        const res = await fetch(`/api/truck-distance?${qs}`, { signal: ctrl.signal });
        status = res.status;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: unknown = await res.json();
        if (!Array.isArray(json)) throw new Error("unexpected response");
        setResult({ key: queryKey, rows: (json as Partial<TruckRecord>[]).map(normalise), error: null });
      } catch {
        if (ctrl.signal.aborted) return;
        setResult({ key: queryKey, rows: [], error: loadErrorText(status) });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [queryKey, plate, start, end]);

  // only show a result that belongs to the current plate + range
  const current = queryKey && result?.key === queryKey ? result : null;
  const loading = !!queryKey && !current;
  const data = useMemo(() => current?.rows ?? [], [current]);
  const dataError = current?.error ?? null;

  // ─── KPI ────────────────────────────
  const total = useMemo(
    () => data.reduce((sum, r) => sum + r.total_distance, 0),
    [data]
  );

  // ─── CHART DATA (every month in range, 0 when no tickets) ───
  const chartData = useMemo(() => {
    const map = new Map<string, number>();

    data.forEach((d) => {
      map.set(d.month_year, (map.get(d.month_year) || 0) + d.total_distance);
    });

    const months = rangeError ? [] : monthsBetween(start, end);
    const all = [...new Set([...months, ...map.keys()])].sort((a, b) => a.localeCompare(b));
    return all.map((month) => ({ month, total: map.get(month) ?? 0 }));
  }, [data, start, end, rangeError]);

  const monthsWithData = useMemo(() => new Set(data.map((d) => d.month_year)).size, [data]);
  const manyMonths = chartData.length > 12;
  const rangeText = rangeError ? "" : `${thMonth(start)} – ${thMonth(end)}`;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">

      {/* HEADER */}
      <div>
        <h1 className="text-xl font-semibold flex items-center gap-2">
          <Truck className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden />
          วิเคราะห์ระยะทางวิ่ง (ตั๋ว)
        </h1>
        <p className="text-sm text-gray-500">
          ระยะทางต่อเดือนจากตั๋ว ต่อคัน
        </p>
      </div>

      {/* FILTER */}
      <div className="space-y-2">
        <div className="flex gap-4 items-end flex-wrap">

          {/* Plate */}
          <div className="flex flex-col gap-1 w-full sm:w-auto">
            <label htmlFor="td-plate" className="text-xs text-muted-foreground">ทะเบียน</label>
            <PlateCombobox
              id="td-plate"
              plates={plates.list}
              value={plate}
              onChange={setPlate}
              loading={plates.status === "loading"}
              error={plates.error}
            />
          </div>

          {/* Start */}
          <div className="flex flex-col gap-1">
            <label htmlFor="td-start" className="text-xs text-muted-foreground">เดือนเริ่ม</label>
            <input
              id="td-start"
              type="month"
              value={start}
              min={MIN_MONTH}
              max={maxMonth}
              onChange={(e) => setStart(e.target.value)}
              className="border px-3 py-2 rounded-md"
            />
          </div>

          {/* End */}
          <div className="flex flex-col gap-1">
            <label htmlFor="td-end" className="text-xs text-muted-foreground">เดือนสิ้นสุด</label>
            <input
              id="td-end"
              type="month"
              value={end}
              min={MIN_MONTH}
              max={maxMonth}
              onChange={(e) => setEnd(e.target.value)}
              className="border px-3 py-2 rounded-md"
            />
          </div>

        </div>

        {rangeError && (
          <p className="text-sm text-amber-700 dark:text-amber-300 flex flex-wrap items-center gap-2" role="alert">
            {rangeError}
            {start && end && start > end && (
              <button
                type="button"
                onClick={() => { setStart(end); setEnd(start); }}
                className="underline underline-offset-2 hover:no-underline"
              >
                สลับเดือนให้
              </button>
            )}
          </p>
        )}
      </div>

      {plates.status === "error" && plates.error && (
        <ErrorBanner
          text={plates.error}
          onRetry={() => {
            setPlates({ status: "loading", list: [], error: null });
            setPlatesTick((t) => t + 1);
          }}
        />
      )}

      {/* PICK A PLATE FIRST */}
      {!plate && (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-gray-500">
          <Truck className="h-8 w-8 mx-auto mb-2 text-gray-400" aria-hidden />
          เลือกทะเบียนรถเพื่อดูระยะทาง
        </div>
      )}

      {plate && (
        <>
          {/* SELECTED */}
          <div className="bg-blue-50 border border-blue-200 px-4 py-2 rounded-lg text-sm flex flex-wrap items-center gap-x-3 gap-y-1 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-100">
            <span>ทะเบียน <span className="font-mono font-semibold">{plate}</span></span>
            {rangeText && <span className="text-blue-700 dark:text-blue-300">{rangeText}</span>}
            {loading && (
              <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> กำลังโหลด…
              </span>
            )}
          </div>

          {dataError && <ErrorBanner text={dataError} onRetry={() => setDataTick((t) => t + 1)} />}

          {!rangeError && !dataError && (
            <div className={`space-y-6 transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
              {/* KPI */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <KpiCard
                  label="ระยะทางรวม"
                  value={loading ? "…" : `${total.toLocaleString()} กม.`}
                />
                <KpiCard
                  label="เดือนที่มีระยะทาง"
                  value={loading ? "…" : String(monthsWithData)}
                  sub={`จาก ${chartData.length} เดือนที่เลือก`}
                />
                <KpiCard label="จำนวนรายการ" value={loading ? "…" : String(data.length)} />
              </div>

              {loading && data.length === 0 ? (
                <div className="rounded-xl border p-8 text-center text-sm text-gray-500 bg-white flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังโหลดระยะทาง…
                </div>
              ) : data.length === 0 ? (
                <div className="rounded-xl border p-8 text-center text-sm text-gray-500 bg-white">
                  ไม่มีข้อมูลระยะทางของ <span className="font-mono">{plate}</span> ในช่วง {rangeText}
                </div>
              ) : (
                <>
                  {/* CHART */}
                  <div className="bg-white border rounded-xl p-4 shadow-sm">
                    <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden />
                      ระยะทางรายเดือน (กม.)
                    </p>

                    <ResponsiveContainer width="100%" height={manyMonths ? 300 : 260}>
                      <BarChart data={chartData} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />

                        {/* X — every month shown */}
                        <XAxis
                          dataKey="month"
                          interval={0}
                          tick={{ fontSize: 11 }}
                          tickFormatter={(m: string) => thMonth(m)}
                          angle={manyMonths ? -45 : 0}
                          textAnchor={manyMonths ? "end" : "middle"}
                          height={manyMonths ? 50 : 30}
                        />

                        {/* Y */}
                        <YAxis
                          width={56}
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v: number) => Number(v || 0).toLocaleString()}
                        />

                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelFormatter={(m) => thMonth(String(m))}
                          formatter={(value) => [`${Number(value || 0).toLocaleString()} กม.`, "ระยะทาง"]}
                          cursor={{ fill: "currentColor", fillOpacity: 0.06 }}
                        />

                        {/* Gradient */}
                        <defs>
                          <linearGradient id="colorBar" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3b82f6" />
                            <stop offset="100%" stopColor="#60a5fa" />
                          </linearGradient>
                        </defs>

                        <Bar
                          dataKey="total"
                          fill="url(#colorBar)"
                          radius={[6, 6, 0, 0]}
                          animationDuration={800}
                        >
                          <LabelList
                            dataKey="total"
                            position="top"
                            fontSize={11}
                            className="fill-gray-600 dark:fill-gray-300"
                            formatter={(value) => {
                              const v = Number(value || 0);
                              return v >= 1000
                                ? `${(v / 1000).toFixed(1)}k`
                                : v.toLocaleString();
                            }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* TABLE */}
                  <div className="rounded-xl border overflow-hidden bg-white shadow-sm">

                    {/* header */}
                    <div className="px-4 py-3 border-b bg-gray-50 flex flex-wrap gap-x-4 gap-y-1 justify-between items-center">
                      <p className="text-sm font-semibold flex items-center gap-2">
                        <Table2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden />
                        รายละเอียดรายเดือน
                      </p>
                      <p className="text-xs text-gray-500">
                        {data.length} รายการ · <span className="text-blue-600 dark:text-blue-400">ตัวเลขสีน้ำเงิน</span> = เกิน {HIGH_KM.toLocaleString()} กม.
                      </p>
                    </div>

                    {/* table */}
                    <div className="overflow-auto max-h-[400px]">
                      <table className="min-w-full text-sm">

                        <thead className="sticky top-0 bg-gray-50 border-b">
                          <tr className="text-xs text-gray-500">
                            <th className="p-3 text-left">เดือน</th>
                            <th className="p-3 text-left">ประเภท</th>
                            <th className="p-3 text-left">เบอร์รถ</th>
                            <th className="p-3 text-right">ระยะทาง</th>
                          </tr>
                        </thead>

                        <tbody>
                          {data.map((row, i) => {
                            const isHigh = row.total_distance > HIGH_KM;

                            return (
                              <tr
                                key={`${row.month_year}-${row.type}-${i}`}
                                className={`border-t ${
                                  i % 2 === 0 ? "bg-white" : "bg-gray-50"
                                } hover:bg-blue-50`}
                              >
                                <td className="p-3 font-medium whitespace-nowrap">
                                  {thMonth(row.month_year)}
                                </td>

                                <td className="p-3">
                                  {row.type ? (
                                    <span className="px-2 py-1 bg-gray-100 rounded text-xs">
                                      {row.type}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">–</span>
                                  )}
                                </td>

                                <td className="p-3 font-mono text-xs text-gray-500">
                                  {row.vehicle_no || "–"}
                                </td>

                                <td className="p-3 text-right font-semibold tabular-nums whitespace-nowrap">
                                  <span
                                    className={
                                      isHigh
                                        ? "text-blue-600 dark:text-blue-400"
                                        : "text-gray-800 dark:text-gray-100"
                                    }
                                  >
                                    {row.total_distance.toLocaleString()}
                                  </span>{" "}
                                  <span className="text-gray-400 text-xs">
                                    กม.
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* footer */}
                    <div className="border-t px-4 py-3 bg-gray-50 flex justify-between text-sm">
                      <span className="text-gray-500">รวม</span>
                      <span className="font-semibold tabular-nums">
                        {total.toLocaleString()} กม.
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
