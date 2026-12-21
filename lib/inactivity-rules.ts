// The rules for staying signed in, with no database, so the tests can use them. See lib/inactivity.ts.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const INACTIVE_DAYS = 30;

// Sign-ins made before the 30-day rule lasted 3 days. They end within days of this date, so a sign-in
// ending sooner than 29 days after it is one of those, and is never sent a reminder: its holder may have
// visited yesterday.
export const ROLLING_SINCE = new Date("2026-12-21T00:00:00Z");

// The daily job emails everyone whose sign-in ends 12 to 36 hours from now, so the reminder lands about a
// day before. The window is a full day wide and the job runs daily, so each sign-in falls in it once.
const WINDOW_FROM = 12 * HOUR;
const WINDOW_TO = 36 * HOUR;

// User id -> the sign-in end date a reminder was sent about.
export type Sent = Record<string, string>;
export type SignedInUser = {userId: string; email: string; endsAt: Date};

export function dueForReminder(people: SignedInUser[], sent: Sent, now: Date): SignedInUser[] {
  return people.filter((person) => {
    const left = person.endsAt.getTime() - now.getTime();
    const underNewRule = person.endsAt.getTime() >= ROLLING_SINCE.getTime() + (INACTIVE_DAYS - 1) * DAY;
    return underNewRule && left > WINDOW_FROM && left <= WINDOW_TO && sent[person.userId] !== person.endsAt.toISOString();
  });
}

// Forget reminders about sign-ins that have already ended.
export function pruneSent(sent: Sent, now: Date): Sent {
  return Object.fromEntries(Object.entries(sent).filter(([, endsAt]) => new Date(endsAt).getTime() > now.getTime()));
}
