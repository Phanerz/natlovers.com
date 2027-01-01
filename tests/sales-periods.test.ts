import assert from "node:assert/strict";
import {test} from "node:test";
import {isSalesPeriod, noSum, periodOptions, pointLabel, salesPoints, salesSpan} from "../lib/sales-periods";

test("a period is compared with the same number of days, or the same part of the year, before it", () => {
  assert.deepEqual(salesSpan("today", "2027-01-02"), {now: {from: "2027-01-02", to: "2027-01-02"}, before: {from: "2027-01-01", to: "2027-01-01"}});
  assert.deepEqual(salesSpan("7d", "2027-01-02"), {now: {from: "2026-12-27", to: "2027-01-02"}, before: {from: "2026-12-20", to: "2026-12-26"}});
  assert.deepEqual(salesSpan("30d", "2027-01-02").now, {from: "2026-12-04", to: "2027-01-02"});
  assert.deepEqual(salesSpan("month", "2027-03-31"), {now: {from: "2027-03-01", to: "2027-03-31"}, before: {from: "2027-02-01", to: "2027-02-28"}});
  assert.deepEqual(salesSpan("last-month", "2027-01-02"), {now: {from: "2026-12-01", to: "2026-12-31"}, before: {from: "2026-11-01", to: "2026-11-30"}});
  assert.deepEqual(salesSpan("last-month", "2028-03-31").now, {from: "2028-02-01", to: "2028-02-29"});
  assert.deepEqual(salesSpan("year", "2028-02-29"), {now: {from: "2028-01-01", to: "2028-02-29"}, before: {from: "2027-01-01", to: "2027-02-28"}});
  assert.deepEqual(salesSpan("last-year", "2027-01-02"), {now: {from: "2026-01-01", to: "2026-12-31"}, before: {from: "2025-01-01", to: "2025-12-31"}});
  assert.deepEqual(salesSpan("all", "2027-01-02"), {now: null, before: null});
});

test("the chart has a point for every day, month or year, and loses no sale", () => {
  const sale = (day: string, side: "stockist" | "retail", idr: number) => ({day, side, sum: {...noSum(), revenue: {idr, usd: null}, orders: 1, itemsSold: 2}});
  const rows = [sale("2022-09-25", "stockist", 100), sale("2026-12-31", "stockist", 30), sale("2027-01-02", "retail", 7), sale("2027-01-02", "stockist", 5)];
  const all = salesPoints(rows, null, "2027-01-02");
  assert.deepEqual(all.map((point) => point.date), ["2022", "2023", "2024", "2025", "2026", "2027"]);
  assert.deepEqual([all[5].retail.revenue.idr, all[5].stockist.revenue.idr, all[1].stockist.orders], [7, 5, 0]);
  const week = salesPoints(rows.slice(1), salesSpan("7d", "2027-01-02").now, "2027-01-02");
  assert.equal(week.length, 7);
  assert.equal(week[4].stockist.revenue.idr, 30);
  assert.equal(salesPoints([], salesSpan("last-year", "2027-01-02").now, "2027-01-02").length, 12);
  assert.deepEqual(["2027-01-02", "2027-01", "2027"].map(pointLabel), ["2 Jan", "Jan 2027", "2027"]);
});

test("single years can be chosen, back to the first one with a sale", () => {
  assert.deepEqual(periodOptions(2022, 2027).map((option) => option.value).slice(-5), ["last-year", "2025", "2024", "2023", "2022"].concat("all").slice(-5));
  assert.equal(periodOptions(null, 2027).length, 8);
  assert.equal(periodOptions(2026, 2027).length, 8);
  assert.deepEqual(salesSpan("2024", "2027-01-02"), {now: {from: "2024-01-01", to: "2024-12-31"}, before: {from: "2023-01-01", to: "2023-12-31"}});
  assert.deepEqual(salesSpan("2027", "2027-01-02"), salesSpan("year", "2027-01-02"));
  assert.deepEqual([isSalesPeriod("2024"), isSalesPeriod("1999"), isSalesPeriod("2024-01"), isSalesPeriod("7d")], [true, false, false, true]);
});
