"use client";

import {useRef, useState} from "react";
import {Check, ChevronDown} from "lucide-react";
import {FloatingMenu} from "@/components/stockist/glass";

// A pill control: reads as a status badge at rest, opens a small floating
// menu on click instead of rendering as a boxy native <select>. Used for
// anything that's really "pick one of a few states" (Active/Draft/
// Archived, Active/Inactive) rather than a long list, since the trigger
// itself has to stay pill-shaped and readable as a badge.
export function PillDropdown<T extends string>({
  value,
  options,
  onChange,
  pillClassName,
  disabled
}: {
  value: T;
  options: {value: T; label: string}[];
  onChange: (value: T) => void;
  // Caller owns the colour per current value (e.g. green for "active",
  // amber for "draft")  -  keeps this component generic instead of baking
  // in one fixed palette.
  pillClassName: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const current = options.find((option) => option.value === value);

  return (
    <div className="inline-block" onKeyDown={(event) => event.key === "Escape" && setOpen(false)}>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((next) => !next)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex items-center gap-2 transition-none rounded-full px-3.5 py-1.5 max-lg:min-h-10 text-xs font-semibold leading-none ring-1 ring-inset ring-black/[0.07] outline-none focus-visible:ring-2 focus-visible:ring-forest-400 disabled:cursor-not-allowed disabled:opacity-50 ${pillClassName}`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />
        {current?.label ?? value}
        <ChevronDown className={`h-3 w-3 shrink-0 opacity-70 ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <FloatingMenu anchor={trigger} onClose={() => setOpen(false)}>
          <div role="listbox" className="min-w-[9.5rem] space-y-0.5">
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  setOpen(false);
                  if (option.value !== value) {
                    onChange(option.value);
                  }
                }}
                className="pill-option flex min-h-10 w-full items-center justify-between gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium"
              >
                {option.label}
                {option.value === value ? <Check className="pill-option-check h-3.5 w-3.5" /> : null}
              </button>
            ))}
          </div>
        </FloatingMenu>
      ) : null}
    </div>
  );
}
