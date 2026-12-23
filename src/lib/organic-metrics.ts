type Point = {
  date: string;
  impressions?: number | null;
  views?: number | null;
  engagement?: number | null;
  clicks?: number | null;
  followersGained?: number | null;
};
export const seriesKeys = [
  "impressions",
  "views",
  "engagement",
  "clicks",
  "followersGained",
] as const;
export function series(days: Point[], index: number) {
  const key = seriesKeys[index]!;
  return days.map((d) => d[key] ?? null);
}
export function brasilSlot(t: { day_of_week: number; hour: number }) {
  return {
    day: (t.day_of_week + (t.hour < 3 ? 6 : 0)) % 7,
    hour: (t.hour + 21) % 24,
  };
}
export function segments(
  values: (number | null)[],
  low: number,
  high: number,
  width: number,
  height: number,
) {
  const paths: string[] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    const x = (i * width) / Math.max(1, values.length - 1),
      y = height - ((v - low) * height) / (high - low || 1);
    if (values[i - 1] == null) paths.push(`M${x} ${y}h0.01`);
    else paths[paths.length - 1] += ` L${x} ${y}`;
  });
  return paths;
}
