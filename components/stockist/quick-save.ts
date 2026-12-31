"use client";

import {useRouter} from "next/navigation";
import {useRef, useState} from "react";
import type {Result} from "@/lib/stockist/actions";
import {usePending} from "./use-pending";

export type SaveState = {kind: "idle" | "saving" | "saved"} | {kind: "error"; message: string};

// Shared by every control on the page: the page is brought up to date once, shortly after the last
// save, instead of being built again for each press.
let flying = 0;
let refreshSoon: number | undefined;

// For a switch, dropdown or number that saves by itself. The control shows the change at once and the
// save runs behind it. One save at a time, always ending with the newest value, so a slow early save
// can never overwrite a later one.
export function useQuickSave<T>(work: (value: T) => Promise<Result<true>>, onError?: () => void) {
  const router = useRouter();
  const [state, setState] = useState<SaveState>({kind: "idle"});
  const [, start] = usePending();
  const waiting = useRef<{value: T} | null>(null);
  const running = useRef(false);
  async function run() {
    let message: string | undefined;
    while (waiting.current) {
      const {value} = waiting.current;
      waiting.current = null;
      message = (await work(value).catch((): Result<true> => ({error: "Not saved: could not reach the server. Please try again."}))).error;
    }
    running.current = false;
    if (message) onError?.();
    setState(message ? {kind: "error", message} : {kind: "saved"});
    flying -= 1;
    if (!flying) refreshSoon = window.setTimeout(() => start(() => router.refresh()), 250);
  }
  function save(value: T) {
    waiting.current = {value};
    setState({kind: "saving"});
    if (running.current) return;
    running.current = true;
    flying += 1;
    window.clearTimeout(refreshSoon);
    void run();
  }
  return {state, setState, save};
}
