"use client";

import {useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode} from "react";
import {Check, ChevronDown, Search} from "lucide-react";
import {useClickOutside} from "@/components/use-click-outside";
import {fieldClass} from "./ui";

// The two controls every choice in the portal is made with: a glass switch for a few choices that are
// all worth seeing, and a dropdown for longer lists. Their glass is in globals.css (.glass-switch).

export type Option<T extends string = string> = {value: T; label: ReactNode; title?: string};

export function GlassTabs<T extends string>({label, options, value, onChange, tone, className = ""}: {label: string; options: Option<T>[]; value: T | null; onChange: (value: T) => void; tone?: "green" | "amber"; className?: string}) {
  const at = options.findIndex((option) => option.value === value);
  return (
    <div role="group" aria-label={label} data-tone={tone} style={{"--count": options.length, "--at": Math.max(0, at)} as CSSProperties} className={`glass-switch ${className}`}>
      <span aria-hidden className={`glass-switch-thumb ${at < 0 ? "opacity-0" : ""}`} />
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} aria-label={option.title} title={option.title} onClick={() => option.value !== value && onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

// "note" is a figure shown at the right of an option; "apart" puts a line above it.
export type Item = {value: string; label: string; group?: string; note?: string; apart?: boolean};

// Long lists get a search box. Works with the arrow keys, Enter and Escape like a built-in dropdown.
export function Dropdown({label, options, value, onChange, look = "glass", placeholder = "Select", align = "left"}: {label?: string; options: Item[]; value: string; onChange: (value: string) => void; look?: "glass" | "field"; placeholder?: string; align?: "left" | "center"}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [above, setAbove] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const inside = useRef<HTMLElement | null>(null);
  const id = useId();
  const searchable = options.length > 10;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? options.filter((option) => words.every((word) => option.label.toLowerCase().includes(word))) : options;
  const chosen = options.find((option) => option.value === value);
  useClickOutside(box, () => setOpen(false), open);
  useEffect(() => {
    if (!open) return;
    inside.current?.focus({preventScroll: true});
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${at}`)?.scrollIntoView({block: "nearest"});
  }, [open, at, id]);

  function show() {
    const place = trigger.current!.getBoundingClientRect();
    setAbove(window.innerHeight - place.bottom < 340 && place.top > 340);
    setText("");
    setAt(Math.max(0, options.indexOf(chosen!)));
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({preventScroll: true});
  }
  function choose(option: Item | undefined) {
    if (!option) return;
    close();
    if (option.value !== value) onChange(option.value);
  }
  function press(event: KeyboardEvent) {
    const last = found.length - 1;
    const moves: Record<string, number> = {ArrowDown: Math.min(last, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: last};
    if (event.key in moves && !(searchable && (event.key === "Home" || event.key === "End"))) {
      event.preventDefault();
      setAt(Math.max(0, moves[event.key]));
    } else if (event.key === "Enter" || (event.key === " " && !searchable)) {
      event.preventDefault();
      choose(found[at]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") setOpen(false);
    else if (!searchable && event.key.length === 1) {
      const next = found.findIndex((option) => option.label.toLowerCase().startsWith(event.key.toLowerCase()));
      if (next >= 0) setAt(next);
    }
  }

  return (
    <div ref={box} className="relative min-w-0" onKeyDown={open ? press : undefined}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label ? `${label}: ${chosen?.label ?? placeholder}` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          event.stopPropagation();
          show();
        }}
        className={`flex items-center gap-2 text-left ${look === "glass" ? "glass-field h-11 w-full rounded-full px-4 text-sm font-medium text-forest-800" : fieldClass}`}
      >
        <span className={`min-w-0 flex-1 truncate ${align === "center" ? "pl-6 text-center font-semibold" : ""} ${chosen ? "" : "opacity-60"}`}>{chosen?.label ?? placeholder}</span>
        <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-forest-500 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className={`glass-menu absolute z-40 max-w-[calc(100vw-2rem)] min-w-full rounded-2xl p-1.5 backdrop-blur-xl ${align === "center" ? "left-1/2 w-full -translate-x-1/2" : "right-0 w-max sm:right-auto sm:left-0"} ${above ? "bottom-full mb-2 is-above" : "top-full mt-2"}`}>
          {searchable ? (
            <span className="relative mb-1.5 block">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
              <input
                ref={(node) => {
                  inside.current = node;
                }}
                role="combobox"
                aria-label="Search"
                aria-expanded
                aria-controls={`${id}-list`}
                aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
                autoComplete="off"
                value={text}
                placeholder="Search"
                onChange={(event) => {
                  setText(event.target.value);
                  setAt(0);
                }}
                className="h-10 w-full rounded-xl border border-[#d4c5ab] bg-transparent pl-9 pr-3 text-base font-normal text-forest-900 outline-none focus:border-forest-400 sm:text-sm"
              />
            </span>
          ) : null}
          <ul
            ref={(node) => {
              if (!searchable) inside.current = node;
            }}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
            className="max-h-72 overflow-y-auto overscroll-contain outline-none"
          >
            {found.map((option, index) => (
              <li key={option.value} role="presentation" className={option.apart && index ? "mt-1.5 border-t border-[#e7ddc6] pt-1.5" : undefined}>
                {option.group && option.group !== found[index - 1]?.group ? <span className="block px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500">{option.group}</span> : null}
                <button
                  id={`${id}-${index}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={option.value === value}
                  onMouseMove={() => setAt(index)}
                  onClick={() => choose(option)}
                  className={`flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${index === at ? "glass-menu-at" : ""} ${option.value === value ? "font-semibold text-forest-900" : "font-medium text-forest-700"}`}
                >
                  <span className="min-w-0 flex-1">{option.label}</span>
                  {option.note ? <span className="shrink-0 pl-6 text-[13px] font-normal tabular-nums text-forest-600">{option.note}</span> : null}
                  <Check aria-hidden className={`h-4 w-4 shrink-0 ${option.value === value ? "" : "opacity-0"}`} />
                </button>
              </li>
            ))}
            {found.length ? null : <li className="px-3 py-3 text-sm text-forest-600">No results.</li>}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
