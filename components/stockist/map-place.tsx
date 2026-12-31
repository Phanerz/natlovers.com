"use client";

import dynamic from "next/dynamic";
import {useState} from "react";
import {parseCoordinates} from "@/lib/parse-coordinates";
import type {Pin} from "./pin-map";
import {fieldClass, quietButton} from "./ui";

// Leaflet needs a browser, so it is only loaded there.
const PinMap = dynamic(() => import("./pin-map"), {ssr: false, loading: () => <div className="grid h-full place-items-center bg-[#eee7d8] text-sm text-forest-600">Loading map...</div>});

export async function findPlace(body: {query: string} | {url: string}): Promise<{pin: Pin; note: string} | {error: string}> {
  try {
    const response = await fetch("/api/admin/locations/geocode", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    const data = await response.json();
    if (!response.ok) return {error: "Not found. Press the right spot on the map, or paste a Google Maps link."};
    return {pin: {latitude: data.latitude, longitude: data.longitude}, note: data.approximate ? "This is only the area. Drag the pin to the exact spot." : "Found. Drag the pin if it is not exactly right."};
  } catch {
    return {error: "Could not reach the map search. Press the right spot on the map instead."};
  }
}

// Where the stockist is on the public Outlets map.
export function MapPlace({address, pin, onPin, message, onMessage}: {address: string; pin: Pin | null; onPin: (pin: Pin) => void; message: string | null; onMessage: (message: string | null) => void}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  async function find(body: {query: string} | {url: string}) {
    setBusy(true);
    onMessage("Searching...");
    const found = await findPlace(body);
    if ("pin" in found) onPin(found.pin);
    onMessage("pin" in found ? found.note : found.error);
    setBusy(false);
  }
  function paste(value: string) {
    setLink(value);
    const text = value.trim();
    const direct = text ? parseCoordinates(text) : null;
    if (direct) {
      onPin(direct);
      onMessage("Pin placed from the link.");
    } else if (/^https?:\/\//i.test(text)) void find({url: text});
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
        <button type="button" disabled={busy || !address.trim()} onClick={() => void find({query: address.trim()})} className={quietButton}>Find from the address</button>
        <input aria-label="Google Maps link" value={link} placeholder="Or paste a Google Maps link" onChange={(event) => paste(event.target.value)} className={fieldClass} />
      </div>
      <div className="isolate h-72 overflow-hidden rounded-xl border border-[#d4c5ab]"><PinMap pin={pin} onPin={onPin} /></div>
      <p role="status" className="text-xs text-forest-600">{message ?? (pin ? "Drag the pin, or press the map, to move it." : "Find the address, or press the right spot on the map.")}</p>
    </div>
  );
}
