"use client";

import Link from "next/link";
import type {Route} from "next";
import {useEffect, useState} from "react";
import {Menu, X, type LucideIcon} from "lucide-react";

export type PhoneTab = {href: string; label: string; icon: LucideIcon; active: boolean; badge?: number | null};

// The menu of the admin pages on a phone or tablet. `at` is the page you are on: the menu closes whenever it changes.
export function usePhoneMenu(at: string) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [at]);
  useEffect(() => {
    if (!open) return;
    const press = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [open]);
  return {open, setOpen};
}

// Phones and tablets: the pages used every day stay under the thumb at the bottom of the screen, like the
// bar of an app, and More slides the whole menu (the .admin-side with id "admin-menu") up above it.
export function PhoneBar({label, tabs, open, setOpen}: {label: string; tabs: PhoneTab[]; open: boolean; setOpen: (open: boolean) => void}) {
  const elsewhere = !tabs.some((tab) => tab.active);
  return (
    <>
      <div aria-hidden onClick={() => setOpen(false)} className={`phone-shade ${open ? "is-open" : ""}`} />
      <nav aria-label={label} className="phone-bar print:hidden">
        {tabs.map(({href, label: name, icon: Icon, active, badge}) => (
          <Link key={href} href={href as Route} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} data-on={active && !open}>
            <span className={`phone-bar__icon ${active && !open ? "glass-chosen" : ""}`}>
              <Icon aria-hidden />
              {badge ? <b>{badge}</b> : null}
            </span>
            {name}
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="admin-menu" data-on={open || elsewhere}>
          <span className={`phone-bar__icon ${open || elsewhere ? "glass-chosen" : ""}`}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</span>
          {open ? "Close" : "More"}
        </button>
      </nav>
    </>
  );
}
