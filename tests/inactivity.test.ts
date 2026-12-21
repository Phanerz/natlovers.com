import assert from "node:assert/strict";
import test from "node:test";
import {dueForReminder, pruneSent, ROLLING_SINCE} from "../lib/inactivity-rules";
import {buildStaySignedIn} from "../lib/email-templates";

const DAY = 24 * 60 * 60 * 1000;
// A day well after the change, so every sign-in in these tests is under the 30-day rule.
const now = new Date(ROLLING_SINCE.getTime() + 60 * DAY);
const person = (userId: string, lastVisitDaysAgo: number) => ({userId, email: `${userId}@example.com`, endsAt: new Date(now.getTime() + (30 - lastVisitDaysAgo) * DAY)});

test("only someone on their 29th quiet day is reminded", () => {
  const people = [0, 10, 28, 29, 29.4, 30.2].map((days) => person(`p${days}`, days));
  assert.deepEqual(dueForReminder(people, {}, now).map((p) => p.userId), ["p29", "p29.4"]);
});

test("each sign-in is reminded once, and again after a later visit and another 29 quiet days", () => {
  const p = person("ana", 29);
  assert.equal(dueForReminder([p], {ana: p.endsAt.toISOString()}, now).length, 0);
  assert.equal(dueForReminder([p], {ana: new Date(p.endsAt.getTime() - 40 * DAY).toISOString()}, now).length, 1);
});

test("daily runs catch every sign-in exactly once", () => {
  const sent: Record<string, string> = {};
  const people = Array.from({length: 96}, (_, i) => ({userId: `u${i}`, email: "", endsAt: new Date(now.getTime() + 2 * DAY + i * 15 * 60 * 1000)}));
  const counts = new Map<string, number>();
  for (let day = 0; day < 4; day += 1) {
    const at = new Date(now.getTime() + day * DAY + (day % 2 ? 50 : -40) * 60 * 1000);
    for (const p of dueForReminder(people, sent, at)) {
      sent[p.userId] = p.endsAt.toISOString();
      counts.set(p.userId, (counts.get(p.userId) ?? 0) + 1);
    }
  }
  assert.equal(counts.size, 96);
  assert.ok([...counts.values()].every((n) => n === 1));
});

test("sign-ins from the old 3-day rule are never told they are leaving", () => {
  const justAfter = new Date(ROLLING_SINCE.getTime() + 2 * DAY);
  const old = {userId: "old", email: "", endsAt: new Date(justAfter.getTime() + DAY)};
  assert.equal(dueForReminder([old], {}, justAfter).length, 0);
});

test("reminders about finished sign-ins are forgotten", () => {
  const sent = {a: new Date(now.getTime() - DAY).toISOString(), b: new Date(now.getTime() + DAY).toISOString()};
  assert.deepEqual(Object.keys(pruneSent(sent, now)), ["b"]);
});

test("the reminder email links to the account page, in both languages", () => {
  for (const lang of ["en", "id"] as const) {
    const email = buildStaySignedIn(lang, {baseUrl: "https://natlovers.com", contact: {}});
    assert.ok(email.html.includes('href="https://natlovers.com/account"'));
    assert.ok(email.text.includes("https://natlovers.com/account"));
  }
  assert.equal(buildStaySignedIn("en", {baseUrl: "https://natlovers.com", contact: {}}).subject, "You will be signed out tomorrow");
});
