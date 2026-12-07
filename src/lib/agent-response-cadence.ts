export const RESPONSE_CADENCES = ["natural", "immediate"] as const;
export type ResponseCadence = (typeof RESPONSE_CADENCES)[number];

export function responseCadenceDelay(mode: ResponseCadence, text: string, elapsedMs: number): number {
  if (mode === "immediate") return 0;

  const words = text.trim().match(/\S+/gu)?.length ?? 0;
  const proportionalPause = Math.min(2500, 500 + words * 45);
  const remaining = Math.max(0, 9000 - Math.max(0, elapsedMs));

  return Math.min(proportionalPause, remaining);
}
