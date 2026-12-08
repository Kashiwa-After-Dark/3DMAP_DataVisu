/** Advances the terrace dial and carries time left over into the next period. */
export const PERIOD_DURATION_MS = 12000;

export function eveningObservationBin(time, period, minutesPerBin) {
  if (!Number.isFinite(time) || !Number.isInteger(period) || period < 0 || period > 2) return -1;
  const localTime = new Date(time + 9 * 3600000);
  const minute = (localTime.getUTCHours() - 18) * 60 + localTime.getUTCMinutes();
  return minute >= period * 120 && minute < (period + 1) * 120 ? Math.floor(minute / minutesPerBin) : -1;
}

export function timelineObservationCounts(records, { peopleOnly = false } = {}) {
  const bins = Array.from({ length: 3 }, () => Array(12).fill(0));
  for (const { time, period, isObject } of records) {
    if (peopleOnly && isObject) continue;
    const bin = eveningObservationBin(time, period, 10);
    if (bin >= 0) bins[period][bin % 12]++;
  }
  return {
    bins,
    totals: bins.map((row) => row.reduce((sum, count) => sum + count, 0)),
    maximum: Math.max(1, ...bins.flat()),
  };
}

export function advancePeriodPlayback(period, elapsed, delta, periodCount) {
  const total = elapsed + Math.max(0, delta);
  return {
    period: (period + Math.floor(total / PERIOD_DURATION_MS)) % periodCount,
    elapsed: total % PERIOD_DURATION_MS,
  };
}
