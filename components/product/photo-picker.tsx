"use client";

import type {CSSProperties} from "react";
import {ImageWithFallback} from "@/components/image-with-fallback";
import {copy, type Lang} from "@/lib/atelier-copy";

const NOTE_MAX = 200;
// Full rows wherever the number of photos allows it.
const columns = (count: number, most: number) => (count <= most ? count : Math.ceil(count / 2));

// Which of the product's photos the customer is ordering, by picture and number, with a note under it
// when this product takes notes. Nothing is chosen for them.
export function PhotoPicker({
  photos,
  chosen,
  onChoose,
  missing,
  note,
  onNoteChange,
  lang
}: {
  photos: string[];
  chosen: number | null;
  onChoose: (index: number) => void;
  // Add to Bag was pressed without a choice.
  missing: boolean;
  note: string;
  // Left out when the product does not take notes.
  onNoteChange?: (note: string) => void;
  lang: Lang;
}) {
  const t = copy[lang];
  return (
    <section id="choose-photo" className="photo-pick" aria-labelledby="choose-photo-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="choose-photo-title" className="photo-pick-title">{t.choosePhoto}</h2>
        <p aria-live="polite" className="photo-pick-value">{chosen === null ? "" : t.photoNumber(chosen + 1)}</p>
      </div>
      <div
        role="radiogroup"
        aria-labelledby="choose-photo-title"
        className="photo-pick-grid"
        style={{"--wide": columns(photos.length, 6), "--narrow": columns(photos.length, 5)} as CSSProperties}
      >
        {photos.map((url, index) => (
          <button key={`${url}-${index}`} type="button" role="radio" aria-checked={index === chosen} aria-label={t.photoNumber(index + 1)} onClick={() => onChoose(index)} className="photo-pick-tile">
            <ImageWithFallback src={url} alt="" fill sizes="110px" className="object-cover" />
            <span aria-hidden className="photo-pick-number">{index + 1}</span>
          </button>
        ))}
      </div>
      {missing && chosen === null ? <p role="alert" className="photo-pick-missing">{t.choosePhotoFirst}</p> : null}
      {onNoteChange ? (
        <label className="mt-4 block">
          <span className="photo-pick-label">{t.noteOptional}</span>
          <textarea value={note} rows={2} maxLength={NOTE_MAX} onChange={(event) => onNoteChange(event.target.value)} className="pdp-input photo-pick-note" />
        </label>
      ) : null}
    </section>
  );
}
