"use client";

import "@/components/atelier/atelier.css";
import {LimitNoticeBox} from "@/components/atelier/limit-notice";
import {WaitingListForm} from "@/components/atelier/waiting-list-form";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {useStorefront} from "@/components/storefront-provider";
import {copy, type Lang} from "@/lib/atelier-copy";
import {isReadyToShip, monthName, openOrderWeeks, readyAvailable} from "@/lib/atelier-limits";

type NotesProduct = {
  slug: string;
  capGroup: "PIECES" | "ATELIER_EXTRAS";
  leadTimeWeeksMin: number | null;
  leadTimeWeeksMax: number | null;
  fulfilmentType?: "made_to_order" | "ready_to_ship";
  dispatchNote?: string | null;
  stock?: number | null;
};

// True when this piece cannot be added because the atelier is full for the month. A ready-to-ship
// piece is never held back by the monthly cap.
export function useMonthFull(product: {capGroup: "PIECES" | "ATELIER_EXTRAS"; fulfilmentType?: string | null}): boolean {
  const {availability} = useStorefront();
  return Boolean(availability?.piecesMonthFull && product.capGroup === "PIECES" && !isReadyToShip(product.fulfilmentType));
}

// A ready-to-ship piece with nothing left (or no stock number) is sold out.
export function isReadySoldOut(product: {fulfilmentType?: string | null; stock?: number | null}): boolean {
  return isReadyToShip(product.fulfilmentType) && readyAvailable(product.stock) <= 0;
}

// The quiet atelier lines on a product page: whether the piece is finished or made once it is ordered
// and how long that takes, and, when the month is full, the next month and the waiting list. Nothing
// here shows a count or a countdown.
export function ProductAtelierNotes({product}: {product: NotesProduct}) {
  const {locale} = useSitePreferences();
  const {availability, limitHit, dismissLimitHit} = useStorefront();
  const lang: Lang = locale;
  const t = copy[lang];
  const wait = openOrderWeeks(product.leadTimeWeeksMin, product.leadTimeWeeksMax);
  const ready = isReadyToShip(product.fulfilmentType);
  const monthFull = Boolean(availability?.piecesMonthFull && product.capGroup === "PIECES" && !ready);
  const readySoldOut = isReadySoldOut(product);

  return (
    <div className="mt-4 space-y-2">
      {ready ? (
        readySoldOut ? (
          <div className="atelier-notice" style={{paddingRight: "1rem"}}>
            <p>{t.stockLimit(0)}</p>
            <WaitingListForm lang={lang} className="mt-3" />
          </div>
        ) : (
          <>
            <div className="atelier-wait">
              <p className="atelier-wait-title">{t.readyToShip}</p>
              <p className="atelier-small">{t.readyText}</p>
            </div>
            {product.dispatchNote?.trim() ? <p className="atelier-small">{product.dispatchNote.trim()}</p> : null}
            {limitHit && limitHit.violation.code !== "month_full" ? (
              <LimitNoticeBox hit={limitHit} lang={lang} contactUrl={availability?.wholesaleContactUrl ?? null} onDismiss={dismissLimitHit} />
            ) : null}
          </>
        )
      ) : monthFull && availability ? (
        <div className="atelier-notice" style={{paddingRight: "1rem"}}>
          <p>{t.monthFull(monthName(availability.nextMonth, lang))}</p>
          <WaitingListForm lang={lang} className="mt-3" />
        </div>
      ) : (
        <>
          <div className="atelier-wait">
            <p className="atelier-wait-title">{t.openOrder}</p>
            <p className="atelier-small">{t.openOrderText(wait.min, wait.max)}</p>
          </div>
          {limitHit && limitHit.violation.code !== "month_full" ? (
            <LimitNoticeBox hit={limitHit} lang={lang} contactUrl={availability?.wholesaleContactUrl ?? null} onDismiss={dismissLimitHit} />
          ) : null}
        </>
      )}
    </div>
  );
}
