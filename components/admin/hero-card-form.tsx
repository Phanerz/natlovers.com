"use client";

import {GlassTabs} from "@/components/stockist/glass";
import {FormEvent} from "react";
import {HeroImageDropzone} from "./hero-image-dropzone";
import {HeroCardFormState, HeroCardType} from "./hero-card-types";

const fieldClass =
  "w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-4 py-3 text-base text-forest-900 outline-none focus:border-forest-400";

const TYPE_OPTIONS: {value: HeroCardType; label: string}[] = [
  {value: "image", label: "Image"},
  {value: "color", label: "Color swatch"}
];

export function HeroCardForm({
  form,
  onChange,
  onSubmit,
  submitting,
  uploadProgress,
  errorMessage
}: {
  form: HeroCardFormState;
  onChange: (next: HeroCardFormState) => void;
  onSubmit: (event: FormEvent) => void;
  submitting: boolean;
  uploadProgress: number | null;
  errorMessage: string | null;
}) {
  return (
    <form onSubmit={onSubmit} className="card space-y-6 p-6 sm:p-8">
      <div className="space-y-3">
        <span className="muted">Card type</span>
        <GlassTabs label="Card type" className="max-w-md" value={form.cardType} onChange={(cardType) => onChange({...form, cardType})} options={TYPE_OPTIONS} />
      </div>

      {form.cardType === "color" ? (
        <label className="space-y-2 text-sm text-forest-700">
          <span className="muted">Colour</span>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={form.colorValue}
              onChange={(event) => onChange({...form, colorValue: event.target.value})}
              className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border border-[#d4c5ab] bg-transparent p-1"
            />
            <input
              value={form.colorValue}
              onChange={(event) => onChange({...form, colorValue: event.target.value})}
              placeholder="#43AA8B"
              className={fieldClass}
            />
          </div>
        </label>
      ) : null}

      {form.cardType === "image" ? (
        <HeroImageDropzone
          files={form.image}
          onFilesChange={(files) => onChange({...form, image: files.slice(-1)})}
          uploadProgress={uploadProgress}
        />
      ) : null}

      {errorMessage ? <p className="text-sm font-medium text-red-600">{errorMessage}</p> : null}

      <button
        type="submit"
        disabled={submitting}
        className="glass-btn-primary rounded-full px-8 py-3 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50 max-sm:flex-1"
      >
        {submitting ? "Saving..." : "Add card"}
      </button>
    </form>
  );
}
