import assert from "node:assert/strict";
import test from "node:test";
import { buildActivityTrendPeriods, buildFinanceTrendPeriods } from "../src/lib/admin/dashboard-trends.ts";

const today = "2026-12-12";

function dayOffset(day, offset) {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

test("finance trends fill daily gaps and group day, week and month totals", () => {
  const daily = [
    { day: today, incomeNio: 250, expenseNio: 50, netNio: 200, txCount: 2 },
    { day: dayOffset(today, -1), incomeNio: 100, expenseNio: 20, netNio: 80, txCount: 1 },
    { day: dayOffset(today, -2), incomeNio: 0, expenseNio: 10, netNio: -10, txCount: 1 },
  ];
  const months = [
    { month: "2026-12-01", incomeNio: 1000, expenseNio: 400, netNio: 600 },
    { month: "2026-11-01", incomeNio: 800, expenseNio: 300, netNio: 500 },
  ];
  const [days, weeks, monthly] = buildFinanceTrendPeriods(daily, months, today);

  assert.equal(days.points.length, 14);
  assert.equal(days.points.at(-1).key, today);
  assert.equal(days.points.at(-1).income, 250);
  assert.equal(days.points.at(-4).income, 0);

  assert.equal(weeks.points.length, 12);
  assert.equal(weeks.points.at(-1).key, "2026-12-07");
  assert.equal(weeks.points.at(-1).income, 350);
  assert.equal(weeks.points.at(-1).expense, 80);

  assert.equal(monthly.points.length, 6);
  assert.equal(monthly.points.at(-1).key, "2026-12");
  assert.equal(monthly.points.at(-1).income, 1000);
  assert.equal(monthly.points.at(-2).expense, 300);
});

test("activity trends use Managua local calendar dates and omit canceled/future activity", () => {
  const bookings = [
    { startsAt: "2026-12-13T05:30:00.000Z", status: "attended" }, // Dec 12 in Managua
    { startsAt: "2026-12-12T18:00:00.000Z", status: "confirmed" },
    { startsAt: "2026-12-12T19:00:00.000Z", status: "cancelled" },
    { startsAt: "2026-12-14T16:00:00.000Z", status: "confirmed" },
  ];
  const messages = [
    { createdAt: "2026-12-13T05:45:00.000Z" },
    { createdAt: "2026-12-13T05:55:00.000Z" },
    { createdAt: "2026-12-14T16:00:00.000Z" },
  ];
  const [days, weeks, months] = buildActivityTrendPeriods(bookings, messages, today);

  assert.equal(days.points.length, 14);
  assert.equal(days.points.at(-1).reservations, 2);
  assert.equal(days.points.at(-1).attended, 1);
  assert.equal(days.points.at(-1).messages, 2);
  assert.equal(weeks.points.at(-1).reservations, 2);
  assert.equal(weeks.points.at(-1).messages, 2);
  assert.equal(months.points.at(-1).attended, 1);
  assert.equal(months.points.at(-1).messages, 2);
});
