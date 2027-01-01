"use client";

import {useRef, useState, type ReactNode} from "react";
import {Minus, Plus, X} from "lucide-react";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {colourSwatchStyle} from "@/lib/colour-library";
import {formatCurrency} from "@/lib/format";
import {extraAmount, lineExtraAmount, lineExtrasTotal, unitPrice, type ExtraLine, type Priced} from "@/lib/pricing";
import {uploadPhotos, uploadProblem} from "@/components/product/upload-photos";
import {
  ITEM_PHOTO,
  defaultItem,
  resolveOptions,
  type OptionAnswer,
  type OptionAnswers,
  type OptionField,
  type ProductOptions,
  type SubField
} from "@/lib/product-options";

type SubChoiceField = Extract<SubField, {kind: "colour" | "choice"}>;

function ColourPick({
  field,
  value,
  onChange
}: {
  field: Extract<SubChoiceField, {kind: "colour"}>;
  value: string | undefined;
  onChange: (label: string) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {field.options.map((option) => (
        <button
          type="button"
          key={option.label}
          title={option.label}
          aria-label={option.label}
          aria-pressed={value === option.label}
          onClick={() => onChange(option.label)}
          className="pdp-swatch"
        >
          <span className="pdp-swatch-dot" style={colourSwatchStyle(option)} />
        </button>
      ))}
    </div>
  );
}

function ChoicePick({
  field,
  value,
  onChange,
  money
}: {
  field: Extract<SubChoiceField, {kind: "choice"}>;
  value: string | undefined;
  onChange: (label: string) => void;
  money: (amount: number) => string;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {field.options.map((option) => (
        <button
          type="button"
          key={option.label}
          aria-pressed={value === option.label}
          onClick={() => onChange(option.label)}
          className="pdp-chip"
        >
          {option.label}
          {option.priceIdr > 0 ? <span className="pdp-chip-price">+{money(option.priceIdr)}</span> : null}
        </button>
      ))}
    </div>
  );
}

// One question inside a field or inside a single add-on copy.
function SubQuestion({
  field,
  value,
  onChange,
  money
}: {
  field: SubField;
  value: string | undefined;
  onChange: (next: string) => void;
  money: (amount: number) => string;
}) {
  const chosen = field.kind === "text" ? null : (value ?? field.options[0].label);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="pdp-option-title">{field.label}</p>
        {chosen ? <p className="pdp-option-value">{chosen}</p> : null}
      </div>
      {field.kind === "colour" ? <ColourPick field={field} value={chosen ?? undefined} onChange={onChange} /> : null}
      {field.kind === "choice" ? <ChoicePick field={field} value={chosen ?? undefined} onChange={onChange} money={money} /> : null}
      {field.kind === "text" ? (
        <input
          value={value ?? ""}
          maxLength={field.maxLength}
          onChange={(event) => onChange(event.target.value)}
          placeholder={field.placeholder || "Type here…"}
          className="pdp-input pdp-input-line mt-2"
        />
      ) : null}
    </div>
  );
}

