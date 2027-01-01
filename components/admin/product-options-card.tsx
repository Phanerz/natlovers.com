"use client";

import {useRef, type ReactNode} from "react";
import {Camera, Minus, Palette, PawPrint, PenLine, Plus, Shapes, ShoppingBag, Trash2, Users, type LucideIcon} from "lucide-react";
import {DEFAULT_COLOUR_OPTIONS, type ColourOption} from "@/lib/colour-library";
import {formatCurrency} from "@/lib/format";
import type {OptionField, ProductOptions} from "@/lib/product-options";
import {AnimalChooser} from "./animal-chooser";
import {ColourOptionsEditor} from "./colour-options-editor";
import {GlassToggle} from "./glass-toggle";
import {ProductFormState} from "./types";

type Part = Extract<OptionField, {kind: "colour"}>;
type Dolls = Extract<OptionField, {kind: "addon"}>;

const inputClass =
  "w-full min-w-0 rounded-lg border border-[#d4c5ab] bg-white px-3 py-2.5 text-sm text-forest-900 outline-none focus:border-forest-400";

const newId = () => `f_${Math.random().toString(36).slice(2, 8)}`;
const startColours = () => DEFAULT_COLOUR_OPTIONS.map((colour) => ({...colour}));

const newPart = (): Part => ({kind: "colour", id: newId(), label: "", options: startColours()});
const newPhotos = (): OptionField => ({kind: "image", id: newId(), label: "Reference photos", maxFiles: 3});
const newDolls = (): Dolls => ({
  kind: "addon",
  id: newId(),
  label: "Dolls",
  itemLabel: "doll",
  includedCount: 1,
  minCount: 1,
  maxCount: 4,
  unitPriceIdr: 150000,
  fields: [{kind: "colour", id: newId(), label: "Clothing colour", options: startColours()}]
});

