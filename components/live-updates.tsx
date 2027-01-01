"use client";

import {useEffect, useSyncExternalStore} from "react";
import {useRouter} from "next/navigation";

// Keeps every figure on an open admin page current. One small question goes out every few seconds while
// the page is on screen; only when something has changed do the page and its figures load again.

type Live = {tick: number; checkedAt: number | null; failing: boolean};
let live: Live = {tick: 0, checkedAt: null, failing: false};
const nothing: Live = live;
const listeners = new Set<() => void>();
const publish = (patch: Partial<Live>) => {
  live = {...live, ...patch};
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const useLive = () => useSyncExternalStore(subscribe, () => live, () => nothing);

// Goes up each time something changed. Put it in an effect's dependencies to load again.
export const useLiveTick = (): number => useLive().tick;

const EVERY_MS = 10_000;

// A page is never redrawn under someone's hands: not while typing, choosing or confirming something.
let typedAt = 0;
function inUse(): boolean {
  const open = [...document.querySelectorAll("[aria-modal=true], [role=listbox]")].some((element) => element.getClientRects().length);
  return open || Date.now() - typedAt < 15_000;
}

export function LiveUpdates() {
  const router = useRouter();
  const {checkedAt, failing} = useLive();
  useEffect(() => {
    let stopped = false;
    let asking = false;
    let stamp: string | null = null;
    let waiting = false;
    async function check() {
      if (asking || stopped || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const response = await fetch("/api/admin/pulse", {cache: "no-store"});
        if (!response.ok) throw new Error();
        const next = ((await response.json()) as {stamp: string}).stamp;
        if (stopped) return;
        const changed = stamp !== null && stamp !== next;
        stamp = next;
        waiting ||= changed;
        publish({checkedAt: Date.now(), failing: false, ...(changed ? {tick: live.tick + 1} : {})});
        if (waiting && !inUse()) {
          waiting = false;
          router.refresh();
        }
      } catch {
        if (!stopped) publish({failing: true});
      } finally {
        asking = false;
      }
    }
    const typed = () => {
      typedAt = Date.now();
    };
    void check();
    document.addEventListener("input", typed, true);
    const timer = window.setInterval(check, EVERY_MS);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("input", typed, true);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  return (
    <p role="status" className="mt-6 flex items-center gap-2 text-xs text-forest-600 print:hidden">
      <span aria-hidden className={`h-2 w-2 flex-none rounded-full ${failing ? "bg-[#c0722f]" : "bg-[#4f9d5d]"}`} />
      {failing
        ? "Not connected. These figures may be out of date; trying again."
        : checkedAt
          ? `Up to date at ${new Date(checkedAt).toLocaleTimeString("en-GB")}. New sales, orders and customers appear by themselves.`
          : "Checking for new figures..."}
    </p>
  );
}
