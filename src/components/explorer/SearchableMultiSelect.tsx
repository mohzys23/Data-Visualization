"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";

export interface SelectOptionItem {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  badgeTone?: "neutral" | "amber" | "blue";
}

interface SearchableMultiSelectProps {
  id: string;
  label: string;
  helperText?: string;
  placeholder?: string;
  options: SelectOptionItem[];
  selected: string[];
  onChange: (next: string[]) => void;
  maxHeightClass?: string;
  emptyMessage?: string;
}

/**
 * Accessible searchable multi-select with Select All, Clear, and visible selection count.
 * Uses stable codes as values and human-readable labels for display.
 */
export function SearchableMultiSelect({
  id,
  label,
  helperText,
  placeholder = "Filter by name or code…",
  options,
  selected,
  onChange,
  maxHeightClass = "max-h-44",
  emptyMessage = "No matching options.",
}: SearchableMultiSelectProps) {
  const [query, setQuery] = useState("");
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.value.toLowerCase().includes(q) ||
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [options, query]);

  const toggle = (value: string) => {
    const next = new Set(selectedSet);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(Array.from(next));
  };

  const selectAllFiltered = () => {
    const next = new Set(selectedSet);
    for (const opt of filtered) next.add(opt.value);
    onChange(Array.from(next));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {label}
        </label>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
          {selected.length} / {options.length}
        </span>
      </div>

      {helperText && <p className="text-[11px] leading-snug text-slate-500">{helperText}</p>}

      <div className="relative">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          id={id}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={`Clear ${label} search`}
            className="absolute top-1.5 right-1.5 rounded p-0.5 text-slate-400 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <button
          type="button"
          onClick={selectAllFiltered}
          disabled={filtered.length === 0}
          className="font-medium text-blue-700 hover:underline disabled:text-slate-400"
        >
          Select all{query ? ` (${filtered.length})` : ""}
        </button>
        <button
          type="button"
          onClick={() => onChange([])}
          disabled={selected.length === 0}
          className="font-medium text-slate-600 hover:text-slate-900 hover:underline disabled:text-slate-300"
        >
          Clear
        </button>
      </div>

      <div
        role="listbox"
        aria-multiselectable="true"
        aria-label={label}
        className={`${maxHeightClass} divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white`}
      >
        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-slate-500">{emptyMessage}</div>
        ) : (
          filtered.map((opt) => {
            const isChecked = selectedSet.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isChecked}
                onClick={() => toggle(opt.value)}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition ${
                  isChecked ? "bg-blue-50/90 text-slate-900" : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-xs border ${
                      isChecked
                        ? "border-blue-700 bg-blue-700 text-white"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {isChecked && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="truncate font-medium">{opt.label}</span>
                  {opt.sublabel && (
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {opt.sublabel}
                    </span>
                  )}
                </span>
                {opt.badge && (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      opt.badgeTone === "amber"
                        ? "bg-amber-100 text-amber-800"
                        : opt.badgeTone === "blue"
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {opt.badge}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
