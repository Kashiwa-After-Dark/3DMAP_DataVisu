/** Counts observation records within five minutes on either side of each route point. */
export function countNearbyRouteRecords(points, records) {
  const times = records.map(({ time }) => time).sort((a, b) => a - b);
  const radius = 5 * 60_000;
  let first = 0;
  let end = 0;
  return points.map(({ time }) => {
    while (first < times.length && times[first] < time - radius) first++;
    while (end < times.length && times[end] <= time + radius) end++;
    return end - first;
  });
}
