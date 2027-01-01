"use client";

import {useEffect, useState} from "react";
import {Check} from "lucide-react";
import type {ProductOptions} from "@/lib/product-options";

// Which felted animals this product offers: the ticked ones. With every animal ticked, one added later is
// offered too. Whether it offers any at all is the switch above it (product-options-card.tsx).
// Selection is drawn with the text colour (a strong outline and a filled dot or tick), so it
// reads the same in light and dark and never depends on a colour that blends in.
type Animals = ProductOptions["animals"];
type AnimalChoice = {id: string; name: string; active: boolean; photo: string | null};

export function AnimalChooser({animals, onChange}: {animals: Animals; onChange: (next: Animals) => void}) {
  const [species, setSpecies] = useState<AnimalChoice[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/addons", {cache: "no-store"})
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error();
        const rows = body.species as {id: string; name: string; active: boolean; images: {url: string; isPrimary: boolean}[]}[];
        if (live) {
          setSpecies(rows.map((row) => ({id: row.id, name: row.name, active: row.active, photo: (row.images.find((image) => image.isPrimary) ?? row.images[0])?.url ?? null})));
        }
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const isOn = (id: string) => animals.mode !== "selected" || animals.speciesIds.includes(id);
  const chosen = (species ?? []).filter((entry) => isOn(entry.id)).length;
  const choose = (ids: string[]) => onChange({...animals, mode: species && ids.length === species.length ? "all" : "selected", speciesIds: ids});
  const toggle = (id: string) => choose((species ?? []).map((entry) => entry.id).filter((entry) => (entry === id ? !isOn(id) : isOn(entry))));
  const pill = "glass-btn-secondary inline-flex h-10 w-28 items-center justify-center rounded-full text-sm font-semibold text-forest-700 disabled:opacity-40";

  return (
    <div>
          {failed ? <p className="text-sm text-red-600">The animals could not be loaded. Refresh the page to try again.</p> : null}
          {!species && !failed ? <p className="text-sm text-forest-600">Loading animals...</p> : null}
          {species ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-forest-900">
                  {chosen} of {species.length} chosen
                </p>
                <div className="flex gap-2">
                  <button type="button" disabled={chosen === species.length} className={pill} onClick={() => choose(species.map((entry) => entry.id))}>
                    Select all
                  </button>
                  <button type="button" disabled={chosen === 0} className={pill} onClick={() => choose([])}>
                    Clear
                  </button>
                </div>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {species.map((entry) => {
                  const checked = isOn(entry.id);
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggle(entry.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border-2 p-2 text-left text-forest-900 transition-colors ${
                          checked ? "border-current" : "border-[#d4c5ab] opacity-70 hover:opacity-100"
                        }`}
                      >
                        {entry.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={entry.photo} alt="" className="h-11 w-11 flex-none rounded-lg object-cover" />
                        ) : (
                          <span aria-hidden className="h-11 w-11 flex-none rounded-lg bg-black/10" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{entry.name}</span>
                          {entry.active ? null : <span className="block text-xs text-forest-600">Hidden on Add-ons</span>}
                        </span>
                        <span aria-hidden className="flex h-6 w-6 flex-none items-center justify-center rounded-full border-2 border-current">
                          {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {chosen === 0 ? (
                <p className="mt-3 text-sm font-medium text-red-600">Nothing is ticked, so customers will see no animals on this piece.</p>
              ) : (
                <p className="mt-3 text-xs text-forest-600">An animal that is hidden on the Add-ons page stays off the shop even when ticked here.</p>
              )}
            </>
          ) : null}
    </div>
  );
}
