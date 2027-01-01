"use client";

import {useRef, useState, type ReactNode} from "react";
import {Camera, ChevronDown, Images, ListChecks, Minus, Palette, PawPrint, PenLine, Plus, Shapes, ShoppingBag, Trash2, Users, type LucideIcon} from "lucide-react";
import {DEFAULT_COLOUR_OPTIONS, colourSwatchStyle, type ColourOption} from "@/lib/colour-library";
import {formatCurrency} from "@/lib/format";
import {STANDARD_LIMIT, type OptionField, type ProductOptions} from "@/lib/product-options";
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
  label: "Extra dolls",
  itemLabel: "extra doll",
  includedCount: 0,
  minCount: 0,
  // How many may be added is the limit shared with the animals, set under both.
  maxCount: 20,
  unitPriceIdr: 280_000,
  unitPriceUsdCents: 1500,
  fields: [
    {kind: "choice", id: newId(), label: "Size", options: ["Small", "Medium", "Large"].map((label) => ({label, priceIdr: 0}))},
    {kind: "colour", id: newId(), label: "Main clothing colour", options: startColours()}
  ]
});

// One thing a customer may choose, on one line: what it is, a switch, and once it is on a short summary of
// its settings. The settings themselves open underneath, one at a time.
type Opening = {open: string | null; setOpen: (key: string | null) => void};
function Choice({
  icon: Icon,
  title,
  hint,
  on,
  onSwitch,
  summary,
  opening,
  children
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  on: boolean;
  onSwitch: (on: boolean) => void;
  // What is set, in a few words. Given together with the settings.
  summary?: ReactNode;
  opening?: Opening;
  children?: ReactNode;
}) {
  const shown = on && opening?.open === title;
  return (
    <div className="py-4">
      <div className="flex items-center gap-4">
        <Icon className={`h-5 w-5 flex-none ${on ? "text-forest-900" : "text-forest-500"}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-forest-900">{title}</p>
          <p className="mt-0.5 text-sm text-forest-600">{hint}</p>
        </div>
        <GlassToggle
          checked={on}
          onChange={(next) => {
            onSwitch(next);
            if (opening) opening.setOpen(next ? title : null);
          }}
          label={title}
        />
      </div>
      {on && opening ? (
        <button type="button" aria-expanded={shown} onClick={() => opening.setOpen(shown ? null : title)} className="choice-summary">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">{summary}</span>
          <span className="flex flex-none items-center gap-1.5 font-semibold text-forest-900">
            {shown ? "Close" : "Change"}
            <ChevronDown aria-hidden className={`h-4 w-4 transition-transform duration-200 ${shown ? "rotate-180" : ""}`} />
          </span>
        </button>
      ) : null}
      {shown ? <div className="mt-5 sm:pl-9">{children}</div> : null}
    </div>
  );
}

function Group({title, children}: {title: string; children: ReactNode}) {
  return (
    <section aria-label={title}>
      <h3 className="text-sm text-forest-500">{title}</h3>
      <div className="mt-1 divide-y divide-[#eadfc9]">{children}</div>
    </section>
  );
}

// The chosen colours as dots, and how many there are.
function ColourSummary({options}: {options: ColourOption[]}) {
  if (!options.length) return <span className="text-[#a4402b]">No colours chosen yet</span>;
  return (
    <>
      <span aria-hidden className="flex gap-1">
        {options.slice(0, 8).map((option) => <span key={option.label} className="colour-tile-dot !h-4 !w-4" style={colourSwatchStyle(option)} />)}
      </span>
      {options.length === 1 ? options[0].label : `${options.length} colours, ${options[0].label} shown first`}
    </>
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

// Typing is kept as typed, so "15." or an emptied box does not jump while it is being changed.
function PriceBox({label, sign, value, onChange}: {label: string; sign: string; value: number; onChange: (next: number) => void}) {
  const whole = sign === "Rp";
  const show = (amount: number) => (whole ? amount.toLocaleString("en-US") : String(amount));
  const [text, setText] = useState(() => show(value));
  return (
    <label className="block">
      <span className="text-sm text-forest-700">{label}</span>
      <span className="relative mt-2 block">
        <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-forest-500">{sign}</span>
        <input
          inputMode={whole ? "numeric" : "decimal"}
          value={text}
          onChange={(event) => {
            const typed = event.target.value.replace(whole ? /\D/g : /[^\d.]/g, "");
            const amount = Math.min(whole ? 100_000_000 : 100_000, Number(typed) || 0);
            setText(whole ? show(amount) : typed);
            onChange(amount);
          }}
          onBlur={() => setText(show(value))}
          className={`${inputClass} ${whole ? "!pl-10" : "!pl-12"}`}
        />
      </span>
    </label>
  );
}

function DollSettings({dolls, onChange}: {dolls: Dolls; onChange: (next: Dolls) => void}) {
  const clothing = dolls.fields.find((field): field is Part => field.kind === "colour");
  function setClothing(options: ColourOption[]) {
    const rest = dolls.fields.filter((field) => field !== clothing);
    const next: Part = {...(clothing ?? {kind: "colour", id: newId(), label: "Main clothing colour"}), options};
    onChange({...dolls, fields: options.length ? [...rest, next] : rest});
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="grid gap-5 sm:grid-cols-2">
          <PriceBox label="Price of each extra doll, in rupiah" sign="Rp" value={dolls.unitPriceIdr} onChange={(unitPriceIdr) => onChange({...dolls, unitPriceIdr})} />
          <PriceBox
            label="Price of each extra doll, in US dollars"
            sign="US$"
            value={(dolls.unitPriceUsdCents ?? 0) / 100}
            onChange={(dollars) => onChange({...dolls, unitPriceUsdCents: Math.round(dollars * 100)})}
          />
        </div>
        <p className="mt-3 text-sm text-forest-600">The price is the same for every size. Customers choose Small, Medium or Large.</p>
      </div>
      <div className="space-y-4">
        <p className="text-sm font-semibold text-forest-900">Main clothing colour of the doll</p>
        <ColourOptionsEditor label="Main clothing colour of the doll" options={clothing?.options ?? []} onChange={setClothing} />
      </div>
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
// They are in the order they are most often changed: the photo and note, the colours, then the dolls.
// Base colour, handle colour and the note are columns of their own on the product; the rest are its
// customisation (lib/product-options.ts).
export function ProductOptionsCard({
  form,
  onChange
}: {
  form: ProductFormState;
  onChange: (next: ProductFormState | ((prev: ProductFormState) => ProductFormState)) => void;
}) {
  const {fields, animals, photoChoice, dollLimit, animalLimit} = form.customisation;
  const [open, setOpen] = useState<string | null>(null);
  const opening = {open, setOpen};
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

  const withPhotos = form.images.length > 1;
  const mostDolls = dollLimit ?? STANDARD_LIMIT;
  const mostAnimals = animalLimit ?? STANDARD_LIMIT;
  const limitSummary = [
    dolls ? `${mostDolls} ${mostDolls === 1 ? "doll" : "dolls"}` : null,
    animals.mode !== "none" ? `${mostAnimals} ${mostAnimals === 1 ? "animal" : "animals"}` : null
  ].filter(Boolean).join(" and ");
  return (
    <div className="space-y-8">
      <Group title="Photo and note">
        <Choice
          icon={Images}
          title="Choose a photo"
          hint={photoChoice && !withPhotos ? "Add at least two photos above for customers to choose from." : "Customers pick which of the photos above they are ordering."}
          on={photoChoice}
          onSwitch={(on) => setOptions({photoChoice: on})}
        />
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
          hint="Customers can upload up to 3 pictures of their own."
          on={Boolean(photos)}
          onSwitch={(on) => switchKind("image", on, newPhotos)}
        />
      </Group>

      <Group title="Colours">
        <Choice
          icon={ShoppingBag}
          title="Handle colour"
          hint="Customers pick the colour of the handle."
          on={form.hasHandleColour}
          onSwitch={(on) =>
            onChange((prev) => ({...prev, hasHandleColour: on, handleColourOptions: prev.handleColourOptions.length ? prev.handleColourOptions : startColours()}))
          }
          opening={opening}
          summary={<ColourSummary options={form.handleColourOptions} />}
        >
          <ColourOptionsEditor
            label="Handle colour"
            options={form.handleColourOptions}
            onChange={(handleColourOptions) => onChange((prev) => ({...prev, handleColourOptions}))}
          />
        </Choice>
        <Choice
          icon={Palette}
          title="Base colour"
          hint="Customers pick the main colour of the bag."
          on={form.hasBaseColour}
          onSwitch={(on) =>
            onChange((prev) => ({...prev, hasBaseColour: on, baseColourOptions: prev.baseColourOptions.length ? prev.baseColourOptions : startColours()}))
          }
          opening={opening}
          summary={<ColourSummary options={form.baseColourOptions} />}
        >
          <ColourOptionsEditor
            label="Base colour"
            options={form.baseColourOptions}
            onChange={(baseColourOptions) => onChange((prev) => ({...prev, baseColourOptions}))}
          />
        </Choice>
        <Choice
          icon={Shapes}
          title="Colours of other parts"
          hint="Customers pick the colour of another part, such as the house roof."
          on={parts.length > 0}
          onSwitch={(on) => switchKind("colour", on, newPart)}
          opening={opening}
          summary={parts.some((part) => !part.label.trim()) ? <span className="text-[#a4402b]">Give the part a name</span> : parts.map((part) => part.label).join(", ")}
        >
          <PartList parts={parts} onChange={(next) => setKind("colour", next)} />
        </Choice>
      </Group>

      <Group title="Dolls and animals">
        <Choice
          icon={PawPrint}
          title="Felted animals"
          hint="Customers can add small felted animals. Prices and photos are on the Add-ons page."
          on={animals.mode !== "none"}
          onSwitch={(on) => setOptions({animals: {...animals, mode: on ? (animals.speciesIds.length ? "selected" : "all") : "none"}})}
          opening={opening}
          summary={
            animals.mode === "all" ? "Every animal" : animals.speciesIds.length ? `${animals.speciesIds.length} ${animals.speciesIds.length === 1 ? "animal" : "animals"} offered` : <span className="text-[#a4402b]">No animals chosen yet</span>
          }
        >
          <AnimalChooser animals={animals} onChange={(next) => setOptions({animals: next})} />
        </Choice>
        <Choice
          icon={Users}
          title="Extra dolls"
          hint="Customers can add dolls and choose their size and main clothing colour."
          on={Boolean(dolls)}
          onSwitch={(on) => switchKind("addon", on, newDolls)}
          opening={opening}
          summary={dolls ? <>{formatCurrency(dolls.unitPriceIdr, "IDR")} or {formatCurrency((dolls.unitPriceUsdCents ?? 0) / 100, "USD")} each</> : null}
        >
          {dolls ? <DollSettings dolls={dolls} onChange={(next) => setKind("addon", [next])} /> : null}
        </Choice>
        {dolls || animals.mode !== "none" ? (
          <Choice
            icon={ListChecks}
            title="Limit for each bag"
            hint="The most a customer can add to one bag."
            on={dollLimit !== null || animalLimit !== null}
            onSwitch={(on) => setOptions(on ? {dollLimit: STANDARD_LIMIT, animalLimit: STANDARD_LIMIT} : {dollLimit: null, animalLimit: null})}
            opening={opening}
            summary={`Up to ${limitSummary}`}
          >
            <div className="grid grid-cols-2 gap-5">
              {dolls ? <Stepper label="Dolls" value={mostDolls} min={1} max={8} onChange={(next) => setOptions({dollLimit: next})} /> : null}
              {animals.mode !== "none" ? <Stepper label="Animals" value={mostAnimals} min={1} max={8} onChange={(next) => setOptions({animalLimit: next})} /> : null}
            </div>
          </Choice>
        ) : null}
      </Group>
    </div>
  );
}
