import { isValidInterval, type Interval } from "@/lib/time/slots";

export { orderedRanges } from "@/lib/time/slots";

/** Sugere um turno após o último, sem avançar para o dia seguinte. */
export function suggestRange(ranges: Interval[]): Interval {
  if (!ranges.length) return { start: "09:00", end: "18:00" };
  const last = ranges.filter(isValidInterval).map(r => r.end).sort().at(-1);
  if (!last) return { start: "", end: "" };
  const minutes = Number(last.slice(0, 2)) * 60 + Number(last.slice(3));
  const start = minutes + 60;
  if (start >= 1439) return { start: "", end: "" };
  const clock = (n: number) => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
  return { start: clock(start), end: clock(Math.min(start + 120, 1439)) };
}
