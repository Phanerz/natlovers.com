"use client";

import {useEffect, useRef, useState} from "react";
import {Minus, Plus} from "lucide-react";
import {GlassTabs} from "@/components/stockist/glass";
import {AVAILABILITY_LABELS, openOrderWeeks, type FulfilmentType} from "@/lib/atelier-limits";
import type {AdminProduct, ProductFormState} from "./types";

const options = [
  {value: "ready_to_ship" as const, label: AVAILABILITY_LABELS.ready_to_ship},
  {value: "made_to_order" as const, label: AVAILABILITY_LABELS.made_to_order}
];

export const MAX_QUANTITY = 9999;

// "Around 2 weeks", or the longer wait a product was given before.
export function waitLabel(min: number | null | undefined, max: number | null | undefined): string {
  const range = openOrderWeeks(min, max);
  return range.min === range.max ? `Around ${range.min} ${range.min === 1 ? "week" : "weeks"}` : `Around ${range.min} to ${range.max} weeks`;
}

// A number with a button on each side. Typing is allowed, and an emptied box goes back to what it was.
export function QuantityStepper({value, onChange, label, disabled}: {value: number; onChange: (value: number) => void; label: string; disabled?: boolean}) {
  const [text, setText] = useState<string | null>(null);
  const clamp = (next: number) => Math.min(MAX_QUANTITY, Math.max(0, next));
  return (
    <div role="group" aria-label={label} className="qty-stepper glass-field">
      <button type="button" disabled={disabled || value <= 0} onClick={() => onChange(clamp(value - 1))} aria-label="One fewer">
        <Minus aria-hidden className="h-3.5 w-3.5" />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        disabled={disabled}
        value={text ?? String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "").slice(0, 4);
          setText(digits);
          if (digits) onChange(clamp(Number(digits)));
        }}
        onBlur={() => setText(null)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
      />
      <button type="button" disabled={disabled || value >= MAX_QUANTITY} onClick={() => onChange(clamp(value + 1))} aria-label="One more">
        <Plus aria-hidden className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// In the product form: the switch, and under it only what that choice needs.
export function AvailabilityFields({form, onChange}: {form: ProductFormState; onChange: (next: (prev: ProductFormState) => ProductFormState) => void}) {
  const ready = form.fulfilmentType === "ready_to_ship";
  const min = form.leadTimeWeeksMin ? Number(form.leadTimeWeeksMin) : null;
  const max = form.leadTimeWeeksMax ? Number(form.leadTimeWeeksMax) : null;
  return (
    <div className="space-y-5">
      <GlassTabs
        label="Availability"
        className="max-w-sm"
        options={options}
        value={ready ? "ready_to_ship" : "made_to_order"}
        onChange={(type) => onChange((prev) => ({...prev, fulfilmentType: type, stock: type === "ready_to_ship" ? "1" : ""}))}
      />
      {ready ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <QuantityStepper label="Pieces in stock" value={Number(form.stock || 0)} onChange={(value) => onChange((prev) => ({...prev, stock: String(value)}))} />
          <p className="text-sm text-forest-600">
            {Number(form.stock || 0) === 0 ? "Shown to customers as sold out." : `${Number(form.stock) === 1 ? "Piece" : "Pieces"} in stock, available immediately.`}
          </p>
        </div>
      ) : (
        <p className="text-sm text-forest-600">Made by hand after the order is placed. Waiting time: {waitLabel(min, max).toLowerCase()}.</p>
      )}
    </div>
  );
}

// In the product list: the same switch, saved as soon as it is used. What is on screen changes at once; if
// the save fails it goes back to what is stored.
export function AvailabilityCell({product, onSaved, onError}: {product: AdminProduct; onSaved: (product: AdminProduct) => void; onError: (message: string) => void}) {
  const stored = {type: (product.fulfilmentType ?? "made_to_order") as FulfilmentType, quantity: product.stock ?? 0};
  const [draft, setDraft] = useState<typeof stored | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const turn = useRef(0);
  const waiting = useRef<typeof stored | null>(null);
  const shown = draft ?? stored;
  const ready = shown.type === "ready_to_ship";

  async function save(next: typeof stored, mine: number) {
    waiting.current = null;
    try {
      const response = await fetch(`/api/admin/products?slug=${encodeURIComponent(product.slug)}&action=availability`, {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(next.type === "ready_to_ship" ? next : {type: next.type}),
        keepalive: true
      });
      const data = await response.json().catch(() => null);
      if (turn.current !== mine) return;
      if (!response.ok) onError(data?.error ?? `The availability of "${product.name}" was not saved.`);
      else onSaved(data as AdminProduct);
    } catch {
      if (turn.current !== mine) return;
      onError(`The availability of "${product.name}" was not saved. Please check your connection.`);
    }
    setDraft(null);
  }

  // Several taps on the stepper are sent once, with the final number.
  function change(next: typeof stored, delay: number) {
    const mine = ++turn.current;
    setDraft(next);
    waiting.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(next, mine), delay);
  }

  // Leaving the page before the short pause is over still saves it.
  const flush = useRef<() => void>(() => {});
  flush.current = () => {
    window.clearTimeout(timer.current);
    if (waiting.current) void save(waiting.current, turn.current);
  };
  useEffect(() => {
    const now = () => flush.current();
    window.addEventListener("pagehide", now);
    return () => {
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);

  return (
    <div className="availability-cell">
      <GlassTabs
        label={`Availability of ${product.name}`}
        className="is-small"
        options={options}
        value={shown.type}
        onChange={(type) => change({type, quantity: type === "ready_to_ship" ? 1 : 0}, 0)}
      />
      {ready ? (
        <QuantityStepper label={`Pieces of ${product.name} in stock`} value={shown.quantity} onChange={(quantity) => change({type: "ready_to_ship", quantity}, 500)} />
      ) : (
        <span className="availability-wait">{waitLabel(product.leadTimeWeeksMin, product.leadTimeWeeksMax)}</span>
      )}
    </div>
  );
}
