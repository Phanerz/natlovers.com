import Link from "next/link";
import type {Route} from "next";
import {JourneyDisclosure} from "@/components/product/journey-disclosure";
import {isReadyToShip, leadTimeRange} from "@/lib/atelier-limits";
import {LEGAL_LINKS} from "@/lib/legal";
import {whatsappLink, type ContactSettings} from "@/lib/studio-contact";

// The closing section of a product page: how an order goes from the customer's choices to their door, how
// to look after the piece, and the shop's policy, folded under its title. One short line each; the contacts
// and the full policy stay in view below it.
// English only, like the policy it states: this is text with legal weight.
//
// Keep these facts when editing: payment comes first, 1 to 3 weeks unless the piece says otherwise, no
// returns and no refunds, damaged or wrong items reported within one day, shipping paid by the buyer and
// quoted after the order, a customised order changeable until production begins.

type Props = {
  hasMaterials: boolean;
  fulfilmentType: string | null | undefined;
  leadTimeWeeksMin: number | null | undefined;
  leadTimeWeeksMax: number | null | undefined;
  contact: ContactSettings;
};

function weeksText(min: number | null | undefined, max: number | null | undefined): string {
  const range = leadTimeRange(min, max);
  if (!range) return "1 to 3 weeks";
  return range.min === range.max ? `${range.min} ${range.min === 1 ? "week" : "weeks"}` : `${range.min} to ${range.max} weeks`;
}

export function ProductJourney({hasMaterials, fulfilmentType, leadTimeWeeksMin, leadTimeWeeksMax, contact}: Props) {
  const ready = isReadyToShip(fulfilmentType);
  const weeks = weeksText(leadTimeWeeksMin, leadTimeWeeksMax);

  const steps = [
    {title: "Choose", text: "Your piece, your colours, your note."},
    {title: "Order and pay", text: "We begin once your payment arrives."},
    {title: "We confirm", text: ready ? "We write to you with the details." : "Custom orders can change until production begins."},
    ready ? {title: "Packed with care", text: "Ready stock, so there is no wait."} : {title: "Made by hand", text: `Most ship within ${weeks}. Complex work takes longer.`},
    {title: "On its way", text: "By courier, with tracking by email."}
  ];

  const whatsapp = contact.whatsapp.filter((entry) => entry.number.trim());

  return (
    <section className="pdp-journey" aria-label="How your piece comes to you">
      <JourneyDisclosure title="How your piece comes to you">

      <div className="pdp-journey-box">
        <ol className="pdp-steps">
          {steps.map((step, index) => (
            <li key={step.title} className="pdp-step">
              <span className="pdp-step-dot" aria-hidden>
                {index + 1}
              </span>
              <div>
                <h3 className="pdp-step-title">{step.title}</h3>
                <p className="pdp-step-text">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="pdp-notes">
          <article>
            <h3 className="pdp-block-title">Caring for it</h3>
            <p className="pdp-block-text">
              Keep it dry, airy and out of strong sun. Wipe with a soft, barely damp cloth.{hasMaterials ? " Natural tones vary from piece to piece." : ""}
            </p>
          </article>
          <article>
            <h3 className="pdp-block-title">Good to know</h3>
            <p className="pdp-block-text">Handmade, so no returns or refunds. If it arrives damaged or wrong, tell us within one day. Shipping is paid by the buyer and quoted after you order.</p>
          </article>
        </div>
      </div>
      </JourneyDisclosure>

      <div className="pdp-journey-foot">
        <p className="pdp-journey-contacts">
          <span className="pdp-journey-help">Questions?</span>
          {whatsapp.map((entry) => (
            <a key={entry.number} href={whatsappLink(entry.number)} className="pdp-journey-link" target="_blank" rel="noopener noreferrer">
              {entry.name} on WhatsApp
            </a>
          ))}
          {contact.email ? (
            <a href={`mailto:${contact.email}`} className="pdp-journey-link">
              {contact.email}
            </a>
          ) : null}
        </p>
        <p className="pdp-journey-legal">
          {LEGAL_LINKS.map((link) => (
            <Link key={link.href} href={link.href as Route} className="pdp-journey-link">
              {link.label}
            </Link>
          ))}
        </p>
      </div>
    </section>
  );
}
