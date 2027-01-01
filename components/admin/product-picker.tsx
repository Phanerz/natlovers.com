"use client";

import Image from "next/image";
import {useEffect, useId, useRef, useState, type KeyboardEvent} from "react";
import {createPortal} from "react-dom";
import {ChevronDown, Plus, Search, X} from "lucide-react";
import {GlassTabs} from "@/components/stockist/glass";

// Choosing a product, the same way in every form: a button with the chosen product and its photo, and a
// window with a search box, one section for each kind of product, and a photo beside every name.

export type ProductChoice = {id: string; name: string; code?: string | null; image?: string | null; section: string; price?: string; note?: string};

const MOST_SHOWN = 300;
const Thumb = ({src, size}: {src?: string | null; size: number}) =>
  src ? (
    <Image src={src} alt="" width={size} height={size} style={{width: size, height: size}} className="shrink-0 rounded-lg border border-[#e7ddc6] object-cover" />
  ) : (
    <span aria-hidden style={{width: size, height: size}} className="shrink-0 rounded-lg border border-[#e7ddc6] bg-[#eee7d8]" />
  );

function ProductWindow({choices, value, empty, other, onPick, onClose}: {choices: ProductChoice[]; value: string; empty: string; other?: {label: string; onPick: () => void}; onPick: (id: string) => void; onClose: () => void}) {
  const [text, setText] = useState("");
  const [section, setSection] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const sections = [...new Set(choices.map((choice) => choice.section))];
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = choices.filter((choice) => (!section || choice.section === section) && words.every((word) => `${choice.code ?? ""} ${choice.name}`.toLowerCase().includes(word)));
  // In the order of the sections, so each section has one heading.
  const shown = sections.flatMap((name) => found.filter((choice) => choice.section === name)).slice(0, MOST_SHOWN);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const {overflow} = document.documentElement.style;
    document.documentElement.style.overflow = "hidden";
    // On a phone the keyboard would cover the list, so there it opens only when the search box is tapped.
    (window.matchMedia("(pointer: fine)").matches ? field.current : box.current)?.focus({preventScroll: true});
    return () => {
      document.documentElement.style.overflow = overflow;
      opener?.focus({preventScroll: true});
    };
  }, []);
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView({block: "nearest"});
  }, [at, id]);

  function press(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    } else if (event.key === "Tab") {
      const stops = [...(box.current?.querySelectorAll<HTMLElement>("input, button:not([tabindex='-1'])") ?? [])];
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    } else if (event.target === field.current && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setAt(Math.max(0, Math.min(shown.length - 1, at + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.target === field.current && event.key === "Enter") {
      // Never the form behind this window.
      event.preventDefault();
      if (shown[at]) onPick(shown[at].id);
    }
  }

  return createPortal(
    <div className="product-window fixed inset-0 z-[110] flex items-end justify-center bg-[#1c1c16]/45 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        onKeyDown={press}
        onClick={(event) => event.stopPropagation()}
        className="product-window-panel flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl outline-none sm:h-[min(46rem,86dvh)] sm:max-w-2xl sm:rounded-2xl"
      >
        <div className="space-y-3 border-b border-[#e7ddc6] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${id}-title`} className="font-display text-2xl text-forest-900">Choose a product</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="glass-icon-btn grid h-10 w-10 place-items-center rounded-full text-forest-700"><X className="h-4 w-4" /></button>
          </div>
          <span className="relative block">
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
            <input
              ref={field}
              type="search"
              role="combobox"
              aria-label="Search by name or code"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={shown[at] ? `${id}-${at}` : undefined}
              autoComplete="off"
              placeholder="Search by name or code"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setAt(0);
              }}
              className="glass-field h-11 w-full rounded-full pl-10 pr-4 text-base text-forest-900 outline-none"
            />
          </span>
          {sections.length > 1 ? (
            <GlassTabs
              label="Section"
              className="text-xs sm:text-[13px]"
              value={section}
              options={[{value: "", label: "All"}, ...sections.map((name) => ({value: name, label: name}))]}
              onChange={(name) => {
                setSection(name);
                setAt(0);
              }}
            />
          ) : null}
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Products" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-3">
          {shown.map((choice, index) => (
            <li key={choice.id} role="presentation">
              {sections.length > 1 && choice.section !== shown[index - 1]?.section ? <span className="block px-3 pb-1.5 pt-3 text-sm font-semibold text-forest-600">{choice.section}</span> : null}
              <button
                id={`${id}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={choice.id === value}
                onMouseMove={() => setAt(index)}
                onClick={() => onPick(choice.id)}
                className={`flex w-full items-center gap-3.5 rounded-xl px-3 py-2 text-left ${index === at ? "glass-menu-at" : ""}`}
              >
                <Thumb src={choice.image} size={56} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-forest-900">{choice.name}</span>
                  <span className="block break-words text-xs text-forest-600">{[choice.code, choice.note].filter(Boolean).join(" · ")}</span>
                </span>
                {choice.price ? <span className="shrink-0 text-sm tabular-nums text-forest-800">{choice.price}</span> : null}
              </button>
            </li>
          ))}
          {shown.length ? null : <li className="px-3 py-8 text-center text-sm text-forest-600">{choices.length ? "No product matches that." : empty}</li>}
          {found.length > MOST_SHOWN ? <li className="px-3 py-4 text-center text-xs text-forest-600">Showing the first {MOST_SHOWN} of {found.length}. Type part of the name to find the rest.</li> : null}
        </ul>
        {other ? (
          <div className="border-t border-[#e7ddc6] p-3 sm:px-5">
            <button type="button" onClick={other.onPick} className="flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-semibold text-forest-800 hover:underline">
              <Plus className="h-4 w-4" /> {other.label}
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}

export function ProductPicker({
  choices,
  value,
  onChange,
  empty,
  other,
  otherName,
  startOpen = false
}: {
  choices: ProductChoice[];
  value: string;
  onChange: (id: string) => void;
  // Shown when there is nothing to choose from.
  empty: string;
  // A last button for something that is not in the list.
  other?: {label: string; onPick: () => void};
  // What to show on the button once "other" was chosen.
  otherName?: string;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const chosen = choices.find((choice) => choice.id === value);
  const name = chosen?.name ?? otherName;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={name ? `Product: ${name}. Choose another.` : undefined}
        onClick={() => setOpen(true)}
        className="glass-field flex min-h-[4.25rem] w-full items-center gap-3.5 rounded-2xl px-3 py-2 text-left"
      >
        <Thumb src={chosen?.image} size={48} />
        <span className="min-w-0 flex-1">
          <span className={`block font-medium ${name ? "text-forest-900" : "text-forest-700"}`}>{name ?? "Choose a product"}</span>
          <span className="block break-words text-xs text-forest-600">{chosen ? [chosen.code, chosen.note].filter(Boolean).join(" · ") : name ? "Not in the catalogue" : "Search by name or browse the photos"}</span>
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-forest-500" />
      </button>
      {open ? (
        <ProductWindow
          choices={choices}
          value={value}
          empty={empty}
          onClose={() => setOpen(false)}
          onPick={(id) => {
            setOpen(false);
            if (id !== value) onChange(id);
          }}
          other={other ? {label: other.label, onPick: () => { setOpen(false); other.onPick(); }} : undefined}
        />
      ) : null}
    </>
  );
}

// A number with a minus and a plus beside it. It can also be typed.
export function Stepper({value, onChange, label, most = 999}: {value: string; onChange: (value: string) => void; label: string; most?: number}) {
  const now = Number(value || 0);
  const button = "glass-icon-btn grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg leading-none text-forest-800 disabled:cursor-not-allowed disabled:opacity-35";
  return (
    <span className="glass-field flex h-11 w-full items-center justify-between gap-1 rounded-full px-1">
      <button type="button" disabled={now <= 1} aria-label={`One less: ${label}`} onClick={() => onChange(String(Math.max(1, now - 1)))} className={button}>−</button>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
          onChange(digits ? String(Math.min(most, Number(digits))) : "");
        }}
        className="h-full w-full min-w-0 bg-transparent text-center text-base font-semibold tabular-nums text-forest-900 outline-none"
      />
      <button type="button" disabled={now >= most} aria-label={`One more: ${label}`} onClick={() => onChange(String(Math.min(most, now + 1)))} className={button}>+</button>
    </span>
  );
}
