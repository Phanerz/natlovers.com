import {AsYouType, getCountries, getCountryCallingCode} from "libphonenumber-js/min";
import {phoneForInput} from "@/lib/contact";
import {countryList, countryName} from "@/lib/countries";

// Where a customer is: the country of their address, or else the one their phone number belongs to.

const OTHER_NAMES: Record<string, string> = {
  usa: "US", "u.s.": "US", "u.s.a.": "US", "united states of america": "US", america: "US", "amerika serikat": "US",
  uk: "GB", "u.k.": "GB", england: "GB", "great britain": "GB", inggris: "GB", holland: "NL", belanda: "NL",
  singapura: "SG", jepang: "JP", jerman: "DE", "hong kong": "HK", macau: "MO", korea: "KR", "south korea": "KR", uae: "AE", "republic of indonesia": "ID", indonesian: "ID"
};
// Several countries can share one calling code; a number that does not say which is counted here.
const MAIN: Record<string, string> = {"1": "US", "7": "RU", "39": "IT", "44": "GB", "47": "NO", "61": "AU", "212": "MA", "262": "RE", "358": "FI", "590": "GP", "599": "CW"};

// The address form takes the country as text, so "indonesia " and "Indonesia" are made one and the same.
export function tidyCountry(text: string | null | undefined): string | null {
  const name = text?.trim().replace(/\s+/g, " ");
  if (!name) return null;
  const low = name.toLowerCase();
  const code = OTHER_NAMES[low] ?? countryList().find((country) => country.name.toLowerCase() === low || country.code.toLowerCase() === low)?.code;
  return code ? countryName(code) : name;
}

export function countryOfPhone(phone: string | null | undefined): string | null {
  const full = phoneForInput(phone ?? "");
  if (!full?.startsWith("+")) return null;
  const typed = new AsYouType();
  typed.input(full);
  const number = typed.getNumber();
  if (!number?.countryCallingCode) return null;
  const code = number.country ?? MAIN[number.countryCallingCode] ?? getCountries().find((country) => getCountryCallingCode(country) === number.countryCallingCode);
  return code ? countryName(code) : null;
}
