"use client";

import {ArrowDown, ArrowUp, Plus, Trash2} from "lucide-react";
import {
  COLOUR_LIBRARY,
  colourSwatchStyle,
  isRetiredColour,
  isSameColour,
  isValidHex,
  type ColourOption
} from "@/lib/colour-library";

export {isValidHex};

const addClass =
  "glass-btn-secondary flex min-h-11 min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-left text-xs font-medium leading-tight sm:gap-2 sm:px-3 sm:text-sm text-forest-700";

// Shared by every colour choice in the product form. Each product
// keeps its own ordered list of the colours it offers; the order saved here is
// the order customers see. Colours are added from the master library (see
// lib/colour-library.ts) or entered by hand, and a name or hex edited here
// only changes this product.
export function ColourOptionsEditor({
  label,
  options,
  onChange
}: {
  label: string;
  options: ColourOption[];
  onChange: (next: ColourOption[]) => void;
}) {
  function updateOption(index: number, patch: Partial<ColourOption>) {
    onChange(options.map((option, i) => (i === index ? {...option, ...patch} : option)));
  }

  function removeOption(index: number) {
    onChange(options.filter((_, i) => i !== index));
  }

  function moveOption(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= options.length) return;
    const next = [...options];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function addOption() {
    onChange([...options, {label: "", hex: "#B7924B"}]);
  }

  function addFromLibrary(colour: ColourOption) {
    onChange([...options, {...colour}]);
  }

  const availableLibrary = COLOUR_LIBRARY.filter((colour) => !options.some((option) => isSameColour(option, colour)));

  return (
    <div className="space-y-4" role="group" aria-label={label}>
      <p className="text-sm text-forest-700">{label}s customers can pick</p>
      {options.length ? (
        <div className="space-y-2">
          {options.map((option, index) => {
            const validHex = isValidHex(option.hex);
            const retired = isRetiredColour(option);
            return (
              <div key={index} className="rounded-xl border border-[#d4c5ab] bg-[#fffdf9] p-2.5">
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <span
                    className="aspect-square h-8 w-8 shrink-0 rounded-full border border-[#d4c5ab]"
                    style={colourSwatchStyle(option, validHex)}
                    aria-hidden
                  />
                  <input
                    value={option.label}
                    onChange={(event) => updateOption(index, {label: event.target.value})}
                    title="Colour name"
                    aria-label="Colour name"
                    className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] rounded-lg border border-[#d4c5ab] bg-white px-3 py-2 text-sm text-forest-900 outline-none focus:border-forest-400"
                  />
                  {option.multicolour ? (
                    <span className="w-28 shrink-0 rounded-lg border border-[#d4c5ab] bg-[#f7f1e2] px-3 py-2 text-center text-xs font-medium text-forest-600">
                      Multicolour
                    </span>
                  ) : (
                    <input
                      value={option.hex}
                      onChange={(event) => updateOption(index, {hex: event.target.value})}
                      title="Hex code"
                      spellCheck={false}
                      aria-label="Hex code"
                      className={`w-28 shrink-0 rounded-lg border bg-white px-3 py-2 text-sm font-mono outline-none ${
                        option.hex && !validHex ? "border-red-400 text-red-600" : "border-[#d4c5ab] text-forest-900 focus:border-forest-400"
                      }`}
                    />
                  )}
                  <div className="ml-auto flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => moveOption(index, -1)}
                      disabled={index === 0}
                      aria-label="Move earlier"
                      title="Move earlier"
                      className="icon-button flex aspect-square h-8 w-8 shrink-0 items-center justify-center rounded-full text-forest-500 hover:text-forest-900 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveOption(index, 1)}
                      disabled={index === options.length - 1}
                      aria-label="Move later"
                      title="Move later"
                      className="icon-button flex aspect-square h-8 w-8 shrink-0 items-center justify-center rounded-full text-forest-500 hover:text-forest-900 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeOption(index)}
                      aria-label="Remove colour"
                      title="Remove colour"
                      className="icon-button flex aspect-square h-8 w-8 shrink-0 items-center justify-center rounded-full text-forest-500 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {retired ? (
                  <p className="mt-2 pl-10 text-xs text-[#8a6d2f]">
                    This colour is retired and no longer in the library. It stays as saved; swap it for a library colour when
                    you can.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-forest-500">None yet. Press a colour below to add it.</p>
      )}

      <p className="text-sm text-forest-700">Press a colour to add it</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {availableLibrary.map((colour) => (
          <button key={colour.label} type="button" onClick={() => addFromLibrary(colour)} className={addClass}>
            <span className="h-5 w-5 shrink-0 rounded-full border border-[#d4c5ab]" style={colourSwatchStyle(colour)} aria-hidden />
            <span className="min-w-0">{colour.label}</span>
          </button>
        ))}
        <button type="button" onClick={addOption} className={addClass}>
          <Plus className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0">Another colour</span>
        </button>
      </div>
    </div>
  );
}
