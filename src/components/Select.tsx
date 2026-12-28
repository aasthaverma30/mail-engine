"use client";

import { useEffect, useRef, useState } from "react";

export type SelectOption = { value: string; label: string };

/**
 * A fully custom dropdown, used instead of a native <select>.
 * Native select popups are rendered by the OS, not the page, so they ignore
 * our dark theme and the "selected" row can end up with no visible highlight
 * at all depending on the browser/OS. This component owns every pixel.
 */
export function Select({
  value,
  onChange,
  options,
  placeholder,
  className = "",
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-left text-sm text-zinc-200 disabled:opacity-50"
      >
        <span className={selected ? "" : "text-zinc-500"}>{selected?.label ?? placeholder ?? "Select…"}</span>
        <span className="text-zinc-500">▾</span>
      </button>
      {open && (
        <div className="absolute z-20 mt-1 max-h-60 w-full min-w-max overflow-y-auto rounded border border-zinc-700 bg-zinc-900 py-1 shadow-lg">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className={`block w-full px-3 py-1.5 text-left text-sm ${
                o.value === value ? "bg-indigo-600 text-white" : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {o.label}
            </button>
          ))}
          {options.length === 0 && <div className="px-3 py-1.5 text-sm text-zinc-500">No options</div>}
        </div>
      )}
    </div>
  );
}