// One thing a customer may choose: what it is, a switch, and its settings once it is on.
function Choice({
  icon: Icon,
  title,
  hint,
  on,
  onSwitch,
  children
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  on: boolean;
  onSwitch: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="py-5 first:pt-0 last:pb-0">
      <label className="flex cursor-pointer items-center gap-4">
        <Icon className={`h-5 w-5 flex-none ${on ? "text-forest-900" : "text-forest-400"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-forest-900">{title}</span>
          <span className="mt-0.5 block text-sm text-forest-600">{hint}</span>
        </span>
        <span aria-hidden className={`w-7 flex-none text-right text-sm ${on ? "font-semibold text-forest-900" : "text-forest-500"}`}>
          {on ? "On" : "Off"}
        </span>
        <GlassToggle checked={on} onChange={onSwitch} label={title} />
      </label>
      {on && children ? <div className="mt-5 sm:pl-9">{children}</div> : null}
    </div>
  );
}

function Stepper({label, value, min, max, onChange}: {label: string; value: number; min: number; max: number; onChange: (next: number) => void}) {
  const button = "glass-icon-btn flex h-11 w-11 flex-none items-center justify-center rounded-full text-forest-700 disabled:opacity-35";
  return (
    <div role="group" aria-label={label}>
      <p className="text-sm text-forest-700">{label}</p>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" aria-label="One fewer" disabled={value <= min} onClick={() => onChange(value - 1)} className={button}>
          <Minus className="h-4 w-4" />
        </button>
        <span aria-live="polite" className="w-6 text-center text-lg font-semibold text-forest-900">{value}</span>
        <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)} className={button}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function DollSettings({dolls, onChange}: {dolls: Dolls; onChange: (next: Dolls) => void}) {
  const clothing = dolls.fields.find((field): field is Part => field.kind === "colour");
  function setClothing(options: ColourOption[]) {
    const rest = dolls.fields.filter((field) => field !== clothing);
    const next: Part = {...(clothing ?? {kind: "colour", id: newId(), label: "Clothing colour"}), options};
    onChange({...dolls, fields: options.length ? [next, ...rest] : rest});
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-3">
        <Stepper
          label="Dolls already on the bag"
          value={dolls.includedCount}
          min={0}
          max={10}
          onChange={(includedCount) =>
            onChange({...dolls, includedCount, minCount: Math.min(1, includedCount), maxCount: Math.max(dolls.maxCount, includedCount + 1)})
          }
        />
        <Stepper
          label="Most dolls allowed"
          value={dolls.maxCount}
          min={Math.max(1, dolls.includedCount)}
          max={20}
          onChange={(maxCount) => onChange({...dolls, maxCount})}
        />
        <label className="block">
          <span className="text-sm text-forest-700">Price of each extra doll (Rp)</span>
          <input
            inputMode="numeric"
            value={dolls.unitPriceIdr.toLocaleString("en-US")}
            onChange={(event) => onChange({...dolls, unitPriceIdr: Math.min(100_000_000, Number(event.target.value.replace(/\D/g, "")) || 0)})}
            className={`${inputClass} mt-2`}
          />
        </label>
      </div>
      <p className="text-sm text-forest-600">
        The bag&apos;s price already includes {dolls.includedCount} {dolls.includedCount === 1 ? "doll" : "dolls"}. Each one after that adds{" "}
        {formatCurrency(dolls.unitPriceIdr, "IDR")}.
      </p>
      <ColourOptionsEditor label="Clothing colour" options={clothing?.options ?? []} onChange={setClothing} />
    </div>
  );
}

function PartList({parts, onChange}: {parts: Part[]; onChange: (next: Part[]) => void}) {
  return (
    <div className="space-y-4">
      {parts.map((part, index) => (
        <div key={part.id} className="space-y-4 border-b border-[#d4c5ab] pb-6">
          <div className="flex items-end gap-3">
            <label className="block min-w-0 flex-1">
              <span className="text-sm text-forest-700">Name of the part</span>
              <input
                value={part.label}
                maxLength={80}
                placeholder="e.g. House roof"
                onChange={(event) => onChange(parts.map((entry, i) => (i === index ? {...entry, label: event.target.value} : entry)))}
                className={`${inputClass} mt-2`}
              />
            </label>
            {parts.length > 1 ? (
              <button
                type="button"
                aria-label={`Remove ${part.label || "this part"}`}
                onClick={() => onChange(parts.filter((_, i) => i !== index))}
                className="glass-icon-btn is-danger flex h-11 w-11 flex-none items-center justify-center rounded-full text-forest-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <ColourOptionsEditor
            label="Colour"
            options={part.options}
            onChange={(options) => onChange(parts.map((entry, i) => (i === index ? {...entry, options} : entry)))}
          />
        </div>
      ))}
      <button
        type="button"
        disabled={parts.length >= 20}
        onClick={() => onChange([...parts, newPart()])}
        className="glass-btn-secondary inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-forest-700 disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden />
        Add another part
      </button>
    </div>
  );
}

// What a customer may choose when buying: one switch per choice, all off for a new product.
// (The bag's own fixed facts, such as its shape and material, are in Attributes.)
// The first three are columns of their own on the product; the rest are its customisation
// (lib/product-options.ts), which is on whenever any of them is.
export function ProductOptionsCard({
  form,
  onChange
}: {
  form: ProductFormState;
  onChange: (next: ProductFormState | ((prev: ProductFormState) => ProductFormState)) => void;
}) {
  const {fields, animals} = form.customisation;
  const parts = fields.filter((field): field is Part => field.kind === "colour");
  const dolls = fields.find((field): field is Dolls => field.kind === "addon");
  const photos = fields.find((field) => field.kind === "image");
  // Settings switched off by mistake come back when switched on again.
  const kept = useRef<Partial<Record<OptionField["kind"], OptionField[]>>>({});

  function setOptions(next: Partial<ProductOptions>) {
    onChange((prev) => {
      const merged = {...prev.customisation, ...next};
      return {...prev, customisation: {...merged, enabled: merged.fields.length > 0 || merged.animals.mode !== "none"}};
    });
  }

  function setKind(kind: OptionField["kind"], next: OptionField[]) {
    setOptions({fields: [...fields.filter((field) => field.kind !== kind), ...next]});
  }

  function switchKind(kind: OptionField["kind"], on: boolean, make: () => OptionField) {
    if (!on) kept.current[kind] = fields.filter((field) => field.kind === kind);
    setKind(kind, on ? (kept.current[kind] ?? [make()]) : []);
  }

  return (
    <div className="divide-y divide-[#eadfc9]">
      <Choice
        icon={Palette}
        title="Base colour"
        hint="Customers pick the main colour."
        on={form.hasBaseColour}
        onSwitch={(on) =>
          onChange((prev) => ({...prev, hasBaseColour: on, baseColourOptions: prev.baseColourOptions.length ? prev.baseColourOptions : startColours()}))
        }
      >
        <ColourOptionsEditor
          label="Base colour"
          options={form.baseColourOptions}
          onChange={(baseColourOptions) => onChange((prev) => ({...prev, baseColourOptions}))}
        />
      </Choice>

      <Choice
        icon={ShoppingBag}
        title="Handle colour"
        hint="Customers pick the colour of the handle."
        on={form.hasHandleColour}
        onSwitch={(on) =>
          onChange((prev) => ({...prev, hasHandleColour: on, handleColourOptions: prev.handleColourOptions.length ? prev.handleColourOptions : startColours()}))
        }
      >
        <ColourOptionsEditor
          label="Handle colour"
          options={form.handleColourOptions}
          onChange={(handleColourOptions) => onChange((prev) => ({...prev, handleColourOptions}))}
        />
      </Choice>

      <Choice
        icon={PenLine}
        title="Written note"
        hint="Customers can type a message or special request."
        on={form.hasPersonalisation}
        onSwitch={(on) => onChange((prev) => ({...prev, hasPersonalisation: on}))}
      />

      <Choice
        icon={Camera}
        title="Customer photos"
        hint="Customers can upload up to 3 pictures to show what they want."
        on={Boolean(photos)}
        onSwitch={(on) => switchKind("image", on, newPhotos)}
      />

      <Choice
        icon={PawPrint}
        title="Felted animals"
        hint="Customers can add small felted animals. Prices and photos are set on the Add-ons page."
        on={animals.mode !== "none"}
        onSwitch={(on) => setOptions({animals: {...animals, mode: on ? (animals.speciesIds.length ? "selected" : "all") : "none"}})}
      >
        <AnimalChooser animals={animals} onChange={(next) => setOptions({animals: next})} />
      </Choice>

      <Choice
        icon={Users}
        title="Extra dolls"
        hint="Customers can add more dolls and pick their clothing colour."
        on={Boolean(dolls)}
        onSwitch={(on) => switchKind("addon", on, newDolls)}
      >
        {dolls ? <DollSettings dolls={dolls} onChange={(next) => setKind("addon", [next])} /> : null}
      </Choice>

      <Choice
        icon={Shapes}
        title="Colours of other parts"
        hint="Customers pick the colour of another part, such as the house roof."
        on={parts.length > 0}
        onSwitch={(on) => switchKind("colour", on, newPart)}
      >
        <PartList parts={parts} onChange={(next) => setKind("colour", next)} />
      </Choice>
    </div>
  );
}
