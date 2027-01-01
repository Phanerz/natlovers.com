import assert from "node:assert/strict";
import {test} from "node:test";
import {eq} from "drizzle-orm";
import {toWhatsAppLink} from "@/lib/contact";
import {whatsappNumber} from "@/lib/whatsapp-number";

test("a WhatsApp number must be a real one for its country, however it is typed", () => {
  for (const typed of ["0812 2697 007", "62812-2697-007", "+62 812 2697 007", "08122697007", "0062 812 2697 007"]) assert.equal(whatsappNumber(typed), "+628122697007", typed);
  assert.equal(whatsappNumber("+852 9123 4567"), "+85291234567");
  for (const wrong of ["", "   ", "-", "12345", "+62 1", "+1 555", "hello", null, undefined, 812]) assert.equal(whatsappNumber(wrong), null, String(wrong));
});

test("a WhatsApp link keeps a foreign country code", () => {
  assert.equal(toWhatsAppLink("0812 2697 007"), "https://wa.me/628122697007");
  assert.equal(toWhatsAppLink("+62 812 2697 007"), "https://wa.me/628122697007");
  assert.equal(toWhatsAppLink("+852 9123 4567", "Hi there"), "https://wa.me/85291234567?text=Hi%20there");
});

test("an account's number can be changed but never emptied", async () => {
  if (!/localhost.*(scratch|test)/.test(process.env.DB_POSTGRES_URL ?? "")) throw new Error("This test only runs on a throwaway database.");
  const {db, users} = await import("@/lib/db");
  const {updateAccountProfile} = await import("@/lib/account");
  const [user] = await db.insert(users).values({email: "number@example.test"}).returning();
  for (const phone of ["", "   ", "123"]) await assert.rejects(updateAccountProfile(user.id, {name: "Ayu", phone}), /valid WhatsApp number/);
  assert.equal((await updateAccountProfile(user.id, {phone: "0812 2697 007"})).phone, "+628122697007");
  await assert.rejects(updateAccountProfile(user.id, {name: "Ayu", phone: ""}));
  assert.equal((await updateAccountProfile(user.id, {name: "Ayu"})).phone, "+628122697007");
  const [row] = await db.select().from(users).where(eq(users.id, user.id));
  assert.deepEqual([row.name, row.phone], ["Ayu", "+628122697007"]);
});
