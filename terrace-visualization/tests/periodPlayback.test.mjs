/** Checks the timing and wraparound of the terrace's automatic period dial. */
import assert from "node:assert/strict";
import test from "node:test";
import { advancePeriodPlayback, PERIOD_DURATION_MS, timelineObservationCounts } from "../js/periodPlayback.js";

test("partial progress stays within the current period", () => {
  assert.deepEqual(advancePeriodPlayback(0, 800, 200, 3), { period: 0, elapsed: 1000 });
});

test("a full arc advances to the next period and carries remaining time", () => {
  assert.deepEqual(advancePeriodPlayback(0, PERIOD_DURATION_MS - 10, 40, 3), { period: 1, elapsed: 30 });
});

test("the dial returns to 18:00 after the last period", () => {
  assert.deepEqual(advancePeriodPlayback(2, 0, PERIOD_DURATION_MS, 3), { period: 0, elapsed: 0 });
});

test("timeline counts one observation per JST ten-minute bin, with optional object exclusion", () => {
  const record = (time, period, isObject = false) => ({
    time: Date.parse(`2026-10-23T${time}:00+09:00`), period, isObject,
  });
  const rows = [record("17:59", -1), record("18:00", 0), record("18:09", 0),
    record("18:10", 0, true), record("20:00", 1), record("23:59", 2)];
  const chart = timelineObservationCounts(rows);
  assert.deepEqual(chart.totals, [3, 1, 1]);
  assert.deepEqual(chart.bins[0].slice(0, 3), [2, 1, 0]);
  assert.equal(chart.bins[2][11], 1);
  assert.equal(chart.maximum, 2);
  assert.deepEqual(timelineObservationCounts(rows, { peopleOnly: true }).totals, [2, 1, 1]);
  assert.equal(timelineObservationCounts([]).maximum, 1);
});
