"use client";

import {useState} from "react";
import {Check, Plus} from "lucide-react";
import {Dropdown} from "@/components/stockist/glass";
import {COLOUR_LIBRARY, colourSwatchStyle, isRetiredColour, isSameColour, isValidHex, type ColourOption} from "@/lib/colour-library";

export {isValidHex};

// Shared by every colour choice in the product form: every colour there is, in one grid. A tap chooses it,
// another tap takes it out. Customers see the chosen ones in the order they were added, and the first is
// selected when the page opens, so that one can be changed below the grid. Each product keeps its own copy
// of a colour, so a name or shade saved on it earlier stays as it is.
export function ColourOptionsEditor({label, options, onChange}: {label: string; options: ColourOption[]; onChange: (next: ColourOption[]) => void}) {
  const inLibrary = (option: ColourOption) => COLOUR_LIBRARY.some((colour) => isSameColour(colour, option));
  // Colours of this product's own. They stay in the grid after being taken out, so a mistaken tap can be undone.
  const [own, setOwn] = useState<ColourOption[]>(() => options.filter((option) => !inLibrary(option)));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [hex, setHex] = useState("#B7924B");

  const ownShown = [...own, ...options.filter((option) => !inLibrary(option) && !own.some((colour) => isSameColour(colour, option)))];
  const all = [...COLOUR_LIBRARY, ...ownShown];
  const taken = all.some((colour) => isSameColour(colour, {label: name, hex}));

  function tap(colour: ColourOption) {
    onChange(options.some((option) => isSameColour(option, colour)) ? options.filter((option) => !isSameColour(option, colour)) : [...options, {...colour}]);
  }

  function add() {
    const label = name.trim();
    if (!label || taken) return;
    const colour = {label, hex};
    setOwn((before) => [...before, colour]);
    onChange([...options, colour]);
    setName("");
    setAdding(false);
  }

  return (
    <div className="space-y-4" role="group" aria-label={label}>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm text-forest-700">Tap every colour customers can choose.</p>
        <p aria-live="polite" className={`flex-none text-sm ${options.length ? "font-semibold text-forest-900" : "text-[#a4402b]"}`}>
          {options.length ? `${options.length} selected` : "None selected"}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {all.map((colour) => {
          const saved = options.find((option) => isSameColour(option, colour));
          const shown = saved ?? colour;
          return (
            <button
              key={shown.label.trim().toLowerCase()}
              type="button"
              aria-pressed={Boolean(saved)}
              onClick={() => tap(colour)}
              className={`colour-tile ${saved ? "glass-chosen" : ""}`}
            >
              <span aria-hidden className="colour-tile-dot" style={colourSwatchStyle(shown, isValidHex(shown.hex))} />
              <span className="min-w-0 flex-1">
                <span className="block">{shown.label}</span>
                {isRetiredColour(shown) ? <span className="block text-xs font-normal text-[#a4402b]">No longer offered</span> : null}
              </span>
              <span aria-hidden className="colour-tile-check">{saved ? <Check className="h-3 w-3" strokeWidth={2.5} /> : null}</span>
            </button>
          );
        })}
      </div>

      {adding ? (
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="block text-sm text-forest-700">
            <span className="mb-1.5 block">Name of the colour</span>
            <input
              autoFocus
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                add();
              }}
              className="w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-4 py-2.5 text-base text-forest-900 outline-none focus:border-forest-400"
            />
          </label>
          <label className="flex h-11 cursor-pointer items-center gap-3 text-sm text-forest-700">
            <input type="color" aria-label="Shade" value={hex} onChange={(event) => setHex(event.target.value)} className="colour-well" />
            Choose the shade
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={add} disabled={!name.trim() || taken} className="glass-btn-primary h-11 flex-1 rounded-full px-6 text-sm font-semibold text-sand-50 disabled:opacity-50">
              Add
            </button>
            <button type="button" onClick={() => setAdding(false)} className="glass-btn-secondary h-11 flex-1 rounded-full px-5 text-sm font-semibold text-forest-700">
              Cancel
            </button>
          </div>
          {taken ? <p className="text-sm text-[#a4402b] sm:col-span-3">This colour is already in the list.</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <button type="button" onClick={() => setAdding(true)} className="inline-flex h-11 items-center gap-2 text-sm font-semibold text-forest-700 hover:text-forest-900">
            <Plus aria-hidden className="h-4 w-4" />
            Add another colour
          </button>
          {options.length > 1 ? (
            <div className="flex items-center gap-3 text-sm text-forest-700">
              <span className="flex-none">Colour shown first</span>
              <div className="w-48">
                <Dropdown
                  label="Colour shown first"
                  options={options.map((option) => ({value: option.label, label: option.label}))}
                  value={options[0].label}
                  onChange={(value) => onChange([...options.filter((option) => option.label === value), ...options.filter((option) => option.label !== value)])}
                />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
