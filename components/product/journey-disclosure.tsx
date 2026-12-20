"use client";

import {useId, useState, type ReactNode} from "react";
import {ChevronDown} from "lucide-react";

// The title of "How your piece comes to you" as a button (its question mark fades away as it opens) that opens and closes the steps, care and policy.
// The panel stays in the page while closed (inert, so it is skipped by keyboard and screen readers), and it
// opens by growing a grid row from 0fr to 1fr, which animates to the content's real height.
export function JourneyDisclosure({title, children}: {title: string; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <>
      <h2 className="pdp-journey-heading">
        <button type="button" className="pdp-journey-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
          <span className="pdp-journey-title">
            {title}
            <span className="pdp-journey-ask" aria-hidden>
              ?
            </span>
          </span>
          <ChevronDown aria-hidden className="pdp-journey-chevron" />
        </button>
      </h2>
      <div id={panelId} className={`pdp-journey-panel ${open ? "is-open" : ""}`} inert={!open}>
        <div className="pdp-journey-panel-inner">{children}</div>
      </div>
    </>
  );
}
