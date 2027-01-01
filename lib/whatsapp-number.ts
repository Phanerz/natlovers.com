import {isValidPhoneNumber} from "libphonenumber-js/min";
import {phoneForInput} from "@/lib/contact";

// Every account needs a WhatsApp number before it can be used or an order placed. The number is checked for
// being a real one for its country, not verified with a code. Returns it in international form, or null.
export function whatsappNumber(value: unknown): string | null {
  const number = phoneForInput(typeof value === "string" ? value : "");
  return number && isValidPhoneNumber(number) ? number : null;
}
