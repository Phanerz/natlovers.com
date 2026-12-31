import {useEffect, useState, useTransition} from "react";

// useTransition that always finishes. With Next 16.1 and React 19.2, a page that is updated in place
// now and then stays on the old version although the new one has arrived: React missed that it was
// ready, and looks again only when something else on the page changes. So while a change is on its
// way, this changes something ten times a second. Remove it once pressing "Mark as paid" and "Mark
// as unpaid" thirty times in a row never sticks without it.
export function usePending(): ReturnType<typeof useTransition> {
  const [pending, start] = useTransition();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 100);
    return () => window.clearInterval(timer);
  }, [pending]);
  return [pending, start];
}
