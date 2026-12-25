"use client";

import { useEffect, useId, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";

// Render at most this many options; typing narrows the list.
const MAX_OPTIONS = 100;

export function PlateCombobox({
  plates,
  value,
  onChange,
  id,
  loading = false,
  error = null,
}: {
  plates: string[];
  value: string;
  onChange: (val: string) => void;
  /** id for the input, so a page <label htmlFor> can point at it */
  id?: string;
  loading?: boolean;
  error?: string | null;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const listId = `${autoId}-list`;
  const optionId = (i: number) => `${autoId}-opt-${i}`;

  const q = search.trim().toLowerCase();
  const filtered = q ? plates.filter((p) => p.toLowerCase().includes(q)) : plates;
  const shown = filtered.slice(0, MAX_OPTIONS);
  const activeIndex = Math.max(0, Math.min(active, shown.length - 1));

  // keep the highlighted option in view while moving with the arrow keys
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${autoId}-opt-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, autoId]);

  function close() {
    setOpen(false);
    setSearch("");
    setActive(0);
  }

  function pick(p: string) {
    onChange(p);
    close();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive(Math.max(0, Math.min(activeIndex + 1, shown.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === "Enter") {
      if (open && shown[activeIndex]) {
        e.preventDefault();
        pick(shown[activeIndex]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        close();
      }
    }
  }

  const hint = loading
    ? "กำลังโหลดทะเบียน…"
    : error
      ? error
      : plates.length === 0
        ? "ยังไม่มีรายการทะเบียน"
        : shown.length === 0
          ? "ไม่พบทะเบียนนี้"
          : null;

  return (
    <div className="w-full sm:w-64 relative">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" aria-hidden />
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[activeIndex] ? optionId(activeIndex) : undefined}
        autoComplete="off"
        placeholder={open && value ? value : "พิมพ์ทะเบียน…"}
        value={open ? search : value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          setSearch(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        className={`border rounded-md pl-8 py-2 text-sm w-full ${value ? "pr-8 font-mono" : "pr-3"}`}
      />
      {value && !open && (
        <button
          type="button"
          aria-label="ล้างทะเบียน"
          title="ล้างทะเบียน"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 dark:hover:text-gray-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      {open && (
        <div
          // keep focus on the input (options, hint rows, scrollbar) so blur doesn't close the list before the click lands
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-50 w-full border mt-1 rounded-md max-h-60 overflow-auto bg-white shadow"
        >
          <div id={listId} role="listbox" aria-label="ทะเบียนรถ">
            {shown.map((p, i) => (
              <div
                key={p}
                id={optionId(i)}
                role="option"
                aria-selected={value === p}
                onClick={() => pick(p)}
                onMouseEnter={() => setActive(i)}
                className={`px-3 py-2 cursor-pointer text-sm font-mono flex items-center justify-between gap-2 ${
                  i === activeIndex ? "bg-blue-50 dark:bg-blue-950/50" : ""
                } ${value === p ? "font-semibold" : ""}`}
              >
                <span>{p}</span>
                {value === p && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden />}
              </div>
            ))}
          </div>
          {hint && (
            <div className={`px-3 py-2 text-sm flex items-center gap-2 ${error && !loading ? "text-red-600 dark:text-red-400" : "text-gray-500"}`}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {hint}
            </div>
          )}
          {!hint && filtered.length > shown.length && (
            <div className="px-3 py-2 text-xs text-gray-500 border-t">
              แสดง {shown.length} จาก {filtered.length.toLocaleString()} คัน พิมพ์เพิ่มเพื่อค้นหา
            </div>
          )}
        </div>
      )}
    </div>
  );
}
