import { it, expect } from "vitest";
import { changedRelease } from "@/lib/pwa-release";

it("identifica outra versão ou outra compilação identificada", () => {
  expect(changedRelease("1.2.3", "", { version: "1.2.4-rc.1" })).toBe(true);
  expect(
    changedRelease("1.2.3", "1234567", { version: "1.2.3", commit: "abcdef0" }),
  ).toBe(true);
});
it("ignora respostas inválidas ou compilações sem identificação", () => {
  for (const value of [
    null,
    {},
    { version: "erro" },
    { version: "1.2.3", commit: "" },
    { version: "1.2.3", commit: "1234567" },
  ])
    expect(changedRelease("1.2.3", "1234567", value)).toBe(false);
  expect(
    changedRelease("1.2.3", "", { version: "1.2.3", commit: "1234567" }),
  ).toBe(false);
});
