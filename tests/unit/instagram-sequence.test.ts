import { it, expect } from "vitest";
import {
  instagramRuleSchema,
  type InstagramRuleSettings,
} from "@/lib/instagram-automations";
import { plan } from "@/server/instagram/sequence";
const steps: NonNullable<InstagramRuleSettings["steps"]> = [
  { type: "wait", keywords: ["sim", "😍"] },
  {
    type: "message",
    text: "Olá",
    buttons: [{ type: "human", label: "Equipe" }],
  },
  { type: "wait", keywords: [] },
  { type: "file", fileId: "abc" },
  { type: "agent" },
];
const config = {
  name: "Curso",
  privateText: "Detalhes?",
  publicText: null,
  match: "exact",
  postId: "1234",
  keywords: ["curso"],
  funnelId: "f",
  entryStageId: "a",
  fromStageId: null,
  continuation: null,
  steps,
};
it("valida as esperas e exige encaminhamento no fim", () => {
  expect(instagramRuleSchema.safeParse(config).success).toBe(true);
  for (const invalid of [
    [steps[0]],
    [steps[4], steps[3]],
    Array(4).fill(steps[3]),
    [{ type: "file", fileId: "" }],
  ])
    expect(
      instagramRuleSchema.safeParse({ ...config, steps: invalid }).success,
    ).toBe(false);
  expect(
    instagramRuleSchema.safeParse({
      ...config,
      buttons: [{ type: "human", label: "Equipe" }],
    }).success,
  ).toBe(false);
});
it("divide envios entre respostas e respeita a escolha explícita", () => {
  expect(plan(steps, 0, "não quero", "phrase")).toBe("stop");
  expect(plan(steps, 0, "outra", "phrase")).toBe("waiting");
  expect(plan(steps, 0, "sim", "exact")).toEqual({
    actions: [steps[1]],
    end: 2,
  });
  expect(plan(steps, 0, "😍", "exact")).toEqual({
    actions: [steps[1]],
    end: 2,
  });
  expect(plan(steps, 2, "Equipe", "exact")).toBe("human");
  expect(plan(steps, 2, "ok", "phrase")).toEqual({
    actions: steps.slice(3),
    end: 5,
  });
  expect(plan(steps, 5, "sim", "exact")).toBeNull();
});
