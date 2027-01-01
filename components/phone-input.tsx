"use client";

import {useId, useLayoutEffect, useRef, useState} from "react";
import {getCountries, getCountryCallingCode} from "libphonenumber-js/min";
import type {CountryCode} from "libphonenumber-js/min";
import baseLabels from "react-phone-number-input/locale/en.json";
import "react-phone-number-input/style.css";
import {flagSrc, isCountryCode} from "@/lib/countries";
import {DEFAULT_COUNTRY, phoneText, phoneValue, readPhoneText, readPhoneValue, supportedCountry, type PhoneParts} from "@/lib/phone-field";

// Every country with a calling code, from libphonenumber's own data rather than a list kept by hand.
const countries = getCountries()
  .map((code) => ({code, name: (baseLabels as Record<string, string>)[code] ?? code}))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(({code, name}) => ({code, label: `${name} (+${getCountryCallingCode(code)})`}));

// A phone number with its country code. The code is fixed text that follows the flag: it cannot be selected,
// typed over or deleted, and changes only when another country is chosen. The value is the full number
// ("+6281125001888"), or "" while nothing has been typed.
export function PhoneInput({
  value,
  onChange,
  required,
  compact,
  country: startCountry,
  id
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  compact?: boolean;
  // The country to start from while no number has been typed. Indonesia unless told otherwise.
  country?: string | null;
  id?: string;
}) {
  const ownId = useId();
  const inputId = id ?? ownId;
  const input = useRef<HTMLInputElement>(null);
  const start = supportedCountry(startCountry) ?? DEFAULT_COUNTRY;
  const [chosen, setChosen] = useState<CountryCode | null>(null);
  const [parts, setParts] = useState<PhoneParts>(() => readPhoneValue(value, start));
  const [known, setKnown] = useState(value);

  // The number was changed from outside, for example by loading the profile.
  if (value !== known) {
    setKnown(value);
    setParts(readPhoneValue(value, chosen ?? start));
  }

  const country = parts.digits ? parts.country : (chosen ?? start);

  // Spaces are added while typing, so the cursor is put back behind the same digit.
  const [caret, setCaret] = useState<{digitsAfter: number; forward: boolean} | null>(null);
  useLayoutEffect(() => {
    const field = input.current;
    if (!caret || !field || document.activeElement !== field) return;
    let position = field.value.length;
    for (let left = caret.digitsAfter; position > 0 && left > 0; position -= 1) if (/\d/.test(field.value[position - 1])) left -= 1;
    if (!caret.forward) while (position > 0 && /\D/.test(field.value[position - 1])) position -= 1;
    field.setSelectionRange(position, position);
  }, [caret]);

  function change(next: PhoneParts) {
    const full = phoneValue(next);
    setParts(next);
    setChosen(next.country);
    setKnown(full);
    if (full !== value) onChange(full);
  }

  return (
    <div className={`natlovers-phone-input${compact ? " is-compact" : ""}`}>
      <div className="PhoneInputCountry">
        <select
          className="PhoneInputCountrySelect"
          aria-label="Country calling code"
          value={country}
          onChange={(event) => change({country: event.target.value as CountryCode, digits: parts.digits})}
        >
          {countries.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
        <div aria-hidden className="PhoneInputCountryIcon PhoneInputCountryIcon--border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="PhoneInputCountryIconImg" alt="" src={isCountryCode(country) ? flagSrc(country) : `https://purecatamphetamine.github.io/country-flag-icons/3x2/${country}.svg`} />
        </div>
        <div aria-hidden className="PhoneInputCountrySelectArrow" />
      </div>
      <span
        id={`${inputId}-code`}
        className="phone-code"
        onMouseDown={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
      >
        +{getCountryCallingCode(country)}
      </span>
      <input
        ref={input}
        id={inputId}
        type="tel"
        autoComplete="tel"
        required={required}
        aria-label="Phone number"
        aria-describedby={`${inputId}-code`}
        className="PhoneInputInput"
        value={phoneText({country, digits: parts.digits})}
        onChange={(event) => {
          const field = event.target;
          const after = field.value.slice(field.selectionStart ?? field.value.length);
          setCaret({digitsAfter: after.replace(/\D/g, "").length, forward: (event.nativeEvent as InputEvent).inputType === "deleteContentForward"});
          change(readPhoneText(field.value, country));
        }}
      />
    </div>
  );
}
