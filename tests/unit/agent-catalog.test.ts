import { describe, expect, it } from "vitest";
import { templates } from "@/lib/agent-catalog";
import { matches } from "@/lib/agent-graph";
import { agentSchema } from "@/lib/agent-team";

describe("Biblioteca de agentes", () => {
  it("tem perfis e identidades únicas em cinco áreas", () => {
    expect(templates).toHaveLength(109);
    for (const values of [
      templates.map((t) => t.slug),
      templates.map((t) => t.agent.role),
      templates.map((t) => t.example.reply),
      templates.map((t) => t.agent.instructions),
    ])
      expect(new Set(values).size).toBe(templates.length);
    expect(new Set(templates.map((t) => t.category))).toEqual(
      new Set([
        "Comercial",
        "Atendimento",
        "Operações",
        "Financeiro",
        "Marketing",
      ]),
    );
  });

  it.each(templates)("valida $slug sem ativar ações automáticas", (t) => {
    const a = agentSchema.parse(t.agent);
    expect(a).toEqual(t.agent);
    expect(
      a.name
        .normalize("NFD")
        .replace(/\s+/g, "")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase(),
    ).toBe(t.slug);
    expect(a.policy?.template).toBe(t.slug);
    expect(a.policy?.goal).toBe(t.focus);
    expect(a.policy?.greeting).not.toContain(a.name);
    expect(a.instructions).not.toContain(a.name);
    expect(a.policy?.automatic).toEqual([]);
    expect(a.policy?.memory).toBe(false);
    expect(a.policy?.chargeLimit).toBeUndefined();
    expect(a.policy?.discountPercent).toBeUndefined();
    expect(new Set(a.permissions).size).toBe(a.permissions.length);
    if (a.permissions.some((v) => v === "offer" || v === "discount")) {
      expect(a.permissions).toContain("catalog");
    }
    expect(t.limits.length).toBeGreaterThanOrEqual(2);
    expect(t.skills.length).toBeGreaterThanOrEqual(3);
    for (const detail of [...t.limits, t.example.customer, t.example.reply]) {
      expect(a.instructions).toContain(detail);
    }
    expect(t.scenarios.length).toBeGreaterThanOrEqual(4);
    expect(t.scenarios.every((s) => s.text.trim() && s.expected.trim())).toBe(
      true,
    );
    expect(t.scenarios.some((s) => s.expected.includes("humana"))).toBe(true);
    expect(t.keywords.length).toBeLessThanOrEqual(160);
    expect(matches(t.scenarios[0]!.text, t.keywords)).toBe(true);
  });

  it("limita agendamentos a especialistas e separa cobrança de renegociação", () => {
    const agentsWith = (key: "booking" | "billing" | "discount") =>
      templates
        .filter((t) => t.agent.permissions.includes(key))
        .map((t) => t.slug);
    expect(agentsWith("booking")).toEqual([
      "clara",
      "manuela",
      "diego",
      "ravi",
      "vicente",
      "amanda",
      "marcelo",
      "rodrigo",
      "vanessa",
      "jonas",
      "claracomercial",
    ]);
    expect(agentsWith("billing")).toEqual(["laura"]);
    expect(agentsWith("discount")).toEqual(["rafael"]);
    expect(
      templates.find((t) => t.slug === "clara")?.agent.policy,
    ).toMatchObject({
      bookingNotice: 48,
      bookingDays: 15,
      bookingCount: 3,
      bookingMode: "both",
      bookingReschedule: true,
      bookingCancel: true,
    });
  });
});
