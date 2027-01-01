"use client";

import Link from "next/link";
import type {Route} from "next";
import {usePathname} from "next/navigation";
import {useCallback, useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {Globe2, Instagram, Mail, MapPin, MessageCircle, X} from "lucide-react";
import {OPEN_CONSENT_EVENT, OPEN_REGION_EVENT} from "@/components/cookie-consent";
import {CountryFlag} from "@/components/consent/country-flag";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {SiteCredit} from "@/components/site-credit";
import {useContact} from "@/components/use-contact";
import {countryName} from "@/lib/countries";
import {LEGAL_LINKS} from "@/lib/legal";
import {siteConfig} from "@/lib/site";
import {whatsappLink} from "@/lib/studio-contact";
import {getDictionary} from "@/lib/translations";

// How close to the very bottom counts as "at the bottom", and how far back up closes it again.
const AT_BOTTOM_PX = 4;
const LEAVE_PX = 70;
// How far a push (swipe, or wheel and trackpad) has to go before it counts as deliberate.
const SWIPE_PX = 48;
const WHEEL_PX = 30;
// Wheel events closer together than this are one scroll, including the glide after a trackpad flick.
const WHEEL_GAP_MS = 300;
// After the footer is put away by hand, a wheel or swipe cannot bring it straight back.
const REOPEN_COOLDOWN_MS = 700;

// The thing that scrolls the page: the home page on a phone is its own fixed scroller, everything
// else scrolls the window.
function pageScroller(): HTMLElement {
  const home = document.querySelector<HTMLElement>(".home-main");
  if (home && window.getComputedStyle(home).position === "fixed") return home;
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

function distanceToEnd(el: HTMLElement): number {
  return el.scrollHeight - el.clientHeight - el.scrollTop;
}

// True when something under the finger or pointer (a list, a map panel) can still scroll down, so
// the push belongs to it and not to the page.
function innerCanScrollDown(from: EventTarget | null): boolean {
  let node = from instanceof Element ? from : null;
  while (node && node !== document.body && node !== document.documentElement) {
    const overflow = window.getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + 1 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

// The footer is not part of the page. Reaching the bottom only makes it ready: one more, separate
// scroll brings it up from below as a sheet and the page behind softens; scrolling back up, pressing Escape, tapping
// the softened page or the close button puts it away. Ivory in light mode, olive in dark mode,
// the same surface as every other pop-up.
export function Footer() {
  const pathname = usePathname();
  const {locale, country, currency} = useSitePreferences();
  const dict = getDictionary(locale);
  const contact = useContact();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  // True once the visitor has reached the bottom. Only a scroll that starts after that opens the footer.
  const ready = useRef(false);
  const sheetRef = useRef<HTMLElement>(null);
  const closedAt = useRef(0);

  useEffect(() => setMounted(true), []);

  // A new page starts closed.
  useEffect(() => {
    setOpen(false);
    ready.current = false;
  }, [pathname]);

  useEffect(() => {
    let frame = 0;

    function check() {
      frame = 0;
      const distance = distanceToEnd(pageScroller());
      if (distance > LEAVE_PX) {
        ready.current = false;
        setOpen(false);
      } else if (distance <= AT_BOTTOM_PX) {
        ready.current = true;
      }
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };

    // A deliberate push down at the bottom brings the footer up, and a push back up puts it away.
    // `wasReady` is whether the footer was ready when this push began. On a page with nothing to scroll
    // the first push only makes it ready, so every page takes the same extra scroll.
    function push(down: boolean, target: EventTarget | null, wasReady: boolean) {
      const inside = target instanceof Element && target.closest(".ft-sheet");
      if (inside) return;
      if (!down) {
        setOpen(false);
        return;
      }
      if (document.documentElement.classList.contains("scroll-locked")) return;
      if (Date.now() - closedAt.current < REOPEN_COOLDOWN_MS) return;
      if (innerCanScrollDown(target)) return;
      if (distanceToEnd(pageScroller()) > AT_BOTTOM_PX) return;
      if (wasReady) setOpen(true);
      else ready.current = true;
    }
    let wheelAt = -Infinity;
    let wheelTotal = 0;
    let wheelReady = false;
    let wheelDone = false;
    const onWheel = (event: WheelEvent) => {
      // When the scroll really happened, not when a busy page got round to it.
      const now = event.timeStamp;
      if (now - wheelAt > WHEEL_GAP_MS) {
        wheelTotal = 0;
        wheelReady = ready.current;
        wheelDone = false;
      }
      wheelAt = now;
      // A wheel something else already used (the outlets deck steps cards with it) is not a push.
      if (event.defaultPrevented) return;
      if (Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      // Firefox can count in lines instead of pixels.
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      if (delta < 0 !== wheelTotal < 0) {
        wheelTotal = 0;
        wheelDone = false;
      }
      wheelTotal += delta;
      if (wheelDone || Math.abs(wheelTotal) < WHEEL_PX) return;
      wheelDone = wheelReady || delta < 0;
      push(delta > 0, event.target, wheelReady);
    };
    // The same extra step for the keyboard: at the bottom, one more press.
    const onScrollKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.shiftKey || ![" ", "ArrowDown", "PageDown", "End"].includes(event.key)) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, button, video, [contenteditable], [role]")) return;
      push(true, event.target, ready.current);
    };
    let touchX = 0;
    let touchY = 0;
    let touchDone = false;
    let touchReady = false;
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      touchX = touch.clientX;
      touchY = touch.clientY;
      touchDone = false;
      touchReady = ready.current;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (touchDone) return;
      const touch = event.touches[0];
      const dy = touchY - touch.clientY;
      const dx = touchX - touch.clientX;
      if (Math.abs(dy) < SWIPE_PX || Math.abs(dy) < Math.abs(dx)) return;
      touchDone = true;
      push(dy > 0, event.target, touchReady);
    };

    document.addEventListener("scroll", onScroll, {passive: true, capture: true});
    window.addEventListener("wheel", onWheel, {passive: true});
    window.addEventListener("keydown", onScrollKey);
    window.addEventListener("touchstart", onTouchStart, {passive: true});
    window.addEventListener("touchmove", onTouchMove, {passive: true});
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onScrollKey);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  const close = useCallback(() => {
    closedAt.current = Date.now();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!mounted) return null;

  return createPortal(
    <>
      <div className={`ft-backdrop ${open ? "is-open" : ""}`} onClick={close} aria-hidden />
      <footer
        ref={sheetRef}
        className={`ft-sheet ${open ? "is-open" : ""}`}
        aria-label="Site footer"
        // Closed means out of the tab order and hidden from screen readers; it is revealed by scrolling.
        inert={!open}
      >
        <button type="button" className="ft-close" onClick={close} aria-label="Close footer">
          <X aria-hidden className="h-5 w-5" />
        </button>

        <div className="ft-inner">
          <div className="ft-brand">
            <p className="ft-wordmark font-display">Natlovers</p>
            <p className="ft-lede">{locale === "en" ? siteConfig.descriptionEn : siteConfig.descriptionId}</p>
            <p className="ft-note">{dict.footer.note}</p>
          </div>

          <div className="ft-col">
            <p className="ft-label">Studio</p>
            <p className="ft-line">
              <MapPin aria-hidden className="ft-icon" />
              <span>Jl. Tata Bumi Selatan No.107, Banyuraden, Gamping, Sleman, Yogyakarta</span>
            </p>
            <a href={`mailto:${contact.email}`} className="ft-line ft-link">
              <Mail aria-hidden className="ft-icon" />
              <span>{contact.email}</span>
            </a>
          </div>

          <div className="ft-col">
            <p className="ft-label">Follow &amp; chat</p>
            <Link href="https://www.instagram.com/natlovers1998/?hl=en" className="ft-line ft-link">
              <Instagram aria-hidden className="ft-icon" />
              <span>@natlovers1998</span>
            </Link>
            {contact.whatsapp.map((entry) => (
              <Link key={entry.number} href={whatsappLink(entry.number) as Route} className="ft-line ft-link">
                <MessageCircle aria-hidden className="ft-icon" />
                <span>
                  {entry.name}: {entry.number}
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="ft-bar">
          <p className="ft-copy">&copy; {new Date().getFullYear()} Natlovers. Made by hand in Yogyakarta.</p>
          <nav aria-label="Policies" className="ft-policies">
            {LEGAL_LINKS.map((link) => (
              <Link key={link.href} href={link.href as Route} className="ft-link">
                {link.label}
              </Link>
            ))}
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className="ft-link ft-button">
              Cookie settings
            </button>
          </nav>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_REGION_EVENT))}
            className="ft-region"
            aria-label={`Location and currency: ${country ? countryName(country) : "not chosen"}, ${currency}. Change`}
          >
            {country ? <CountryFlag code={country} /> : <Globe2 aria-hidden className="h-4 w-4" />}
            <span>
              {country ? countryName(country) : "Choose location"} &middot; {currency}
            </span>
          </button>
        </div>
        <SiteCredit className="mt-4" />
      </footer>
    </>,
    document.body
  );
}
