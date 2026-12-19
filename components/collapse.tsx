"use client";

import {useEffect, useState} from "react";

// A section that slides open and shut instead of popping in and out.
//
// The height animates through a one-row grid (0fr to 1fr), which needs no measuring and follows
// the content as it changes. The content is only built the first time it opens, and stays built
// afterwards so typing in it is never lost. While moving it is clipped; once fully open it is not,
// so a menu or picker inside can still hang over the edge.
export function Collapse({
  open,
  children,
  id,
  className
}: {
  open: boolean;
  children: React.ReactNode;
  id?: string;
  className?: string;
}) {
  const [built, setBuilt] = useState(open);
  const [settled, setSettled] = useState(open);

  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    setBuilt(true);
    // The end of the slide normally arrives as a transitionend; this covers reduced motion.
    const timer = window.setTimeout(() => setSettled(true), 400);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div
      id={id}
      className={`collapse-panel${open ? " is-open" : ""}${open && settled ? " is-settled" : ""}`}
      inert={!open}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "grid-template-rows" && open) setSettled(true);
      }}
    >
      <div className="collapse-panel__inner">{built ? <div className={className}>{children}</div> : null}</div>
    </div>
  );
}
