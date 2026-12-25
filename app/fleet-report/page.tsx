"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AlertTriangle, Loader2, Printer, RotateCw } from "lucide-react";

// ── Config ────────────────────────────────────────────────────────────────────
const FLEET_ML  = "1";
const FLEET_MS  = "2";
const LB_WH     = ["คลังลาดกระบัง", "คลังขอนแก่น"];
const SB_WH     = ["คลังสระบุรี", "คลัง DIST"];

const PARTNER_FLAGS = ["รถมีนา", "หางมีนา", "รถสำนักงาน", "รถร่วมมีนา"];

const MONTH_SHORT: Record<string,string> = {
  "01":"ม.ค.","02":"ก.พ.","03":"มี.ค.","04":"เม.ย.","05":"พ.ค.","06":"มิ.ย.",
  "07":"ก.ค.","08":"ส.ค.","09":"ก.ย.","10":"ต.ค.","11":"พ.ย.","12":"ธ.ค.",
};
const ALL_MONTHS = ["01","02","03","04","05","06","07","08","09","10","11","12"];
const YEAR_OPTIONS_BACK = 6; // how many years back the year pickers offer

// ── Helpers ───────────────────────────────────────────────────────────────────
/** Today in Asia/Bangkok (UTC+7, no DST). */
function bangkokToday() {
  const d = new Date(Date.now() + 7 * 3600_000);
  return { year: d.getUTCFullYear(), mm: String(d.getUTCMonth() + 1).padStart(2, "0"), day: d.getUTCDate() };
}
/** Default period: Jan → last complete month of this year. In January, all of last year. */
function defaultPeriod() {
  const t = bangkokToday();
  if (t.mm === "01") return { year: t.year - 1, fromMM: "01", toMM: "12" };
  return { year: t.year, fromMM: "01", toMM: String(Number(t.mm) - 1).padStart(2, "0") };
}
const yy2 = (year: number) => String(year % 100).padStart(2, "0");

function daysInMY(my: string) {
  const [mm, yy] = my.split("-");
  return new Date(2000 + parseInt(yy), parseInt(mm), 0).getDate();
}
function fmtM(n: number)  { return (n / 1e6).toFixed(2) + "M"; }
function fmtK(n: number)  { return Math.abs(n) >= 1e6 ? (n/1e6).toFixed(2)+"M" : Math.round(n/1e3)+"K"; }
function fmtPct(n: number, dp = 2) { return n.toFixed(dp) + "%"; }
function sign(n: number)  { return n > 0 ? "+" : ""; }

function bdColorClass(pct: number) {
  if (pct >= 10) return "red";
  if (pct >= 5)  return "amber";
  return "green";
}
const avg = (arr: (number|null)[]) => {
  const v = arr.filter((x): x is number => x != null);
  return v.length ? v.reduce((a,b)=>a+b,0)/v.length : null;
};

// ── Types ─────────────────────────────────────────────────────────────────────
interface BDRow  { fleet_group_id: string; month_year: string; truck_count: number; breakdown_count: number; }
interface CostRow { month_year: string; group_value: string; total_cost: number; }
type Risk = "red"|"warn"|"ok"|null;

interface BdMonth { mm: string; p26: number|null; p25: number|null; yoy: number|null; n26: number|null; n25: number|null; }
interface BdFleet { rows: BdMonth[]; avg: number|null; yoyAvg: number|null; best: BdMonth|null; worst: BdMonth|null; trucks: number|null; }
interface CostMonth { mm: string; c26: number; c25: number; diff: number; pct: number|null; }
interface CostBlock { rows: CostMonth[]; ytd26: number; ytd25: number; pct: number|null; risk: Risk; months: number; }
/** The data plus the selection it was loaded for — the slide renders from this,
 *  so while a new selection loads the dimmed slide keeps matching labels. */
