import { expect, it } from "vitest";
import { platformFor } from "@/lib/pwa-install";

it.each([
  ["iPhone", 5, "ios"],
  ["Macintosh", 5, "ios"],
  ["Macintosh", 0, "mac"],
  ["Linux Android", 5, "android"],
  ["Windows NT", 5, "desktop"],
  ["Linux", 0, "desktop"],
] as const)("guia para %s com %i pontos de toque", (ua, touches, expected) => {
  expect(platformFor(ua, touches)).toBe(expected);
});
