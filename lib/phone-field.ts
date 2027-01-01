import {AsYouType, formatIncompletePhoneNumber, getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString} from "libphonenumber-js/min";
import type {CountryCode} from "libphonenumber-js/min";

// The phone field shows the country code as fixed text beside the flag, so what is typed is only the rest of
// the number. These functions turn what was typed, pasted or filled in by the browser into that rest.

export type PhoneParts = {country: CountryCode; digits: string};

const MAX_DIGITS = 15;

export const DEFAULT_COUNTRY: CountryCode = "ID";

export function supportedCountry(country: string | null | undefined): CountryCode | null {
  return country && isSupportedCountry(country) ? country : null;
}

// Removes what people add in front of a number out of habit: the 0 in "0812...", or the country code typed again.
function withoutHabits(country: CountryCode, digits: string): string {
  if (!digits) return "";
  const code = getCountryCallingCode(country);
  const full = parsePhoneNumberFromString(`+${code}${digits}`);
  if (!digits.startsWith("0") && full?.isValid()) return full.nationalNumber;
  const typed = new AsYouType(country);
  typed.input(digits);
  const number = typed.getNumber();
  if (!number || number.countryCallingCode !== code) return digits;
  return digits.startsWith("0") || number.isValid() ? number.nationalNumber : digits;
}

// A number that brings its own country code. The chosen country stays when it has the same code.
function fromInternational(full: string, chosen: CountryCode | null): PhoneParts | null {
  const typed = new AsYouType();
  typed.input(full);
  const number = typed.getNumber();
  const code = number?.countryCallingCode;
  if (!number || !code) return null;
  const country =
    chosen && getCountryCallingCode(chosen) === code ? chosen : (number.country ?? getCountries().find((item) => getCountryCallingCode(item) === code));
  return country ? {country, digits: number.nationalNumber.slice(0, MAX_DIGITS)} : null;
}

export function readPhoneText(text: string, country: CountryCode): PhoneParts {
  const digits = text.replace(/\D/g, "");
  if (/^[\s(]*(\+|00)/.test(text)) {
    const parts = fromInternational(`+${digits.replace(/^00/, "")}`, country);
    if (parts) return parts;
  }
  return {country, digits: withoutHabits(country, digits.slice(0, MAX_DIGITS + 3)).slice(0, MAX_DIGITS)};
}

// A saved number, split for the field.
export function readPhoneValue(value: string, country: CountryCode): PhoneParts {
  return (value.startsWith("+") ? fromInternational(value, null) : null) ?? readPhoneText(value, country);
}

export function phoneValue({country, digits}: PhoneParts): string {
  return digits ? `+${getCountryCallingCode(country)}${digits}` : "";
}

// "81125001888" for Indonesia reads "811 2500 1888".
export function phoneText({country, digits}: PhoneParts): string {
  if (!digits) return "";
  const code = `+${getCountryCallingCode(country)}`;
  return formatIncompletePhoneNumber(`${code}${digits}`).slice(code.length).trim();
}