interface View { fromMM: string; toMM: string; year: number; baseYear: number; flagKey: string;
  bd26: BDRow[]; bd25: BDRow[]; cost26: CostRow[]; cost25: CostRow[]; }

// ── Derived math (unchanged formulas) ─────────────────────────────────────────
function findBD(data: BDRow[], fleet: string, mm: string, yyS: string) {
  return data.find(r => String(r.fleet_group_id) === fleet && r.month_year === `${mm}-${yyS}`);
}
function getBD(data: BDRow[], fleet: string, mm: string, yyS: string) {
  const r = findBD(data, fleet, mm, yyS);
  if (!r || !Number(r.truck_count)) return null;
  return Number(r.breakdown_count) / (Number(r.truck_count) * daysInMY(`${mm}-${yyS}`)) * 100;
}
function getBDCount(data: BDRow[], fleet: string, mm: string, yyS: string) {
  const r = findBD(data, fleet, mm, yyS);
  if (!r) return null;
  return Number(r.breakdown_count) / daysInMY(`${mm}-${yyS}`);
}
function bdFleet(cur: BDRow[], base: BDRow[], fleet: string, months: string[], yy: string, yyBase: string): BdFleet {
  const rows = months.map(mm => {
    const p26 = getBD(cur, fleet, mm, yy);
    const p25 = getBD(base, fleet, mm, yyBase);
    const yoy = p26 != null && p25 != null && p25 > 0 ? (p26-p25)/p25*100 : null;
    return { mm, p26, p25, yoy, n26: getBDCount(cur, fleet, mm, yy), n25: getBDCount(base, fleet, mm, yyBase) };
  });
  const withP = rows.filter(r => r.p26 != null);
  const trucks = months.map(mm => Number(findBD(cur, fleet, mm, yy)?.truck_count ?? 0)).filter(Boolean);
  return {
    rows,
    avg:    avg(rows.map(r => r.p26)),
    yoyAvg: avg(rows.map(r => r.yoy)),
    best:   withP.length ? withP.reduce((b,r) => r.p26! < b.p26! ? r : b) : null,
    worst:  withP.length ? withP.reduce((w,r) => r.p26! > w.p26! ? r : w) : null,
    trucks: trucks[0] ?? null,
  };
}
function costMo(data: CostRow[], whs: string[], cyS: string, mm: string) {
  return data.filter(r => whs.includes(r.group_value ?? "") && r.month_year === `${cyS}-${mm}`)
             .reduce((s,r) => s + Number(r.total_cost), 0);
}
function costBlock(cur: CostRow[], base: CostRow[], whs: string[], months: string[], cy: string, by: string): CostBlock {
  const rows = months.map(mm => {
    const c26 = costMo(cur, whs, cy, mm);
    const c25 = costMo(base, whs, by, mm);
    return { mm, c26, c25, diff: c26-c25, pct: c25>0 ? (c26-c25)/c25*100 : null };
  });
  // Like-for-like: only months the current year already has cost for, so a
  // range that runs past the latest data doesn't show up as a fake saving.
  const used  = rows.filter(r => r.c26 > 0);
  const ytd26 = used.reduce((s,r) => s + r.c26, 0);
  const ytd25 = used.reduce((s,r) => s + r.c25, 0);
  const pct   = ytd25 > 0 ? (ytd26-ytd25)/ytd25*100 : null;
  const risk: Risk = pct == null ? null : pct>5 ? "red" : pct>-5 ? "warn" : "ok";
  return { rows, ytd26, ytd25, pct, risk, months: used.length };
}

// ── Shared slide styles ───────────────────────────────────────────────────────
const TD: CSSProperties = { padding:"3px 6px", borderBottom:"1px solid #f3f4f6" };
const TH: CSSProperties = { textAlign:"left", fontWeight:500, color:"#9ca3af", fontSize:"0.8em", padding:"3px 6px", borderBottom:"1px solid #e5e7eb" };
const COLOR = { red:"#E24B4A", amber:"#BA7517", green:"#3B6D11", ink:"#1a1a1a", muted:"#9ca3af" };
const riskColor = (r: Risk) => r==="red" ? COLOR.red : r==="warn" ? COLOR.amber : r==="ok" ? COLOR.green : COLOR.ink;

