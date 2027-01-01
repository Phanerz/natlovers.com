import assert from "node:assert/strict";
import {test} from "node:test";
import {phoneText, phoneValue, readPhoneText, readPhoneValue} from "../lib/phone-field";
import type {CountryCode} from "libphonenumber-js/min";

// Types one character at a time, the way the field sees it.
function type(text: string, country: CountryCode) {
  let parts = {country, digits: ""};
  for (const letter of text) parts = readPhoneText(phoneText(parts) + letter, parts.country);
  return parts;
}

test("the code stays out of the field and the number is kept in full", () => {
  const parts = type("81125001888", "ID");
  assert.equal(phoneText(parts), "811 2500 1888");
  assert.equal(phoneValue(parts), "+6281125001888");
  assert.equal(phoneValue({country: "ID", digits: ""}), "");
});

test("a first 0 or a repeated country code is removed", () => {
  for (const text of ["08122697007", "628122697007", "0812-2697-007"]) assert.equal(phoneValue(type(text, "ID")), "+628122697007", text);
  assert.equal(phoneValue(type("07911123456", "GB")), "+447911123456");
  assert.equal(phoneValue(type("17572534567", "US")), "+17572534567");
  // These belong to the number itself.
  assert.equal(phoneValue(type("0669812345", "IT")), "+390669812345");
  assert.equal(phoneValue(type("8442123456", "RU")), "+78442123456");
});

test("a pasted or filled-in full number sets the country", () => {
  assert.deepEqual(readPhoneText("+62 812 2697 007", "ID"), {country: "ID", digits: "8122697007"});
  assert.deepEqual(readPhoneText("+65 9123 4567", "ID"), {country: "SG", digits: "91234567"});
  assert.deepEqual(readPhoneText("0062 812 2697 007", "US"), {country: "ID", digits: "8122697007"});
});

test("saved numbers show under their own flag", () => {
  for (const [value, country, text] of [["+6281125001888", "ID", "811 2500 1888"], ["+17572534567", "US", "757 253 4567"], ["+6591234567", "SG", "9123 4567"]] as const) {
    const parts = readPhoneValue(value, "ID");
    assert.equal(parts.country, country);
    assert.equal(phoneText(parts), text);
    assert.equal(phoneValue(parts), value);
  }
});
