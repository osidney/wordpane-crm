import { expect, it, describe } from "vitest";
import { initial, update, denial, type Policy } from "@/lib/autonomy";
const rules: Policy = {
  ...initial,
  mode: "auto",
  limit: 2,
  goal: "Atender",
  actions: ["reply"],
  agents: ["lia"],
  channels: ["wa"],
  from: 8,
  until: 18,
};
const msg = { agent: "lia", channel: "wa", action: "reply" };
describe("Central de autonomia", () => {
  it("preserva a configuração anterior e permite pausar qualquer área", () => {
    expect(denial(false, undefined, msg, 8, 30)).toBe("");
    expect(denial(true, initial, msg, 8, 0)).toMatch(/pausada/);
  });
  it.each(["off", "observe", "consult", "copilot"] as const)(
    "não executa em %s",
    (mode) => expect(denial(false, { ...rules, mode }, msg, 8, 0)).toBeTruthy(),
  );
  it("controla escopo, virada do horário e limite", () => {
    expect(denial(false, rules, msg, 8, 1)).toBe("");
    for (const key of Object.keys(msg))
      expect(
        denial(false, rules, { ...msg, [key]: "other" }, 8, 1),
      ).toBeTruthy();
    expect(denial(false, rules, msg, 18, 0)).toMatch(/horário/);
    expect(denial(false, rules, msg, 17, 2)).toMatch(/Limite/);
  });
  it("recusa configurações ambíguas e poderes fora da área", () => {
    const input = { area: "service", revision: 1, value: rules };
    expect(update.safeParse(input).success).toBe(true);
    for (const v of [
      { mode: "manager" },
      { actions: ["publish"] },
      { limit: 0 },
      { actions: [] },
      { goal: "" },
      { until: 7 },
    ])
      expect(
        update.safeParse({ ...input, value: { ...rules, ...v } }).success,
      ).toBe(false);
  });
});