// ── Slide cards ───────────────────────────────────────────────────────────────
function BdCard({ title, f, cy, by, monthLabel }: { title: string; f: BdFleet; cy: string; by: string; monthLabel: (mm: string) => string }) {
  return (
    <div className="fr-card" style={{background:"#fff", border:"1px solid #bbf7d0", borderLeft:"3px solid #16a34a", borderRadius:"8px", padding:"10px 14px", display:"flex", flexDirection:"column"}}>
      <div style={{fontSize:"0.9em", fontWeight:600, marginBottom:"6px", color:"#15803d"}}>{title}</div>
      {[
        { label:"ดีสุด",   val: f.best  ? `${monthLabel(f.best.mm)} — ${fmtPct(f.best.p26!)}`   : "—", color: COLOR.green },
        { label:"แย่สุด",  val: f.worst ? `${monthLabel(f.worst.mm)} — ${fmtPct(f.worst.p26!)}` : "—", color: COLOR.red   },
        { label:"จำนวนรถ", val: f.trucks != null ? `${f.trucks} คัน` : "—",                         color: COLOR.ink   },
      ].map(row => (
        <div key={row.label} style={{display:"flex", justifyContent:"space-between", fontSize:"0.85em", padding:"3px 0", borderBottom:"1px solid #f3f4f6"}}>
          <span style={{color:COLOR.muted}}>{row.label}</span>
          <span style={{color: row.val === "—" ? COLOR.muted : row.color}}>{row.val}</span>
        </div>
      ))}
      <table style={{width:"100%", borderCollapse:"collapse", fontSize:"0.85em", marginTop:"5px"}}>
        <thead><tr>
          {["เดือน",cy.slice(2),by.slice(2),"YoY"].map(h => <th key={h} style={TH}>{h}</th>)}
        </tr></thead>
        <tbody>
          {f.rows.map(r => (
            <tr key={r.mm}>
              <td style={TD}>{monthLabel(r.mm)}</td>
              <td style={{...TD, color: r.p26!=null ? COLOR[bdColorClass(r.p26)] : COLOR.muted}}>
                {r.p26!=null?fmtPct(r.p26):"—"}
                {r.n26!=null&&<div style={{fontSize:"0.7em", color:COLOR.muted, lineHeight:1.2}}>{r.n26.toFixed(1)}</div>}
              </td>
              <td style={{...TD, color:"#6b7280"}}>
                {r.p25!=null?fmtPct(r.p25):"—"}
                {r.n25!=null&&<div style={{fontSize:"0.7em", color:"#d1d5db", lineHeight:1.2}}>{r.n25.toFixed(1)}</div>}
              </td>
              <td style={{...TD, color: r.yoy!=null?(r.yoy>0?COLOR.red:COLOR.green):COLOR.muted}}>{r.yoy!=null?`${sign(r.yoy)}${fmtPct(r.yoy,0)}`:"—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CostCard({ title, c, cy, by, sumLabel, monthLabel }: { title: string; c: CostBlock; cy: string; by: string; sumLabel: (y: string) => string; monthLabel: (mm: string) => string }) {
  return (
    <div className="fr-card" style={{background:"#fff", border:"1px solid #bfdbfe", borderLeft:"3px solid #185FA5", borderRadius:"8px", padding:"10px 14px", display:"flex", flexDirection:"column"}}>
      <div style={{fontSize:"0.9em", fontWeight:500, marginBottom:"6px", display:"flex", alignItems:"center", gap:"6px"}}>
        {title}
        <span style={{fontSize:"0.8em", padding:"1px 7px", borderRadius:"4px", fontWeight:500,
          background: c.risk==="red"?"#FCEBEB":c.risk==="warn"?"#FAEEDA":c.risk==="ok"?"#EAF3DE":"#f3f4f6",
          color:      c.risk==="red"?"#A32D2D":c.risk==="warn"?"#854F0B":c.risk==="ok"?"#3B6D11":"#6b7280"}}
          title={c.pct==null ? `ไม่มีข้อมูลปี ${by} ให้เทียบ` : undefined}>
          {c.pct!=null ? `${sign(c.pct)}${fmtPct(c.pct,1)}` : "—"}
        </span>
      </div>
      {/* 3 rows to match BD cards — keeps the tables level */}
      {[
        { label: sumLabel(cy), val: c.ytd26>0?fmtM(c.ytd26):"—", color: riskColor(c.risk) },
        { label: sumLabel(by), val: c.ytd25>0?fmtM(c.ytd25):"—", color: COLOR.ink },
        { label: c.months>0 && c.months<c.rows.length ? `เทียบเฉพาะ ${c.months} เดือนที่มีข้อมูลปี ${cy}` : "", val: "", color: COLOR.ink },
      ].map((row, i) => (
        <div key={i} style={{display:"flex", justifyContent:"space-between", fontSize:"0.85em", padding:"3px 0", borderBottom:"1px solid #f3f4f6", minHeight:"1.6em"}}>
          <span style={{color:COLOR.muted}}>{row.label}</span>
          <span style={{fontWeight:500, color: row.val==="—" ? COLOR.muted : row.color}}>{row.val}</span>
        </div>
      ))}
      <table style={{width:"100%", borderCollapse:"collapse", fontSize:"0.85em", marginTop:"5px"}}>
        <thead><tr>
          {["เดือน",cy.slice(2),by.slice(2),"ส่วนต่าง","%"].map(h => <th key={h} style={TH}>{h}</th>)}
        </tr></thead>
        <tbody>
          {c.rows.map(r => {
            const cmp = r.c26>0 && r.pct!=null;
            const tone = !cmp ? COLOR.muted : r.diff>0 ? COLOR.red : r.diff<0 ? COLOR.green : COLOR.amber;
            return (
              <tr key={r.mm}>
                <td style={TD}>{monthLabel(r.mm)}</td>
                <td style={TD}>{r.c26>0?fmtM(r.c26):"—"}</td>
                <td style={{...TD, color:"#6b7280"}}>{r.c25>0?fmtM(r.c25):"—"}</td>
                <td style={{...TD, color: tone}}>{cmp?`${r.diff<0?"–":"+"}${fmtK(Math.abs(r.diff))}`:"—"}</td>
                <td style={{...TD, color: tone}}>{cmp?`${sign(r.pct!)}${fmtPct(r.pct!,1)}`:"—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FleetReportPage() {
  const [today]   = useState(bangkokToday);
  const [initial] = useState(defaultPeriod);
  const [fromMM,  setFromMM]  = useState(initial.fromMM);
  const [toMM,    setToMM]    = useState(initial.toMM);
  const [year,     setYear]     = useState(initial.year);
  const [baseYear, setBaseYear] = useState(initial.year - 1);
  const [view,         setView]         = useState<View|null>(null);
  const [selectedFlags, setSelectedFlags] = useState<Set<string>>(new Set());
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState<string|null>(null);
  const [reloadKey,    setReloadKey]    = useState(0);

  const flagKey = PARTNER_FLAGS.filter(f => selectedFlags.has(f)).join(",");
  const yearOptions = Array.from({ length: YEAR_OPTIONS_BACK + 1 }, (_, i) => today.year - i);

  useEffect(() => {
    const ac = new AbortController();
    const { signal } = ac;
    const yy = yy2(year), yyBase = yy2(baseYear);
    const cy = String(year), by = String(baseYear);
    const flagParam = flagKey ? `&partner_flag=${encodeURIComponent(flagKey)}` : "";
    const getData = async (url: string) => {
      const r = await fetch(url, { signal });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.error || `HTTP ${r.status}`);
      return (Array.isArray(j.data) ? j.data : []) as unknown[];
    };
    const mapCost = (d: unknown[]): CostRow[] => (d as Record<string, unknown>[]).map(r => ({
      month_year: String(r.month_year), group_value: String(r.group_value ?? r.warehouse ?? ""), total_cost: Number(r.total_cost),
    }));
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [d1,d2,d3,d4] = await Promise.all([
          getData(`/api/truck-utilize/breakdown?start=${fromMM}-${yy}&end=${toMM}-${yy}`),
          getData(`/api/truck-utilize/breakdown?start=${fromMM}-${yyBase}&end=${toMM}-${yyBase}`),
          getData(`/api/cost/summary?group_by=${encodeURIComponent("คลังสินค้า")}&start=${cy}-${fromMM}&end=${cy}-${toMM}${flagParam}`),
          getData(`/api/cost/summary?group_by=${encodeURIComponent("คลังสินค้า")}&start=${by}-${fromMM}&end=${by}-${toMM}${flagParam}`),
        ]);
        if (signal.aborted) return;
        setView({ fromMM, toMM, year, baseYear, flagKey,
          bd26: d1 as BDRow[], bd25: d2 as BDRow[], cost26: mapCost(d3), cost25: mapCost(d4) });
      } catch {
        if (signal.aborted) return;
        // Never leave the last selection's numbers on screen after a failure.
        setView(null);
        setError("โหลดข้อมูลไม่สำเร็จ กดโหลดใหม่ ถ้ายังไม่ได้ให้แจ้งทีม IT");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [fromMM, toMM, year, baseYear, flagKey, reloadKey]);

  // ── Derived (from the loaded view, not the controls) ────────────────────────
  const vFrom       = view?.fromMM ?? fromMM;
  const vTo         = view?.toMM ?? toMM;
  const vYear       = view?.year ?? year;
  const vFlagKey    = view?.flagKey ?? "";
  const cy          = String(vYear);
  const by          = String(view?.baseYear ?? baseYear);
  const isPartial   = (mm: string) => vYear === today.year && mm === today.mm;
  const monthLabel  = (mm: string) => `${MONTH_SHORT[mm]}${isPartial(mm) ? "*" : ""}`;
  const hasPartial  = vFrom <= today.mm && today.mm <= vTo && vYear === today.year;
  const sumLabel    = (y: string) => `${vFrom === "01" ? "สะสม" : "รวม"} ${y}`;

  const { ml, ms, lb, sb } = useMemo(() => {
    const v = view ?? { fromMM: "01", toMM: "01", year: 2000, baseYear: 2000, flagKey: "", bd26: [], bd25: [], cost26: [], cost25: [] };
    const months = ALL_MONTHS.filter(mm => mm >= v.fromMM && mm <= v.toMM);
    const yy = yy2(v.year), yyBase = yy2(v.baseYear);
    return {
      ml: bdFleet(v.bd26, v.bd25, FLEET_ML, months, yy, yyBase),
      ms: bdFleet(v.bd26, v.bd25, FLEET_MS, months, yy, yyBase),
      lb: costBlock(v.cost26, v.cost25, LB_WH, months, String(v.year), String(v.baseYear)),
      sb: costBlock(v.cost26, v.cost25, SB_WH, months, String(v.year), String(v.baseYear)),
    };
  }, [view]);

  const periodLabel = `${MONTH_SHORT[vFrom]} – ${MONTH_SHORT[vTo]} ${cy}`;

  const kpis = [
    { label:"BD% เฉลี่ย — Mixer Large (ML)", f: ml },
    { label:"BD% เฉลี่ย — Mixer Small (MS)", f: ms },
  ].map(({ label, f }) => ({
    label,
    value: f.avg!=null ? fmtPct(f.avg) : "—",
    valColor: f.avg!=null ? COLOR[bdColorClass(f.avg)] : COLOR.muted,
    sub: f.yoyAvg!=null ? `YoY ${sign(f.yoyAvg)}${fmtPct(f.yoyAvg,1)}` : "—",
    subColor: f.yoyAvg==null ? COLOR.muted : f.yoyAvg>0 ? COLOR.red : COLOR.green,
  })).concat([
    { label:`ค่าใช้จ่าย${sumLabel("").trim()} — ลาดกระบัง & ขอนแก่น`, c: lb },
    { label:`ค่าใช้จ่าย${sumLabel("").trim()} — สระบุรี & DIST`,        c: sb },
  ].map(({ label, c }) => ({
    label,
    value: c.ytd26>0 ? fmtM(c.ytd26) : "—",
    valColor: c.ytd26>0 ? riskColor(c.risk) : COLOR.muted,
    sub: c.pct!=null ? `${sign(c.pct)}${fmtPct(c.pct,1)} เทียบปี ${by}  ·  ฐาน ${fmtM(c.ytd25)}` : c.ytd26>0 ? `ไม่มีข้อมูลปี ${by} ให้เทียบ` : "—",
    subColor: c.pct==null ? COLOR.muted : c.pct>0 ? COLOR.red : c.pct<0 ? COLOR.green : COLOR.amber,
  })));

  const ctrlBox = "flex items-center gap-1 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm shadow-sm";
  const selBase = "font-semibold bg-transparent border-none focus:outline-none cursor-pointer text-sm dark:[&>option]:bg-zinc-800";
  const selCls  = `${selBase} text-gray-700 dark:text-gray-200`;

  return (
    <div className="min-h-screen bg-[#f0f0f0] dark:bg-zinc-950 p-3 sm:p-6 print:bg-white print:p-0">

      {/* ── Controls (every change reloads right away) ── */}
      <div className="print:hidden mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-base font-semibold text-gray-700 dark:text-gray-200 mr-1">ภาพรวมฟลีท</h1>

        <div className={ctrlBox}>
          <span className="text-gray-400 text-xs">ปีฐาน</span>
          <select aria-label="ปีฐาน" value={baseYear} onChange={e => setBaseYear(Number(e.target.value))} className={selCls}>
            {yearOptions.map(y => <option key={y} value={y}>{y} / {y + 543}</option>)}
          </select>
          <span className="text-gray-300 dark:text-zinc-500 mx-1 text-xs">เทียบ</span>
          <select aria-label="ปีที่ดู" value={year} onChange={e => setYear(Number(e.target.value))} className={`${selBase} text-blue-600 dark:text-blue-400`}>
            {yearOptions.map(y => <option key={y} value={y}>{y} / {y + 543}</option>)}
          </select>
        </div>

        <div className={ctrlBox}>
          <span className="text-gray-400 text-xs">เดือน</span>
          <select aria-label="เดือนเริ่ม" value={fromMM}
            onChange={e => { const v = e.target.value; setFromMM(v); if (v > toMM) setToMM(v); }}
            className={selCls}>
            {Object.entries(MONTH_SHORT).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <span className="text-gray-300 dark:text-zinc-500 text-xs">→</span>
          <select aria-label="เดือนสิ้นสุด" value={toMM}
            onChange={e => { const v = e.target.value; setToMM(v); if (v < fromMM) setFromMM(v); }}
            className={selCls}>
            {Object.entries(MONTH_SHORT).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {/* ── Partner Flag divider + chips ── */}
        <div className="hidden lg:block w-px h-6 bg-gray-200 dark:bg-zinc-700 shrink-0" />
        <div className="flex items-center gap-1.5 flex-wrap min-w-0" role="group" aria-label="กรองค่าใช้จ่ายตามประเภทรถ">
          <span className="text-xs text-gray-400 shrink-0" title="มีผลกับค่าใช้จ่ายเท่านั้น ไม่กรอง BD%">กรองค่าใช้จ่าย</span>
          {PARTNER_FLAGS.map(flag => {
            const active = selectedFlags.has(flag);
            return (
              <button key={flag} type="button" aria-pressed={active} onClick={() => {
                setSelectedFlags(prev => {
                  const next = new Set(prev);
                  if (next.has(flag)) next.delete(flag); else next.add(flag);
                  return next;
                });
              }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                  active
                    ? "bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white"
                    : "bg-white text-gray-500 border-gray-200 hover:border-gray-400 dark:bg-zinc-800 dark:text-gray-400 dark:border-zinc-600"
                }`}>
                {flag}
              </button>
            );
          })}
          {selectedFlags.size > 0 && (
            <button type="button" onClick={() => setSelectedFlags(new Set())}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition underline ml-1">
              ล้าง
            </button>
          )}
        </div>

        <button type="button" onClick={() => window.print()} disabled={loading || !!error}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition shadow-sm ml-auto disabled:opacity-50 disabled:cursor-not-allowed">
          <Printer className="h-4 w-4" aria-hidden />
          พิมพ์ / PDF
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey(k => k + 1)} disabled={loading}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-900/40">
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
            โหลดใหม่
          </button>
        </div>
      )}

      {!view && !error && (
        <div className="print:hidden flex items-center justify-center gap-2 rounded-lg bg-white dark:bg-zinc-900 py-24 text-gray-400 text-sm animate-pulse">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          กำลังโหลด…
        </div>
      )}

      {/* ── Slide: 16:9 in print; grows with content on screen ── */}
      {view && !error && (
        <div className="relative" aria-busy={loading}>
          {loading && (
            <div className="print:hidden absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs text-gray-500 shadow">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              กำลังโหลด…
            </div>
          )}
        <div className={`fr-slide transition-opacity ${loading ? "opacity-50" : ""}`} style={{
          width:"100%",
          background:"#ffffff", fontFamily:"'Inter',ui-sans-serif,system-ui,sans-serif",
          color:"#1a1a1a", padding:"16px 24px 14px",
          display:"grid", gridTemplateRows:"auto auto 1fr", gap:"10px",
          boxSizing:"border-box",
          fontSize:"clamp(12px, 1vw, 18px)",
        }}>

          {/* ── HEADER ── */}
          <div style={{display:"flex", flexWrap:"wrap", gap:"6px 16px", justifyContent:"space-between", alignItems:"center", borderBottom:"1px solid #e5e7eb", paddingBottom:"8px"}}>
            <div style={{display:"flex", alignItems:"center", gap:"8px"}}>
              <div style={{width:"4px", height:"20px", background:"#185FA5", borderRadius:"2px", flexShrink:0}} />
              <span style={{fontSize:"1.3em", fontWeight:600, letterSpacing:"-0.2px"}}>Fleet Performance &amp; Cost Summary</span>
              <span style={{fontSize:"1em", color:"#9ca3af", fontWeight:400}}>{cy} vs {by}</span>
            </div>
            <div style={{textAlign:"right"}}>
              <div style={{fontSize:"0.9em", color:"#6b7280"}}>{periodLabel}</div>
              <div style={{fontSize:"0.8em", color:"#9ca3af"}}>
                ปีฐาน: {by}
                {vFlagKey && <> · ค่าใช้จ่ายเฉพาะ: {vFlagKey.split(",").join(", ")}</>}
              </div>
              {hasPartial && (
                <div style={{fontSize:"0.75em", color:"#9ca3af"}}>* {MONTH_SHORT[today.mm]} ยังไม่จบเดือน ตัวเลขยังไม่ครบ (วันนี้ {today.day}/{Number(today.mm)})</div>
              )}
            </div>
          </div>

          {/* ── KPI ROW ── */}
          <div className="fr-kpis" style={{display:"grid", gap:"10px"}}>
            {kpis.map((kpi, i) => (
              <div key={i} style={{background:"#f9fafb", borderRadius:"8px", padding:"8px 14px", display:"flex", flexDirection:"column", justifyContent:"center"}}>
                <div style={{fontSize:"0.8em", color:"#9ca3af", marginBottom:"2px", fontWeight:500, letterSpacing:"0.03em"}}>{kpi.label}</div>
                <div style={{fontSize:"1.6em", fontWeight:600, lineHeight:1.1, color: kpi.valColor}}>{kpi.value}</div>
                <div style={{fontSize:"0.8em", marginTop:"2px", color: kpi.subColor}}>{kpi.sub}</div>
              </div>
            ))}
          </div>

          {/* ── MAIN: 2 sections × 2 cards ── */}
          <div className="fr-main" style={{display:"grid", gap:"14px", minHeight:0}}>

            {/* ── BREAKDOWN RATE section ── */}
            <div style={{display:"flex", flexDirection:"column", gap:"6px", minHeight:0, background:"#f0fdf4", borderRadius:"10px", padding:"8px 10px"}}>
              <div style={{display:"flex", flexWrap:"wrap", alignItems:"center", gap:"6px"}}>
                <div style={{width:"3px", height:"13px", background:"#16a34a", borderRadius:"1px", flexShrink:0}} />
                <span style={{fontSize:"0.7em", fontWeight:600, color:"#16a34a", letterSpacing:"0.07em"}}>อัตรารถเสีย (BD%)</span>
                <span style={{fontSize:"0.65em", color:"#9ca3af", marginLeft:"auto"}}>ตัวเลขเล็กใต้ % = คันเสียเฉลี่ยต่อวัน</span>
              </div>
              <div className="fr-pair" style={{display:"grid", gap:"8px", flex:1, minHeight:0}}>
                <BdCard title="ML · Mixer Large" f={ml} cy={cy} by={by} monthLabel={monthLabel} />
                <BdCard title="MS · Mixer Small" f={ms} cy={cy} by={by} monthLabel={monthLabel} />
              </div>
            </div>

            {/* ── COST MONITORING section ── */}
            <div style={{display:"flex", flexDirection:"column", gap:"6px", minHeight:0, background:"#eff6ff", borderRadius:"10px", padding:"8px 10px"}}>
              <div style={{display:"flex", alignItems:"center", gap:"6px"}}>
                <div style={{width:"3px", height:"13px", background:"#185FA5", borderRadius:"1px", flexShrink:0}} />
                <span style={{fontSize:"0.7em", fontWeight:600, color:"#185FA5", letterSpacing:"0.07em"}}>ค่าใช้จ่ายตามคลัง</span>
              </div>
              <div className="fr-pair" style={{display:"grid", gap:"8px", flex:1, minHeight:0}}>
                <CostCard title="ลาดกระบัง & ขอนแก่น" c={lb} cy={cy} by={by} sumLabel={sumLabel} monthLabel={monthLabel} />
                <CostCard title="สระบุรี & DIST"      c={sb} cy={cy} by={by} sumLabel={sumLabel} monthLabel={monthLabel} />
              </div>
            </div>

          </div>{/* /main sections */}

        </div>
        </div>
      )}

      <style>{`
        .fr-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .fr-main, .fr-pair { grid-template-columns: minmax(0, 1fr); }
        @media (min-width: 640px) {
          .fr-pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (min-width: 1024px) {
          .fr-slide { aspect-ratio: 16 / 9; }
          .fr-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .fr-main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media print {
          @page { size: A4 landscape; margin: 0; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .print\\:hidden { display: none !important; }
          .fr-slide { aspect-ratio: 16 / 9; overflow: hidden; opacity: 1 !important; }
          .fr-card { overflow: hidden; }
          .fr-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .fr-main, .fr-pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
      `}</style>
    </div>
  );
}