function ReferencePhotos({
  field,
  answer,
  onChange
}: {
  field: Extract<OptionField, {kind: "image"}>;
  answer: OptionAnswer;
  onChange: (next: OptionAnswer) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = answer.urls ?? [];

  async function upload(files: FileList | null) {
    if (!files?.length) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const added = await uploadPhotos(Array.from(files).slice(0, field.maxFiles - urls.length));
      onChange({...answer, urls: [...urls, ...added].slice(0, field.maxFiles)});
    } catch (problem) {
      setError(uploadProblem(problem));
    } finally {
      setBusy(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <div>
      <p className="pdp-option-title">{field.label}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {urls.map((url) => (
          <div key={url} className="pdp-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Your reference" />
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => onChange({...answer, urls: urls.filter((u) => u !== url)})}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {urls.length < field.maxFiles ? (
          <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="pdp-photo-add">
            <Plus className="h-4 w-4" />
            {busy ? "Uploading…" : "Add a photo"}
          </button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(event) => void upload(event.target.files)}
        />
      </div>
      {error ? <p className="pdp-fineprint" role="alert">{error}</p> : null}
      <p className="pdp-fineprint">Up to {field.maxFiles} photos. Pictures of the pet, a colour you love, anything that helps us.</p>
    </div>
  );
}

// A photo for one doll. Offered, never advertised.
function DollPhoto({url, onChange}: {url: string; onChange: (url: string) => void}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      onChange((await uploadPhotos([files[0]]))[0]);
    } catch (problem) {
      setError(uploadProblem(problem));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      {url ? (
        <div className="pdp-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Your photo" />
          <button type="button" aria-label="Remove photo" onClick={() => onChange("")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="doll-photo-add">
          <Plus className="h-4 w-4" aria-hidden />
          {busy ? "Uploading…" : "Add a photo"}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => void upload(event.target.files)} />
      {error ? <p className="pdp-fineprint" role="alert">{error}</p> : null}
    </div>
  );
}

function AddonField({
  field,
  answer,
  onChange,
  each,
  money,
  room,
  limitText
}: {
  field: Extract<OptionField, {kind: "addon"}>;
  answer: OptionAnswer;
  onChange: (next: OptionAnswer) => void;
  // What one more costs, in the chosen currency.
  each: string;
  money: (amount: number) => string;
  // How many more dolls and animals this bag can take. Said only to someone who tries to add one too many.
  room: number;
  limitText: string;
}) {
  const [refused, setRefused] = useState(false);
  const count = answer.count ?? field.includedCount;
  const items = answer.items ?? [];

  function setCount(next: number) {
    if (next > count && next > field.includedCount && room <= 0) return setRefused(true);
    setRefused(false);
    const bounded = Math.min(field.maxCount, Math.max(field.minCount, next));
    const grown = Array.from({length: bounded}, (_, index) => items[index] ?? defaultItem(field.fields));
    onChange({...answer, count: bounded, items: grown});
  }

  function setItem(index: number, subId: string, value: string) {
    onChange({
      ...answer,
      count,
      items: Array.from({length: count}, (_, i) => (i === index ? {...(items[i] ?? defaultItem(field.fields)), [subId]: value} : (items[i] ?? defaultItem(field.fields))))
    });
  }

  const noun = field.itemLabel.charAt(0).toUpperCase() + field.itemLabel.slice(1);

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="pdp-option-title">{field.label}</p>
          <p className="pdp-option-value">
            {field.unitPriceIdr > 0
              ? `${each} for each ${field.itemLabel}${field.includedCount > 0 ? ` beyond ${field.includedCount}` : ""}`
              : "No extra charge"}
          </p>
        </div>
        <div className="pdp-stepper" role="group" aria-label={`Number of ${field.label}`}>
          <button type="button" onClick={() => setCount(count - 1)} disabled={count <= field.minCount} aria-label={`Fewer ${field.label}`}>
            <Minus className="h-4 w-4" />
          </button>
          <output aria-live="polite">{count}</output>
          <button type="button" onClick={() => setCount(count + 1)} disabled={count >= field.maxCount} aria-label={`More ${field.label}`}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {refused && room <= 0 ? <p role="alert" className="doll-limit">{limitText}</p> : null}

      {count > 0 ? (
        <div className="mt-4 space-y-4">
          {Array.from({length: count}, (_, index) => {
            const item = items[index] ?? defaultItem(field.fields);
            return (
              <div key={index} className="pdp-item">
                <p className="pdp-item-title">
                  {noun} {index + 1}
                  {index >= field.includedCount && field.unitPriceIdr > 0 ? <span>+{each}</span> : null}
                </p>
                <div className="space-y-4">
                  {field.fields.map((sub) => (
                    <SubQuestion key={sub.id} field={sub} value={item[sub.id]} onChange={(value) => setItem(index, sub.id, value)} money={money} />
                  ))}
                  <DollPhoto url={item[ITEM_PHOTO] ?? ""} onChange={(url) => setItem(index, ITEM_PHOTO, url)} />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

// The customer's side of lib/product-options.ts: the same paper note, filled
// in field by field, with a receipt at the foot that adds up as they choose.
export function CustomOptionsNote({
  options,
  answers,
  onChange,
  product,
  extraLines = [],
  animalPicker = null,
  colourChoices = null,
  personalNote = null,
  onAddToBag,
  addToBagLabel = "Add to Bag",
  addToBagDisabled = false,
  room,
  limitText
}: {
  room: number;
  limitText: string;
  options: ProductOptions;
  answers: OptionAnswers;
  onChange: (next: OptionAnswers) => void;
  // The piece itself, for its fixed price in each currency.
  product: Priced;
  // Priced lines from outside the admin-built fields (the felted animals), added to the receipt.
  extraLines?: ExtraLine[] & {label?: string}[];
  // The felted animals picker, shown after the fields when this product offers animals.
  animalPicker?: ReactNode;
  // Base and handle colour swatches, shown first, and the personal note, shown after the animals.
  colourChoices?: ReactNode;
  personalNote?: ReactNode;
  // The same Add to Bag as the one beside the photos, repeated at the foot of the note.
  onAddToBag?: () => void;
  addToBagLabel?: string;
  addToBagDisabled?: boolean;
}) {
  const {currency} = useSitePreferences();
  // Option prices are set in rupiah; here they are shown in the chosen currency, in step with this piece's own price.
  const money = (amountIdr: number) => formatCurrency(extraAmount(product, amountIdr, currency), currency);
  const resolved = resolveOptions(options, answers);
  const allLines = [...resolved.lines, ...extraLines];
  const priced = allLines.filter((line) => line.extraIdr > 0);

  function setAnswer(id: string, next: OptionAnswer) {
    onChange({...answers, [id]: next});
  }

  return (
    <section id="customise" className="pdp-customise" aria-labelledby="customise-title">
      <p className="pdp-note-eyebrow">
        <span>Natlovers</span>
        <span aria-hidden>·</span>
        <span>Order note</span>
      </p>
      <h2 id="customise-title" className="pdp-note-title">
        Make it yours
      </h2>
      <p className="pdp-customise-lede">Set each part of your piece below. Anything with a price is added to your total at the bottom.</p>
      <div className="pdp-note-rule" aria-hidden />

      <div className="mt-6 space-y-8">
        {colourChoices}
        {options.fields.map((field) => {
          const answer = answers[field.id] ?? {};
          if (field.kind === "colour" || field.kind === "choice" || field.kind === "text") {
            return (
              <SubQuestion
                key={field.id}
                field={field}
                value={answer.v}
                onChange={(value) => setAnswer(field.id, {...answer, v: value})}
                money={money}
              />
            );
          }
          if (field.kind === "image") {
            return <ReferencePhotos key={field.id} field={field} answer={answer} onChange={(next) => setAnswer(field.id, next)} />;
          }
          return <AddonField key={field.id} field={field} answer={answer} onChange={(next) => setAnswer(field.id, next)} each={formatCurrency(lineExtraAmount(product, {extraIdr: field.unitPriceIdr, extraUsdCents: field.unitPriceUsdCents}, currency), currency)} money={money} room={room} limitText={limitText} />;
        })}
      </div>

      {animalPicker}
      {personalNote}

      <div className="pdp-note-rule mt-8" aria-hidden />
      <dl className="pdp-receipt" aria-label="Price of your selection">
        <div>
          <dt>The piece, as pictured</dt>
          <dd>{formatCurrency(unitPrice(product, currency), currency)}</dd>
        </div>
        {priced.map((line, index) => (
          <div key={`${line.label}-${index}`}>
            <dt>{line.label}</dt>
            <dd>+{formatCurrency(lineExtraAmount(product, line, currency), currency)}</dd>
          </div>
        ))}
        <div className="pdp-receipt-total">
          <dt>Your total</dt>
          <dd>{formatCurrency(unitPrice(product, currency) + lineExtrasTotal(product, allLines, currency), currency)}</dd>
        </div>
      </dl>
      {onAddToBag ? (
        <button
          type="button"
          onClick={onAddToBag}
          disabled={addToBagDisabled}
          className="liquid-glass-dark button-lift mt-6 w-full rounded-full px-6 py-3.5 text-base font-semibold text-sand-50 backdrop-blur-[14px] backdrop-saturate-[160%] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700"
        >
          {addToBagLabel}
        </button>
      ) : null}
      <p className="pdp-note-sign">Made by hand, just for you</p>
    </section>
  );
}
