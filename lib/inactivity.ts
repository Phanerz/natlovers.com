import {and, desc, eq, gt, inArray, max, sql} from "drizzle-orm";
import {db} from "@/lib/db";
import {orders, sessions, siteContent, users} from "@/lib/db/schema";
import {sendEmail, siteUrl} from "@/lib/email";
import type {EmailLang} from "@/lib/email-copy";
import {buildStaySignedIn, languageFor} from "@/lib/email-templates";
import {dueForReminder, pruneSent, type Sent, type SignedInUser} from "@/lib/inactivity-rules";
import {logFailure} from "@/lib/safe-log";
import {getContactSettings} from "@/lib/site-content";

// Sign-ins last as long as people keep visiting. Each visit pushes the sign-in's end date to 30 days
// later (lib/auth.ts), so it only ends after 30 days without a visit. On the 29th quiet day a short
// email reminds them; one visit before the next day keeps them signed in.

// Which reminders were sent is kept in site_content under a key that is never served to the site. A
// later visit moves the end date, so the same person can be reminded again after another 29 quiet days,
// but never twice about the same date.
const SENT_KEY = "inactivity-reminders";

async function readSent(): Promise<Sent> {
  const [row] = await db.select({value: siteContent.value}).from(siteContent).where(eq(siteContent.key, SENT_KEY)).limit(1);
  const value = row?.value;
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Sent) : {};
}

async function writeSent(sent: Sent): Promise<void> {
  await db
    .insert(siteContent)
    .values({key: SENT_KEY, value: sent, updatedByEmail: "system"})
    .onConflictDoUpdate({target: siteContent.key, set: {value: sent, updatedByEmail: "system", updatedAt: new Date()}});
}

// Indonesian for anyone whose latest order was in rupiah, English otherwise.
async function languages(userIds: string[]): Promise<Map<string, EmailLang>> {
  const out = new Map<string, EmailLang>();
  if (!userIds.length) return out;
  const rows = await db
    .selectDistinctOn([orders.userId], {userId: orders.userId, currency: orders.currency})
    .from(orders)
    .where(inArray(orders.userId, userIds))
    .orderBy(orders.userId, desc(orders.createdAt));
  for (const row of rows) if (row.userId) out.set(row.userId, languageFor(row.currency as "IDR" | "USD"));
  return out;
}

export async function sendStaySignedInReminders(now = new Date()): Promise<{checked: number; sent: number}> {
  // Each person's sign-in that ends last (they may be signed in on more than one device).
  const endsAt = max(sessions.expires);
  const rows = await db
    .select({userId: sessions.userId, email: users.email, endsAt})
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(gt(sessions.expires, now), sql`${users.email} is not null`))
    .groupBy(sessions.userId, users.email);
  const people = rows.filter((row): row is SignedInUser => Boolean(row.email && row.endsAt));

  const sent = pruneSent(await readSent(), now);
  const due = dueForReminder(people, sent, now);
  const lang = await languages(due.map((person) => person.userId));
  const ctx = {baseUrl: siteUrl(), contact: await getContactSettings()};

  let count = 0;
  for (const person of due) {
    try {
      const email = buildStaySignedIn(lang.get(person.userId) ?? "en", ctx);
      const result = await sendEmail({to: person.email, ...email});
      if (result.ok) {
        sent[person.userId] = person.endsAt.toISOString();
        count += 1;
      }
    } catch (error) {
      logFailure("Stay signed in reminder failed", error);
    }
  }
  await writeSent(sent);
  return {checked: people.length, sent: count};
}
