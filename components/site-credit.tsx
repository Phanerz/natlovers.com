"use client";

import {useSitePreferences} from "@/components/site-preferences-provider";

// Who made the website. One quiet line, in the footer and at the end of the About page.
export function SiteCredit({className = ""}: {className?: string}) {
  const {locale} = useSitePreferences();
  return (
    <p className={`site-credit ${className}`}>
      {locale === "en" ? "Website designed and developed by" : "Situs web dirancang dan dikembangkan oleh"}{" "}
      <a href="https://phanuel.id" target="_blank" rel="noopener author">
        Phanuel Ebenezer Rodizeng
      </a>
      , 2026
    </p>
  );
}
