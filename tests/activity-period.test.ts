import assert from "node:assert/strict";
import {test} from "node:test";
import {ACTIVITY_PERIODS, activityRange, isActivityPeriod} from "../lib/activity-period";

const today = "2027-01-02";
const range = (period: Parameters<typeof activityRange>[0], from?: string, to?: string) => {
  const {since, until} = activityRange(period, from, to, today);
  return [since?.toISOString() ?? null, until?.toISOString() ?? null];
};

test("each period starts at midnight in Jakarta and includes today", () => {
  assert.deepEqual(range("today"), ["2027-01-01T17:00:00.000Z", null]);
  assert.deepEqual(range("7d"), ["2026-12-26T17:00:00.000Z", null]);
  assert.deepEqual(range("30d"), ["2026-12-03T17:00:00.000Z", null]);
  assert.deepEqual(range("year"), ["2026-12-31T17:00:00.000Z", null]);
  assert.deepEqual(range("last-year"), ["2025-12-31T17:00:00.000Z", "2026-12-31T17:00:00.000Z"]);
  assert.deepEqual(range("all"), [null, null]);
});

test("chosen dates include the last day, work in either order, and may be left open", () => {
  const march = ["2026-02-28T17:00:00.000Z", "2026-03-31T17:00:00.000Z"];
  assert.deepEqual(range("custom", "2026-03-01", "2026-03-31"), march);
  assert.deepEqual(range("custom", "2026-03-31", "2026-03-01"), march);
  assert.deepEqual(range("custom", "", "2026-03-31"), [null, march[1]]);
  assert.deepEqual(range("custom", "nonsense", "2026-99-99"), [null, null]);
});

test("only known periods are accepted", () => {
  assert.ok(ACTIVITY_PERIODS.every((period) => isActivityPeriod(period.value)));
  assert.equal(isActivityPeriod("week"), false);
});
